mod common;
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use common::{owner_token, request, test_app};
use serde_json::json;
use tower::ServiceExt;
#[tokio::test]
async fn draft_image_follows_publication_and_last_reference() {
    let (app, pool) = test_app().await;
    let id = "2e7cb5bb0044052a88955abc00000000";
    let path = format!("/api/manuscript-images/{id}");
    sqlx::query("INSERT INTO manuscript_images(id,mime,image) VALUES (?,'image/png',X'010203')")
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();
    let public = async || {
        app.clone().oneshot(Request::get(&path).body(Body::empty()).unwrap()).await.unwrap().status()
    };
    assert_eq!(public().await, StatusCode::NOT_FOUND);
    let token = owner_token(true);
    let (status, data) = request(
        &app,
        "POST",
        "/api/admin/posts",
        Some(json!({"title":"Image reference","content":format!("![image]({path})"),"status":"draft"})),
        Some(&token),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{data}");
    let edit = format!("/api/admin/posts/{}", data["data"]["id"]);
    assert_eq!(public().await, StatusCode::NOT_FOUND);
    assert_eq!(
        request(&app, "PUT", &edit, Some(json!({"status":"published"})), Some(&token)).await.0,
        StatusCode::OK
    );
    assert_eq!(public().await, StatusCode::OK);
    assert_eq!(
        request(&app, "PUT", &edit, Some(json!({"content":"Image removed"})), Some(&token)).await.0,
        StatusCode::OK
    );
    assert_eq!(public().await, StatusCode::NOT_FOUND);
}
