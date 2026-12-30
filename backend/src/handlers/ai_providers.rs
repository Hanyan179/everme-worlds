//! Owner-only configuration and explicit, bounded provider discovery/check operations.
//! SQLite is the sole source. API secrets use a separate deployment key and are never returned.

use std::{collections::BTreeSet, net::IpAddr};

use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use ring::{
    aead::{AES_256_GCM, Aad, LessSafeKey, Nonce, UnboundKey},
    rand::{SecureRandom, SystemRandom},
};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::{
    auth::OwnerAuth,
    error::{AppError, Problem},
    state::AppState,
};

pub mod operations;
pub mod services;

const KEY: &str = "ai_providers";
const ENCRYPTION_ENV: &str = "AI_CONFIG_ENCRYPTION_KEY";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AiProtocol {
    OpenaiResponses,
    OpenaiChat,
    Anthropic,
    GoogleGemini,
    Ollama,
}

impl AiProtocol {
    const fn wire_name(self) -> &'static str {
        match self {
            Self::OpenaiResponses => "openai_responses",
            Self::OpenaiChat => "openai_chat",
            Self::Anthropic => "anthropic",
            Self::GoogleGemini => "google_gemini",
            Self::Ollama => "ollama",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AiCredentialMode {
    None,
    Env,
    Stored,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AiKeyAction {
    Keep,
    Replace,
    Clear,
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, specta::Type, utoipa::ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum AiModelCapability {
    Text,
    ImageGeneration,
}

#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiModel {
    #[serde(default, deserialize_with = "current_capabilities")]
    #[specta(type = Option<Vec<AiModelCapability>>)]
    pub capabilities: Option<Vec<AiModelCapability>>,
    pub id: String,
    pub model_id: String,
    pub name: String,
    pub enabled: bool,
}

// Preserve legacy multimodal model IDs and bindings without requiring an image-reading flag.
fn current_capabilities<'de, D: serde::Deserializer<'de>>(
    input: D,
) -> Result<Option<Vec<AiModelCapability>>, D::Error> {
    let Some(mut values) = Option::<Vec<String>>::deserialize(input)? else { return Ok(None) };
    if values.iter().any(|value| value == "vision") {
        values.retain(|value| value != "vision");
        if values.is_empty() {
            values.push("text".to_owned());
        }
    }
    values
        .into_iter()
        .map(|value| {
            serde_json::from_value(serde_json::Value::String(value)).map_err(serde::de::Error::custom)
        })
        .collect::<Result<Vec<_>, _>>()
        .map(Some)
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiCredentialView {
    pub mode: AiCredentialMode,
    /// Only the name is stored. This endpoint never reads provider environment variables.
    pub env_var: Option<String>,
    /// A stored encrypted key exists. Does not indicate that an environment reference resolves.
    pub has_api_key: bool,
}

// Secret-bearing request types intentionally do not implement Debug or Serialize.
#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiCredentialUpdate {
    pub mode: AiCredentialMode,
    pub env_var: Option<String>,
    pub action: AiKeyAction,
    pub api_key: Option<String>,
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiProviderView {
    pub id: String,
    pub preset_id: String,
    pub name: String,
    pub protocol: AiProtocol,
    pub base_url: String,
    pub enabled: bool,
    pub credential: AiCredentialView,
    pub models: Vec<AiModel>,
    pub default_model_id: Option<String>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiProviderUpdate {
    pub id: String,
    pub preset_id: String,
    pub name: String,
    pub protocol: AiProtocol,
    pub base_url: String,
    pub enabled: bool,
    pub credential: AiCredentialUpdate,
    pub models: Vec<AiModel>,
    pub default_model_id: Option<String>,
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiProvidersConfig {
    pub revision: u32,
    pub default_provider_id: Option<String>,
    pub providers: Vec<AiProviderView>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiProvidersUpdate {
    pub expected_revision: u32,
    pub default_provider_id: Option<String>,
    pub providers: Vec<AiProviderUpdate>,
}

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct EncryptedSecret {
    version: u8,
    nonce: String,
    ciphertext: String,
}

#[derive(Serialize, Deserialize)]
struct StoredCredential {
    mode: AiCredentialMode,
    env_var: Option<String>,
    encrypted_api_key: Option<EncryptedSecret>,
}

#[derive(Serialize, Deserialize)]
struct StoredProvider {
    id: String,
    preset_id: String,
    name: String,
    protocol: AiProtocol,
    base_url: String,
    enabled: bool,
    credential: StoredCredential,
    models: Vec<AiModel>,
    default_model_id: Option<String>,
}

#[derive(Default, Serialize, Deserialize)]
struct StoredConfig {
    revision: u32,
    default_provider_id: Option<String>,
    providers: Vec<StoredProvider>,
}

impl From<StoredConfig> for AiProvidersConfig {
    fn from(value: StoredConfig) -> Self {
        Self {
            revision: value.revision,
            default_provider_id: value.default_provider_id,
            providers: value
                .providers
                .into_iter()
                .map(|p| AiProviderView {
                    id: p.id,
                    preset_id: p.preset_id,
                    name: p.name,
                    protocol: p.protocol,
                    base_url: p.base_url,
                    enabled: p.enabled,
                    credential: AiCredentialView {
                        mode: p.credential.mode,
                        env_var: p.credential.env_var,
                        has_api_key: p.credential.encrypted_api_key.is_some(),
                    },
                    models: p.models,
                    default_model_id: p.default_model_id,
                })
                .collect(),
        }
    }
}

fn no_store(mut response: Response) -> Response {
    response.headers_mut().insert(header::CACHE_CONTROL, header::HeaderValue::from_static("no-store"));
    response
}

fn invalid(field: &str) -> Problem {
    Problem::new("ai_config_invalid", "Invalid provider configuration").param("field", field)
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b))
}

fn valid_text(value: &str, max: usize) -> bool {
    !value.trim().is_empty() && value.chars().count() <= max && !value.chars().any(char::is_control)
}

fn valid_env_name(value: &str) -> bool {
    let reserved = [ENCRYPTION_ENV, "JWT_SECRET", "REVALIDATE_SECRET", "ADMIN_PASSWORD", "DATABASE_URL"];
    !value.is_empty()
        && value.len() <= 128
        && !reserved.contains(&value)
        && value
            .bytes()
            .enumerate()
            .all(|(i, b)| b.is_ascii_uppercase() || b == b'_' || (i > 0 && b.is_ascii_digit()))
}

/// Parsing never connects. HTTP requires an explicit local host; private IPs require Ollama.
fn normalize_url(value: &str, protocol: AiProtocol, preset_id: &str) -> Option<String> {
    if value.len() > 2048
        || value.chars().any(|c| c.is_whitespace() || c.is_control())
        || value.contains(['\\', '?', '#'])
    {
        return None;
    }
    let url = reqwest::Url::parse(value).ok()?;
    let authority = value.split_once("://")?.1.split('/').next()?;
    if authority.contains('@') || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    let host = url.host_str()?;
    if url.scheme() == "http" {
        let ip = host.trim_matches(['[', ']']).parse::<IpAddr>().ok();
        let loopback =
            host == "localhost" || host == "host.docker.internal" || ip.is_some_and(|ip| ip.is_loopback());
        let private = ip.is_some_and(|ip| match ip {
            IpAddr::V4(v4) => v4.is_private(),
            IpAddr::V6(v6) => v6.is_unique_local(),
        }) || host == "host.docker.internal";
        if !loopback && !((protocol == AiProtocol::Ollama || preset_id == "ollama") && private) {
            return None;
        }
    } else if url.scheme() != "https" {
        return None;
    }
    Some(url.as_str().trim_end_matches('/').to_owned())
}

impl AiProvidersUpdate {
    fn validate(&mut self) -> Result<(), Problem> {
        if self.providers.len() > 32 {
            return Err(invalid("providers"));
        }
        let mut ids = BTreeSet::new();
        for provider in &mut self.providers {
            if !valid_id(&provider.id) || !ids.insert(provider.id.clone()) {
                return Err(invalid("provider.id"));
            }
            if !valid_id(&provider.preset_id) {
                return Err(invalid("provider.preset_id"));
            }
            if !valid_text(&provider.name, 120) {
                return Err(invalid("provider.name"));
            }
            provider.name = provider.name.trim().to_owned();
            provider.base_url = normalize_url(&provider.base_url, provider.protocol, &provider.preset_id)
                .ok_or_else(|| invalid("provider.base_url"))?;
            if provider.models.len() > 128 {
                return Err(invalid("provider.models"));
            }
            let mut model_ids = BTreeSet::new();
            let mut upstream_ids = BTreeSet::new();
            for model in &mut provider.models {
                if let Some(capabilities) = &model.capabilities
                    && (capabilities.is_empty()
                        || capabilities.len() > 3
                        || capabilities.iter().collect::<BTreeSet<_>>().len() != capabilities.len())
                {
                    return Err(invalid("model.capabilities"));
                }
                model.model_id = model.model_id.trim().to_owned();
                model.name = model.name.trim().to_owned();
                if !valid_id(&model.id) || !model_ids.insert(model.id.clone()) {
                    return Err(invalid("model.id"));
                }
                if !valid_text(&model.model_id, 200) || !upstream_ids.insert(model.model_id.clone()) {
                    return Err(invalid("model.model_id"));
                }
                if !valid_text(&model.name, 120) {
                    return Err(invalid("model.name"));
                }
            }
            if let Some(id) = &provider.default_model_id
                && !provider.models.iter().any(|model| model.id == *id && model.enabled)
            {
                return Err(invalid("provider.default_model_id"));
            }
            let credential = &provider.credential;
            if credential.mode == AiCredentialMode::Env {
                if !credential.env_var.as_deref().is_some_and(valid_env_name) {
                    return Err(invalid("credential.env_var"));
                }
            } else if credential.env_var.is_some() {
                return Err(invalid("credential.env_var"));
            }
            match credential.action {
                AiKeyAction::Replace => {
                    if credential.mode != AiCredentialMode::Stored
                        || !credential.api_key.as_deref().is_some_and(|key| {
                            !key.is_empty()
                                && key.len() <= 8192
                                && key.bytes().all(|b| (0x21..=0x7e).contains(&b))
                        })
                    {
                        return Err(Problem::new(
                            "ai_credential_invalid",
                            "Provide a key only when replacing a stored credential",
                        ));
                    }
                }
                AiKeyAction::Keep | AiKeyAction::Clear if credential.api_key.is_some() => {
                    return Err(Problem::new(
                        "ai_credential_invalid",
                        "A key is only accepted with the replace action",
                    ));
                }
                _ => {}
            }
        }
        if let Some(id) = &self.default_provider_id
            && !self
                .providers
                .iter()
                .any(|provider| provider.id == *id && provider.enabled && provider.default_model_id.is_some())
        {
            return Err(invalid("default_provider_id"));
        }
        Ok(())
    }
}

fn encryption_problem() -> Problem {
    Problem::new(
        "ai_encryption_unavailable",
        "Stored credentials cannot be accessed with the current encryption configuration",
    )
}

fn encryption_key() -> Result<LessSafeKey, Problem> {
    let encoded = std::env::var(ENCRYPTION_ENV).map_err(|_| encryption_problem())?;
    let mut bytes = STANDARD.decode(encoded.trim()).map_err(|_| encryption_problem())?;
    let key = UnboundKey::new(&AES_256_GCM, &bytes).map_err(|_| encryption_problem());
    bytes.fill(0);
    key.map(LessSafeKey::new)
}

fn aad(id: &str, protocol: AiProtocol, base_url: &str) -> String {
    format!("personal-site:ai-providers:v1:{id}:{}:{base_url}", protocol.wire_name())
}

pub(crate) fn encrypt(secret: &str, context: &str) -> Result<EncryptedSecret, Problem> {
    let key = encryption_key()?;
    let mut nonce = [0; 12];
    SystemRandom::new().fill(&mut nonce).map_err(|_| encryption_problem())?;
    let mut ciphertext = secret.as_bytes().to_vec();
    key.seal_in_place_append_tag(
        Nonce::assume_unique_for_key(nonce),
        Aad::from(context.as_bytes()),
        &mut ciphertext,
    )
    .map_err(|_| encryption_problem())?;
    Ok(EncryptedSecret { version: 1, nonce: STANDARD.encode(nonce), ciphertext: STANDARD.encode(ciphertext) })
}

/// Decryption is shared by retention validation and explicit owner checks; AAD stays unchanged.
pub(crate) fn decrypt_secret(secret: &EncryptedSecret, context: &str) -> Result<Vec<u8>, Problem> {
    if secret.version != 1 {
        return Err(encryption_problem());
    }
    let key = encryption_key()?;
    let nonce = STANDARD.decode(&secret.nonce).map_err(|_| encryption_problem())?;
    let nonce = Nonce::try_assume_unique_for_key(&nonce).map_err(|_| encryption_problem())?;
    let mut ciphertext = STANDARD.decode(&secret.ciphertext).map_err(|_| encryption_problem())?;
    if let Ok(plaintext) = key.open_in_place(nonce, Aad::from(context.as_bytes()), &mut ciphertext) {
        let plaintext = plaintext.to_vec();
        ciphertext.fill(0);
        Ok(plaintext)
    } else {
        ciphertext.fill(0);
        Err(encryption_problem())
    }
}

/// Verify retained ciphertext locally, without returning or forwarding its decrypted contents.
fn verify_secret(secret: &EncryptedSecret, context: &str) -> Result<(), Problem> {
    let mut plaintext = decrypt_secret(secret, context)?;
    plaintext.fill(0);
    Ok(())
}

fn prepare(
    mut provider: AiProviderUpdate,
    previous: Option<&StoredProvider>,
) -> Result<StoredProvider, (StatusCode, Problem)> {
    // An older client that omits capabilities must not erase an owner's explicit annotations.
    for model in &mut provider.models {
        if model.capabilities.is_none() {
            model.capabilities = previous
                .and_then(|p| p.models.iter().find(|m| m.id == model.id))
                .and_then(|m| m.capabilities.clone());
        }
    }
    let old_secret = previous.and_then(|p| p.credential.encrypted_api_key.as_ref());
    let old_reference = previous.and_then(|p| p.credential.env_var.as_ref());
    let target_changed =
        previous.is_some_and(|p| p.base_url != provider.base_url || p.protocol != provider.protocol);
    if provider.credential.action == AiKeyAction::Keep
        && (((old_secret.is_some() || old_reference.is_some()) && target_changed)
            || (old_secret.is_some() && provider.credential.mode != AiCredentialMode::Stored))
    {
        return Err((
            StatusCode::BAD_REQUEST,
            Problem::new(
                "ai_key_rebind_required",
                "Explicitly replace or clear credentials when changing their destination",
            ),
        ));
    }
    let context = aad(&provider.id, provider.protocol, &provider.base_url);
    let encrypted_api_key = match provider.credential.action {
        AiKeyAction::Clear => None,
        AiKeyAction::Replace => Some(
            encrypt(provider.credential.api_key.as_deref().unwrap_or_default(), &context)
                .map_err(|p| (StatusCode::SERVICE_UNAVAILABLE, p))?,
        ),
        AiKeyAction::Keep => {
            if let Some(secret) = old_secret {
                verify_secret(secret, &context).map_err(|p| (StatusCode::SERVICE_UNAVAILABLE, p))?;
            }
            old_secret.cloned()
        }
    };
    Ok(StoredProvider {
        id: provider.id,
        preset_id: provider.preset_id,
        name: provider.name,
        protocol: provider.protocol,
        base_url: provider.base_url,
        enabled: provider.enabled,
        credential: StoredCredential {
            mode: provider.credential.mode,
            env_var: provider.credential.env_var,
            encrypted_api_key,
        },
        models: provider.models,
        default_model_id: provider.default_model_id,
    })
}

async fn load(pool: &SqlitePool) -> Result<(Option<String>, StoredConfig), AppError> {
    let raw = sqlx::query_scalar::<_, String>("SELECT value FROM site_settings WHERE key = ?")
        .bind(KEY)
        .fetch_optional(pool)
        .await?;
    let config = raw
        .as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map_err(|_| anyhow::anyhow!("Invalid AI provider configuration in storage"))?
        .unwrap_or_default();
    Ok((raw, config))
}

fn conflict() -> Response {
    no_store(
        Problem::new("ai_config_conflict", "Provider configuration changed; reload before saving")
            .respond(StatusCode::CONFLICT),
    )
}

#[utoipa::path(get, path = "/api/admin/ai/providers", tag = "admin", security(("bearer" = [])),
    responses((status = 200, body = AiProvidersConfig), (status = 401, description = "Authentication required"), (status = 403, description = "Owner only")))]
pub async fn get_providers(State(state): State<AppState>, _auth: OwnerAuth) -> Result<Response, AppError> {
    let (_, config) = load(&state.pool).await?;
    Ok(no_store(Json(AiProvidersConfig::from(config)).into_response()))
}

#[utoipa::path(put, path = "/api/admin/ai/providers", tag = "admin", request_body = AiProvidersUpdate,
    security(("bearer" = [])), responses((status = 200, body = AiProvidersConfig),
        (status = 400, description = "Invalid configuration"), (status = 401, description = "Authentication required"),
        (status = 403, description = "Owner only"), (status = 409, description = "Revision changed"),
        (status = 503, description = "Encryption key unavailable")))]
pub async fn update_providers(
    State(state): State<AppState>,
    _auth: OwnerAuth,
    body: Result<Json<serde_json::Value>, JsonRejection>,
) -> Result<Response, AppError> {
    // Do not echo serde's raw invalid values from this secret-bearing request.
    let body = body.ok().and_then(|Json(value)| serde_json::from_value::<AiProvidersUpdate>(value).ok());
    let Some(mut body) = body else {
        return Ok(no_store(
            Problem::new("ai_config_body_invalid", "Invalid provider configuration body")
                .respond(StatusCode::BAD_REQUEST),
        ));
    };
    if let Err(problem) = body.validate() {
        return Ok(no_store(problem.respond(StatusCode::BAD_REQUEST)));
    }
    let (raw, current) = load(&state.pool).await?;
    if body.expected_revision != current.revision {
        return Ok(conflict());
    }
    let Some(revision) = current.revision.checked_add(1) else {
        return Ok(conflict());
    };
    let mut providers = Vec::with_capacity(body.providers.len());
    for provider in body.providers {
        let previous = current.providers.iter().find(|p| p.id == provider.id);
        match prepare(provider, previous) {
            Ok(provider) => providers.push(provider),
            Err((status, problem)) => return Ok(no_store(problem.respond(status))),
        }
    }
    let next = StoredConfig { revision, default_provider_id: body.default_provider_id, providers };
    let value = serde_json::to_string(&next).map_err(anyhow::Error::from)?;
    let changed = if let Some(raw) = raw {
        sqlx::query(
            "UPDATE site_settings SET value = ?, updated_at = datetime('now') WHERE key = ? AND value = ?",
        )
        .bind(&value)
        .bind(KEY)
        .bind(raw)
        .execute(&state.pool)
        .await?
        .rows_affected()
    } else {
        sqlx::query("INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING")
            .bind(KEY)
            .bind(&value)
            .execute(&state.pool)
            .await?
            .rows_affected()
    };
    if changed != 1 {
        return Ok(conflict());
    }
    Ok(no_store(Json(AiProvidersConfig::from(next)).into_response()))
}
