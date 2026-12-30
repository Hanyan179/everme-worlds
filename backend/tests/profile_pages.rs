mod common;
use axum::http::StatusCode;
use common::{get, owner_token, request, test_app};
use serde_json::json;

#[tokio::test]
async fn one_chronicle_preserves_dates_and_rejects_an_edit_based_on_an_old_log() {
    let (app, _) = test_app().await;
    let auth = owner_token(true);
    let about = json!({"chapters":[{"year":"NOW","title":{"en":"Now"}}],
        "jobs":[{"period":"2020–2022","title":{"en":"Product work"},"role":{"en":"Research"}}]});
    let put = |path, body| request(&app, "PUT", path, Some(body), Some(&auth));
    assert!(put("/api/admin/pages/about", about).await.0.is_success());
    let stale = get(&app, "/api/pages/profile").await.1;
    assert!(
        put("/api/admin/pages/log", json!({"milestones":[{"date":"2026-11-05","text":{"en":"Renamed"}}]}))
            .await
            .0
            .is_success()
    );
    assert_eq!(put("/api/admin/pages/profile", stale).await.0, StatusCode::CONFLICT);
    let draft = get(&app, "/api/pages/profile").await.1;
    assert_eq!(draft["chapters"].as_array().unwrap().len(), 3);
    assert_eq!(draft["chapters"][1]["year"], "2020–2022");
    assert_eq!(draft["chapters"][2]["title"]["en"], "Renamed");
    let (status, saved) = put("/api/admin/pages/profile", draft).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(get(&app, "/api/pages/profile").await.1, saved);
    assert_eq!(get(&app, "/api/pages/log").await.1["milestones"], json!([]));
}

