mod common;
use axum::{Router, http::StatusCode};
use common::{get, owner_token, request, request_full, test_app};
use serde_json::{Value, json};

const ROOT: &str = "/api/admin/resources/uploads";
const PLAN: &str = "/api/admin/resources/uploads/plan";
const LOOKUP: &str = "/api/admin/resources/uploads/lookup";

fn document() -> Value {
    json!({"source":{"scope":"examples","external_id":"walk-1"},"source_version":1,"kind":"document","title":"An afternoon","content":"A synthetic private walk."})
}
fn bookmark(index: u32) -> Value {
    json!({"source":{"scope":"films","external_id":format!("clip-{index}")},
        "source_version":1,"kind":"resource","title":format!("Film {index}"),
        "entry":{"kind":"link","author":"Director","note":"Original caption",
            "url":format!("https://example.org/watch/{index}")}})
}
async fn post(app: &Router, path: &str, body: Value) -> (StatusCode, Value) {
    request(app, "POST", path, Some(body), Some(&owner_token(true))).await
}
async fn plan(app: &Router, input: &Value) -> Value {
    let (s, data) = post(app, PLAN, input.clone()).await;
    assert_eq!(s, StatusCode::OK, "{data}");
    assert_eq!(data["committed"], false);
    data
}
async fn submission(app: &Router, input: &Value) -> Value {
    let preview = plan(app, input).await;
    assert!(preview["preview_id"].is_string(), "{preview}");
    json!({"input":input,"preview_id":preview["preview_id"]})
}
async fn save(app: &Router, input: &Value) -> Value {
    let body = submission(app, input).await;
    let (s, data) = post(app, ROOT, body.clone()).await;
    assert_eq!(s, StatusCode::OK, "{data}");
    assert_eq!(data["committed"], true);
    assert_eq!(data["receipt"]["state"], "current");
    let (s2, retry) = post(app, ROOT, body).await;
    assert_eq!(s2, StatusCode::OK, "{retry}");
    assert_eq!(retry["action"], "unchanged");
    assert_eq!(retry["receipt"], data["receipt"]);
    let (s3, stored) = post(app, LOOKUP, input["source"].clone()).await;
    assert_eq!(s3, StatusCode::OK);
    assert_eq!(stored, data["receipt"]);
    data
}

#[tokio::test]
async fn bookmarks_in_one_delivery_keep_independent_receipts_and_protect_real_edits() {
    let (app, _) = test_app().await;
    let mut items = Vec::new();
    for i in 0..6 {
        let input = bookmark(i);
        let result = save(&app, &input).await;
        items.push((input, result["receipt"].clone()));
    }
    let token = owner_token(true);
    let list = |state| request(&app, "GET", state, None, Some(&token));
    assert_eq!(list("/api/admin/resources/uploads?scope=films&state=current").await.1["total"], 6);
    let (_, ordered) = list("/api/admin/resources?kind=resource").await;
    for (row, (_, receipt)) in ordered["items"].as_array().unwrap().iter().zip(items.iter().rev()) {
        assert_eq!(row["key"], receipt["key"]);
    }
    for (source, receipt) in &items {
        assert_eq!(plan(&app, source).await["action"], "unchanged");
        assert_eq!(post(&app, LOOKUP, source["source"].clone()).await.1, *receipt);
        let path = format!("/api/admin/resources/{}", receipt["key"].as_str().unwrap());
        let (_, detail) = request(&app, "GET", &path, None, Some(&token)).await;
        assert_eq!(detail["upload"], *receipt);
        assert_eq!(detail["item"]["revision"], receipt["revision"]);
    }
    let (a, first) = &items[0];
    let mut next = a.clone();
    next["source_version"] = json!(2);
    let pending = submission(&app, &next).await;
    let edit = json!({"target":{"key":first["key"],"revision":first["revision"]},"title":"Manual",
       "entry":{"id":"","title":"Manual","kind":"link","url":a["entry"]["url"],"author":"Director","note":"Local edit","published":false}});
    assert_eq!(post(&app, "/api/admin/resources", edit.clone()).await.0, StatusCode::OK);
    assert_eq!(post(&app, "/api/admin/resources", edit).await.0, StatusCode::CONFLICT);
    assert_eq!(post(&app, ROOT, pending).await.0, StatusCode::CONFLICT);
    assert_eq!(plan(&app, &next).await["reason"], "edited");
    let mut second = items[1].0.clone();
    second["source_version"] = json!(2);
    second["entry"]["note"] = json!("Another cut");
    assert_eq!(save(&app, &second).await["receipt"]["key"], items[1].1["key"]);
    assert_eq!(list("/api/admin/resources/uploads?scope=films&state=edited").await.1["total"], 1);
    assert_eq!(list("/api/admin/resources/uploads?scope=films&state=current").await.1["total"], 5);
    let (_, all) = list("/api/admin/pages/library").await;
    assert_eq!(all["items"].as_array().unwrap().len(), 6);
    assert_eq!(all["items"][5]["note"], "Local edit");
}

