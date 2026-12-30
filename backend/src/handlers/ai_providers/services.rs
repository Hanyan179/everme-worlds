//! Model-purpose bindings share provider identities and never duplicate credentials.
use super::{AiModelCapability, StoredConfig, load, no_store};
use crate::{
    auth::OwnerAuth,
    error::{AppError, Problem},
    state::AppState,
};
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};

const KEY: &str = "ai_services";
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AiServicePurpose {
    Basic,
    TitleSummary,
    DocumentTranslation,
    ImageGeneration,
}
const PURPOSES: [AiServicePurpose; 4] = [
    AiServicePurpose::Basic,
    AiServicePurpose::TitleSummary,
    AiServicePurpose::DocumentTranslation,
    AiServicePurpose::ImageGeneration,
];

impl AiServicePurpose {
    const fn capability(self) -> AiModelCapability {
        match self {
            Self::Basic | Self::TitleSummary | Self::DocumentTranslation => AiModelCapability::Text,
            Self::ImageGeneration => AiModelCapability::ImageGeneration,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiServiceBinding {
    pub purpose: AiServicePurpose,
    pub enabled: bool,
    pub provider_id: Option<String>,
    pub model_id: Option<String>,
}
#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiServiceView {
    pub binding: AiServiceBinding,
    /// Current configuration availability, not proof of a successful model call.
    pub available: bool,
}
#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiServicesConfig {
    pub revision: u32,
    pub provider_revision: u32,
    pub services: Vec<AiServiceView>,
}
#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiServicesUpdate {
    pub expected_revision: u32,
    pub expected_provider_revision: u32,
    #[serde(deserialize_with = "current_bindings")]
    #[specta(type = Vec<AiServiceBinding>)]
    pub bindings: Vec<AiServiceBinding>,
}
#[derive(Default, Serialize, Deserialize)]
struct StoredServices {
    revision: u32,
    #[serde(deserialize_with = "current_bindings")]
    bindings: Vec<AiServiceBinding>,
}

// Old installations and already-open editors may still send the retired vision binding.
fn current_bindings<'de, D: serde::Deserializer<'de>>(input: D) -> Result<Vec<AiServiceBinding>, D::Error> {
    Vec::<serde_json::Value>::deserialize(input)?
        .into_iter()
        .filter(|item| item.get("purpose").and_then(serde_json::Value::as_str) != Some("vision"))
        .map(|item| serde_json::from_value(item).map_err(serde::de::Error::custom))
        .collect()
}

const fn empty(purpose: AiServicePurpose) -> AiServiceBinding {
    AiServiceBinding { purpose, enabled: false, provider_id: None, model_id: None }
}
fn available(binding: &AiServiceBinding, providers: &StoredConfig) -> bool {
    providers.providers.iter().any(|p| {
        Some(&p.id) == binding.provider_id.as_ref()
            && p.enabled
            && (binding.purpose != AiServicePurpose::ImageGeneration
                || matches!(
                    p.protocol,
                    super::AiProtocol::OpenaiChat
                        | super::AiProtocol::OpenaiResponses
                        | super::AiProtocol::GoogleGemini
                ))
            && p.models.iter().any(|m| {
                Some(&m.id) == binding.model_id.as_ref()
                    && m.enabled
                    && m.capabilities
                        .as_deref()
                        .unwrap_or(&[AiModelCapability::Text])
                        .contains(&binding.purpose.capability())
                    && (binding.purpose != AiServicePurpose::Basic
                        || !m
                            .capabilities
                            .as_deref()
                            .is_some_and(|caps| caps.contains(&AiModelCapability::ImageGeneration)))
            })
    })
}
fn view(stored: &StoredServices, providers: &StoredConfig) -> AiServicesConfig {
    let services = PURPOSES
        .into_iter()
        .map(|purpose| {
            let binding = if purpose == AiServicePurpose::Basic {
                // Keep the existing default-provider/default-model contract authoritative.
                providers
                    .providers
                    .iter()
                    .find(|p| Some(&p.id) == providers.default_provider_id.as_ref())
                    .map_or_else(
                        || {
                            stored
                                .bindings
                                .iter()
                                .find(|b| b.purpose == purpose && !b.enabled)
                                .cloned()
                                .unwrap_or_else(|| empty(purpose))
                        },
                        |p| AiServiceBinding {
                            purpose,
                            enabled: true,
                            provider_id: Some(p.id.clone()),
                            model_id: p.default_model_id.clone(),
                        },
                    )
            } else {
                stored
                    .bindings
                    .iter()
                    .find(|b| b.purpose == purpose)
                    .cloned()
                    .unwrap_or_else(|| empty(purpose))
            };
            AiServiceView { available: available(&binding, providers), binding }
        })
        .collect();
    AiServicesConfig { revision: stored.revision, provider_revision: providers.revision, services }
}
async fn load_services(state: &AppState) -> Result<(Option<String>, StoredServices), AppError> {
    let raw = sqlx::query_scalar::<_, String>("SELECT value FROM site_settings WHERE key = ?")
        .bind(KEY)
        .fetch_optional(&state.pool)
        .await?;
    let stored = raw
        .as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map_err(|_| anyhow::anyhow!("Invalid AI service configuration in storage"))?
        .unwrap_or_default();
    Ok((raw, stored))
}
#[derive(Clone, Debug, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WritingModelChoice {
    pub provider_id: String,
    pub model_id: String,
}

