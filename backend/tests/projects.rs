//! A private register must not be accessible through the public page-content API.
mod common;

use axum::http::{StatusCode, header};
use common::{get, owner_token, request, request_full, test_app};
use serde_json::json;

#[tokio::test]
async fn private_facts_survive_readback_and_stale_writes() {
    let (app, _) = test_app().await;
    let path = "/api/admin/projects";
    let owner = owner_token(true);
    assert_eq!(get(&app, path).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(get(&app, "/api/pages/project_register").await.0, StatusCode::NOT_FOUND);
    let data = json!({"revision":0,"projects":[{"id":"everme","name":"Everme","objective":"","contribution":"",
        "result":"","methods":"","events":[{"occurred":"2026-11","fact":"Local validation","source":"Owner notes"}]}]});
    let (ok, headers, saved) = request_full(&app, "PUT", path, Some(data.clone()), Some(&owner)).await;
    assert_eq!(ok, StatusCode::OK);
    assert_eq!(headers[header::CACHE_CONTROL], "no-store");
    assert_eq!(saved["revision"], 1);
    assert_eq!(request(&app, "PUT", path, Some(data.clone()), Some(&owner)).await.0, StatusCode::CONFLICT);
    let mut invalid = saved.clone();
    invalid["projects"][0]["events"][0]["occurred"] = json!("2026-02-30");
    assert_eq!(request(&app, "PUT", path, Some(invalid), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(request(&app, "GET", path, None, Some(&owner)).await.1, saved);
    let minimal = json!({"revision":1,"projects":[{"id":"everme","name":"Everme"}]});
    let (ok, edited) = request(&app, "PUT", path, Some(minimal), Some(&owner)).await;
    assert_eq!(ok, StatusCode::OK);
    assert_eq!(edited["projects"][0]["events"], saved["projects"][0]["events"]);
}

#[tokio::test]
async fn a_notebook_edits_only_private_facts_and_shares_the_register_revision() {
    let (app, _) = test_app().await;
    let admin = "/api/admin/projects";
    let facts = "/api/admin/projects/first/facts";
    let owner = owner_token(true);
    let book = json!({"revision":0,"projects":[
        {"id":"first","name":"One","showcase":{"kind":"personal","summary":"Visible","links":[],"published":true}},
        {"id":"second","name":"Two","objective":"Other private info"}]});
    let initial = request(&app, "PUT", admin, Some(book), Some(&owner)).await.1;
    let public = get(&app, "/api/pages/products").await.1;
    assert_eq!(get(&app, facts).await.0, StatusCode::UNAUTHORIZED);
    let (code, headers, one) = request_full(&app, "GET", facts, None, Some(&owner)).await;
    assert_eq!(code, StatusCode::OK);
    assert_eq!(headers[header::CACHE_CONTROL], "private, no-store");
    assert_eq!(one["name"], "One");
    assert!(!one.to_string().contains("Other private info"));
    assert!(one.get("showcase").is_none());
    let event = json!({"occurred":"2026-12","fact":"Internal validation","source":"Test journal"});
    let input = json!({"revision":one["revision"],"facts":{"objective":"Private objective","contribution":"One note","result":"","methods":"","events":[event]}});
    assert_eq!(request(&app, "PUT", facts, Some(input.clone()), None).await.0, StatusCode::UNAUTHORIZED);
    let mut rejected = input.clone();
    rejected["facts"]["events"][0]["occurred"] = json!("2026-13");
    assert_eq!(request(&app, "PUT", facts, Some(rejected), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    let mut extra = input.clone();
    extra["facts"]["showcase"] = json!({"published":false});
    assert!(!request(&app, "PUT", facts, Some(extra), Some(&owner)).await.0.is_success());
    let (ok, saved) = request(&app, "PUT", facts, Some(input.clone()), Some(&owner)).await;
    assert_eq!(ok, StatusCode::OK);
    assert_eq!(saved["facts"], input["facts"]);
    assert_eq!(saved["revision"], 2);
    assert_eq!(request(&app, "PUT", facts, Some(input.clone()), Some(&owner)).await.0, StatusCode::CONFLICT);
    assert_eq!(
        request(&app, "PUT", admin, Some(initial.clone()), Some(&owner)).await.0,
        StatusCode::CONFLICT
    );
    let mut replay = input;
    replay["revision"] = json!(2);
    assert_eq!(request(&app, "PUT", facts, Some(replay), Some(&owner)).await.1, saved);
    assert_eq!(request(&app, "GET", facts, None, Some(&owner)).await.1, saved);
    let complete = request(&app, "GET", admin, None, Some(&owner)).await.1;
    assert_eq!(complete["projects"][0]["showcase"], initial["projects"][0]["showcase"]);
    assert_eq!(complete["projects"][1], initial["projects"][1]);
    assert_eq!(get(&app, "/api/pages/products").await.1, public);
    assert_eq!(
        request(&app, "GET", "/api/admin/projects/absent/facts", None, Some(&owner)).await.0,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn project_tags_are_private_and_survive_legacy_edit_and_rename() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    let path = "/api/admin/projects";
    sqlx::query("INSERT INTO tags(id,name) VALUES(951,'song'),(952,'photo')").execute(&pool).await.unwrap();
    let mut edit = json!({"revision":0,"projects":[{"id":"album","name":"Album","tag_ids":[951,952],"showcase":{"kind":"personal","summary":"Test","links":[],"published":true}}]});
    let (code, saved) = request(&app, "PUT", path, Some(edit.clone()), Some(&owner)).await;
    assert_eq!(code, StatusCode::OK, "{saved}");
    edit["revision"] = json!(1);
    edit["projects"][0]["tag_ids"] = json!([951, 951]);
    assert_eq!(request(&app, "PUT", path, Some(edit.clone()), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    edit["projects"][0].as_object_mut().unwrap().remove("tag_ids");
    let (_, updated) = request(&app, "PUT", path, Some(edit), Some(&owner)).await;
    assert_eq!(updated["projects"][0]["tag_ids"], json!([951, 952]));
    sqlx::query("UPDATE tags SET name='music' WHERE id=951").execute(&pool).await.unwrap();
    for endpoint in ["place-options", "world-content-options"] {
        let url = format!("/api/admin/pages/{endpoint}?tags=%5B%22music%22%2C%22photo%22%5D");
        let (_, page) = request(&app, "GET", &url, None, Some(&owner)).await;
        assert_eq!(page["total"], 1, "{page}");
    }
    let public = get(&app, "/api/pages/products").await.1;
    assert!(!public.to_string().contains("tag_ids"));
    sqlx::query("DELETE FROM tags WHERE id=951").execute(&pool).await.unwrap();
    assert_eq!(
        request(&app, "GET", path, None, Some(&owner)).await.1["projects"][0]["tag_ids"],
        json!([952])
    );
}
