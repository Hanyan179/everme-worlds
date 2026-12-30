mod common;
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use common::{get, owner_token, request, test_app};
use serde_json::{Value, json};
use tower::ServiceExt;

fn version(row: &Value) -> Value {
    json!({"key":row["key"],"revision":row["revision"]})
}

#[tokio::test]
async fn published_document_stages_full_edits_and_uses_one_revision_for_all_writers() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    assert_eq!(get(&app, "/api/admin/resources").await.0, StatusCode::UNAUTHORIZED);
    sqlx::query("INSERT INTO posts(id,title,content,status,slug) VALUES(861,'First','First body','published','old-title')").execute(&pool).await.unwrap();
    let path = "/api/admin/posts/861";
    let edit = json!({"status":"draft","expected_revision":1,"title":"New heading","content":"unpublished marker","slug":"new-title","tags":["test-tag"],"title_en":"Updated translation","content_en":"English"});
    let (status, body) = owner("PUT", path, Some(edit.clone())).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(owner("PUT", path, Some(edit)).await.0, StatusCode::CONFLICT);
    assert_eq!(owner("GET", path, None).await.1["title"], "New heading");
    let (s, choices) = owner("GET", "/api/admin/resources?scope=links&q=First%20body", None).await;
    assert_eq!(s, StatusCode::OK, "{choices}");
    assert_eq!(choices["items"][0]["title"], "First");
    assert_eq!(owner("GET", "/api/admin/resources?scope=product&q=marker", None).await.1["total"], 0);
    let live: (String, String, String) =
        sqlx::query_as("SELECT title,slug,status FROM posts WHERE id=861").fetch_one(&pool).await.unwrap();
    assert_eq!(live, ("First".into(), "old-title".into(), "published".into()));
    let (s, page) = owner("GET", "/api/admin/resources?status=modified&q=marker&tag=test-tag", None).await;
    assert_eq!(s, StatusCode::OK, "{page}");
    assert_eq!(page["total"], 1, "{page}");
    let v = version(&page["items"][0]);
    let (s, res) =
        owner("POST", "/api/admin/resources/batch", Some(json!({"items":[v],"action":"publish"}))).await;
    assert_eq!(s, StatusCode::OK, "{res}");
    let current = owner("GET", path, None).await.1;
    assert_eq!(current["content_en"], "English");
    assert_eq!(current["tags"], json!(["test-tag"]));
    assert_eq!(current["slug"], "new-title");
    assert!(current["working_copy"].is_null());
    assert_eq!(
        sqlx::query_scalar::<_, String>("SELECT old_slug FROM post_slug_history WHERE post_id=861")
            .fetch_one(&pool)
            .await
            .unwrap(),
        "old-title"
    );
}

#[tokio::test]
async fn explicit_asset_publication_is_atomic_and_revocable() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let id = "caab1eef0044052a88955abc00000000";
    let url = format!("/api/manuscript-images/{id}");
    let visible =
        async || app.clone().oneshot(Request::get(&url).body(Body::empty()).unwrap()).await.unwrap().status();
    sqlx::query("INSERT INTO manuscript_images(id,mime,image) VALUES(?,'image/png',X'0102')")
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    let (s, asset) =
        owner("POST", "/api/admin/resources", Some(json!({"title":"Private image","image_url":url}))).await;
    assert_eq!(s, StatusCode::OK, "{asset}");
    assert_eq!(visible().await, StatusCode::NOT_FOUND);
    let mut publish = json!({"title":"Parent","content":format!("![sample]({url})"),"status":"published"});
    let (s, blocked) = owner("POST", "/api/admin/posts", Some(publish.clone())).await;
    assert_eq!(s, StatusCode::CONFLICT, "{blocked}");
    assert_eq!(blocked["resources"][0]["key"], asset["key"]);
    assert_eq!(
        sqlx::query_scalar::<_, u32>("SELECT count(*) FROM posts WHERE title='Parent'")
            .fetch_one(&pool)
            .await
            .unwrap(),
        0
    );
    publish["confirmed_resources"] = json!([{"key":asset["key"],"revision":22}]);
    assert_eq!(owner("POST", "/api/admin/posts", Some(publish.clone())).await.0, StatusCode::CONFLICT);
    publish["confirmed_resources"] = json!([version(&asset)]);
    assert_eq!(owner("POST", "/api/admin/posts", Some(publish)).await.0, StatusCode::CREATED);
    assert_eq!(visible().await, StatusCode::OK);
    let path = format!("/api/admin/resources/{}", asset["key"].as_str().unwrap());
    let detail = request(&app, "GET", &path, None, Some(&token)).await.1;
    assert_eq!(detail["item"]["usages"], 1, "{detail}");
    let batch = "/api/admin/resources/batch";
    assert_eq!(
        owner("POST", batch, Some(json!({"action":"withdraw","items":[version(&detail["item"])]}))).await.0,
        StatusCode::OK
    );
    assert_eq!(visible().await, StatusCode::NOT_FOUND);
    assert_eq!(
        sqlx::query_scalar::<_, u32>("SELECT count(*) FROM manuscript_images WHERE id=?")
            .bind(id)
            .fetch_one(&pool)
            .await
            .unwrap(),
        1
    );
}

