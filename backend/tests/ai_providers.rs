//! Owner-only, persisted provider settings. All credentials below are synthetic test strings.
//! Environment changes are isolated by nextest's one-process-per-test execution.

mod common;

use axum::http::{StatusCode, header};
use base64::{Engine, engine::general_purpose::STANDARD};
use common::{get, owner_token, request, request_full, test_app, test_app_with_state};
use ring::aead::{AES_256_GCM, Aad, LessSafeKey, Nonce, UnboundKey};
use serde_json::{Value, json};

const ENDPOINT: &str = "/api/admin/ai/providers";
const SECRET: &str = "synthetic-provider-key-for-tests-only";
const MASTER_ENV: &str = "AI_CONFIG_ENCRYPTION_KEY";

fn master(byte: u8) {
    // SAFETY: nextest gives each test its own process; never uses a real deployment key.
    unsafe {
        std::env::set_var(MASTER_ENV, STANDARD.encode([byte; 32]));
    }
}

fn draft(revision: u32) -> Value {
    json!({
        "expected_revision": revision,
        "default_provider_id": "provider-1",
        "providers": [{
            "id": "provider-1", "preset_id": "custom", "name": "Local configuration",
            "protocol": "openai_chat", "base_url": "https://example.test/v1", "enabled": true,
            "credential": { "mode": "none", "env_var": null, "action": "keep" },
            "models": [{ "id": "model-1", "model_id": "example-model", "name": "Example", "enabled": true }],
            "default_model_id": "model-1"
        }]
    })
}

fn with_secret(revision: u32) -> Value {
    let mut body = draft(revision);
    body["providers"][0]["credential"] =
        json!({ "mode": "stored", "env_var": null, "action": "replace", "api_key": SECRET });
    body
}

async fn save(app: &axum::Router, body: Value) -> (StatusCode, Value) {
    request(app, "PUT", ENDPOINT, Some(body), Some(&owner_token(true))).await
}

async fn raw(pool: &sqlx::SqlitePool) -> String {
    sqlx::query_scalar("SELECT value FROM site_settings WHERE key = 'ai_providers'")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn owner_only_empty_defaults_and_no_public_projection() {
    let (app, pool) = test_app().await;
    for (method, body) in [("GET", None), ("PUT", Some(draft(0)))] {
        let (status, headers, _) = request_full(&app, method, ENDPOINT, body, None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(headers[header::CACHE_CONTROL], "no-store");
    }
    sqlx::query("INSERT INTO oauth_users (id, provider, provider_id, display_name, role) VALUES (71, 'github', 'admin-without-owner', 'Admin', 'ADMIN')")
        .execute(&pool).await.unwrap();
    let now = everme_backend::util::now_secs();
    let admin = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({ "userId": 71, "provider": "github", "iat": now, "exp": now + 3600 }),
        &jsonwebtoken::EncodingKey::from_secret(common::TEST_SECRET.as_bytes()),
    )
    .unwrap();
    for (method, body) in [("GET", None), ("PUT", Some(draft(0)))] {
        let (status, _, _) = request_full(&app, method, ENDPOINT, body, Some(&admin)).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
    }
    let (status, headers, empty) = request_full(&app, "GET", ENDPOINT, None, Some(&owner_token(true))).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers[header::CACHE_CONTROL], "no-store");
    assert_eq!(empty, json!({ "revision": 0, "default_provider_id": null, "providers": [] }));
    assert_eq!(get(&app, "/api/site/ai/providers").await.0, StatusCode::NOT_FOUND);
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM site_settings WHERE key = 'ai_providers'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rows, 0);
}

