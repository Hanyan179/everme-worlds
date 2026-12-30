mod common;
use axum::http::{StatusCode, header};
use common::{owner_token, request, request_full, test_app};
use serde_json::{Value, json};
const URL: &str = "/api/admin/ai/services";
fn provider(revision: u32) -> Value {
    json!({"expected_revision": revision, "default_provider_id":null,"providers":[{
     "id":"p", "preset_id":"custom","name":"Provider","protocol":"openai_chat","base_url":"https://example.test/v1","enabled":true,
     "credential":{"mode":"none","env_var":null,"action":"clear"},"default_model_id":null,
     "models":[{"id":"m","model_id":"text-model","name":"Text","enabled":true},{"id":"image","model_id":"image-model","name":"Image","enabled":true,"capabilities":["image_generation"]}]
    }]})
}
fn services(revision: u32, provider_revision: u32) -> Value {
    json!({"expected_revision":revision,"expected_provider_revision":provider_revision,"bindings":[
     {"purpose":"basic","enabled":true,"provider_id":"p","model_id":"m"},
     {"purpose":"title_summary","enabled":true,"provider_id":"p","model_id":"m"},
     {"purpose":"image_generation","enabled":false,"provider_id":null,"model_id":null},
     {"purpose":"vision","enabled":false,"provider_id":null,"model_id":null}
    ]})
}
async fn save_provider(app: &axum::Router, body: Value) -> (StatusCode, Value) {
    request(app, "PUT", "/api/admin/ai/providers", Some(body), Some(&owner_token(true))).await
}
async fn save(app: &axum::Router, body: Value) -> (StatusCode, Value) {
    request(app, "PUT", URL, Some(body), Some(&owner_token(true))).await
}
async fn read(app: &axum::Router) -> Value {
    request(app, "GET", URL, None, Some(&owner_token(true))).await.1
}
#[tokio::test]
async fn owner_only_defaults_and_no_public_endpoint() {
    let (app, _) = test_app().await;
    for method in ["GET", "PUT"] {
        let (s, h, _) = request_full(&app, method, URL, Some(services(0, 0)), None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        assert_eq!(h[header::CACHE_CONTROL], "no-store");
    }
    let v = read(&app).await;
    assert_eq!(v["revision"], 0);
    assert_eq!(v["services"].as_array().unwrap().len(), 4);
    assert!(!v.to_string().contains("intent"));
    assert_eq!(request(&app, "GET", "/api/site/ai/services", None, None).await.0, StatusCode::NOT_FOUND);
}
#[tokio::test]
async fn bindings_persist_and_basic_updates_the_existing_default_contract() {
    let (app, pool) = test_app().await;
    assert_eq!(save_provider(&app, provider(0)).await.0, StatusCode::OK);
    let (status, v) = save(&app, services(0, 1)).await;
    assert_eq!(status, StatusCode::OK, "{v}");
    assert_eq!(v["provider_revision"], 2);
    assert_eq!(v["services"][0]["available"], true);
    assert_eq!(read(&app).await, v);
    let p = request(&app, "GET", "/api/admin/ai/providers", None, Some(&owner_token(true))).await.1;
    assert_eq!(p["default_provider_id"], "p");
    assert_eq!(p["providers"][0]["default_model_id"], "m");
    let raw: String = sqlx::query_scalar("SELECT value FROM site_settings WHERE key='ai_services'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(!raw.contains("api_key"));
    assert!(!raw.contains("basic"));
    assert_eq!(save(&app, services(0, 2)).await.0, StatusCode::CONFLICT);
    assert_eq!(save(&app, services(1, 1)).await.0, StatusCode::CONFLICT);
    assert_eq!(read(&app).await, v);
}
#[tokio::test]
async fn reject_unavailable_capabilities_and_keep_disabled_bindings_visible() {
    let (app, _) = test_app().await;
    save_provider(&app, provider(0)).await;
    let mut bad = services(0, 1);
    bad["bindings"][2] =
        json!({"purpose":"image_generation","enabled":true,"provider_id":"p","model_id":"m"});
    assert_eq!(save(&app, bad).await.0, StatusCode::BAD_REQUEST);
    let mut valid = services(0, 1);
    valid["bindings"][2] =
        json!({"purpose":"image_generation","enabled":true,"provider_id":"p","model_id":"image"});
    assert_eq!(save(&app, valid).await.0, StatusCode::OK);
    let mut disabled = provider(2);
    disabled["providers"][0]["enabled"] = json!(false);
    assert_eq!(save_provider(&app, disabled).await.0, StatusCode::OK);
    let v = read(&app).await;
    assert_eq!(v["services"][1]["binding"]["model_id"], "m");
    assert_eq!(v["services"][1]["available"], false);
    let mut off = services(1, 3);
    for b in off["bindings"].as_array_mut().unwrap() {
        b["enabled"] = json!(false);
    }
    off["bindings"][0]["provider_id"] = Value::Null;
    off["bindings"][0]["model_id"] = Value::Null;
    assert_eq!(save(&app, off).await.0, StatusCode::OK);
}
#[tokio::test]
async fn provider_changes_conflict_and_legacy_updates_preserve_capabilities() {
    let (app, _) = test_app().await;
    save_provider(&app, provider(0)).await;
    let mut old = provider(1);
    old["providers"][0]["models"][1].as_object_mut().unwrap().remove("capabilities");
    let (s, v) = save_provider(&app, old).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(v["providers"][0]["models"][1]["capabilities"], json!(["image_generation"]));
    assert_eq!(save(&app, services(0, 1)).await.0, StatusCode::CONFLICT);
    assert_eq!(read(&app).await["revision"], 0);
}
#[tokio::test]
async fn duplicate_purposes_and_unknown_capabilities_are_rejected() {
    let (app, _) = test_app().await;
    let mut bad = provider(0);
    bad["providers"][0]["models"][0]["capabilities"] = json!(["magic"]);
    assert_eq!(save_provider(&app, bad).await.0, StatusCode::BAD_REQUEST);
    save_provider(&app, provider(0)).await;
    let mut bad = services(0, 1);
    bad["bindings"][3] = bad["bindings"][0].clone();
    assert_eq!(save(&app, bad).await.0, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn service_save_preserves_encrypted_provider_credentials() {
    use base64::{Engine, engine::general_purpose::STANDARD};
    // SAFETY: Nextest isolates process-global test credentials.
    unsafe {
        std::env::set_var("AI_CONFIG_ENCRYPTION_KEY", STANDARD.encode([43; 32]));
    }
    let (app, pool) = test_app().await;
    let mut input = provider(0);
    input["providers"][0]["credential"] = json!({"mode":"stored","env_var":null,"action":"replace","api_key":"synthetic-service-regression-key"});
    assert_eq!(save_provider(&app, input).await.0, StatusCode::OK);
    let raw: String = sqlx::query_scalar("SELECT value FROM site_settings WHERE key='ai_providers'")
        .fetch_one(&pool)
        .await
        .unwrap();
    let before: Value = serde_json::from_str(&raw).unwrap();
    let (status, saved) = save(&app, services(0, 1)).await;
    assert_eq!(status, StatusCode::OK);
    assert!(!saved.to_string().contains("credential"));
    let raw: String = sqlx::query_scalar("SELECT value FROM site_settings WHERE key='ai_providers'")
        .fetch_one(&pool)
        .await
        .unwrap();
    let after: Value = serde_json::from_str(&raw).unwrap();
    assert_eq!(before["providers"][0]["credential"], after["providers"][0]["credential"]);
}

#[tokio::test]
async fn ordinary_admin_cannot_manage_service_bindings() {
    let (app, pool) = test_app().await;
    sqlx::query("INSERT INTO oauth_users (id,provider,provider_id,display_name,role) VALUES (71,'github','fixture-service-admin','Admin','ADMIN')").execute(&pool).await.unwrap();
    let now = everme_backend::util::now_secs();
    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({"userId":71,"provider":"github","iat":now,"exp":now+3600}),
        &jsonwebtoken::EncodingKey::from_secret(common::TEST_SECRET.as_bytes()),
    )
    .unwrap();
    for method in ["GET", "PUT"] {
        assert_eq!(
            request(&app, method, URL, Some(services(0, 0)), Some(&token)).await.0,
            StatusCode::FORBIDDEN
        );
    }
}

#[tokio::test]
async fn legacy_vision_flags_and_bindings_load_without_exposing_a_vision_service() {
    let (app, pool) = test_app().await;
    let mut old = provider(0);
    old["providers"][0]["models"][0]["capabilities"] = json!(["text", "vision"]);
    old["providers"][0]["models"][1]["capabilities"] = json!(["image_generation", "vision"]);
    let (code, providers) = save_provider(&app, old).await;
    assert_eq!(code, StatusCode::OK);
    assert_eq!(providers["providers"][0]["models"][0]["capabilities"], json!(["text"]));
    assert_eq!(providers["providers"][0]["models"][1]["capabilities"], json!(["image_generation"]));
    sqlx::query("INSERT INTO site_settings(key,value) VALUES ('ai_services',?)")
        .bind(json!({"revision":7,"bindings":[{"purpose":"vision","enabled":true,"provider_id":"p","model_id":"m"}]}).to_string())
        .execute(&pool).await.unwrap();
    let current = read(&app).await;
    assert_eq!(current["revision"], 7);
    assert_eq!(current["services"].as_array().unwrap().len(), 4);
}

#[tokio::test]
async fn writing_styles_are_owner_managed_and_detect_stale_edits() {
    let (app, _) = test_app().await;
    let path = "/api/admin/writing-skills";
    let token = owner_token(true);
    assert_eq!(request(&app, "GET", path, None, None).await.0, StatusCode::UNAUTHORIZED);
    let initial = request(&app, "GET", path, None, Some(&token)).await.1;
    let mut skills = initial["skills"].as_array().unwrap().clone();
    assert_eq!(skills[0]["id"], "studio");
    skills.push(json!({"id":"research","name":"研究","instructions":"Explain the evidence.","enabled":true,"tools":false}));
    let update = json!({"expected_revision":initial["revision"],"skills":skills});
    let (status, saved) = request(&app, "PUT", path, Some(update.clone()), Some(&token)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(request(&app, "GET", path, None, Some(&token)).await.1, saved);
    assert_eq!(request(&app, "PUT", path, Some(update), Some(&token)).await.0, StatusCode::CONFLICT);
    skills[1]["name"] = skills[0]["name"].clone();
    assert_eq!(
        request(
            &app,
            "PUT",
            path,
            Some(json!({"expected_revision":saved["revision"],"skills":skills})),
            Some(&token)
        )
        .await
        .0,
        StatusCode::BAD_REQUEST
    );
}

#[tokio::test]
async fn selecting_a_writing_model_resolves_only_enabled_text_models_without_changing_the_default() {
    let (app, _) = test_app().await;
    let mut config = provider(0);
    config["providers"][0]["models"][1]["capabilities"] = json!(["text", "image_generation"]);
    config["providers"][0]["models"].as_array_mut().unwrap().push(
        json!({"id":"alternate","model_id":"long-text","name":"Long","enabled":true,"capabilities":["text"]}),
    );
    assert_eq!(save_provider(&app, config).await.0, StatusCode::OK);
    assert_eq!(save(&app, services(0, 1)).await.0, StatusCode::OK);
    let path = "/api/admin/ai/writing";
    let token = owner_token(true);
    let (status, chosen) =
        request(&app, "GET", &format!("{path}?provider_id=p&model_id=alternate"), None, Some(&token)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(chosen["model"], "long-text");
    assert_eq!(chosen["model_selection"], json!({"provider_id":"p","model_id":"alternate"}));
    for invalid in ["image", "missing"] {
        assert_eq!(
            request(&app, "GET", &format!("{path}?provider_id=p&model_id={invalid}"), None, Some(&token))
                .await
                .0,
            StatusCode::CONFLICT
        );
    }
    assert_eq!(request(&app, "GET", path, None, Some(&token)).await.1["model"], "text-model");
}

#[tokio::test]
async fn disabled_basic_remembers_selection_without_becoming_the_default() {
    let (app, _) = test_app().await;
    assert_eq!(save_provider(&app, provider(0)).await.0, 200);
    let mut body = services(0, 1);
    body["bindings"][0]["enabled"] = json!(false);
    let (status, result) = save(&app, body).await;
    assert_eq!(status, 200);
    let after = read(&app).await;
    assert_eq!(after, result);
    assert_eq!(after["services"][0]["binding"]["model_id"], "m");
    assert_eq!(after["services"][0]["binding"]["enabled"], false);
    let (_, cfg) = request(&app, "GET", "/api/admin/ai/providers", None, Some(&owner_token(true))).await;
    assert!(cfg["default_provider_id"].is_null());
    assert_eq!(save(&app, services(1, 2)).await.0, 200);
    assert_eq!(read(&app).await["services"][0]["binding"]["enabled"], true);
}

#[tokio::test]
async fn image_generation_requires_a_supported_protocol_as_well_as_the_model_flag() {
    let (app, _) = test_app().await;
    let mut config = provider(0);
    config["providers"][0]["protocol"] = json!("anthropic");
    assert_eq!(save_provider(&app, config).await.0, 200);
    let mut body = services(0, 1);
    body["bindings"][2] =
        json!({"purpose":"image_generation","enabled":true,"provider_id":"p","model_id":"image"});
    assert_eq!(save(&app, body).await.0, 400);
}
