//! Small protocol adapters. Catalog access and actual model output have distinct success semantics.

use std::collections::BTreeSet;

use axum::http::StatusCode;
use reqwest::{Method, Url};
use serde_json::{Value, json};

use super::{
    super::{AiModel, AiProtocol, StoredProvider, valid_text},
    AiDiscoveredModel, Failure,
    network::ProviderClient,
};

const MAX_PAGES: usize = 3;
const MAX_MODELS: usize = 256;
const PROMPT: &str = "Reply with OK.";
const OUTPUT_BUDGET: u32 = 128;

pub(super) fn endpoint(base: &Url, prefix: Option<&str>, segments: &[&str]) -> Result<Url, Failure> {
    let mut url = base.clone();
    let has_prefix =
        prefix.is_some_and(|prefix| base.path().trim_end_matches('/').ends_with(&format!("/{prefix}")));
    let mut path = url.path_segments_mut().map_err(|()| Failure::blocked())?;
    path.pop_if_empty();
    if let Some(prefix) = prefix.filter(|_| !has_prefix) {
        path.push(prefix);
    }
    for segment in segments {
        path.push(segment);
    }
    drop(path);
    Ok(url)
}

fn catalog_url(base: &Url, protocol: AiProtocol, cursor: Option<&str>) -> Result<Url, Failure> {
    let mut url = match protocol {
        AiProtocol::Anthropic => endpoint(base, Some("v1"), &["models"]),
        AiProtocol::Ollama => endpoint(base, Some("api"), &["tags"]),
        AiProtocol::GoogleGemini | AiProtocol::OpenaiResponses | AiProtocol::OpenaiChat => {
            endpoint(base, None, &["models"])
        }
    }?;
    match protocol {
        AiProtocol::Anthropic => {
            url.query_pairs_mut().append_pair("limit", "100");
            if let Some(cursor) = cursor {
                url.query_pairs_mut().append_pair("after_id", cursor);
            }
        }
        AiProtocol::GoogleGemini => {
            url.query_pairs_mut().append_pair("pageSize", "100");
            if let Some(cursor) = cursor {
                url.query_pairs_mut().append_pair("pageToken", cursor);
            }
        }
        _ => {}
    }
    Ok(url)
}

fn string<'a>(value: &'a Value, key: &str) -> Result<&'a str, Failure> {
    value.get(key).and_then(Value::as_str).ok_or_else(Failure::invalid_response)
}

fn gemini_id(value: &str) -> Result<&str, Failure> {
    let id = value.strip_prefix("models/").unwrap_or(value);
    if id.is_empty()
        || id.len() > 200
        || id == "."
        || id == ".."
        || !id.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"_-.".contains(&byte))
    {
        return Err(Failure::invalid_response());
    }
    Ok(id)
}

fn model(client: &ProviderClient, id: &str, name: &str) -> Result<AiDiscoveredModel, Failure> {
    if !valid_text(id, 200)
        || !valid_text(name, 120)
        || client.contains_secret(id)
        || client.contains_secret(name)
    {
        return Err(Failure::invalid_response());
    }
    Ok(AiDiscoveredModel { id: id.to_owned(), name: name.to_owned() })
}

fn candidate(
    client: &ProviderClient,
    protocol: AiProtocol,
    row: &Value,
) -> Result<Option<AiDiscoveredModel>, Failure> {
    let (id, name) = match protocol {
        AiProtocol::GoogleGemini => {
            let methods = row
                .get("supportedGenerationMethods")
                .and_then(Value::as_array)
                .ok_or_else(Failure::invalid_response)?;
            if !methods.iter().any(|method| method.as_str() == Some("generateContent")) {
                return Ok(None);
            }
            let id = gemini_id(string(row, "name")?)?;
            (id, row.get("displayName").and_then(Value::as_str).unwrap_or(id))
        }
        AiProtocol::Ollama => {
            let id = row
                .get("model")
                .or_else(|| row.get("name"))
                .and_then(Value::as_str)
                .ok_or_else(Failure::invalid_response)?;
            (id, row.get("name").and_then(Value::as_str).unwrap_or(id))
        }
        AiProtocol::Anthropic => {
            let id = string(row, "id")?;
            (id, row.get("display_name").and_then(Value::as_str).unwrap_or(id))
        }
        AiProtocol::OpenaiResponses | AiProtocol::OpenaiChat => {
            let id = string(row, "id")?;
            (id, row.get("name").and_then(Value::as_str).unwrap_or(id))
        }
    };
    // Upstream IDs may be longer than our optional display name, but never shorten the actual ID.
    let name = if name == id { name.chars().take(120).collect::<String>() } else { name.to_owned() };
    model(client, id, &name).map(Some)
}