#[tokio::test]
async fn secrets_are_authenticated_encrypted_and_never_returned_even_after_recreation() {
    master(19);
    let (app, pool, state) = test_app_with_state().await;
    let (status, saved) = save(&app, with_secret(0)).await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(
        saved["providers"][0]["credential"],
        json!({ "mode": "stored", "env_var": null, "has_api_key": true })
    );
    assert!(!saved.to_string().contains(SECRET));
    assert!(!saved.to_string().contains("ciphertext"));
    let stored = raw(&pool).await;
    assert!(!stored.contains(SECRET));
    let stored: Value = serde_json::from_str(&stored).unwrap();
    let encrypted = &stored["providers"][0]["credential"]["encrypted_api_key"];
    let nonce = STANDARD.decode(encrypted["nonce"].as_str().unwrap()).unwrap();
    let mut ciphertext = STANDARD.decode(encrypted["ciphertext"].as_str().unwrap()).unwrap();
    let key = LessSafeKey::new(UnboundKey::new(&AES_256_GCM, &[19; 32]).unwrap());
    let plaintext = key
        .open_in_place(
            Nonce::try_assume_unique_for_key(&nonce).unwrap(),
            Aad::from(b"personal-site:ai-providers:v1:provider-1:openai_chat:https://example.test/v1"),
            &mut ciphertext,
        )
        .unwrap();
    assert_eq!(plaintext, SECRET.as_bytes());

    let rebuilt = everme_backend::router::build_router(state);
    let (_, reloaded) = request(&rebuilt, "GET", ENDPOINT, None, Some(&owner_token(true))).await;
    assert_eq!(saved, reloaded);
    let (status, _) = save(&rebuilt, with_secret(1)).await;
    assert_eq!(status, StatusCode::OK);
    let new: Value = serde_json::from_str(&raw(&pool).await).unwrap();
    assert_ne!(
        new["providers"][0]["credential"]["encrypted_api_key"], *encrypted,
        "Every replacement needs a fresh nonce"
    );
}

#[tokio::test]
async fn keep_clear_and_destination_changes_require_explicit_credential_action() {
    master(20);
    let (app, pool) = test_app().await;
    assert_eq!(save(&app, with_secret(0)).await.0, StatusCode::OK);
    let before = raw(&pool).await;
    for (field, value) in [("base_url", "https://other.test/v1"), ("protocol", "anthropic")] {
        let mut body = draft(1);
        body["providers"][0]["credential"]["mode"] = json!("stored");
        body["providers"][0][field] = json!(value);
        let (status, error) = save(&app, body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error["code"], "ai_key_rebind_required");
    }
    let (status, error) = save(&app, draft(1)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "cannot silently drop a stored key by changing mode");
    assert_eq!(error["code"], "ai_key_rebind_required");
    assert_eq!(raw(&pool).await, before);

    let mut keep = draft(1);
    keep["providers"][0]["name"] = json!("Renamed");
    keep["providers"][0]["base_url"] = json!("https://example.test/v1/");
    keep["providers"][0]["credential"]["mode"] = json!("stored");
    assert_eq!(save(&app, keep).await.0, StatusCode::OK);
    let retained: Value = serde_json::from_str(&raw(&pool).await).unwrap();
    let before: Value = serde_json::from_str(&before).unwrap();
    assert_eq!(retained["providers"][0]["credential"], before["providers"][0]["credential"]);
    let mut clear = draft(2);
    clear["providers"][0]["base_url"] = json!("https://other.test/v1");
    clear["providers"][0]["credential"]["action"] = json!("clear");
    let (status, saved) = save(&app, clear).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(saved["providers"][0]["credential"]["has_api_key"], false);
    assert!(!raw(&pool).await.contains("ciphertext"));
}