#[tokio::test]
async fn legacy_bookmark_recovery_requires_the_complete_content_and_labels() {
    use everme_backend::handlers::resources::uploads::initialize_bookmarks;
    let (app, pool) = test_app().await;
    sqlx::raw_sql(
        "INSERT INTO categories(id,name,slug) VALUES(921,'Films','films');
        INSERT INTO tags(id,name) VALUES(901,'Scenes'),(902,'Day');",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut entries = Vec::new();
    for i in 0..7 {
        let mut input = bookmark(i);
        if i > 0 {
            input["category"] = json!("Films");
            input["tags"] = json!(["Scenes", "Day"]);
        }
        let rec = save(&app, &input).await;
        entries.push((input, rec["receipt"].clone()));
    }
    // Before the upgrade, all bookmarks reported the revision of the list.
    // Only two here have the exact bytes and assignments of their receipts.
    sqlx::raw_sql(
        "UPDATE resource_meta SET bookmark_revision=NULL,bookmark_updated_at=NULL;
        UPDATE page_content SET value=json_set(value,'$.revision',18,
            '$.items[4].note','Owner note','$.items[3].url','https://example.org/other',
            '$.items[2].author','Owner') WHERE key='reading_library';
        UPDATE resource_meta SET category_id=NULL WHERE key=(SELECT value->>'$.key' FROM page_content
            WHERE key GLOB 'private_upload_*' AND value->>'$.external_id'='clip-5');
        DELETE FROM resource_tags WHERE tag_id=902 AND key=(SELECT value->>'$.key' FROM page_content
            WHERE key GLOB 'private_upload_*' AND value->>'$.external_id'='clip-6');",
    )
    .execute(&pool)
    .await
    .unwrap();
    let read = || {
        sqlx::query_as::<_, (String, String, String)>(
            "SELECT key,value,updated_at FROM page_content ORDER BY key",
        )
        .fetch_all(&pool)
    };
    let original = read().await.unwrap();
    assert_eq!(plan(&app, &entries[0].0).await["reason"], "edited");
    initialize_bookmarks(&pool).await.unwrap();
    initialize_bookmarks(&pool).await.unwrap();
    assert_eq!(read().await.unwrap(), original);
    for (i, (input, receipt)) in entries.iter().enumerate() {
        let preview = plan(&app, input).await;
        if i < 2 {
            assert_eq!(preview["action"], "unchanged");
            assert_eq!(preview["receipt"], *receipt);
        } else {
            assert_eq!(preview["reason"], "edited", "{i}");
            assert_eq!(preview["receipt"]["current_revision"], 18);
        }
    }
}

#[tokio::test]
async fn reordering_and_taxonomy_changes_only_invalidate_the_touched_bookmarks() {
    let (app, pool) = test_app().await;
    sqlx::raw_sql(
        "INSERT INTO categories(id,name,slug) VALUES(921,'Films','films');
        INSERT INTO tags(id,name) VALUES(901,'Scenes');",
    )
    .execute(&pool)
    .await
    .unwrap();
    let token = owner_token(true);
    let auth = |method, path, body| request(&app, method, path, body, Some(&token));
    let mut first = bookmark(1);
    first["tags"] = json!(["Scenes"]);
    let mut second = bookmark(2);
    second["category"] = json!("Films");
    let third = bookmark(3);
    let fourth = bookmark(4);
    for input in [&first, &second, &third, &fourth] {
        save(&app, input).await;
    }
    let library = "/api/admin/pages/library";
    let (_, mut all) = auth("GET", library, None).await;
    all["items"].as_array_mut().unwrap().reverse();
    assert_eq!(auth("PUT", library, Some(all.clone())).await.0, StatusCode::OK);
    assert_eq!(auth("PUT", library, Some(all)).await.0, StatusCode::CONFLICT);
    for input in [&first, &second, &third, &fourth] {
        assert_eq!(plan(&app, input).await["action"], "unchanged");
    }
    assert_eq!(auth("PUT", "/api/admin/tags/901", Some(json!({"name":"Shots"}))).await.0, StatusCode::OK);
    assert_eq!(plan(&app, &first).await["reason"], "edited");
    assert_eq!(plan(&app, &second).await["action"], "unchanged");
    assert_eq!(
        auth("PUT", "/api/admin/categories/921", Some(json!({"name":"Footage"}))).await.0,
        StatusCode::OK
    );
    assert_eq!(plan(&app, &second).await["reason"], "edited");
    let (_, mut all) = auth("GET", library, None).await;
    all["items"][2]["note"] = json!("Changed in whole-list editor");
    assert_eq!(auth("PUT", library, Some(all)).await.0, StatusCode::OK);
    assert_eq!(plan(&app, &third).await["reason"], "edited");
    assert_eq!(plan(&app, &fourth).await["action"], "unchanged");
}

#[tokio::test]
async fn every_writer_reuses_its_key_and_preserves_omitted_labels() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    sqlx::raw_sql("INSERT INTO categories(id,name,slug) VALUES(921,'Source folder','source-folder');
        INSERT INTO tags(id,name) VALUES(901,'Tide'),(902,'Sea');
        INSERT INTO manuscript_images(id,mime,image) VALUES('1234567890abcdef1234567890abcdef','image/png',X'01');")
        .execute(&pool).await.unwrap();
    for (i,mut item) in [
        document(),
        json!({"kind":"thought","content":"On the shore"}),
        json!({"kind":"resource","title":"Look up","entry":{"kind":"book","author":"Editor","note":"My note"}}),
        json!({"kind":"image","title":"Sunset","image_url":"/api/manuscript-images/1234567890abcdef1234567890abcdef"})
    ].into_iter().enumerate(){
        item["source"]=json!({"scope":"examples","external_id":format!("item-{i}")});
        item["source_version"]=json!(1);
        item["category"]=json!("Source folder");
        item["tags"]=json!(["Tide","Sea"]);
        let first=save(&app,&item).await;
        assert_eq!(first["action"],"create");
        item["tags"]=json!(["Sea","Tide"]);
        assert_eq!(plan(&app,&item).await["action"],"unchanged");
        item["source_version"]=json!(2);
        if item["kind"]=="thought" {item["content"]=json!("A revised observation");}
        else {item["title"]=json!("New title");}
        item.as_object_mut().unwrap().remove("tags");
        item.as_object_mut().unwrap().remove("category");
        let next=save(&app,&item).await;
        assert_eq!(next["action"],"update");
        let receipt=&next["receipt"];
        assert_eq!(first["receipt"]["key"],receipt["key"]);
        assert!(first["receipt"]["revision"].as_u64()<receipt["revision"].as_u64());
        let path=format!("/api/admin/resources/{}",receipt["key"].as_str().unwrap());
        let (_,view)=request(&app,"GET",&path,None,Some(&token)).await;
        assert_eq!(view["item"]["category"],"Source folder");
        assert_eq!(view["item"]["tags"].as_array().unwrap().len(),2);
        assert_eq!(view["upload"],*receipt);
        assert_eq!(view["item"]["status"],"draft");
        if item["kind"]=="thought"{assert_eq!(view["thought"]["content"],item["content"]);}
        else{assert_eq!(view["item"]["title"],item["title"]);}
    }
    let (_, head, result) = request_full(&app, "GET", ROOT, None, Some(&token)).await;
    assert!(head["cache-control"].to_str().unwrap().contains("no-store"));
    assert_eq!(result["total"], 4);
    let shown = result.to_string();
    for secret in [
        "New title",
        "A synthetic private walk.",
        "Tide",
        "My note",
        "digest",
        "preview_id",
        "manuscript-images",
    ] {
        assert!(!shown.contains(secret), "{secret}");
    }
}

#[tokio::test]
async fn human_or_late_changes_never_overwrite_or_resurrect_a_draft() {
    let (app, pool) = test_app().await;
    let mut input = document();
    let first = save(&app, &input).await;
    let id = first["receipt"]["key"].as_str().unwrap().strip_prefix("document:").unwrap();
    input["content"] = json!("Different");
    assert_eq!(plan(&app, &input).await["reason"], "version_mismatch");
    input["source_version"] = json!(3);
    let updated = save(&app, &input).await;
    assert_eq!(plan(&app, &document()).await["reason"], "older_version");
    input["source_version"] = json!(4);
    let pending = submission(&app, &input).await;
    let token = owner_token(true);
    let (s,_)=request(&app,"PUT",&format!("/api/admin/posts/{id}"),Some(json!({
        "content":"Handwritten edit", "expected_revision":updated["receipt"]["revision"],"save_working_copy":true
    })),Some(&token)).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(post(&app, ROOT, pending).await.0, StatusCode::CONFLICT);
    assert_eq!(plan(&app, &input).await["reason"], "edited");
    let (_, row) = post(&app, LOOKUP, input["source"].clone()).await;
    assert_eq!(row["state"], "edited");
    assert_eq!(row["source_version"], 3);
    assert_eq!(
        sqlx::query_scalar::<_, String>("SELECT content FROM posts WHERE id=?")
            .bind(id)
            .fetch_one(&pool)
            .await
            .unwrap(),
        "Handwritten edit"
    );
    sqlx::query("UPDATE posts SET status='published' WHERE id=?").bind(id).execute(&pool).await.unwrap();
    assert_eq!(plan(&app, &input).await["reason"], "unavailable");
    sqlx::query("DELETE FROM posts WHERE id=?").bind(id).execute(&pool).await.unwrap();
    assert_eq!(plan(&app, &input).await["reason"], "unavailable");
    assert_eq!(post(&app, LOOKUP, input["source"].clone()).await.1["current_revision"], Value::Null);
}

#[tokio::test]
async fn source_and_revision_are_bound_and_concurrent_creates_do_not_duplicate() {
    let (app, pool) = test_app().await;
    let mut input = document();
    let body = submission(&app, &input).await;
    let mut changed = body.clone();
    changed["input"]["content"] = json!("Changed after preview");
    assert_eq!(post(&app, ROOT, changed).await.0, StatusCode::CONFLICT);
    assert_eq!(post(&app, LOOKUP, input["source"].clone()).await.1, Value::Null);
    let (left, right) = tokio::join!(post(&app, ROOT, body.clone()), post(&app, ROOT, body));
    assert!(left.0 == StatusCode::OK || right.0 == StatusCode::OK);
    for (status, _) in [left, right] {
        assert!(matches!(status, StatusCode::OK | StatusCode::CONFLICT));
    }
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM posts WHERE title='An afternoon'")
            .fetch_one(&pool)
            .await
            .unwrap(),
        1
    );
    assert_eq!(plan(&app, &input).await["action"], "unchanged");
    input["kind"] = json!("thought");
    input.as_object_mut().unwrap().remove("title");
    assert_eq!(plan(&app, &input).await["reason"], "kind_changed");
    input["source"]["scope"] = json!("different");
    assert_eq!(plan(&app, &input).await["action"], "create");
    input["category"] = json!("Missing folder");
    assert_eq!(plan(&app, &input).await["reason"], "missing_label");
    sqlx::query("INSERT INTO categories(id,name,slug) VALUES(915,'Missing folder','missing-folder')")
        .execute(&pool)
        .await
        .unwrap();
    let stale = submission(&app, &input).await;
    sqlx::raw_sql("DELETE FROM categories WHERE id=915;INSERT INTO categories(id,name,slug) VALUES(916,'Missing folder','missing-folder');").execute(&pool).await.unwrap();
    assert_eq!(post(&app, ROOT, stale).await.0, StatusCode::CONFLICT);
}

