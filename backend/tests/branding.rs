//! Branding lives in SQLite, has a public projection, and cannot silently overwrite another editor.

mod common;

use axum::http::{StatusCode, header};
use common::{get, owner_token, request, request_full, test_app, test_app_with_state};
use serde_json::{Value, json};

const ADMIN: &str = "/api/admin/site/branding";
const PUBLIC: &str = "/api/site/branding";

fn draft(revision: u32) -> Value {
    json!({
        "expected_revision": revision,
        "avatar_url": "/uploads/2026/11/123-456.png",
        "logo_url": "/uploads/2026/11/123-457.webp",
        "favicon_url": "/uploads/2026/11/123-458.png",
        "navigation_icons": { "dashboard": "House", "posts": "FileText", "aiSettings": "Settings" }
    })
}

#[tokio::test]
async fn defaults_do_not_write_and_admin_endpoints_require_authorization() {
    let (app, pool) = test_app().await;
    let (status, body) = get(&app, PUBLIC).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "revision": 0, "avatar_url": null, "logo_url": null, "favicon_url": null }));
    for (method, body) in [("GET", None), ("PUT", Some(draft(0)))] {
        let (status, _) = request(&app, method, ADMIN, body, None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM site_settings WHERE key = 'branding'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rows, 0);
}

#[tokio::test]
async fn ordinary_accounts_cannot_read_or_change_admin_branding() {
    let (app, pool) = test_app().await;
    sqlx::query(
        "INSERT INTO oauth_users (id, provider, provider_id, display_name, role) \
         VALUES (51, 'github', 'branding-reader', 'Reader', 'USER')",
    )
    .execute(&pool)
    .await
    .unwrap();
    let now = everme_backend::util::now_secs();
    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({ "userId": 51, "provider": "github", "iat": now, "exp": now + 3600 }),
        &jsonwebtoken::EncodingKey::from_secret(common::TEST_SECRET.as_bytes()),
    )
    .unwrap();
    for (method, body) in [("GET", None), ("PUT", Some(draft(0)))] {
        let (status, _) = request(&app, method, ADMIN, body, Some(&token)).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
    }
}

