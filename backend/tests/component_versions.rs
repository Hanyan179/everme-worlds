mod common;
use axum::http::StatusCode;
use common::{owner_token, request, test_app};
use serde_json::{Value, json};

fn history() -> Value {
    json!({"zh-CN":[{"id":"component-one","block_index":0,"active":2,"versions":[
        {"number":1,"source":"<Note>Private old value</Note>","created_at":"2026-11-12T00:00:00Z","instruction":""},
        {"number":2,"source":"<Note>Current</Note>","created_at":"2026-11-12T01:00:00Z","instruction":"Shorten"}
    ]}]})
}
async fn read(app: &axum::Router, id: i64) -> Value {
    request(app, "GET", &format!("/api/admin/posts/{id}"), None, Some(&owner_token(true))).await.1
}
#[tokio::test]
async fn history_persists_with_content_and_never_leaks_to_public_or_lists() {
    let (app, _) = test_app().await;
    let (status, created) = request(&app,"POST","/api/admin/posts",Some(json!({"title":"Versioned","content":"<Note>Current</Note>","format":"mdx","status":"published","component_versions":history()})),Some(&owner_token(true))).await;
    assert_eq!(status, StatusCode::CREATED, "{created}");
    let id = created["data"]["id"].as_i64().unwrap();
    let detail = read(&app, id).await;
    assert_eq!(detail["component_versions"], history());
    for path in [format!("/api/posts/{id}"), "/api/posts".into(), "/api/admin/posts".into()] {
        let (status, value) = request(&app, "GET", &path, None, Some(&owner_token(true))).await;
        assert_eq!(status, StatusCode::OK, "{path}: {value}");
        assert!(!value.to_string().contains("Private old value"), "{path}");
        assert!(value.get("component_versions").is_none());
    }
    assert_eq!(
        request(&app, "GET", &format!("/api/admin/posts/{id}"), None, None).await.0,
        StatusCode::UNAUTHORIZED
    );
}
#[tokio::test]
async fn update_is_atomic_conflict_checked_and_legacy_updates_keep_history() {
    let (app, _) = test_app().await;
    let original = read(&app, 2).await;
    let revision = original["content_revision"].as_i64().unwrap();
    let body =
        json!({"expected_revision":revision,"content":"<Note>Current</Note>","component_versions":history()});
    assert_eq!(
        request(&app, "PUT", "/api/admin/posts/2", Some(body.clone()), Some(&owner_token(true))).await.0,
        StatusCode::OK
    );
    assert_eq!(
        request(&app, "PUT", "/api/admin/posts/2", Some(body), Some(&owner_token(true))).await.0,
        StatusCode::CONFLICT
    );
    let detail = read(&app, 2).await;
    assert_eq!(detail["content"], "<Note>Current</Note>");
    assert_eq!(detail["component_versions"], history());
    assert_eq!(
        request(
            &app,
            "PUT",
            "/api/admin/posts/2",
            Some(json!({"title":"Legacy client"})),
            Some(&owner_token(true))
        )
        .await
        .0,
        StatusCode::OK
    );
    assert_eq!(read(&app, 2).await["component_versions"], history());
}
#[tokio::test]
async fn malformed_history_and_missing_revision_never_change_the_document() {
    let (app, _) = test_app().await;
    let before = read(&app, 2).await;
    let revision = before["content_revision"].as_i64().unwrap();
    let mut invalid = history();
    invalid["zh-CN"][0]["active"] = json!(99);
    for body in [
        json!({"content":"bad","component_versions":history()}),
        json!({"expected_revision":revision,"content":"bad","component_versions":invalid}),
    ] {
        assert_eq!(
            request(&app, "PUT", "/api/admin/posts/2", Some(body), Some(&owner_token(true))).await.0,
            StatusCode::BAD_REQUEST
        );
        assert_eq!(read(&app, 2).await, before);
    }
}
