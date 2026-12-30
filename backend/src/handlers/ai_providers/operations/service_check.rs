//! Explicit owner action. Use only built-in examples and the saved service
//! binding. Never persist a generated image, a probe result or a draft.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Instant;

use super::super::{
    AiModel, StoredProvider, no_store,
    services::{AiServicePurpose, target_at_revision},
};
use super::{
    AiCheckStatus, Failure, OPERATIONS,
    chat::{AiChatMessage, AiChatRole, TIMEOUT},
    elapsed,
    network::ProviderClient,
    parse_body, protocol,
    translate::{self, TranslatedDraft, TranslationRequest},
    writing,
};
use crate::{
    auth::OwnerAuth,
    error::{AppError, Problem},
    handlers::manuscript_images,
    state::AppState,
};

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiServiceCheckRequest {
    pub purpose: AiServicePurpose,
    pub expected_revision: u32,
    pub expected_provider_revision: u32,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiServiceCheckResponse {
    pub purpose: AiServicePurpose,
    pub revision: u32,
    pub provider_revision: u32,
    pub status: AiCheckStatus,
    pub code: Option<String>,
    pub latency_ms: u32,
}

async fn exercise(
    provider: &StoredProvider,
    model: &AiModel,
    purpose: AiServicePurpose,
) -> Result<(), Failure> {
    let client = ProviderClient::with_timeout(provider, TIMEOUT).await?;
    let inconclusive = Failure::new("ai_check_inconclusive", StatusCode::BAD_GATEWAY);
    match purpose {
        AiServicePurpose::Basic => protocol::probe(&client, provider, model).await,
        AiServicePurpose::TitleSummary => {
            let turn = AiChatMessage {
                role: AiChatRole::User,
                content: "The reading room opened in spring. On Monday three books were added.".into(),
            };
            let text=protocol::conversation(&client,provider,model,
                "Return only JSON containing a short title, summary and a tags array for the example. Use keys title, summary and tags.",&[turn]).await?;
            let body = text
                .trim()
                .trim_start_matches("```json")
                .trim_start_matches("```")
                .trim_end_matches("```")
                .trim();
            let value = serde_json::from_str::<Value>(body).map_err(|_| inconclusive)?;
            if !["title", "summary"].iter().all(|k| value[k].as_str().is_some_and(|s| !s.trim().is_empty()))
                || !value["tags"].as_array().is_some_and(|tags| tags.iter().all(Value::is_string))
            {
                return Err(inconclusive);
            }
            Ok(())
        }
        AiServicePurpose::DocumentTranslation => {
            let input = TranslationRequest {
                source_language: "zh-CN".into(),
                target_language: "en".into(),
                draft: TranslatedDraft {
                    title: "书房".into(),
                    content: "今天新增了 3 本书。".into(),
                    excerpt: String::new(),
                },
            };
            let out = translate::translate(&client, provider, model, &input, "Chinese", "English").await?;
            if !out.title.bytes().any(|b| b.is_ascii_alphabetic())
                || !out.content.bytes().any(|b| b.is_ascii_alphabetic())
                || !out.content.contains('3')
            {
                return Err(inconclusive);
            }
            Ok(())
        }
        AiServicePurpose::ImageGeneration => {
            let bytes = writing::image_bytes(
                &client,
                provider,
                model,
                "A small blue circle centered on a white square. Flat colors. No text.",
            )
            .await?;
            manuscript_images::validated_mime(&bytes).map_err(|_| Failure::invalid_response())?;
            Ok(())
        }
    }
}

#[utoipa::path(post,path="/api/admin/ai/services/check",tag="admin",security(("bearer"=[])),
    request_body=AiServiceCheckRequest,
    responses((status=200,body=AiServiceCheckResponse),(status=400),(status=401),(status=403),(status=409),(status=429)))]
pub async fn check(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    body: Result<Json<Value>, JsonRejection>,
) -> Result<Response, AppError> {
    let input: AiServiceCheckRequest = match parse_body(body) {
        Ok(request) => request,
        Err(failure) => return Ok(failure.response()),
    };
    let target = || {
        target_at_revision(
            &state,
            input.purpose,
            None,
            Some((input.expected_revision, input.expected_provider_revision)),
        )
    };
    let conflict = || {
        no_store(
            Problem::new("ai_services_conflict", "Service changed or unavailable")
                .respond(StatusCode::CONFLICT),
        )
    };
    let Some((provider, model)) = target().await? else { return Ok(conflict()) };
    let Ok(_permit) = OPERATIONS.try_acquire() else {
        return Ok(Failure::new("ai_operation_busy", StatusCode::TOO_MANY_REQUESTS).response());
    };
    let start = Instant::now();
    let result = tokio::time::timeout(TIMEOUT, exercise(&provider, &model, input.purpose))
        .await
        .unwrap_or_else(|_| Err(Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT)));
    if target().await?.is_none() {
        return Ok(conflict());
    }
    Ok(no_store(
        Json(AiServiceCheckResponse {
            purpose: input.purpose,
            revision: input.expected_revision,
            provider_revision: input.expected_provider_revision,
            status: if result.is_ok() { AiCheckStatus::Ok } else { AiCheckStatus::Error },
            code: result.err().map(|e| e.code.to_owned()),
            latency_ms: elapsed(start),
        })
        .into_response(),
    ))
}
