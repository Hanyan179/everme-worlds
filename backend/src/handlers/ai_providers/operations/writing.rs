//! The writing SDK can call the saved writing and image models. URLs and credentials stay in Rust.
use super::{Failure, OPERATIONS, network::ProviderClient, parse_body, protocol::endpoint};
use crate::{
    auth::OwnerAuth,
    handlers::{
        ai_providers::{
            AiModel, AiProtocol, StoredProvider, no_store,
            services::{AiServicePurpose, WritingModelChoice, generation_target, resolve_target},
        },
        manuscript_images,
    },
    state::AppState,
};
use axum::{
    Json,
    extract::{Query, State, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use base64::Engine;
use reqwest::Method;
use serde_json::{Value, json};
use std::time::Duration;

const IMAGE_TIMEOUT: Duration = Duration::from_mins(3);
const STEP_TIMEOUT: Duration = Duration::from_secs(100);

#[derive(serde::Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiWritingTarget {
    pub model_selection: WritingModelChoice,
    pub protocol: AiProtocol,
    pub model: String,
    pub images: bool,
}
#[derive(serde::Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiWritingStep {
    #[serde(default)]
    #[specta(optional)]
    pub model_selection: Option<WritingModelChoice>,
    pub model: String,
    pub protocol: AiProtocol,
    #[specta(type = specta_typescript::Unknown)]
    pub body: Value,
}
#[derive(serde::Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiIllustrationRequest {
    pub prompt: String,
}
#[derive(serde::Deserialize, utoipa::IntoParams)]
pub struct WritingTargetQuery {
    provider_id: Option<String>,
    model_id: Option<String>,
}
#[utoipa::path(get,path="/api/admin/ai/writing",tag="admin",params(WritingTargetQuery),security(("bearer"=[])),responses((status=200,body=AiWritingTarget),(status=409,description="Writing model unavailable")))]
pub async fn capabilities(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(q): Query<WritingTargetQuery>,
) -> Response {
    let selection = match (q.provider_id, q.model_id) {
        (Some(provider_id), Some(model_id)) => Some(WritingModelChoice { provider_id, model_id }),
        (None, None) => None,
        _ => return Failure::new("ai_writing_invalid", StatusCode::BAD_REQUEST).response(),
    };
    let (p, m) = match resolve_target(&state, AiServicePurpose::Basic, selection.as_ref()).await {
        Ok(Some(v)) => v,
        Ok(None) => {
            return Failure::new(
                if selection.is_some() { "ai_writing_model_unavailable" } else { "ai_chat_unconfigured" },
                StatusCode::CONFLICT,
            )
            .response();
        }
        Err(e) => return e.into_response(),
    };
    let images = match generation_target(&state, AiServicePurpose::ImageGeneration).await {
        Ok(target) => target.is_some_and(|(p, _)| {
            matches!(
                p.protocol,
                AiProtocol::OpenaiChat | AiProtocol::OpenaiResponses | AiProtocol::GoogleGemini
            )
        }),
        Err(e) => return e.into_response(),
    };
    no_store(
        Json(AiWritingTarget {
            model_selection: WritingModelChoice { provider_id: p.id, model_id: m.id },
            protocol: p.protocol,
            model: m.model_id,
            images,
        })
        .into_response(),
    )
}

const TOOLS: [&str; 5] =
    ["read_components", "render_interaction", "render_view", "generate_image", "finish_layout"];
fn valid_tool(def: &Value, p: AiProtocol) -> bool {
    let name = if matches!(p, AiProtocol::OpenaiChat | AiProtocol::Ollama) {
        if def["type"] != "function" {
            return false;
        }
        &def["function"]["name"]
    } else {
        &def["name"]
    };
    TOOLS.iter().any(|n| name == n)
}
fn permitted(body: &Value, p: AiProtocol) -> bool {
    let Some(tools) = body["tools"].as_array() else { return false };
    if tools.is_empty() || tools.len() > TOOLS.len() {
        return false;
    }
    match p {
        AiProtocol::GoogleGemini => tools.iter().all(|t| {
            t.as_object().is_some_and(|o| o.len() == 1)
                && t["functionDeclarations"].as_array().is_some_and(|defs| {
                    !defs.is_empty() && defs.len() <= TOOLS.len() && defs.iter().all(|d| valid_tool(d, p))
                })
        }),
        AiProtocol::OpenaiResponses => tools.iter().all(|t| t["type"] == "function" && valid_tool(t, p)),
        AiProtocol::Anthropic => tools.iter().all(|t| t.get("type").is_none() && valid_tool(t, p)),
        _ => tools.iter().all(|t| valid_tool(t, p)),
    }
}