#[tokio::test]
async fn missing_wrong_and_tampered_master_credentials_fail_closed() {
    // SAFETY: nextest isolates this synthetic environment.
    unsafe {
        std::env::remove_var(MASTER_ENV);
    }
    let (app, pool) = test_app().await;
    let (status, error) = save(&app, with_secret(0)).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(error["code"], "ai_encryption_unavailable");
    assert!(!error.to_string().contains(SECRET));
    master(21);
    assert_eq!(save(&app, with_secret(0)).await.0, StatusCode::OK);
    let before = raw(&pool).await;
    let mut keep = draft(1);
    keep["providers"][0]["credential"]["mode"] = json!("stored");
    master(22);
    assert_eq!(save(&app, keep.clone()).await.0, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(raw(&pool).await, before);
    master(21);
    let mut tampered: Value = serde_json::from_str(&before).unwrap();
    tampered["providers"][0]["base_url"] = json!("https://tampered.test/v1");
    sqlx::query("UPDATE site_settings SET value = ? WHERE key = 'ai_providers'")
        .bind(tampered.to_string())
        .execute(&pool)
        .await
        .unwrap();
    keep["providers"][0]["base_url"] = json!("https://tampered.test/v1");
    assert_eq!(
        save(&app, keep).await.0,
        StatusCode::SERVICE_UNAVAILABLE,
        "AAD authenticates destination as well as ciphertext"
    );
}

#[tokio::test]
async fn environment_references_are_names_only_and_do_not_resolve_external_secrets() {
    let (app, pool) = test_app().await;
    // SAFETY: only a synthetic provider variable in this nextest process.
    unsafe {
        std::env::set_var("TEST_PROVIDER_API_KEY", SECRET);
    }
    let mut body = draft(0);
    body["providers"][0]["credential"] =
        json!({ "mode": "env", "env_var": "TEST_PROVIDER_API_KEY", "action": "keep" });
    let (status, result) = save(&app, body).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        result["providers"][0]["credential"],
        json!({ "mode": "env", "env_var": "TEST_PROVIDER_API_KEY", "has_api_key": false })
    );
    assert!(!raw(&pool).await.contains(SECRET));
    for name in [MASTER_ENV, "JWT_SECRET", "invalid-name", "1KEY", "lowercase"] {
        let mut body = draft(1);
        body["providers"][0]["credential"] = json!({ "mode": "env", "env_var": name, "action": "keep" });
        assert_eq!(save(&app, body).await.0, StatusCode::BAD_REQUEST);
    }
}