#[tokio::test]
async fn save_persists_across_router_recreation_and_public_read_hides_admin_icons() {
    let (app, pool, state) = test_app_with_state().await;
    let token = owner_token(true);
    let (status, headers, saved) = request_full(&app, "PUT", ADMIN, Some(draft(0)), Some(&token)).await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(headers[header::CACHE_CONTROL], "no-store");
    assert_eq!(saved["revision"], 1);
    assert_eq!(saved["navigation_icons"]["dashboard"], "House");
    assert_eq!(saved["navigation_icons"]["aiSettings"], "Settings");
    let raw: String = sqlx::query_scalar("SELECT value FROM site_settings WHERE key = 'branding'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(serde_json::from_str::<Value>(&raw).unwrap(), saved);

    let rebuilt = everme_backend::router::build_router(state);
    let (_, admin) = request(&rebuilt, "GET", ADMIN, None, Some(&token)).await;
    assert_eq!(admin, saved);
    let (_, public) = get(&rebuilt, PUBLIC).await;
    assert_eq!(public["avatar_url"], saved["avatar_url"]);
    assert_eq!(public["logo_url"], saved["logo_url"]);
    assert_eq!(public["favicon_url"], saved["favicon_url"]);
    assert!(public.get("navigation_icons").is_none());
    assert!(public.get("expected_revision").is_none());
}

#[tokio::test]
async fn stale_revision_cannot_overwrite_and_nulls_restore_defaults() {
    let (app, _pool) = test_app().await;
    let token = owner_token(true);
    let (_, first) = request(&app, "PUT", ADMIN, Some(draft(0)), Some(&token)).await;
    let mut stale = draft(0);
    stale["logo_url"] = json!("/uploads/2026/11/other.png");
    let (status, problem) = request(&app, "PUT", ADMIN, Some(stale), Some(&token)).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(problem["code"], "branding_conflict");
    let (_, after) = request(&app, "GET", ADMIN, None, Some(&token)).await;
    assert_eq!(after, first);

    let clear = json!({
        "expected_revision": 1, "avatar_url": null, "logo_url": null, "favicon_url": null,
        "navigation_icons": {}
    });
    let (status, cleared) = request(&app, "PUT", ADMIN, Some(clear), Some(&token)).await;
    assert_eq!(status, StatusCode::OK, "{cleared}");
    assert_eq!(cleared["revision"], 2);
    assert_eq!(cleared["avatar_url"], Value::Null);
    assert_eq!(cleared["navigation_icons"], json!({}));
}

#[tokio::test]
async fn concurrent_initial_and_existing_saves_each_have_exactly_one_winner() {
    let (app, _pool) = test_app().await;
    let token = owner_token(true);
    for revision in 0..2 {
        let mut left = draft(revision);
        left["logo_url"] = json!("/uploads/2026/11/left.png");
        let mut right = draft(revision);
        right["logo_url"] = json!("/uploads/2026/11/right.png");
        let (a, b) = tokio::join!(
            request(&app, "PUT", ADMIN, Some(left), Some(&token)),
            request(&app, "PUT", ADMIN, Some(right), Some(&token)),
        );
        assert!(
            (a.0 == StatusCode::OK && b.0 == StatusCode::CONFLICT)
                || (b.0 == StatusCode::OK && a.0 == StatusCode::CONFLICT),
            "{a:?} / {b:?}"
        );
        let winner = if a.0 == StatusCode::OK { a.1 } else { b.1 };
        let (_, actual) = request(&app, "GET", ADMIN, None, Some(&token)).await;
        assert_eq!(actual, winner);
        assert_eq!(actual["revision"], revision + 1);
    }
}

#[tokio::test]
async fn rejects_remote_active_encoded_and_ambiguous_image_urls_without_writing() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    for url in [
        "https://example.com/uploads/2026/11/pic.png",
        "//example.com/pic.png",
        "data:image/png;base64,AAAA",
        "javascript:alert(1)",
        "/uploads/2026/11/../../../pic.png",
        "/uploads/2026/11/%2e%2e.png",
        "/uploads/2026/11/pic.svg",
        "/uploads/2026/11/pic.html",
        "/uploads/2026/11/pic.png?download=1",
        "/uploads/2026/11/pic.png#th=hash&w=48&h=48",
        "/uploads/2026/13/pic.png",
        "/uploads/2026/11/pic\\name.png",
        "/private/pic.png",
        "",
    ] {
        let mut body = draft(0);
        body["avatar_url"] = json!(url);
        let (status, problem) = request(&app, "PUT", ADMIN, Some(body), Some(&token)).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{url}: {problem}");
        assert_eq!(problem["code"], "branding_image_invalid");
    }
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM site_settings WHERE key = 'branding'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rows, 0);
}

#[tokio::test]
async fn rejects_unknown_navigation_keys_and_icon_ids() {
    let (app, _pool) = test_app().await;
    let token = owner_token(true);
    for (icons, code) in [
        (json!({ "unregistered": "House" }), "branding_navigation_invalid"),
        (json!({ "dashboard": "<svg>" }), "branding_icon_invalid"),
        (json!({ "dashboard": "house" }), "branding_icon_invalid"),
    ] {
        let mut body = draft(0);
        body["navigation_icons"] = icons;
        let (status, problem) = request(&app, "PUT", ADMIN, Some(body), Some(&token)).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{problem}");
        assert_eq!(problem["code"], code);
    }
}

#[tokio::test]
async fn legacy_site_config_saves_and_branding_saves_preserve_each_other() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let site =
        json!({ "name": "Personal", "author": "Owner", "description": "Original", "disabled_pages": [] });
    sqlx::query("INSERT INTO site_settings (key, value) VALUES ('site', ?)")
        .bind(site.to_string())
        .execute(&pool)
        .await
        .unwrap();
    let (_, saved) = request(&app, "PUT", ADMIN, Some(draft(0)), Some(&token)).await;
    let unchanged: String = sqlx::query_scalar("SELECT value FROM site_settings WHERE key = 'site'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(serde_json::from_str::<Value>(&unchanged).unwrap(), site);

    let (status, body) = request(
        &app,
        "PUT",
        "/api/admin/site/config",
        Some(json!({ "description": "Edited description" })),
        Some(&token),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    let (_, after) = request(&app, "GET", ADMIN, None, Some(&token)).await;
    assert_eq!(after, saved);
}
