//! Normalize provider events to the visible assistant text, keeping upstream errors and reasoning private.
use super::{
    Failure,
    chat::{AiChatMessage, TIMEOUT},
    network::{ProviderClient, request_error},
    protocol,
};
use crate::handlers::ai_providers::{AiModel, AiProtocol, StoredProvider, no_store};
use axum::{
    http::StatusCode,
    response::{
        IntoResponse, Response, Sse,
        sse::{Event, KeepAlive},
    },
};
use reqwest::{Method, Response as Upstream};
use serde_json::{Value, json};
use std::convert::Infallible;
use tokio::sync::{SemaphorePermit, mpsc};
use tokio_stream::wrappers::ReceiverStream;

type Sender = mpsc::Sender<Result<Event, Infallible>>;
// Each visible token can arrive in its own JSON envelope with model metadata or reasoning.
const MAX_WIRE_BYTES: usize = 32 * 1024 * 1024;
const MAX_EVENT_BYTES: usize = 1024 * 1024;
const LIMIT: usize = 96_000;
const fn incomplete() -> Failure {
    Failure::new("ai_chat_incomplete", StatusCode::BAD_GATEWAY)
}
async fn send(tx: &Sender, value: Value) -> Result<(), Failure> {
    tx.send(Ok(Event::default().data(value.to_string()))).await.map_err(|_| incomplete())
}

pub(super) fn reply(
    provider: StoredProvider,
    model: AiModel,
    turns: Vec<AiChatMessage>,
    guide: String,
    permit: SemaphorePermit<'static>,
) -> Response {
    let (tx, rx) = mpsc::channel(8);
    tokio::spawn(async move {
        let _permit = permit;
        let run = async {
            let client = ProviderClient::with_timeout(&provider, TIMEOUT).await?;
            let (mut url, mut body) =
                protocol::generation_request(&provider, &client.base, &model, &turns, Some(&guide), 8192)?;
            if provider.protocol == AiProtocol::GoogleGemini {
                url.set_path(&url.path().replace(":generateContent", ":streamGenerateContent"));
                url.query_pairs_mut().append_pair("alt", "sse");
            } else {
                body["stream"] = json!(true);
            }
            let accept = if provider.protocol == AiProtocol::Ollama {
                "application/x-ndjson"
            } else {
                "text/event-stream"
            };
            let response = client.response(Method::POST, url, Some(&body), accept, MAX_WIRE_BYTES).await?;
            send(&tx, json!({"type":"start","provider":provider.name,"model":model.model_id})).await?;
            pump(response, provider.protocol, &client, &tx).await?;
            send(&tx, json!({"type":"done"})).await
        };
        let result = tokio::select! {
            () = tx.closed() => return,
            outcome = tokio::time::timeout(TIMEOUT, run) => outcome.unwrap_or_else(|_| Err(Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT))),
        };
        if let Err(failure) = result {
            let _ = send(&tx, json!({"type":"error","code":failure.code})).await;
        }
    });
    let mut out = Sse::new(ReceiverStream::new(rx)).keep_alive(KeepAlive::default()).into_response();
    out.headers_mut().insert("x-accel-buffering", axum::http::HeaderValue::from_static("no"));
    no_store(out)
}