#[tokio::test]
async fn private_thought_and_library_item_share_filters_trash_restore_and_conflicts() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    sqlx::query("INSERT INTO thoughts(id,content,status) VALUES(862,'Original','published')")
        .execute(&pool)
        .await
        .unwrap();
    let (s, b) = owner(
        "PUT",
        "/api/admin/thoughts/862",
        Some(json!({"content":"Changed record","expected_revision":1,"save_working_copy":true})),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{b}");
    let (s, d) = owner("GET", "/api/admin/resources/thought:862", None).await;
    assert_eq!(s, StatusCode::OK, "{d}");
    assert_eq!(d["thought"]["content"], "Changed record");
    assert_eq!(
        sqlx::query_scalar::<_, String>("SELECT content FROM thoughts WHERE id=862")
            .fetch_one(&pool)
            .await
            .unwrap(),
        "Original"
    );
    let (s,item)=owner("POST","/api/admin/resources",Some(json!({"title":"Book record","entry":{"id":"","kind":"book","title":"","url":"","author":"Someone","note":"A book","published":true}}))).await;
    assert_eq!(s, StatusCode::OK, "{item}");
    assert_eq!(item["status"], "draft");
    let current = json!([version(&d["item"]), version(&item)]);
    let batch = "/api/admin/resources/batch";
    let (_, p) = owner("GET", "/api/admin/resources?q=record&page_size=1&page=2", None).await;
    assert_eq!(p["items"].as_array().unwrap().len(), 1);
    assert_eq!(p["total"], 2);
    let (s, msg) = owner("POST", batch, Some(json!({"action":"trash","items":current}))).await;
    assert_eq!(s, StatusCode::OK, "{msg}");
    let trashed = owner("GET", "/api/admin/resources?status=trashed&q=record", None).await.1;
    assert_eq!(trashed["total"], 2);
    let selected = trashed["items"].as_array().unwrap().iter().map(version).collect::<Vec<_>>();
    assert_eq!(
        owner(
            "POST",
            batch,
            Some(json!({"action":"restore","items":[selected[0],{"key":selected[1]["key"],"revision":0}]}))
        )
        .await
        .0,
        StatusCode::CONFLICT
    );
    assert_eq!(
        owner("POST", batch, Some(json!({"action":"restore","items":selected}))).await.0,
        StatusCode::OK
    );
    assert_eq!(owner("GET", "/api/admin/resources?status=draft&q=record", None).await.1["total"], 2);
}

