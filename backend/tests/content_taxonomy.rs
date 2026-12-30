mod common;

use common::{get, owner_token, request, test_app};
use serde_json::{Value, json};

#[tokio::test]
async fn taxonomy_tree_and_shared_tags_follow_content_through_moves_and_deletion() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    let auth = Some(owner.as_str());
    let cats = "/api/admin/categories";
    let (_, root) = request(&app, "POST", cats, Some(json!({"name":"Reflection"})), auth).await;
    let root = root["id"].as_i64().unwrap();
    let (_, leaf) =
        request(&app, "POST", cats, Some(json!({"name":"Learning","parent_id":root})), auth).await;
    let leaf = leaf["id"].as_i64().unwrap();
    let (_, branch) =
        request(&app, "POST", cats, Some(json!({"name":"Design","parent_id":leaf})), auth).await;
    let branch = branch["id"].as_i64().unwrap();
    let root_url = format!("{cats}/{root}");
    let leaf_url = format!("{cats}/{leaf}");
    assert_eq!(
        request(&app, "PUT", &root_url, Some(json!({"name":"Reflection","parent_id":branch})), auth).await.0,
        409
    );
    assert_eq!(
        request(&app, "POST", cats, Some(json!({"name":"Lost","parent_id":99999})), auth).await.0,
        400
    );
    assert_eq!(request(&app, "DELETE", &leaf_url, None, auth).await.1["code"], "category_has_children");
    for status in ["published", "draft", "trashed"] {
        sqlx::query("INSERT INTO posts(title,content,category,status) VALUES('Post','body','Design',?)")
            .bind(status)
            .execute(&pool)
            .await
            .unwrap();
    }
    let (_, doc) = get(&app, "/api/posts?category=Reflection").await;
    assert_eq!(doc["pagination"]["total"], 1);
    let post = doc["posts"][0]["id"].as_i64().unwrap();
    assert_eq!(
        request(&app, "PUT", &format!("/api/admin/posts/{post}"), Some(json!({"tags":["Everme"]})), auth)
            .await
            .0,
        200
    );
    let (status, th) = request(
        &app,
        "POST",
        "/api/admin/thoughts",
        Some(json!({"content":"A thought","status":"published","category":"Design","tags":["Everme","Everme"]})),
        auth,
    )
    .await;
    assert_eq!(status, 200);
    let thought = th["id"].as_i64().unwrap();
    let thought_url = format!("/api/admin/thoughts/{thought}");
    assert_eq!(
        request(
            &app,
            "PUT",
            &thought_url,
            Some(json!({"content":"No commit","category":"unknown","tags":[]})),
            auth
        )
        .await
        .0,
        404
    );
    let (_, filtered) = get(&app, "/api/thoughts?category=Reflection&tag=Everme").await;
    assert_eq!(filtered["thoughts"].as_array().unwrap().len(), 1);
    assert_eq!(filtered["thoughts"][0]["content"], "A thought");
    assert_eq!(filtered["thoughts"][0]["tags"], json!(["Everme"]));
    let (_, tags) = get(&app, "/api/tags").await;
    let tag = tags["tags"].as_array().unwrap().iter().find(|v| v["name"] == "Everme").unwrap();
    assert_eq!((tag["post_count"].as_i64(), tag["thought_count"].as_i64()), (Some(1), Some(1)));
    let (_, current) = request(&app, "GET", cats, None, auth).await;
    let r = current.as_array().unwrap().iter().find(|r| r["id"] == root).unwrap();
    assert_eq!((r["post_count"].as_i64(), r["thought_count"].as_i64()), (Some(2), Some(1)));
    assert_eq!(request(&app, "POST", cats, Some(json!({"name":"Private folder"})), auth).await.0, 201);
    sqlx::query(
        "INSERT INTO posts(title,content,category,status) VALUES('private','body','Private folder','draft')",
    )
    .execute(&pool)
    .await
    .unwrap();
    let (_, read) = get(&app, "/api/categories").await;
    assert!(!read["categories"].as_array().unwrap().iter().any(|c| c["name"] == "Private folder"));
    let r = read["categories"].as_array().unwrap().iter().find(|r| r["id"] == root).unwrap();
    assert_eq!(r["post_count"], 1);
    assert_eq!(request(&app, "PUT", &leaf_url, Some(json!({"name":"Lessons"})), auth).await.0, 200);
    assert_eq!(get(&app, "/api/posts?category=Reflection").await.1["pagination"]["total"], 1);
    assert_eq!(
        request(&app, "PUT", &leaf_url, Some(json!({"name":"Lessons","parent_id":null})), auth).await.0,
        200
    );
    assert_eq!(get(&app, "/api/posts?category=Reflection").await.1["pagination"]["total"], 0);
    assert_eq!(request(&app, "PUT", &thought_url, Some(json!({"content":"Edited"})), auth).await.0, 200);
    let detail = format!("/api/thoughts/{thought}");
    assert_eq!(get(&app, &detail).await.1["thought"]["tags"], json!(["Everme"]));
    assert_eq!(request(&app, "DELETE", &format!("{cats}/{branch}"), None, auth).await.0, 200);
    let (_, th) = get(&app, &detail).await;
    assert_eq!(
        (th["thought"]["category"].clone(), th["thought"]["tags"].clone()),
        (Value::Null, json!(["Everme"]))
    );
    assert_eq!(
        request(&app, "PUT", &thought_url, Some(json!({"category":null,"tags":[]})), auth).await.0,
        200
    );
    assert_eq!(get(&app, &detail).await.1["thought"]["tags"], json!([]));
}