// The planner only accepts text and tool call data. Hosted file/URL inputs are outside the manuscript service.
fn external_input(v: &Value) -> bool {
    match v {
        Value::Array(items) => items.iter().any(external_input),
        Value::Object(fields) => fields.iter().any(|(k, v)| {
            matches!(
                k.as_str(),
                "file_id"
                    | "file_url"
                    | "image_url"
                    | "fileData"
                    | "inlineData"
                    | "container_id"
                    | "previous_response_id"
            ) || external_input(v)
        }),
        _ => false,
    }
}
fn echoes_credential(v: &Value, client: &ProviderClient) -> bool {
    match v {
        Value::String(s) => client.contains_secret(s),
        Value::Array(items) => items.iter().any(|v| echoes_credential(v, client)),
        Value::Object(fields) => {
            fields.iter().any(|(k, v)| client.contains_secret(k) || echoes_credential(v, client))
        }
        _ => false,
    }
}

#[utoipa::path(post,path="/api/admin/ai/writing/step",tag="admin",security(("bearer"=[])),request_body=AiWritingStep,responses((status=200,body=Value),(status=400,description="Invalid manuscript tool request")))]
pub async fn step(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    body: Result<Json<Value>, JsonRejection>,
) -> Response {
    let input: AiWritingStep = match parse_body(body) {
        Ok(v) => v,
        Err(e) => return e.response(),
    };
    let (provider, model) =
        match resolve_target(&state, AiServicePurpose::Basic, input.model_selection.as_ref()).await {
            Ok(Some(x)) => x,
            Ok(None) => {
                return Failure::new(
                    if input.model_selection.is_some() {
                        "ai_writing_model_unavailable"
                    } else {
                        "ai_chat_unconfigured"
                    },
                    StatusCode::CONFLICT,
                )
                .response();
            }
            Err(e) => return e.into_response(),
        };
    let p = provider.protocol;
    let raw = &input.body;
    if input.model != model.model_id
        || input.protocol != p
        || !permitted(raw, p)
        || external_input(raw)
        || raw.to_string().len() > 700_000
    {
        return Failure::new("ai_writing_invalid", StatusCode::BAD_REQUEST).response();
    }
    let Ok(_permit) = OPERATIONS.try_acquire() else {
        return Failure::new("ai_operation_busy", StatusCode::TOO_MANY_REQUESTS).response();
    };
    let run = async {
        let client = ProviderClient::with_timeout(&provider, STEP_TIMEOUT).await?;
        let mut body = json!({});
        // Ollama's saved native base may already end in /api. Its SDK-compatible endpoint lives at /v1.
        let mut chat_base = client.base.clone();
        if p == AiProtocol::Ollama
            && let Some(root) = client.base.path().trim_end_matches('/').strip_suffix("/api")
        {
            chat_base.set_path(root);
        }
        let (url, fields): (_, &[&str]) = match p {
            AiProtocol::OpenaiChat | AiProtocol::Ollama => (
                endpoint(&chat_base, (p == AiProtocol::Ollama).then_some("v1"), &["chat", "completions"])?,
                &["messages", "tools", "tool_choice"],
            ),
            AiProtocol::OpenaiResponses => (
                endpoint(&client.base, None, &["responses"])?,
                &["input", "instructions", "tools", "tool_choice"],
            ),
            AiProtocol::Anthropic => (
                endpoint(&client.base, Some("v1"), &["messages"])?,
                &["system", "messages", "tools", "tool_choice"],
            ),
            AiProtocol::GoogleGemini => (
                endpoint(
                    &client.base,
                    Some("v1beta"),
                    &["models", &format!("{}:generateContent", model.model_id)],
                )?,
                &["contents", "systemInstruction", "tools", "toolConfig"],
            ),
        };
        for name in fields {
            if let Some(v) = raw.get(name) {
                body[*name] = v.clone();
            }
        }
        match p {
            AiProtocol::GoogleGemini => body["generationConfig"] = json!({"maxOutputTokens":8192}),
            AiProtocol::OpenaiResponses => {
                body["model"] = json!(model.model_id);
                body["store"] = json!(false);
                body["max_output_tokens"] = json!(8192);
            }
            _ => {
                body["model"] = json!(model.model_id);
                let key = if p == AiProtocol::OpenaiChat && provider.preset_id == "openai" {
                    "max_completion_tokens"
                } else {
                    "max_tokens"
                };
                body[key] = json!(8192);
            }
        }
        // DeepSeek defaults to thinking mode, which rejects required or named tool choices.
        // Only the layout planner requires those choices. The writing stream retains its normal model settings.
        if provider.preset_id == "deepseek" || client.base.host_str() == Some("api.deepseek.com") {
            match p {
                AiProtocol::OpenaiChat | AiProtocol::Anthropic => {
                    body["thinking"] = json!({"type":"disabled"});
                }
                AiProtocol::OpenaiResponses => body["reasoning"] = json!({"effort":"none"}),
                _ => {}
            }
        }
        let v = client.json_limited(Method::POST, url, Some(&body), 2 * 1024 * 1024).await?;
        if !v.get("error").is_none_or(Value::is_null) || echoes_credential(&v, &client) {
            return Err(Failure::invalid_response());
        }
        Ok(no_store(Json(v).into_response()))
    };
    match tokio::time::timeout(STEP_TIMEOUT, run).await {
        Ok(Ok(v)) => v,
        Ok(Err(e)) => e.response(),
        Err(_) => Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT).response(),
    }
}