#[tokio::test]
async fn legacy_upload_authorization_tracks_current_visibility_and_owner_preview() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let url = "/api/uploads/2026/11/111-222.png";
    sqlx::query("INSERT INTO posts(id,title,content,status) VALUES(864,'Example','![Example](/uploads/2026/11/111-222.png#meta)','draft')").execute(&pool).await.unwrap();
    assert_eq!(get(&app, url).await.0, StatusCode::NOT_FOUND);
    assert_eq!(request(&app, "GET", url, None, Some(&token)).await.0, StatusCode::NO_CONTENT);
    sqlx::query("UPDATE posts SET status='published' WHERE id=864").execute(&pool).await.unwrap();
    assert_eq!(get(&app, url).await.0, StatusCode::NO_CONTENT);
    sqlx::query("UPDATE posts SET content='removed' WHERE id=864").execute(&pool).await.unwrap();
    assert_eq!(get(&app, url).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn product_publish_checks_nested_links_once_and_follows_live_versions() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    owner("PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]}))).await;
    let (_,entry)=owner("POST","/api/admin/resources",Some(json!({"title":"Original book","entry":{"id":"","title":"","published":false,"author":"","url":"","note":"","kind":"book"}}))).await;
    let id = entry["id"].as_str().unwrap();
    let link = format!("/api/resources/resource/{id}");
    let (_,draft)=owner("POST","/api/admin/posts",Some(json!({"title":"Product note","content":format!("[book]({link})\n\n`[example](/api/resources/document/99999)`"),"status":"draft"}))).await;
    let post = &draft["data"]["id"];
    let path = "/api/admin/projects";
    let mut register = json!({"revision":0,"confirmed_resources":[],"projects":[{"id":"sample","name":"Product","objective":"","contribution":"","result":"","methods":"","events":[],"showcase":{"kind":"personal","summary":"Approved","published":true,"links":[],"documents":{"introduction":post,"related":[]}}}]});
    let (status, confirmation) = owner("PUT", path, Some(register.clone())).await;
    assert_eq!(status, StatusCode::CONFLICT, "{confirmation}");
    let dependencies = confirmation["resources"].as_array().unwrap();
    assert_eq!(dependencies.len(), 2, "{confirmation}");
    assert_eq!(get(&app, &link).await.0, StatusCode::NOT_FOUND);
    register["confirmed_resources"] = json!(dependencies.iter().map(version).collect::<Vec<_>>());
    let (s, v) = owner("PUT", path, Some(register)).await;
    assert_eq!(s, StatusCode::OK, "{v}");
    assert_eq!(get(&app, &link).await.0, StatusCode::TEMPORARY_REDIRECT);
    let key = entry["key"].as_str().unwrap();
    let detail = format!("/api/admin/resources/{key}");
    let read = request(&app, "GET", &detail, None, Some(&token)).await.1;
    assert_eq!(read["item"]["usages"], 1, "{read}");
    let (s, row) = owner(
        "POST",
        "/api/admin/resources",
        Some(json!({"target":version(&read["item"]),"title":"Revised book","entry":read["entry"]})),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{row}");
    assert_eq!(get(&app, "/api/pages/library").await.1[0]["title"], "Original book");
    assert_eq!(
        owner(
            "POST",
            "/api/admin/resources/batch",
            Some(json!({"action":"publish","items":[version(&row)]}))
        )
        .await
        .0,
        StatusCode::OK
    );
    assert_eq!(get(&app, "/api/pages/library").await.1[0]["title"], "Revised book");
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM resource_edits").fetch_one(&pool).await.unwrap(),
        0
    );
}

#[tokio::test]
async fn batch_taxonomy_changes_visible_only_after_publish_and_can_be_removed() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    sqlx::query("INSERT INTO tags(name) VALUES('shared-key')").execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO categories(id,name,slug) VALUES(9012,'Archive','resource-archive')")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO posts(id,title,content,status) VALUES(915,'Shared note','x','published')")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO thoughts(id,content,status) VALUES(916,'Shared note','draft')")
        .execute(&pool)
        .await
        .unwrap();
    let batch = "/api/admin/resources/batch";
    for action in ["category", "add_tags", "publish", "remove_tags"] {
        let rows = owner("GET", "/api/admin/resources?q=Shared%20note", None).await.1;
        let items = rows["items"].as_array().unwrap().iter().map(version).collect::<Vec<_>>();
        assert_eq!(items.len(), 2, "{rows}");
        if action == "publish" {
            assert_eq!(
                owner("GET", "/api/admin/resources?category=9012&tag=shared-key", None).await.1["total"],
                2
            );
            assert_eq!(
                sqlx::query_scalar::<_, i64>("SELECT count(*) FROM post_tags WHERE post_id=915")
                    .fetch_one(&pool)
                    .await
                    .unwrap(),
                0
            );
        }
        let (s, v) = owner(
            "POST",
            batch,
            Some(json!({"action":action,"items":items,"tags":["shared-key"],"category":"Archive"})),
        )
        .await;
        assert_eq!(s, StatusCode::OK, "{v}");
    }
    assert_eq!(owner("GET", "/api/admin/resources?tag=shared-key", None).await.1["total"], 0);
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM post_tags WHERE post_id=915")
            .fetch_one(&pool)
            .await
            .unwrap(),
        1
    );
}
#[tokio::test]
async fn published_chinese_slugs_redirect_with_an_ascii_location_and_stop_on_withdrawal() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&token)).await;
    sqlx::query(
        "INSERT INTO posts(id,title,content,slug,status) VALUES(921,'标题','内容','文档-demo','published')",
    )
    .execute(&pool)
    .await
    .unwrap();
    let path = "/api/resources/document/921";
    let (s, headers, _) = common::request_full(&app, "GET", path, None, None).await;
    assert_eq!(s, StatusCode::TEMPORARY_REDIRECT);
    assert_eq!(headers["location"], "/blog/%E6%96%87%E6%A1%A3-demo");
    assert!(headers["cache-control"].to_str().unwrap().contains("no-store"));
    sqlx::query("UPDATE posts SET status='draft' WHERE id=921").execute(&pool).await.unwrap();
    assert_eq!(get(&app, path).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn multiple_tags_match_before_paging_and_preserve_scene_visibility() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let list = async |path: &str| request(&app, "GET", path, None, Some(&token)).await;
    sqlx::raw_sql(
        "INSERT INTO tags(id,name) VALUES(913,'game'),(914,'music'),(915,'photo');
    INSERT INTO posts(id,title,content,status) VALUES(880,'First','X','published'),(881,'Second','Y','draft');
    INSERT INTO post_tags(post_id,tag_id) VALUES(880,913),(880,914),(880,915),(881,913);",
    )
    .execute(&pool)
    .await
    .unwrap();
    let query = "tags=%5B%22game%22%2C%22music%22%2C%22photo%22%5D";
    for path in
        ["/api/admin/resources", "/api/admin/pages/place-options", "/api/admin/pages/world-content-options"]
    {
        let (code, all) = list(&format!("{path}?{query}")).await;
        assert_eq!(code, StatusCode::OK, "{all}");
        assert_eq!(all["total"], 1, "{path}: {all}");
        for view in ["game", "music", "photo"] {
            let (_, by_topic) = list(&format!("{path}?media={view}&{query}")).await;
            assert_eq!(by_topic["total"], 1, "{view} {by_topic}");
        }
        let (_, any) = list(&format!("{path}?{query}&tag_mode=any&page_size=1")).await;
        assert_eq!(
            any["total"],
            if path.ends_with("world-content-options") { 1 } else { 2 },
            "{path}: {any}"
        );
        assert_eq!(list(&format!("{path}?tags=bad")).await.0, StatusCode::BAD_REQUEST);
        assert_eq!(list(&format!("{path}?tag_mode=wrong")).await.0, StatusCode::BAD_REQUEST);
    }
    let (_, second) = list(&format!("/api/admin/resources?{query}&tag_mode=any&page_size=1&page=2")).await;
    assert_eq!(second["items"].as_array().unwrap().len(), 1);
    assert_eq!(list("/api/admin/resources?tag=photo").await.1["total"], 1);
}