fn next_cursor(value: &Value, protocol: AiProtocol) -> Result<Option<String>, Failure> {
    let cursor = match protocol {
        AiProtocol::Anthropic => {
            let has_more = value
                .get("has_more")
                .map(|value| value.as_bool().ok_or_else(Failure::invalid_response))
                .transpose()?
                .unwrap_or(false);
            if has_more { Some(string(value, "last_id")?) } else { None }
        }
        AiProtocol::GoogleGemini => value
            .get("nextPageToken")
            .map(|value| value.as_str().ok_or_else(Failure::invalid_response))
            .transpose()?
            .filter(|value| !value.is_empty()),
        _ => None,
    };
    if cursor.is_some_and(|cursor| !valid_text(cursor, 1024)) {
        return Err(Failure::invalid_response());
    }
    Ok(cursor.map(str::to_owned))
}

pub(super) async fn catalog(
    client: &ProviderClient,
    provider: &StoredProvider,
) -> Result<(Vec<AiDiscoveredModel>, bool), Failure> {
    let mut models = Vec::new();
    let mut ids = BTreeSet::new();
    let mut cursors = BTreeSet::new();
    let mut cursor = None;
    for page in 0..MAX_PAGES {
        let url = catalog_url(&client.base, provider.protocol, cursor.as_deref())?;
        let value = client.json(Method::GET, url, None).await?;
        if value.get("error").is_some_and(|error| !error.is_null()) {
            return Err(Failure::invalid_response());
        }
        let key = if matches!(provider.protocol, AiProtocol::GoogleGemini | AiProtocol::Ollama) {
            "models"
        } else {
            "data"
        };
        let rows = value.get(key).and_then(Value::as_array).ok_or_else(Failure::invalid_response)?;
        for row in rows {
            if let Some(model) = candidate(client, provider.protocol, row)?
                && ids.insert(model.id.clone())
            {
                if models.len() == MAX_MODELS {
                    return Ok((models, true));
                }
                models.push(model);
            }
        }
        cursor = next_cursor(&value, provider.protocol)?;
        let Some(next) = &cursor else {
            return Ok((models, false));
        };
        // Only fixed endpoint + encoded cursor is used; no upstream URL is ever followed.
        if page + 1 == MAX_PAGES || models.len() == MAX_MODELS || !cursors.insert(next.clone()) {
            return Ok((models, true));
        }
    }
    Ok((models, true))
}

pub(super) fn generation_request(
    provider: &StoredProvider,
    base: &Url,
    model: &AiModel,
    turns: &[super::chat::AiChatMessage],
    instructions: Option<&str>,
    budget: u32,
) -> Result<(Url, Value), Failure> {
    use super::chat::AiChatRole;
    let messages = || {
        let mut values: Vec<_> =
            instructions.into_iter().map(|text| json!({"role":"system","content":text})).collect();
        values.extend(turns.iter().map(|turn| json!(turn)));
        values
    };
    match provider.protocol {
        AiProtocol::OpenaiResponses => {
            let input = if instructions.is_none() && turns.len() == 1 {
                json!(turns[0].content)
            } else {
                json!(turns)
            };
            let mut body = json!({"model":model.model_id,"input":input,"max_output_tokens":budget,"store":false,"stream":false});
            if let Some(system) = instructions {
                body["instructions"] = json!(system);
            }
            Ok((endpoint(base, None, &["responses"])?, body))
        }
        AiProtocol::OpenaiChat => {
            let mut body = json!({"model":model.model_id,"messages":messages(),"stream":false});
            let limit = if provider.preset_id == "openai" { "max_completion_tokens" } else { "max_tokens" };
            body[limit] = json!(budget);
            Ok((endpoint(base, None, &["chat", "completions"])?, body))
        }
        AiProtocol::Anthropic => {
            let mut body =
                json!({"model":model.model_id,"messages":turns,"max_tokens":budget,"stream":false});
            if let Some(system) = instructions {
                body["system"] = json!(system);
            }
            Ok((endpoint(base, Some("v1"), &["messages"])?, body))
        }
        AiProtocol::GoogleGemini => {
            let id = gemini_id(&model.model_id)
                .map_err(|_| Failure::new("ai_model_not_found", StatusCode::BAD_REQUEST))?;
            let contents:Vec<_>=turns.iter().map(|turn|json!({"role":if turn.role==AiChatRole::Assistant {"model"} else {"user"},"parts":[{"text":turn.content}]})).collect();
            let mut body = json!({"contents":contents,"generationConfig":{"maxOutputTokens":budget}});
            if let Some(system) = instructions {
                body["systemInstruction"] = json!({"parts":[{"text":system}]});
            }
            Ok((endpoint(base, None, &["models", &format!("{id}:generateContent")])?, body))
        }
        AiProtocol::Ollama => Ok((
            endpoint(base, Some("api"), &["chat"])?,
            json!({"model":model.model_id,"messages":messages(),"stream":false,"options":{"num_predict":budget}}),
        )),
    }
}

