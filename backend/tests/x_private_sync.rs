mod common;
use common::{get, owner_token, request, test_app};
use serde_json::json;
#[tokio::test]
async fn imported_items_are_private_idempotent_and_survive_editor_decisions() {
    let (app, db) = test_app().await;
    let token = owner_token(true);
    let auth = Some(token.as_str());
    let create = "/api/admin/thoughts/import";
    let original =
        json!({"url":"https://x.com/example/status/123","published_at":"2020-04-02T08:31:54+08:00"});
    let mut input = json!({"content":"private-x-marker","x_source":original});
    assert_eq!(request(&app, "POST", create, Some(input.clone()), None).await.0, 401);
    let (_, r) = request(&app, "POST", create, Some(input.clone()), auth).await;
    let id = r["data"]["id"].as_i64().unwrap();
    let path = format!("/api/thoughts/{id}");
    let edit = format!("/api/admin/thoughts/{id}");
    assert_eq!(get(&app, &path).await.0, 404);
    for url in ["/api/thoughts", "/api/home/digest", "/api/thoughts/rss"] {
        let (status, v) = get(&app, url).await;
        assert!(status.is_success(), "{url} {status}");
        assert!(!v.to_string().contains("private-x-marker"));
    }
    let (_, rows) = request(&app, "GET", "/api/admin/thoughts?status=draft", None, auth).await;
    let draft = &rows["thoughts"][0];
    assert_eq!(draft["id"], id);
    assert_eq!(draft["created_at"], "2020-04-02 00:31:54");
    assert_eq!(draft["content_origin"]["platform"], "x");
    assert_eq!(draft["content_origin"]["url"], original["url"]);
    assert_eq!(
        request(&app, "POST", create, Some(input.clone()), auth).await.1["data"]["sync_result"],
        "unchanged"
    );
    input["content"] = json!("revised source");
    assert_eq!(
        request(&app, "POST", create, Some(input.clone()), auth).await.1["data"]["sync_result"],
        "updated"
    );
    assert!(request(&app, "PUT", &edit, Some(json!({"content":"human text"})), auth).await.0.is_success());
    input["content"] = json!("later revision");
    assert_eq!(
        request(&app, "POST", create, Some(input.clone()), auth).await.1["data"]["sync_result"],
        "needs_review"
    );
    assert!(request(&app, "PUT", &edit, Some(json!({"status":"published"})), auth).await.0.is_success());
    assert_eq!(get(&app, &path).await.1["thought"]["content"], "human text");
    assert!(request(&app, "PUT", &edit, Some(json!({"status":"draft"})), auth).await.0.is_success());
    assert_eq!(get(&app, &path).await.0, 404);
    let comment = format!("{path}/comments");
    assert_eq!(
        request(&app, "POST", &comment, Some(json!({"author":"a","content":"private interaction"})), None)
            .await
            .0,
        404
    );
    assert!(request(&app, "DELETE", &edit, None, auth).await.0.is_success());
    assert_eq!(request(&app, "POST", create, Some(input), auth).await.1["data"]["sync_result"], "removed");
    let art = "/api/admin/posts/import";
    let mut doc = json!({"title":"X article","content":"Original body","format":"markdown","x_source":{"url":"https://x.com/example/status/323","original_id":"321","published_at":"2020-04-02T00:31:00Z"}});
    let (status, r) = request(&app, "POST", art, Some(doc.clone()), auth).await;
    assert_eq!(status, 201);
    let docid = r["data"]["id"].as_i64().unwrap();
    let docedit = format!("/api/admin/posts/{docid}");
    let (_, saved) = request(&app, "GET", &docedit, None, auth).await;
    assert_eq!(saved["status"], "draft");
    assert_eq!(saved["created_at"], "2020-04-02 00:31:00");
    assert_eq!(get(&app, &format!("/api/posts/{}", saved["slug"].as_str().unwrap())).await.0, 404);
    doc["content"] = json!("Revised body");
    assert_eq!(request(&app, "POST", art, Some(doc.clone()), auth).await.1["data"]["sync_result"], "updated");
    assert!(
        request(&app, "PUT", &docedit, Some(json!({"content":"manually edited"})), auth).await.0.is_success()
    );
    doc["content"] = json!("third version");
    assert_eq!(request(&app, "POST", art, Some(doc), auth).await.1["data"]["sync_result"], "needs_review");
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM x_imports").fetch_one(&db).await.unwrap(),
        2
    );
}