#[tokio::test]
async fn image_tag_assignment_is_atomic_and_media_views_overlap() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    sqlx::raw_sql("INSERT INTO tags(id,name) VALUES(991,'game'),(992,'photo');
    INSERT INTO manuscript_images(id,mime,image) VALUES('caab1eef0044052a88955abc00000000','image/png',X'0102');
    INSERT INTO thoughts(id,content,status,verb,ref_json) VALUES(1001,'Soundtrack','draft','played','{\"kind\":\"track\"}');").execute(&pool).await.unwrap();
    let path = "/api/admin/resources";
    let (code,asset)=owner("POST",path,Some(json!({"title":"A","image_url":"/api/manuscript-images/caab1eef0044052a88955abc00000000","tags":["game","photo"]}))).await;
    assert_eq!(code, StatusCode::OK, "{asset}");
    assert_eq!(asset["tags"], json!(["game", "photo"]));
    let (code, _) =
        owner("POST", path, Some(json!({"title":"B","target":version(&asset),"tags":["missing"]}))).await;
    assert_eq!(code, StatusCode::BAD_REQUEST);
    let (_, page) = owner("GET", "/api/admin/resources?media=photo&tag=game", None).await;
    assert_eq!(page["items"][0]["title"], "A", "{page}");
    for media in ["music", "game"] {
        for endpoint in ["resources", "pages/place-options", "pages/world-content-options"] {
            let url = format!("/api/admin/{endpoint}?media={media}");
            let (code, result) = request(&app, "GET", &url, None, Some(&token)).await;
            assert_eq!(code, StatusCode::OK, "{result}");
            let visible = u32::from(endpoint != "pages/world-content-options");
            let tagged_image = u32::from(endpoint == "resources" && media == "game");
            assert_eq!(result["total"], visible + tagged_image, "{result}");
        }
    }
    let (_, cleared) =
        owner("POST", path, Some(json!({"title":"C","target":version(&asset),"tags":[]}))).await;
    assert_eq!(cleared["tags"], json!([]));
}

#[tokio::test]
async fn lost_create_response_can_be_retried_without_a_second_entry() {
    let (app, _pool) = test_app().await;
    let owner = owner_token(true);
    let create = async |title: &str| {
        let data = json!({"title":title,"entry":{"id":"","title":title,"kind":"book","author":"","note":"","url":"","published":false}});
        let req = Request::post("/api/admin/resources")
            .header("authorization", format!("Bearer {owner}"))
            .header("content-type", "application/json")
            .header("Idempotency-Key", "01234567-8910-41ab-abcd-012345678901")
            .body(Body::from(data.to_string()))
            .unwrap();
        let response = app.clone().oneshot(req).await.unwrap();
        let code = response.status();
        let bytes = axum::body::to_bytes(response.into_body(), 65536).await.unwrap();
        (code, serde_json::from_slice::<Value>(&bytes).unwrap())
    };
    let (status, first) = create("book-cover-888").await;
    assert_eq!(status, StatusCode::OK, "{first}");
    assert_eq!(create("book-cover-888").await.1, first);
    assert_eq!(create("different").await.0, StatusCode::CONFLICT);
    let list = request(&app, "GET", "/api/admin/resources?q=book-cover-888", None, Some(&owner)).await.1;
    assert_eq!(list["total"], 1);
}