pub(super) async fn image_bytes(
    client: &ProviderClient,
    provider: &StoredProvider,
    model: &AiModel,
    prompt: &str,
) -> Result<Vec<u8>, Failure> {
    let (url, body) = match provider.protocol {
        AiProtocol::OpenaiChat | AiProtocol::OpenaiResponses => {
            let mut b = json!({"model":model.model_id,"prompt":prompt,"n":1,"size":"1024x1024"});
            if !model.model_id.starts_with("gpt-image") {
                b["response_format"] = json!("b64_json");
            }
            (endpoint(&client.base, None, &["images", "generations"])?, b)
        }
        AiProtocol::GoogleGemini => (
            endpoint(
                &client.base,
                Some("v1beta"),
                &["models", &format!("{}:generateContent", model.model_id)],
            )?,
            json!({"contents":[{"role":"user","parts":[{"text":prompt}]}],"generationConfig":{"responseModalities":["TEXT","IMAGE"]}}),
        ),
        _ => return Err(Failure::new("ai_image_unconfigured", StatusCode::CONFLICT)),
    };
    let response = client.json_limited(Method::POST, url, Some(&body), 12 * 1024 * 1024).await?;
    let data = response
        .pointer("/data/0/b64_json")
        .and_then(Value::as_str)
        .or_else(|| {
            response
                .pointer("/candidates/0/content/parts")
                .and_then(Value::as_array)?
                .iter()
                .find_map(|part| part.pointer("/inlineData/data")?.as_str())
        })
        .ok_or_else(Failure::invalid_response)?;
    let bytes =
        base64::engine::general_purpose::STANDARD.decode(data).map_err(|_| Failure::invalid_response())?;
    Ok(bytes)
}

#[utoipa::path(post,path="/api/admin/ai/writing/image",tag="admin",security(("bearer"=[])),request_body=AiIllustrationRequest,responses((status=201,body=manuscript_images::ManuscriptImageRef),(status=409,description="Compatible image service required")))]
pub async fn image(
    State(state): State<AppState>,
    owner: OwnerAuth,
    body: Result<Json<Value>, JsonRejection>,
) -> Response {
    let input: AiIllustrationRequest = match parse_body(body) {
        Ok(v) => v,
        Err(e) => return e.response(),
    };
    let prompt = input.prompt;
    if prompt.trim().is_empty() || prompt.len() > 6000 {
        return Failure::new("ai_writing_invalid", StatusCode::BAD_REQUEST).response();
    }
    let (provider, model) = match generation_target(&state, AiServicePurpose::ImageGeneration).await {
        Ok(Some(x)) => x,
        Ok(None) => return Failure::new("ai_image_unconfigured", StatusCode::CONFLICT).response(),
        Err(e) => return e.into_response(),
    };
    let Ok(_permit) = OPERATIONS.try_acquire() else {
        return Failure::new("ai_operation_busy", StatusCode::TOO_MANY_REQUESTS).response();
    };
    let run = async {
        let client = ProviderClient::with_timeout(&provider, IMAGE_TIMEOUT).await?;
        let bytes = image_bytes(&client, &provider, &model, &prompt).await?;
        Ok::<_, Failure>(
            manuscript_images::store(&state, owner.0.db_user_id, &bytes)
                .await
                .unwrap_or_else(IntoResponse::into_response),
        )
    };
    match tokio::time::timeout(IMAGE_TIMEOUT, run).await {
        Ok(Ok(v)) => v,
        Ok(Err(e)) => e.response(),
        Err(_) => Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT).response(),
    }
}