#[tokio::test]
async fn default_references_duplicate_ids_and_disabled_models_are_validated() {
    let (app, _pool) = test_app().await;
    let mut cases = Vec::new();
    let mut body = draft(0);
    body["default_provider_id"] = json!("absent");
    cases.push(body);
    let mut body = draft(0);
    body["providers"][0]["enabled"] = json!(false);
    cases.push(body);
    let mut body = draft(0);
    body["providers"][0]["default_model_id"] = Value::Null;
    cases.push(body);
    let mut body = draft(0);
    body["providers"][0]["default_model_id"] = json!("example-model");
    cases.push(body);
    let mut body = draft(0);
    body["providers"][0]["models"][0]["enabled"] = json!(false);
    cases.push(body);
    let mut body = draft(0);
    let copy = body["providers"][0].clone();
    body["providers"].as_array_mut().unwrap().push(copy);
    cases.push(body);
    let mut body = draft(0);
    let copy = body["providers"][0]["models"][0].clone();
    body["providers"][0]["models"].as_array_mut().unwrap().push(copy);
    cases.push(body);
    for body in cases {
        let (status, error) = save(&app, body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{error}");
        assert_eq!(error["code"], "ai_config_invalid");
    }
    let mut body = draft(0);
    body["default_provider_id"] = Value::Null;
    body["providers"][0]["default_model_id"] = Value::Null;
    body["providers"][0]["models"] = json!([]);
    assert_eq!(
        save(&app, body).await.0,
        StatusCode::OK,
        "unfinished configurations are valid without defaults"
    );
}

#[tokio::test]
async fn url_validation_is_local_and_http_requires_explicit_local_hosts() {
    let (app, _pool) = test_app().await;
    for url in [
        "file:///tmp/key",
        "https://user:password@example.test/v1",
        "https://@example.test/v1",
        "https://example.test/v1?api_key=hidden",
        "https://example.test/v1#fragment",
        "http://example.test/v1",
        "http://10.0.0.1/v1",
        "http://0.0.0.0:11434",
        "https://example.test\\@evil.test/v1",
    ] {
        let mut body = draft(0);
        body["providers"][0]["base_url"] = json!(url);
        let (status, error) = save(&app, body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{url}: {error}");
    }
    for (revision, (url, protocol)) in [
        ("http://127.0.0.1:1/v1", "openai_chat"),
        ("http://[::1]:1", "openai_responses"),
        ("http://localhost:1/v1", "openai_chat"),
        ("http://10.0.0.2:11434", "ollama"),
        ("http://host.docker.internal:11434", "ollama"),
        ("http://host.docker.internal:8317/v1", "openai_chat"),
        ("https://example.test/v1beta", "google_gemini"),
    ]
    .into_iter()
    .enumerate()
    {
        let mut body = draft(u32::try_from(revision).unwrap());
        body["providers"][0]["base_url"] = json!(url);
        body["providers"][0]["protocol"] = json!(protocol);
        assert_eq!(
            save(&app, body).await.0,
            StatusCode::OK,
            "saving is configuration-only, even for unreachable local endpoints"
        );
    }
    let mut body = draft(7);
    body["providers"][0]["preset_id"] = json!("ollama");
    body["providers"][0]["base_url"] = json!("http://host.docker.internal:11434/v1");
    assert_eq!(
        save(&app, body).await.0,
        StatusCode::OK,
        "Ollama also exposes the OpenAI-compatible protocol"
    );
}

#[tokio::test]
async fn malformed_secret_requests_never_echo_the_input() {
    let (app, _pool) = test_app().await;
    let mut body = draft(0);
    body["providers"][0]["credential"] = json!({ "mode": SECRET, "action": "keep", "env_var": null });
    let (status, response) = save(&app, body).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(response["code"], "ai_config_body_invalid");
    assert!(!response.to_string().contains(SECRET));
    let mut body = draft(0);
    body["providers"][0]["credential"]["api_key"] = json!(SECRET);
    let (status, response) = save(&app, body).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(response["code"], "ai_credential_invalid");
    assert!(!response.to_string().contains(SECRET));
}

#[tokio::test]
async fn initial_and_existing_concurrent_saves_have_one_winner_and_stale_writes_fail() {
    let (app, _pool) = test_app().await;
    for revision in 0..2 {
        let mut left = draft(revision);
        left["providers"][0]["name"] = json!("Left");
        let mut right = draft(revision);
        right["providers"][0]["name"] = json!("Right");
        let (a, b) = tokio::join!(save(&app, left), save(&app, right));
        assert!(
            (a.0 == StatusCode::OK && b.0 == StatusCode::CONFLICT)
                || (b.0 == StatusCode::OK && a.0 == StatusCode::CONFLICT),
            "{a:?}/{b:?}"
        );
        let (_, read) = request(&app, "GET", ENDPOINT, None, Some(&owner_token(true))).await;
        assert_eq!(read, if a.0 == StatusCode::OK { a.1 } else { b.1 });
    }
    let (status, error) = save(&app, draft(0)).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(error["code"], "ai_config_conflict");
}

#[tokio::test]
async fn provider_saves_preserve_other_settings_and_allow_explicit_removal() {
    let (app, pool) = test_app().await;
    for key in ["site", "branding"] {
        sqlx::query("INSERT INTO site_settings (key, value) VALUES (?, ?)")
            .bind(key)
            .bind("{\"sentinel\":true}")
            .execute(&pool)
            .await
            .unwrap();
    }
    assert_eq!(save(&app, draft(0)).await.0, StatusCode::OK);
    assert_eq!(
        save(&app, json!({ "expected_revision": 1, "default_provider_id": null, "providers": [] })).await.0,
        StatusCode::OK
    );
    let (_, empty) = request(&app, "GET", ENDPOINT, None, Some(&owner_token(true))).await;
    assert_eq!(empty, json!({ "revision": 2, "default_provider_id": null, "providers": [] }));
    for key in ["site", "branding"] {
        let value: String = sqlx::query_scalar("SELECT value FROM site_settings WHERE key = ?")
            .bind(key)
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(value, "{\"sentinel\":true}");
    }
}