#[tokio::test]
async fn public_pages_expose_only_selected_fields_and_selections_stay_private() {
    let (app, _) = test_app().await;
    let token = owner_token(true);
    let put = |path, body| request(&app, "PUT", path, Some(body), Some(&token));
    assert!(put("/api/admin/site/config", json!({"disabled_pages":[]})).await.0.is_success());
    let base = json!({"id":"demo","name":"Product","objective":"private objective","contribution":"private role",
        "result":"","methods":"","events":[],"showcase":{"kind":"enterprise","summary":"Public card","links":[],"published":true}});
    let mut hidden = base.clone();
    hidden["id"] = json!("private");
    hidden["name"] = json!("Hidden product");
    hidden["showcase"]["published"] = json!(false);
    let (status, mut saved) =
        put("/api/admin/projects", json!({"revision":0,"projects":[base,hidden]})).await;
    assert_eq!(status, StatusCode::OK);
    let published = get(&app, "/api/pages/products").await.1;
    assert_eq!(published.as_array().unwrap().len(), 1);
    assert!(!published.to_string().contains("private"));
    saved["projects"][0]["showcase"]["published"] = json!(false);
    assert!(put("/api/admin/projects", saved).await.0.is_success());
    assert_eq!(get(&app, "/api/pages/products").await.1, json!([]));
    let entries = json!({"revision":0,"items":[{"id":"a","kind":"article","title":"Read me","url":"https://example.com","note":"Recommended","author":"","published":true},
      {"id":"b","kind":"book","title":"Private book","url":"","note":"","author":"","published":false}]});
    assert!(put("/api/admin/pages/library", entries.clone()).await.0.is_success());
    assert_eq!(put("/api/admin/pages/library", entries).await.0, StatusCode::CONFLICT);
    assert_eq!(get(&app, "/api/pages/library").await.1.as_array().unwrap().len(), 1);
    assert_eq!(get(&app, "/api/admin/pages/library").await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(get(&app, "/api/admin/pages/perspectives").await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(
        put("/api/admin/pages/perspectives", json!({"revision":0,"items":[{"kind":"document","id":99999}]}))
            .await
            .0,
        StatusCode::BAD_REQUEST
    );
    assert!(put("/api/admin/site/config", json!({"disabled_pages":["setup","works"]})).await.0.is_success());
    assert_eq!(get(&app, "/api/pages/library").await.0, StatusCode::NOT_FOUND);
    assert_eq!(get(&app, "/api/pages/products").await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn selectable_content_is_filtered_before_pagination_and_private_docs_stay_off_products() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    sqlx::query("INSERT INTO categories(id,name,slug) VALUES (410,'Topic','topic'),(411,'Child','child')")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE categories SET parent_id=410 WHERE id=411").execute(&pool).await.unwrap();
    for id in 100..125 {
        sqlx::query("INSERT INTO posts(id,title,content,category,status) VALUES (?,'Test doc','Notes','Child','published')").bind(id).execute(&pool).await.unwrap();
    }
    sqlx::query("INSERT INTO posts(id,title,content,status) VALUES(126,'Unlisted intro','A private manuscript','draft')").execute(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO thoughts(id,content,category_id,status) VALUES(200,'A public thought',411,'published')",
    )
    .execute(&pool)
    .await
    .unwrap();
    let (_, page) =
        request(&app, "GET", "/api/admin/pages/content-options?category=410&page=2", None, Some(&owner))
            .await;
    assert_eq!(page["total"], 26);
    assert_eq!(page["items"].as_array().unwrap().len(), 6);
    let (_, matches) =
        request(&app, "GET", "/api/admin/pages/content-options?kind=thought&q=thought", None, Some(&owner))
            .await;
    assert_eq!(matches["total"], 1);
    let (_, matches) =
        request(&app, "GET", "/api/admin/pages/content-options?q=Unlisted", None, Some(&owner)).await;
    assert_eq!(matches["total"], 0);
    let (_, matches) =
        request(&app, "GET", "/api/admin/pages/content-options?scope=product&q=Unlisted", None, Some(&owner))
            .await;
    assert_eq!(matches["total"], 1);
    let register = json!({"revision":0,"projects":[{"id":"p","name":"Product","objective":"","contribution":"","result":"","methods":"","events":[],"showcase":{"kind":"personal","summary":"Approved","published":true,"links":[],"documents":{"introduction":126,"related":[101]}}}]});
    assert_eq!(
        request(&app, "PUT", "/api/admin/projects", Some(register), Some(&owner)).await.0,
        StatusCode::OK
    );
    let (_, products) = get(&app, "/api/pages/products").await;
    assert!(products[0]["introduction"].is_null());
    assert_eq!(products[0]["related"][0]["id"], 101);
    sqlx::query(
        "UPDATE posts SET status=CASE WHEN id=126 THEN 'published' ELSE 'draft' END WHERE id IN(101,126)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let (_, products) = get(&app, "/api/pages/products").await;
    assert_eq!(products[0]["introduction"]["id"], 126);
    assert_eq!(products[0]["related"], json!([]));
}

#[tokio::test]
async fn document_gallery_tracks_old_uploads_and_rechecks_the_source_visibility() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    let photo = "/uploads/2026/11/123-123.png";
    let source = format!(
        "![Illustration]({photo}#th=t)\n\n`![code](/uploads/2026/11/code.png)`\n\n![external](https://example.com/a.jpg)\n<!-- ![hidden](/uploads/2026/11/hidden.png) -->"
    );
    sqlx::query("INSERT INTO posts(id,title,content,status) VALUES (500,'Private source',?,'draft')")
        .bind(&source)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(get(&app, "/api/admin/pages/photos").await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(get(&app, "/api/pages/photos").await.1["total"], 0);
    let (_, internal) = request(&app, "GET", "/api/admin/pages/photos", None, Some(&owner)).await;
    assert_eq!(internal["total"], 1);
    assert_eq!(internal["items"][0]["url"], photo);
    sqlx::query("UPDATE posts SET status='published' WHERE id=500").execute(&pool).await.unwrap();
    assert_eq!(get(&app, "/api/pages/photos").await.1["items"][0]["document_id"], 500);
    sqlx::query("UPDATE posts SET content='Image removed' WHERE id=500").execute(&pool).await.unwrap();
    assert_eq!(get(&app, "/api/pages/photos").await.1["total"], 0);
}