fn probe_request(provider: &StoredProvider, base: &Url, model: &AiModel) -> Result<(Url, Value), Failure> {
    let turn = super::chat::AiChatMessage { role: super::chat::AiChatRole::User, content: PROMPT.to_owned() };
    generation_request(provider, base, model, &[turn], None, OUTPUT_BUDGET)
}

fn nonempty(value: Option<&Value>) -> bool {
    value.and_then(Value::as_str).is_some_and(|text| !text.trim().is_empty())
}

fn text_parts(parts: &[Value], type_filter: Option<&str>) -> bool {
    parts.iter().any(|part| {
        type_filter.is_none_or(|kind| part.get("type").and_then(Value::as_str) == Some(kind))
            && nonempty(part.get("text"))
    })
}

fn probe_succeeded(value: &Value, protocol: AiProtocol) -> Result<(), Failure> {
    if value.get("error").is_some_and(|error| !error.is_null()) {
        return Err(Failure::invalid_response());
    }
    let confirmed = match protocol {
        AiProtocol::OpenaiResponses => {
            if string(value, "object")? != "response" {
                return Err(Failure::invalid_response());
            }
            let output =
                value.get("output").and_then(Value::as_array).ok_or_else(Failure::invalid_response)?;
            string(value, "status")? == "completed"
                && output.iter().any(|item| {
                    item.get("content")
                        .and_then(Value::as_array)
                        .is_some_and(|parts| text_parts(parts, Some("output_text")))
                })
        }
        AiProtocol::OpenaiChat => {
            let choices =
                value.get("choices").and_then(Value::as_array).ok_or_else(Failure::invalid_response)?;
            choices.iter().any(|choice| {
                choice.get("finish_reason").and_then(Value::as_str) == Some("stop")
                    && nonempty(choice.pointer("/message/content"))
            })
        }
        AiProtocol::Anthropic => {
            if string(value, "type")? != "message" {
                return Err(Failure::invalid_response());
            }
            let parts =
                value.get("content").and_then(Value::as_array).ok_or_else(Failure::invalid_response)?;
            value
                .get("stop_reason")
                .and_then(Value::as_str)
                .is_some_and(|reason| matches!(reason, "end_turn" | "stop_sequence"))
                && text_parts(parts, Some("text"))
        }
        AiProtocol::GoogleGemini => {
            let candidates =
                value.get("candidates").and_then(Value::as_array).ok_or_else(Failure::invalid_response)?;
            candidates.iter().any(|candidate| {
                candidate.get("finishReason").and_then(Value::as_str) == Some("STOP")
                    && candidate
                        .pointer("/content/parts")
                        .and_then(Value::as_array)
                        .is_some_and(|parts| text_parts(parts, None))
            })
        }
        AiProtocol::Ollama => {
            let done = value.get("done").and_then(Value::as_bool).ok_or_else(Failure::invalid_response)?;
            if !value.get("message").is_some_and(Value::is_object) {
                return Err(Failure::invalid_response());
            }
            done && value.get("done_reason").and_then(Value::as_str) != Some("length")
                && nonempty(value.pointer("/message/content"))
        }
    };
    if confirmed { Ok(()) } else { Err(Failure::new("ai_check_inconclusive", StatusCode::BAD_GATEWAY)) }
}