pub(super) async fn generation_target(
    state: &AppState,
    purpose: AiServicePurpose,
) -> Result<Option<(super::StoredProvider, super::AiModel)>, AppError> {
    resolve_target(state, purpose, None).await
}

pub(super) async fn resolve_target(
    state: &AppState,
    purpose: AiServicePurpose,
    choice: Option<&WritingModelChoice>,
) -> Result<Option<(super::StoredProvider, super::AiModel)>, AppError> {
    target_at_revision(state, purpose, choice, None).await
}

// Checks and normal generation share the same selection rules. Checking a
// stale tab must never call a newly configured provider or a different model.
pub(super) async fn target_at_revision(
    state: &AppState,
    purpose: AiServicePurpose,
    choice: Option<&WritingModelChoice>,
    expected: Option<(u32, u32)>,
) -> Result<Option<(super::StoredProvider, super::AiModel)>, AppError> {
    let (_, providers) = load(&state.pool).await?;
    let selected = if let Some(choice) = choice {
        let binding = AiServiceBinding {
            purpose,
            enabled: true,
            provider_id: Some(choice.provider_id.clone()),
            model_id: Some(choice.model_id.clone()),
        };
        if purpose != AiServicePurpose::Basic || !available(&binding, &providers) {
            return Ok(None);
        }
        binding
    } else {
        let (_, services) = load_services(state).await?;
        if expected.is_some_and(|versions| versions != (services.revision, providers.revision)) {
            return Ok(None);
        }
        let Some(entry) = view(&services, &providers)
            .services
            .into_iter()
            .find(|e| e.binding.purpose == purpose && e.binding.enabled && e.available)
        else {
            return Ok(None);
        };
        entry.binding
    };
    let target =
        providers.providers.into_iter().find(|p| Some(&p.id) == selected.provider_id.as_ref()).and_then(
            |p| {
                let model = p.models.iter().find(|m| Some(&m.id) == selected.model_id.as_ref())?.clone();
                Some((p, model))
            },
        );
    Ok(target)
}

fn failure(code: &'static str, status: StatusCode) -> Response {
    no_store(Problem::new(code, "Service configuration could not be saved").respond(status))
}

#[utoipa::path(get, path = "/api/admin/ai/services", tag = "admin", security(("bearer" = [])), responses((status = 200, body = AiServicesConfig)))]
pub async fn get_services(State(state): State<AppState>, _auth: OwnerAuth) -> Result<Response, AppError> {
    let (_, providers) = load(&state.pool).await?;
    let (_, services) = load_services(&state).await?;
    Ok(no_store(Json(view(&services, &providers)).into_response()))
}

