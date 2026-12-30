mod common;

use axum::http::StatusCode;
use common::{get, owner_token, request, test_app};
use serde_json::json;

#[tokio::test]
async fn owner_imports_one_private_draft_even_when_retried_concurrently() {
    let (app, pool) = test_app().await;
    let path = "/api/admin/posts/import";
    let doc = json!({"title":"A shared note", "format":"markdown", "content":"# A shared note\n\nOriginal."});
    let token = owner_token(true);
    assert_eq!(request(&app, "POST", path, Some(doc.clone()), None).await.0, StatusCode::UNAUTHORIZED);
    sqlx::query("INSERT INTO oauth_users(id,provider,provider_id,display_name,role) VALUES(71,'github','import-admin','Admin','ADMIN')")
        .execute(&pool).await.unwrap();
    let now = everme_backend::util::now_secs();
    let other = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({"userId":71,"provider":"github","iat":now,"exp":now+3600}),
        &jsonwebtoken::EncodingKey::from_secret(common::TEST_SECRET.as_bytes()),
    )
    .unwrap();
    assert_eq!(request(&app, "POST", path, Some(doc.clone()), Some(&other)).await.0, StatusCode::FORBIDDEN);
    let (left, right) = tokio::join!(
        request(&app, "POST", path, Some(doc.clone()), Some(&token)),
        request(&app, "POST", path, Some(doc.clone()), Some(&token)),
    );
    let id = left.1["data"]["id"].as_i64().unwrap();
    assert_eq!(right.1["data"]["id"], id);
    let mut statuses = [left.0, right.0];
    statuses.sort();
    assert_eq!(statuses, [StatusCode::OK, StatusCode::CREATED]);
    assert_ne!(left.1["data"]["reused"], right.1["data"]["reused"]);
    let (_, draft) = request(&app, "GET", &format!("/api/admin/posts/{id}"), None, Some(&token)).await;
    assert_eq!(draft["status"], "draft");
    assert_eq!(draft["content"], doc["content"]);
    assert_eq!(get(&app, &format!("/api/posts/{id}")).await.0, StatusCode::NOT_FOUND);
    for invalid in [json!({"status":"published"}), json!({"content":" "}), json!({"format":"html"})] {
        let mut body = doc.clone();
        body.as_object_mut().unwrap().extend(invalid.as_object().unwrap().clone());
        assert!(request(&app, "POST", path, Some(body), Some(&token)).await.0.is_client_error());
    }
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM posts WHERE title='A shared note'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 1);
}