// Only assistant-visible text. Reasoning blocks and upstream metadata never leave this adapter.
pub(super) fn output_text(value: &Value, protocol: AiProtocol) -> Result<String, Failure> {
    probe_succeeded(value, protocol).map_err(|failure| {
        if failure.code == "ai_check_inconclusive" {
            Failure::new("ai_chat_incomplete", StatusCode::BAD_GATEWAY)
        } else {
            failure
        }
    })?;
    let parts_text = |parts: &Value, kind: Option<&str>| -> String {
        parts
            .as_array()
            .into_iter()
            .flatten()
            .filter(|p| kind.is_none_or(|k| p["type"] == k) && p["thought"] != true)
            .filter_map(|p| p["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n")
    };
    let result = match protocol {
        AiProtocol::OpenaiResponses => value["output"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|item| item["type"] == "message")
            .map(|item| parts_text(&item["content"], Some("output_text")))
            .collect::<Vec<_>>()
            .join("\n"),
        AiProtocol::OpenaiChat => {
            value["choices"][0]["message"]["content"].as_str().unwrap_or_default().to_owned()
        }
        AiProtocol::Anthropic => parts_text(&value["content"], Some("text")),
        AiProtocol::GoogleGemini => parts_text(&value["candidates"][0]["content"]["parts"], None),
        AiProtocol::Ollama => value["message"]["content"].as_str().unwrap_or_default().to_owned(),
    };
    if result.trim().is_empty() { Err(Failure::invalid_response()) } else { Ok(result) }
}

pub(super) async fn conversation(
    client: &ProviderClient,
    provider: &StoredProvider,
    model: &AiModel,
    system: &str,
    turns: &[super::chat::AiChatMessage],
) -> Result<String, Failure> {
    let (url, body) = generation_request(provider, &client.base, model, turns, Some(system), 8192)?;
    let response = client.json_limited(Method::POST, url, Some(&body), 4 * 1024 * 1024).await?;
    output_text(&response, provider.protocol)
}

pub(super) async fn probe(
    client: &ProviderClient,
    provider: &StoredProvider,
    model: &AiModel,
) -> Result<(), Failure> {
    let (url, body) = probe_request(provider, &client.base, model)?;
    let value = client.json(Method::POST, url, Some(&body)).await?;
    probe_succeeded(&value, provider.protocol)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gemini_ids_cannot_escape_the_fixed_endpoint() {
        assert_eq!(gemini_id("models/a-model.1").unwrap(), "a-model.1");
        for id in ["models/models/a", "../foo", "..", "x?key=secret", "x#frag", "%2f", "a/b", "a\\b", "a\nb"]
        {
            assert!(gemini_id(id).is_err(), "rejected {id}");
        }
        let base = Url::parse("https://example.com/v1beta").unwrap();
        assert_eq!(
            endpoint(&base, None, &["models", "example:generateContent"]).unwrap().as_str(),
            "https://example.com/v1beta/models/example:generateContent"
        );
    }

    #[test]
    fn canonical_response_with_null_error_is_success() {
        assert!(
            probe_succeeded(
                &json!({
                    "object":"response", "status":"completed", "error":null,
                    "output":[{"type":"message","content":[{"type":"output_text","text":"OK"}]}]
                }),
                AiProtocol::OpenaiResponses
            )
            .is_ok()
        );
    }

    #[test]
    fn token_limit_or_empty_output_is_inconclusive_not_success() {
        let values = [
            (AiProtocol::OpenaiResponses, json!({"object":"response","status":"incomplete","output":[]})),
            (
                AiProtocol::OpenaiChat,
                json!({"choices":[{"finish_reason":"length","message":{"content":"partial"}}]}),
            ),
            (
                AiProtocol::Anthropic,
                json!({"type":"message","stop_reason":"max_tokens","content":[{"type":"text","text":"partial"}]}),
            ),
            (
                AiProtocol::GoogleGemini,
                json!({"candidates":[{"finishReason":"MAX_TOKENS","content":{"parts":[{"text":"partial"}]}}]}),
            ),
            (AiProtocol::Ollama, json!({"done":true,"done_reason":"length","message":{"content":"partial"}})),
        ];
        for (protocol, value) in values {
            assert_eq!(probe_succeeded(&value, protocol).unwrap_err().code, "ai_check_inconclusive");
        }
        assert_eq!(
            probe_succeeded(&json!({"error":"secret"}), AiProtocol::OpenaiChat).unwrap_err().code,
            "ai_response_invalid"
        );
    }
}
