//! Manual, revision-bound operations. They never write configuration or return upstream bodies.

pub mod chat;
mod network;
mod protocol;
pub mod service_check;
mod stream;
pub mod translate;
pub mod writing;

use std::time::{Duration, Instant};

use axum::{
    Json,
    extract::{Path, State, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use tokio::sync::Semaphore;

use super::{AiModel, StoredProvider, conflict, load, no_store};
use crate::{auth::OwnerAuth, error::Problem, state::AppState};

const OPERATION_TIMEOUT: Duration = Duration::from_secs(15);
static OPERATIONS: Semaphore = Semaphore::const_new(2);

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiProviderModelsRequest {
    pub expected_revision: u32,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiProviderCheckRequest {
    pub expected_revision: u32,
    /// Internal ID of an enabled model in the saved provider. Omit for a catalog-only check.
    pub model_id: Option<String>,
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiDiscoveredModel {
    /// Upstream model ID; this is not the internal saved model ID.
    pub id: String,
    pub name: String,
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiProviderModelsResponse {
    pub provider_id: String,
    pub revision: u32,
    pub models: Vec<AiDiscoveredModel>,
    /// True when the three-page or 256-model limit prevents a complete catalog.
    pub truncated: bool,
    pub latency_ms: u32,
    /// The destination is local to the website server, not necessarily the browser's device.
    pub server_local: bool,
}

#[derive(Debug, Clone, Copy, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AiCheckMode {
    Catalog,
    Model,
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AiCheckStatus {
    Ok,
    Error,
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiProviderCheckResponse {
    pub provider_id: String,
    pub revision: u32,
    pub mode: AiCheckMode,
    pub model_id: Option<String>,
    pub model: Option<String>,
    pub status: AiCheckStatus,
    pub code: Option<String>,
    pub latency_ms: u32,
    pub server_local: bool,
}

// Constant-only errors: no URL, key, response body, DNS answer or reqwest error is serialized/logged.
#[derive(Debug, Clone, Copy)]
struct Failure {
    code: &'static str,
    status: StatusCode,
}

impl Failure {
    const fn new(code: &'static str, status: StatusCode) -> Self {
        Self { code, status }
    }

    const fn invalid_response() -> Self {
        Self::new("ai_response_invalid", StatusCode::BAD_GATEWAY)
    }

    const fn blocked() -> Self {
        Self::new("ai_target_blocked", StatusCode::BAD_REQUEST)
    }

    fn response(self) -> Response {
        no_store(Problem::new(self.code, "Provider operation could not be completed").respond(self.status))
    }
}

fn parse_body<T: serde::de::DeserializeOwned>(
    body: Result<Json<serde_json::Value>, JsonRejection>,
) -> Result<T, Failure> {
    body.ok()
        .and_then(|Json(value)| serde_json::from_value(value).ok())
        .ok_or(Failure::new("ai_operation_body_invalid", StatusCode::BAD_REQUEST))
}

async fn saved_provider(state: &AppState, id: &str, revision: u32) -> Result<StoredProvider, Response> {
    let (_, config) = load(&state.pool).await.map_err(IntoResponse::into_response)?;
    if config.revision != revision {
        return Err(conflict());
    }
    let provider = config
        .providers
        .into_iter()
        .find(|provider| provider.id == id)
        .ok_or_else(|| Failure::new("ai_provider_not_found", StatusCode::NOT_FOUND).response())?;
    if !provider.enabled {
        return Err(Failure::new("ai_provider_disabled", StatusCode::BAD_REQUEST).response());
    }
    Ok(provider)
}

async fn unchanged(state: &AppState, revision: u32) -> Result<(), Response> {
    let (_, current) = load(&state.pool).await.map_err(IntoResponse::into_response)?;
    if current.revision != revision {
        return Err(conflict());
    }
    Ok(())
}

fn elapsed(start: Instant) -> u32 {
    u32::try_from(start.elapsed().as_millis()).unwrap_or(u32::MAX)
}

fn selected_model(provider: &StoredProvider, id: Option<&str>) -> Result<Option<AiModel>, Failure> {
    id.map(|id| {
        provider
            .models
            .iter()
            .find(|model| model.id == id && model.enabled)
            .cloned()
            .ok_or(Failure::new("ai_model_not_found", StatusCode::BAD_REQUEST))
    })
    .transpose()
}

#[utoipa::path(post, path = "/api/admin/ai/providers/{id}/models", tag = "admin", security(("bearer" = [])),
    params(("id" = String, Path, description = "Saved provider ID")),
    request_body = AiProviderModelsRequest,
    responses((status = 200, body = AiProviderModelsResponse), (status = 400, description = "Invalid operation"),
        (status = 401, description = "Authentication required"), (status = 403, description = "Owner only"),
        (status = 404, description = "Unknown provider"), (status = 409, description = "Configuration changed"),
        (status = 429, description = "Operation busy"), (status = 502, description = "Upstream failure"),
        (status = 503, description = "Credential encryption unavailable"), (status = 504, description = "Timeout")))]
pub async fn models(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
    body: Result<Json<serde_json::Value>, JsonRejection>,
) -> Response {
    let request: AiProviderModelsRequest = match parse_body(body) {
        Ok(request) => request,
        Err(error) => return error.response(),
    };
    let provider = match saved_provider(&state, &id, request.expected_revision).await {
        Ok(provider) => provider,
        Err(response) => return response,
    };
    let Ok(_permit) = OPERATIONS.try_acquire() else {
        return Failure::new("ai_operation_busy", StatusCode::TOO_MANY_REQUESTS).response();
    };
    let start = Instant::now();
    let result = tokio::time::timeout(OPERATION_TIMEOUT, async {
        let client = network::ProviderClient::new(&provider).await?;
        let (models, truncated) = protocol::catalog(&client, &provider).await?;
        Ok::<_, Failure>((models, truncated, client.server_local))
    })
    .await
    .unwrap_or_else(|_| Err(Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT)));
    if let Err(response) = unchanged(&state, request.expected_revision).await {
        return response;
    }
    match result {
        Ok((models, truncated, server_local)) => no_store(
            Json(AiProviderModelsResponse {
                provider_id: id,
                revision: request.expected_revision,
                models,
                truncated,
                latency_ms: elapsed(start),
                server_local,
            })
            .into_response(),
        ),
        Err(error) => error.response(),
    }
}

#[utoipa::path(post, path = "/api/admin/ai/providers/{id}/check", tag = "admin", security(("bearer" = [])),
    params(("id" = String, Path, description = "Saved provider ID")), request_body = AiProviderCheckRequest,
    responses((status = 200, body = AiProviderCheckResponse), (status = 400, description = "Invalid operation"),
        (status = 401, description = "Authentication required"), (status = 403, description = "Owner only"),
        (status = 404, description = "Unknown provider"), (status = 409, description = "Configuration changed"),
        (status = 429, description = "Operation busy"), (status = 503, description = "Encryption unavailable")))]
pub async fn check(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
    body: Result<Json<serde_json::Value>, JsonRejection>,
) -> Response {
    let request: AiProviderCheckRequest = match parse_body(body) {
        Ok(request) => request,
        Err(error) => return error.response(),
    };
    let provider = match saved_provider(&state, &id, request.expected_revision).await {
        Ok(provider) => provider,
        Err(response) => return response,
    };
    let model = match selected_model(&provider, request.model_id.as_deref()) {
        Ok(model) => model,
        Err(error) => return error.response(),
    };
    let Ok(_permit) = OPERATIONS.try_acquire() else {
        return Failure::new("ai_operation_busy", StatusCode::TOO_MANY_REQUESTS).response();
    };
    let start = Instant::now();
    // Preflight failures have ordinary API statuses. Network failures are a structured check result.
    let client = match tokio::time::timeout(OPERATION_TIMEOUT, network::ProviderClient::new(&provider)).await
    {
        Ok(Ok(client)) => client,
        Ok(Err(error))
            if error.status == StatusCode::BAD_REQUEST || error.status == StatusCode::SERVICE_UNAVAILABLE =>
        {
            return error.response();
        }
        result => {
            let error = match result {
                Ok(Err(error)) => error,
                _ => Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT),
            };
            if let Err(response) = unchanged(&state, request.expected_revision).await {
                return response;
            }
            return check_response(
                &provider,
                request.expected_revision,
                model.as_ref(),
                start,
                network::is_explicit_local(&provider),
                Err(error),
            );
        }
    };
    let remaining = OPERATION_TIMEOUT.saturating_sub(start.elapsed());
    let result = tokio::time::timeout(remaining, async {
        if let Some(model) = &model {
            protocol::probe(&client, &provider, model).await
        } else {
            protocol::catalog(&client, &provider).await.map(|_| ())
        }
    })
    .await
    .unwrap_or_else(|_| Err(Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT)));
    if let Err(response) = unchanged(&state, request.expected_revision).await {
        return response;
    }
    check_response(&provider, request.expected_revision, model.as_ref(), start, client.server_local, result)
}

fn check_response(
    provider: &StoredProvider,
    revision: u32,
    model: Option<&AiModel>,
    start: Instant,
    server_local: bool,
    result: Result<(), Failure>,
) -> Response {
    no_store(
        Json(AiProviderCheckResponse {
            provider_id: provider.id.clone(),
            revision,
            mode: if model.is_some() { AiCheckMode::Model } else { AiCheckMode::Catalog },
            model_id: model.map(|model| model.id.clone()),
            model: model.map(|model| model.model_id.clone()),
            status: if result.is_ok() { AiCheckStatus::Ok } else { AiCheckStatus::Error },
            code: result.err().map(|error| error.code.to_owned()),
            latency_ms: elapsed(start),
            server_local,
        })
        .into_response(),
    )
}