#[derive(Default)]
struct Decoder {
    success_reason: bool,
    done: bool,
    seen_text: bool,
    output_size: usize,
    // Only a possible credential prefix is kept between text events.
    tail: String,
}
impl Decoder {
    fn event(&mut self, p: AiProtocol, data: &str) -> Result<String, Failure> {
        if data == "[DONE]" {
            if !self.success_reason {
                return Err(incomplete());
            }
            self.done = true;
            return Ok(String::new());
        }
        let v: Value = serde_json::from_str(data).map_err(|_| Failure::invalid_response())?;
        if !v.get("error").is_none_or(Value::is_null) {
            return Err(Failure::invalid_response());
        }
        let kind = v["type"].as_str().unwrap_or("");
        let text = match p {
            AiProtocol::OpenaiChat => {
                let choice = &v["choices"][0];
                if let Some(reason) = choice["finish_reason"].as_str() {
                    if reason != "stop" {
                        return Err(incomplete());
                    }
                    self.success_reason = true;
                }
                choice.pointer("/delta/content").and_then(Value::as_str).unwrap_or("")
            }
            AiProtocol::OpenaiResponses => match kind {
                "response.output_text.delta" => v["delta"].as_str().ok_or_else(Failure::invalid_response)?,
                "response.completed" if v.pointer("/response/status") == Some(&json!("completed")) => {
                    self.done = true;
                    ""
                }
                "response.incomplete" | "response.failed" | "error" => return Err(incomplete()),
                _ => "",
            },
            AiProtocol::Anthropic => match kind {
                "content_block_start" if v["content_block"]["type"] == "text" => {
                    v["content_block"]["text"].as_str().unwrap_or("")
                }
                "content_block_delta" if v["delta"]["type"] == "text_delta" => {
                    v["delta"]["text"].as_str().ok_or_else(Failure::invalid_response)?
                }
                "message_delta" => {
                    if let Some(reason) = v["delta"]["stop_reason"].as_str() {
                        if !matches!(reason, "end_turn" | "stop_sequence") {
                            return Err(incomplete());
                        }
                        self.success_reason = true;
                    }
                    ""
                }
                "message_stop" if self.success_reason => {
                    self.done = true;
                    ""
                }
                "error" | "message_stop" => return Err(incomplete()),
                _ => "",
            },
            AiProtocol::GoogleGemini => {
                let candidate = &v["candidates"][0];
                if let Some(reason) = candidate["finishReason"].as_str() {
                    if reason != "STOP" {
                        return Err(incomplete());
                    }
                    self.done = true;
                }
                return Ok(candidate["content"]["parts"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter(|part| part["thought"] != true)
                    .filter_map(|part| part["text"].as_str())
                    .collect());
            }
            AiProtocol::Ollama => {
                if v["done"] == true {
                    if v["done_reason"] == "length" {
                        return Err(incomplete());
                    }
                    self.done = true;
                }
                v["message"]["content"].as_str().unwrap_or("")
            }
        };
        Ok(text.to_owned())
    }

    async fn emit_text(&mut self, text: &str, client: &ProviderClient, tx: &Sender) -> Result<(), Failure> {
        self.output_size += text.len();
        if self.output_size > LIMIT {
            return Err(Failure::new("ai_response_too_large", StatusCode::BAD_GATEWAY));
        }
        self.seen_text |= !text.trim().is_empty();
        self.tail.push_str(text);
        let safe = client.safe_prefix(&self.tail)?;
        if safe != 0 {
            send(tx, json!({"type":"delta","text":&self.tail[..safe]})).await?;
            self.tail.drain(..safe);
        }
        Ok(())
    }
}

async fn pump(
    mut response: Upstream,
    p: AiProtocol,
    client: &ProviderClient,
    tx: &Sender,
) -> Result<(), Failure> {
    let whole_json = response
        .headers()
        .get("content-type")
        .and_then(|h| h.to_str().ok())
        .is_some_and(|s| s.split(';').next() == Some("application/json"))
        && p != AiProtocol::Ollama;
    let mut decoder = Decoder::default();
    let mut bytes = Vec::new();
    let mut event_data = Vec::new();
    let mut total = 0usize;
    let mut event_bytes = 0usize;
    loop {
        let chunk = response.chunk().await.map_err(|e| request_error(&e))?;
        let eof = chunk.is_none();
        if let Some(chunk) = chunk {
            total += chunk.len();
            if total > if whole_json { 4 * 1024 * 1024 } else { MAX_WIRE_BYTES } {
                return Err(Failure::new("ai_response_too_large", StatusCode::BAD_GATEWAY));
            }
            bytes.extend_from_slice(&chunk);
        }
        if whole_json {
            if !eof {
                continue;
            }
            let value = serde_json::from_slice(&bytes).map_err(|_| Failure::invalid_response())?;
            decoder.emit_text(&protocol::output_text(&value, p)?, client, tx).await?;
            decoder.done = true;
        } else {
            if eof {
                bytes.extend_from_slice(b"\n\n");
            }
            let mut consumed = 0;
            while let Some(offset) = bytes[consumed..].iter().position(|&b| b == b'\n') {
                let end = consumed + offset;
                let line = std::str::from_utf8(&bytes[consumed..end])
                    .map_err(|_| Failure::invalid_response())?
                    .trim_end_matches('\r');
                consumed = end + 1;
                let packet = if p == AiProtocol::Ollama {
                    if line.trim().is_empty() {
                        continue;
                    }
                    line.to_owned()
                } else if let Some(data) = line.strip_prefix("data:") {
                    event_bytes += data.len();
                    if event_bytes > MAX_EVENT_BYTES {
                        return Err(Failure::new("ai_response_too_large", StatusCode::BAD_GATEWAY));
                    }
                    event_data.push(data.strip_prefix(' ').unwrap_or(data).to_owned());
                    continue;
                } else if line.is_empty() && !event_data.is_empty() {
                    let data = event_data.join("\n");
                    event_data.clear();
                    event_bytes = 0;
                    data
                } else {
                    continue;
                };
                let text = decoder.event(p, &packet)?;
                decoder.emit_text(&text, client, tx).await?;
                if decoder.done {
                    break;
                }
            }
            bytes.drain(..consumed);
            if bytes.len() > MAX_EVENT_BYTES {
                return Err(Failure::new("ai_response_too_large", StatusCode::BAD_GATEWAY));
            }
        }
        if decoder.done || eof {
            break;
        }
    }
    if !(decoder.done || (p == AiProtocol::OpenaiChat && decoder.success_reason)) || !decoder.seen_text {
        return Err(incomplete());
    }
    if !decoder.tail.is_empty() {
        send(tx, json!({"type":"delta","text":decoder.tail})).await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_visible_text_and_a_successful_terminal_are_forwarded() {
        let cases = [
            (
                AiProtocol::OpenaiChat,
                vec![
                    json!({"choices":[{"delta":{"reasoning_content":"hidden"}}]}),
                    json!({"choices":[{"delta":{"content":"visible"},"finish_reason":"stop"}]}),
                ],
                Some("[DONE]"),
            ),
            (
                AiProtocol::OpenaiResponses,
                vec![
                    json!({"type":"response.reasoning.delta","delta":"hidden"}),
                    json!({"type":"response.output_text.delta","delta":"visible"}),
                    json!({"type":"response.completed","response":{"status":"completed"}}),
                ],
                None,
            ),
            (
                AiProtocol::Anthropic,
                vec![
                    json!({"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hidden"}}),
                    json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"visible"}}),
                    json!({"type":"message_delta","delta":{"stop_reason":"end_turn"}}),
                    json!({"type":"message_stop"}),
                ],
                None,
            ),
            (
                AiProtocol::GoogleGemini,
                vec![
                    json!({"candidates":[{"content":{"parts":[{"thought":true,"text":"hidden"},{"text":"visible"}]},"finishReason":"STOP"}]}),
                ],
                None,
            ),
            (
                AiProtocol::Ollama,
                vec![
                    json!({"message":{"thinking":"hidden","content":"visible"},"done":false}),
                    json!({"message":{"content":""},"done":true,"done_reason":"stop"}),
                ],
                None,
            ),
        ];
        for (protocol, events, sentinel) in cases {
            let mut decoder = Decoder::default();
            let mut text = String::new();
            for event in events {
                text.push_str(&decoder.event(protocol, &event.to_string()).unwrap());
            }
            if let Some(last) = sentinel {
                decoder.event(protocol, last).unwrap();
            }
            assert_eq!(text, "visible");
            assert!(decoder.done);
        }
        assert!(Decoder::default().event(AiProtocol::OpenaiChat, "[DONE]").is_err());
        assert!(
            Decoder::default()
                .event(AiProtocol::OpenaiChat, r#"{"choices":[{"finish_reason":"length"}]}"#)
                .is_err()
        );
        assert!(Decoder::default().event(AiProtocol::Anthropic, r#"{"type":"message_stop"}"#).is_err());
    }
}