#[utoipa::path(put, path = "/api/admin/ai/services", tag = "admin", security(("bearer" = [])), request_body = AiServicesUpdate, responses((status = 200, body = AiServicesConfig), (status = 409, description = "Configuration changed")))]
pub async fn update_services(
    State(state): State<AppState>,
    _auth: OwnerAuth,
    body: Result<Json<serde_json::Value>, JsonRejection>,
) -> Result<Response, AppError> {
    let Some(mut body) = body.ok().and_then(|Json(v)| serde_json::from_value::<AiServicesUpdate>(v).ok())
    else {
        return Ok(failure("ai_services_invalid", StatusCode::BAD_REQUEST));
    };
    let (service_raw, services) = load_services(&state).await?;
    // A client with the previous three-purpose contract must preserve the new binding.
    if !body.bindings.iter().any(|b| b.purpose == AiServicePurpose::DocumentTranslation) {
        body.bindings.push(
            services
                .bindings
                .iter()
                .find(|b| b.purpose == AiServicePurpose::DocumentTranslation)
                .cloned()
                .unwrap_or_else(|| empty(AiServicePurpose::DocumentTranslation)),
        );
    }
    if body.bindings.len() != PURPOSES.len()
        || PURPOSES.iter().any(|p| body.bindings.iter().filter(|b| b.purpose == *p).count() != 1)
    {
        return Ok(failure("ai_services_invalid", StatusCode::BAD_REQUEST));
    }
    let (provider_raw, mut providers) = load(&state.pool).await?;
    if body.expected_revision != services.revision || body.expected_provider_revision != providers.revision {
        return Ok(failure("ai_services_conflict", StatusCode::CONFLICT));
    }
    let previous = view(&services, &providers);
    for b in &body.bindings {
        if b.provider_id.is_some() != b.model_id.is_some() || (b.enabled && !available(b, &providers)) {
            return Ok(failure("ai_service_model_unavailable", StatusCode::BAD_REQUEST));
        }
        // Disabled bindings can retain a missing model, but cannot invent arbitrary identifiers.
        if !b.enabled
            && b.provider_id.is_some()
            && !available(b, &providers)
            && !previous.services.iter().any(|old| {
                old.binding.purpose == b.purpose
                    && old.binding.provider_id == b.provider_id
                    && old.binding.model_id == b.model_id
            })
        {
            return Ok(failure("ai_service_model_unavailable", StatusCode::BAD_REQUEST));
        }
    }
    let Some(revision) = services.revision.checked_add(1) else {
        return Ok(failure("ai_services_conflict", StatusCode::CONFLICT));
    };
    let Some(provider_revision) = providers.revision.checked_add(1) else {
        return Ok(failure("ai_services_conflict", StatusCode::CONFLICT));
    };
    if let Some(basic) = body.bindings.iter().find(|b| b.purpose == AiServicePurpose::Basic) {
        providers.default_provider_id = if basic.enabled { basic.provider_id.clone() } else { None };
        if basic.enabled
            && let Some(p) =
                providers.providers.iter_mut().find(|p| Some(&p.id) == basic.provider_id.as_ref())
        {
            p.default_model_id.clone_from(&basic.model_id);
        }
    }
    providers.revision = provider_revision;
    let next = StoredServices {
        revision,
        // The enabled basic binding still lives only on the default provider.
        // Remember a disabled selection without turning the default back on.
        bindings: body
            .bindings
            .into_iter()
            .filter(|b| b.purpose != AiServicePurpose::Basic || (!b.enabled && b.provider_id.is_some()))
            .collect(),
    };
    let provider_value = serde_json::to_string(&providers).map_err(anyhow::Error::from)?;
    let service_value = serde_json::to_string(&next).map_err(anyhow::Error::from)?;
    // The provider CAS obtains the write lock first. Both rows commit or roll back together.
    let mut tx = state.pool.begin().await?;
    for (key, raw, value) in [(super::KEY, provider_raw, provider_value), (KEY, service_raw, service_value)] {
        let changed = if let Some(raw) = raw {
            sqlx::query("UPDATE site_settings SET value = ?, updated_at = datetime('now') WHERE key = ? AND value = ?").bind(value).bind(key).bind(raw).execute(&mut *tx).await?.rows_affected()
        } else {
            sqlx::query("INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING")
                .bind(key)
                .bind(value)
                .execute(&mut *tx)
                .await?
                .rows_affected()
        };
        if changed != 1 {
            tx.rollback().await?;
            return Ok(failure("ai_services_conflict", StatusCode::CONFLICT));
        }
    }
    tx.commit().await?;
    Ok(no_store(Json(view(&next, &providers)).into_response()))
}