#[tokio::test]
async fn upload_roles_unknown_fields_secrets_and_private_receipts() {
    let (app, pool) = test_app().await;
    let input = document();
    for (method, path) in [("GET", ROOT), ("POST", ROOT), ("POST", PLAN), ("POST", LOOKUP)] {
        let (s, h, _) = request_full(&app, method, path, None, None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        assert!(h["cache-control"].to_str().unwrap().contains("no-store"));
    }
    for (field, value) in [
        ("source", json!({"scope":"file","external_id":"/private/path"})),
        ("content", json!("api_key=example-only-value")),
        ("status", json!("published")),
        ("source_version", json!(0)),
        ("content", json!("")),
        ("tags", json!(["label", "label"])),
        ("file", json!("a.md")),
        ("scene_id", json!("x")),
    ] {
        let mut bad = input.clone();
        bad[field] = value;
        assert!(!post(&app, PLAN, bad).await.0.is_success(), "{field}");
    }
    let rec = save(&app, &input).await;
    let key = rec["receipt"]["key"].as_str().unwrap();
    let slot =
        sqlx::query_scalar::<_, String>("SELECT key FROM page_content WHERE key GLOB 'private_upload_*'")
            .fetch_one(&pool)
            .await
            .unwrap();
    let value = sqlx::query_scalar::<_, String>("SELECT value FROM page_content WHERE key=?")
        .bind(&slot)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(!value.contains("synthetic private"));
    assert_eq!(get(&app, &format!("/api/pages/{slot}")).await.0, StatusCode::NOT_FOUND);
    assert_eq!(
        get(&app, &format!("/api/resources/document/{}", key.strip_prefix("document:").unwrap())).await.0,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn history_tracks_the_current_scene_not_a_snapshot_and_filters_changes() {
    let (app, _) = test_app().await;
    let token = owner_token(true);
    let auth = |method, path, body| request(&app, method, path, body, Some(&token));
    let input = document();
    let stored = save(&app, &input).await;
    let receipt = &stored["receipt"];
    let key = receipt["key"].as_str().unwrap();
    let id = "fafafafafafafafafafafafafafafafa";
    let scene = json!({"name":"Seasonal notes","summary":"","id":id,"revision":0,"place":"coast","look":"","keys":[],
     "rule":{"category_id":null,"tag_ids":[],"match_any":false,"kind":"document","media":"","status":"draft","q":"synthetic private walk","limit":10,"untagged":false}});
    let (code, preview) = post(&app, "/api/admin/scenes/preview", scene).await;
    assert_eq!(code, StatusCode::OK);
    assert_eq!(preview["total"], 1);
    let write = json!({"scene":preview["scene"],"selection":[{"key":key,"revision":receipt["revision"]}]});
    let route = format!("/api/admin/scenes/{id}");
    assert_eq!(auth("PUT", &route, Some(write)).await.0, StatusCode::OK);
    let (_, found) = auth("GET", "/api/admin/resources/uploads?q=WALK&state=current&page=3", None).await;
    assert_eq!(found["page"], 1);
    assert_eq!(found["total"], 1);
    assert_eq!(found["scenes"][key][0]["id"], id);
    assert!(!found.to_string().contains("synthetic private walk"));
    assert_eq!(auth("GET", "/api/admin/resources/uploads?q=elsewhere", None).await.1["total"], 0);
    let path = format!("/api/admin/posts/{}", key.strip_prefix("document:").unwrap());
    let edit =
        json!({"content":"Edited locally","save_working_copy":true,"expected_revision":receipt["revision"]});
    assert_eq!(auth("PUT", &path, Some(edit)).await.0, StatusCode::OK);
    let (_, after) = auth("GET", "/api/admin/resources/uploads?q=examples&state=edited", None).await;
    assert_eq!(after["total"], 1);
    assert_eq!(after["scenes"][key], json!([]));
    assert_eq!(auth("GET", "/api/admin/resources/uploads?state=current", None).await.1["total"], 0);
    assert_eq!(
        auth("GET", "/api/admin/resources/uploads?state=guess", None).await.0,
        StatusCode::BAD_REQUEST
    );
}

#[tokio::test]
async fn scope_filter_is_exact_and_page_boundaries_do_not_mix_sources() {
    let (app, _) = test_app().await;
    let token = owner_token(true);
    let list = |path| request(&app, "GET", path, None, Some(&token));
    for n in 0..13 {
        let scope = match n {
            11 => "Album",
            12 => "album-more",
            _ => "album",
        };
        let input = json!({
            "kind":"thought", "content":"Quiet", "source_version":1,
            "source":{"scope":scope, "external_id":format!("album-{n}")}
        });
        save(&app, &input).await;
    }
    let (_, first) = list("/api/admin/resources/uploads?scope=album").await;
    let (_, last) = list("/api/admin/resources/uploads?scope=album&state=current&page=2").await;
    assert_eq!(first["total"], 11);
    assert_eq!(last["total"], 11);
    let rows = first["items"].as_array().unwrap().iter().chain(last["items"].as_array().unwrap());
    let mut keys = std::collections::HashSet::new();
    for r in rows {
        assert_eq!(r["scope"], "album");
        assert!(keys.insert(r["external_id"].as_str().unwrap()));
    }
    assert_eq!(keys.len(), 11);
    assert_eq!(list("/api/admin/resources/uploads?scope=Album").await.1["total"], 1);
    assert_eq!(list("/api/admin/resources/uploads?scope=alb").await.1["total"], 0);
    for url in ["/api/admin/resources/uploads?scope=", "/api/admin/resources/uploads?scope=bad/path"] {
        assert_eq!(list(url).await.0, StatusCode::BAD_REQUEST);
    }
}
