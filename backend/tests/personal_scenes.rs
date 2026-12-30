mod common;

use axum::http::StatusCode;
use common::{get, owner_token, request, request_full, test_app};
use serde_json::{Value, json};

const BASE: &str = "/api/admin/scenes";
const PREVIEW: &str = "/api/admin/scenes/preview";
const ID: &str = "1234567890abcdef1234567890abcdef";
const PATH: &str = "/api/admin/scenes/1234567890abcdef1234567890abcdef";
const PLAN: &str = "/api/admin/resources/organize/plan";
const ORGANIZE: &str = "/api/admin/resources/organize";
const INVENTORY: &str = "/api/admin/resources/inventory";

fn manual() -> Value {
    json!({"id":ID,"name":"Field notes","summary":"Private studio","place":"coast","look":"look-night-drift","revision":0,
        "keys":["image:sample","recording:912","document:910"],"rule":null})
}
fn automatic() -> Value {
    let mut s = manual();
    s["keys"] = json!([]);
    s["rule"] = json!({"category_id":900,"tag_ids":[],"match_any":false,"kind":"","status":"","media":"","q":"","limit":8,"untagged":false});
    s
}
fn versions(rows: &Value) -> Value {
    Value::Array(
        rows.as_array().unwrap().iter().map(|v| json!({"key":v["key"],"revision":v["revision"]})).collect(),
    )
}
fn save(preview: &Value) -> Value {
    json!({"scene":preview["scene"],"selection":versions(&preview["items"])})
}

async fn seed(pool: &sqlx::SqlitePool) {
    sqlx::raw_sql(r#"UPDATE posts SET category='技術' WHERE id=2; INSERT INTO categories(id,name,slug,parent_id) VALUES(900,'Reports','reports',NULL),(901,'Briefs','briefs',900);
      INSERT INTO tags(id,name) VALUES(909,'Journey'),(910,'Maps');
      INSERT INTO posts(id,title,content,status) VALUES(910,'Visit','Private body','draft'),(913,'News','Public','published');
      INSERT INTO thoughts(id,content,status) VALUES(911,'Observation','draft');
      INSERT INTO recordings(id,scope,external_id,source_version,source_title) VALUES(912,'lab','12',1,'Recording');
      INSERT INTO resource_assets(id,url,title) VALUES('sample','/uploads/sample.jpg','Landscape');
      INSERT OR REPLACE INTO page_content(key,value) VALUES('reading_library','{"revision":1,"items":[{"id":"ref1","kind":"book","title":"Reference","note":"Field guide","author":"","url":"","published":false}]}');
    "#).execute(pool).await.unwrap();
}

#[tokio::test]
async fn organization_is_draft_only_atomic_and_shared_across_all_five_types() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    let draft = "/api/admin/resources?status=draft&untagged=true&category=0";
    let (_, page) = owner("GET", draft, None).await;
    assert_eq!(page["total"], 5, "{page}");
    let mut change = json!({"items":versions(&page["items"]),"action":"category","category":"Briefs"});
    let (status, report) = owner("POST", PLAN, Some(change.clone())).await;
    assert_eq!(status, StatusCode::OK, "{report}");
    assert_eq!(report["updated"], 0);
    assert_eq!(report["verified"], false);
    assert_eq!(report["changes"][0]["category"], "Briefs");
    let mut stale = change.clone();
    stale["items"][4]["revision"] = json!(889);
    assert_eq!(owner("POST", ORGANIZE, Some(stale)).await.0, StatusCode::CONFLICT);
    let mut published = change.clone();
    published["items"][4] = json!({"key":"document:913","revision":1});
    assert_eq!(owner("POST", ORGANIZE, Some(published)).await.0, StatusCode::CONFLICT);
    let mut unsafe_change = change.clone();
    unsafe_change["action"] = json!("publish");
    assert!(owner("POST", ORGANIZE, Some(unsafe_change)).await.0.is_client_error());
    assert_eq!(owner("GET", draft, None).await.1["total"], 5);
    let (status, done) = owner("POST", ORGANIZE, Some(change.clone())).await;
    assert_eq!(status, StatusCode::OK, "{done}");
    assert_eq!(done["updated"], 5);
    assert_eq!(done["verified"], true);
    assert_eq!(owner("POST", ORGANIZE, Some(change.clone())).await.0, StatusCode::CONFLICT);
    change["items"] = versions(&done["changes"]);
    let (_, repeated) = owner("POST", ORGANIZE, Some(change.clone())).await;
    assert_eq!(repeated["updated"], 0);
    assert_eq!(versions(&repeated["changes"]), change["items"]);
    assert_eq!(owner("GET", "/api/admin/resources?category=900", None).await.1["total"], 5);
    let tags = json!({"items":change["items"],"action":"add_tags","tags":["Journey"]});
    let (status, added) = owner("POST", ORGANIZE, Some(tags)).await;
    assert_eq!(status, StatusCode::OK, "{added}");
    assert_eq!(added["updated"], 5);
    let (status, inv) = owner("GET", INVENTORY, None).await;
    assert_eq!(status, StatusCode::OK, "{inv}");
    assert_eq!(inv["kinds"].as_array().unwrap().len(), 5);
    assert_eq!(inv["categories"].as_array().unwrap().iter().find(|r| r["id"] == 900).unwrap()["total"], 5);
    assert_eq!(inv["tags"].as_array().unwrap().iter().find(|v| v["id"] == 909).unwrap()["total"], 5);
    assert_eq!(
        owner("GET", "/api/admin/resources?untagged=true&status=draft&category=900", None).await.1["total"],
        0
    );
    for (path, term) in [("/api/categories", "Briefs"), ("/api/tags", "Journey")] {
        assert!(!get(&app, path).await.1.to_string().contains(term));
    }
}

#[tokio::test]
async fn named_collection_is_private_ordered_and_version_checked() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    for (method, path) in [
        ("GET", BASE),
        ("GET", INVENTORY),
        ("GET", PATH),
        ("POST", PLAN),
        ("POST", ORGANIZE),
        ("POST", PREVIEW),
        ("PUT", PATH),
        ("DELETE", PATH),
    ] {
        assert_eq!(
            request(&app, method, path, None, None).await.0,
            StatusCode::UNAUTHORIZED,
            "{method} {path}"
        );
    }
    let (status, preview) = owner("POST", PREVIEW, Some(manual())).await;
    assert_eq!(status, StatusCode::OK, "{preview}");
    assert_eq!(preview["items"][1]["kind"], "recording");
    assert!(!preview.to_string().contains("Private body"));
    assert!(!preview.to_string().contains("sample.jpg"));
    assert_eq!(owner("GET", PATH, None).await.0, StatusCode::NOT_FOUND);
    let mut wrong_order = save(&preview);
    wrong_order["selection"].as_array_mut().unwrap().reverse();
    assert_eq!(owner("PUT", PATH, Some(wrong_order)).await.0, StatusCode::CONFLICT);
    sqlx::query("UPDATE posts SET content='Owner correction' WHERE id=910").execute(&pool).await.unwrap();
    assert_eq!(owner("PUT", PATH, Some(save(&preview))).await.0, StatusCode::CONFLICT);
    let (_, checked) = owner("POST", PREVIEW, Some(manual())).await;
    let (status, created) = owner("PUT", PATH, Some(save(&checked))).await;
    assert_eq!(status, StatusCode::OK, "{created}");
    assert_eq!(created["scene"]["revision"], 1);
    assert_eq!(created["applied"], true);
    let (_, again) = owner("PUT", PATH, Some(save(&checked))).await;
    assert_eq!(again["applied"], false);
    assert_eq!(again["scene"]["revision"], 1);
    let (status, headers, index) = request_full(&app, "GET", BASE, None, Some(&token)).await;
    assert_eq!(status, StatusCode::OK);
    assert!(headers["cache-control"].to_str().unwrap().contains("no-store"));
    assert_eq!(index["scenes"][0]["count"], 3);
    assert_eq!(index["looks"]["look-night-drift"]["place"], "coast");
    let (_, r) = owner("GET", "/api/admin/resources/recording:912", None).await;
    assert_eq!(r["used_by"][0]["source"], format!("scene:{ID}"), "{r}");
    let mut revised = save(&created);
    revised["scene"]["name"] = json!("Second draft");
    assert_eq!(owner("PUT", PATH, Some(revised)).await.1["scene"]["revision"], 2);
    let mut stale = save(&created);
    stale["scene"]["name"] = json!("Stale");
    assert_eq!(owner("PUT", PATH, Some(stale)).await.0, StatusCode::CONFLICT);
    assert_eq!(
        owner("DELETE", "/api/admin/scenes/1234567890abcdef1234567890abcdef?revision=1", None).await.0,
        StatusCode::CONFLICT
    );
    assert_eq!(
        owner("DELETE", "/api/admin/scenes/1234567890abcdef1234567890abcdef?revision=2", None).await.0,
        StatusCode::OK
    );
    assert_eq!(owner("PUT", PATH, Some(save(&checked))).await.0, StatusCode::CONFLICT);
    assert_eq!(owner("GET", PATH, None).await.0, StatusCode::NOT_FOUND);
    assert_eq!(owner("GET", "/api/admin/resources/image:sample", None).await.1["item"]["usages"], 0);
}

#[tokio::test]
async fn live_filter_follows_ids_and_never_expands_on_missing_taxonomy() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    let mut spec = automatic();
    spec["rule"]["tag_ids"] = json!([909]);
    let (status, preview) = owner("POST", PREVIEW, Some(spec)).await;
    assert_eq!(status, StatusCode::OK, "{preview}");
    assert_eq!(preview["items"], json!([]));
    assert_eq!(owner("PUT", PATH, Some(save(&preview))).await.0, StatusCode::OK);
    let (_, inventory) = owner("GET", INVENTORY, None).await;
    assert_eq!(
        inventory["scene_filters"],
        json!([{"id":ID,"name":"Field notes","category_id":900,"tag_ids":[909]}])
    );
    sqlx::raw_sql("UPDATE posts SET category='Briefs' WHERE id=910; INSERT INTO post_tags VALUES(910,909);")
        .execute(&pool)
        .await
        .unwrap();
    let (_, expanded) = owner("GET", PATH, None).await;
    assert_eq!(expanded["items"][0]["key"], "document:910", "{expanded}");
    assert_eq!(expanded["scene"]["revision"], 1);
    assert_eq!(owner("GET", "/api/admin/resources/document:910", None).await.1["item"]["usages"], 1);
    assert_eq!(owner("PUT", "/api/admin/tags/909", Some(json!({"name":"Travels"}))).await.0, StatusCode::OK);
    assert_eq!(owner("GET", PATH, None).await.1["items"][0]["tags"], json!(["Travels"]));
    assert_eq!(owner("DELETE", "/api/admin/tags/909", None).await.0, StatusCode::OK);
    sqlx::query("INSERT INTO tags(name) VALUES('Travels')").execute(&pool).await.unwrap();
    let (_, missing) = owner("GET", PATH, None).await;
    assert_eq!(missing["items"], json!([]));
    assert_eq!(missing["source_missing"], true);
    assert_eq!(owner("PUT", PATH, Some(save(&missing))).await.0, StatusCode::CONFLICT);
    assert_eq!(owner("GET", "/api/admin/resources/document:910", None).await.1["item"]["usages"], 0);
}

#[tokio::test]
async fn studio_rejects_arbitrary_looks_mixed_modes_and_new_missing_references() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    let preview = |s| request(&app, "POST", PREVIEW, Some(s), Some(&token));
    for (field, bad) in [
        ("look", json!("https://example.org/")),
        ("place", json!("saturn")),
        ("place", json!("home")),
        ("name", json!("  ")),
        ("rule", automatic()["rule"].clone()),
        ("keys", json!(["document:910", "document:910"])),
    ] {
        let mut invalid = manual();
        invalid[field] = bad;
        assert_eq!(preview(invalid).await.0, StatusCode::BAD_REQUEST);
    }
    let mut missing = manual();
    missing["keys"] = json!(["document:9999"]);
    assert_eq!(preview(missing).await.0, StatusCode::CONFLICT);
    let mut rule = automatic();
    rule["rule"]["category_id"] = json!(0);
    rule["rule"]["media"] = json!("photo");
    rule["rule"]["untagged"] = json!(true);
    let (_, found) = preview(rule).await;
    assert_eq!(found["items"][0]["key"], "image:sample", "{found}");
}

#[tokio::test]
async fn renaming_or_removing_a_label_keeps_pending_copies_and_metadata_in_sync() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    let original = "/api/admin/resources/document:913";
    let (status,working)=owner("PUT","/api/admin/posts/913",Some(json!({"status":"draft","expected_revision":1,"content":"Original body","title":"Private title","category":"Briefs","tags":["Journey"]}))).await;
    assert_eq!(status, StatusCode::OK, "{working}");
    let (_, initial) = owner("GET", original, None).await;
    let (_, drafts) = owner("GET", "/api/admin/resources?status=draft&category=0", None).await;
    let (_, moved) = owner(
        "POST",
        ORGANIZE,
        Some(json!({"items":versions(&drafts["items"]),"action":"category","category":"Briefs"})),
    )
    .await;
    let (_, labeled) = owner(
        "POST",
        ORGANIZE,
        Some(json!({"items":versions(&moved["changes"]),"action":"add_tags","tags":["Journey"]})),
    )
    .await;
    assert_eq!(labeled["updated"], 5, "{labeled}");
    for (path, name) in [("/api/admin/categories/901", "Reports 2026"), ("/api/admin/tags/909", "Travel")] {
        let (status, result) = owner("PUT", path, Some(json!({"name":name}))).await;
        assert_eq!(status, StatusCode::OK, "{result}");
    }
    let (_, now) = owner("GET", original, None).await;
    assert_eq!(now["item"]["category"], "Reports 2026", "{now}");
    assert_eq!(now["item"]["tags"], json!(["Travel"]));
    assert_ne!(now["item"]["revision"], initial["item"]["revision"]);
    let (_, renamed) = owner("GET", "/api/admin/resources?tag=Travel&category=901", None).await;
    assert_eq!(renamed["total"], 6, "{renamed}");
    for row in labeled["changes"].as_array().unwrap() {
        let (_, current) = request(
            &app,
            "GET",
            &format!("/api/admin/resources/{}", row["key"].as_str().unwrap()),
            None,
            Some(&token),
        )
        .await;
        assert_ne!(current["item"]["revision"], row["revision"], "{row}");
    }
    for path in ["/api/admin/categories/901", "/api/admin/tags/909"] {
        assert_eq!(owner("DELETE", path, None).await.0, StatusCode::OK);
    }
    let (_, after) = owner("GET", original, None).await;
    assert!(after["item"]["category"].is_null());
    assert_eq!(after["item"]["tags"], json!([]));
    assert_eq!(after["item"]["title"], "Private title");
    let live: (String, String) =
        sqlx::query_as("SELECT title,content FROM posts WHERE id=913").fetch_one(&pool).await.unwrap();
    assert_eq!(live, ("News".into(), "Public".into()));
}

#[tokio::test]
async fn dynamic_limit_is_ordered_and_a_manual_gap_is_not_a_new_assignment() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    let mut spec = automatic();
    spec["rule"]["category_id"] = Value::Null;
    spec["rule"]["status"] = json!("draft");
    spec["rule"]["limit"] = json!(2);
    let (_, first) = owner("POST", PREVIEW, Some(spec)).await;
    let page = owner("GET", "/api/admin/resources?status=draft&page_size=2", None).await.1;
    assert_eq!(versions(&first["items"]), versions(&page["items"]));
    assert_eq!(first["total"], page["total"]);
    assert_eq!(first["total"], 6);
    let (_, preview) = owner("POST", PREVIEW, Some(manual())).await;
    let (_, current) = owner("PUT", PATH, Some(save(&preview))).await;
    sqlx::query("INSERT INTO resource_meta(key,trashed_at) VALUES('image:sample',CURRENT_TIMESTAMP)")
        .execute(&pool)
        .await
        .unwrap();
    let (_, broken) = owner("GET", PATH, None).await;
    assert_eq!(broken["missing"], json!(["image:sample"]));
    assert_eq!(broken["items"][0]["kind"], "recording");
    assert_eq!(owner("PUT", PATH, Some(save(&current))).await.0, StatusCode::CONFLICT);
    let mut repaired = save(&broken);
    repaired["scene"]["keys"] = json!(["recording:912", "document:910"]);
    let (_, updated) = owner("PUT", PATH, Some(repaired)).await;
    assert_eq!(updated["missing"], json!([]));
    assert_eq!(updated["scene"]["revision"], 2);
}

#[tokio::test]
async fn asset_and_recording_editors_distinguish_omission_clear_and_a_stale_taxonomy() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    let image = "/api/admin/resources";
    let mut save =
        json!({"target":{"key":"image:sample","revision":1},"title":"Selected","category":"Briefs"});
    let (status, saved) = owner("POST", image, Some(save.clone())).await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["category"], "Briefs");
    save["target"]["revision"] = saved["revision"].clone();
    save.as_object_mut().unwrap().remove("category");
    save["title"] = json!("Legacy client");
    let (_, legacy) = owner("POST", image, Some(save.clone())).await;
    assert_eq!(legacy["category"], "Briefs");
    save["target"]["revision"] = legacy["revision"].clone();
    save["category"] = Value::Null;
    let (status, clear) = owner("POST", image, Some(save.clone())).await;
    assert_eq!(status, StatusCode::OK, "{clear}");
    assert!(clear["category"].is_null());
    save["target"]["revision"] = clear["revision"].clone();
    save["title"] = json!("Do not commit");
    save["category"] = json!("Unknown");
    assert_eq!(owner("POST", image, Some(save)).await.0, StatusCode::BAD_REQUEST);
    let (_, after) = owner("GET", "/api/admin/resources/image:sample", None).await;
    assert_eq!(after["item"]["title"], "Legacy client");
    assert_eq!(after["item"]["revision"], clear["revision"]);
    let recording = "/api/admin/recordings/912";
    let (_, changed) = owner("PUT", recording, Some(json!({"revision":1,"category":"Briefs"}))).await;
    assert_eq!(changed["category"], "Briefs");
    let (_, keep) =
        owner("PUT", recording, Some(json!({"revision":changed["revision"],"notes":"Memo"}))).await;
    assert_eq!(keep["category"], "Briefs");
    let (status, cleared) =
        owner("PUT", recording, Some(json!({"revision":keep["revision"],"category":null}))).await;
    assert_eq!(status, StatusCode::OK, "{cleared}");
    assert!(cleared["category"].is_null());
    let (_, detail) = owner("GET", "/api/admin/resources/recording:912", None).await;
    assert_eq!(detail["recording"]["notes"], "Memo");
    assert_eq!(detail["recording"]["source_title"], "Recording");
}

#[tokio::test]
async fn studio_declines_credential_like_metadata_from_every_client() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    for path in ["/name", "/summary", "/rule/q"] {
        let mut spec = automatic();
        let sample = "api_key=not-a-real-key";
        *spec.pointer_mut(path).unwrap() = json!(sample);
        let body = json!({"scene":spec,"selection":[]});
        for (method, endpoint, payload) in [("POST", PREVIEW, spec), ("PUT", PATH, body)] {
            let (status, response) = request(&app, method, endpoint, Some(payload), Some(&token)).await;
            assert_eq!(status, StatusCode::BAD_REQUEST);
            assert!(!response.to_string().contains(sample));
        }
    }
    assert_eq!(request(&app, "GET", PATH, None, Some(&token)).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn category_and_tag_names_reject_accidental_secrets_before_creation_or_rename() {
    let (app, pool) = test_app().await;
    seed(&pool).await;
    let token = owner_token(true);
    for (method, endpoint) in [
        ("POST", "/api/admin/categories"),
        ("PUT", "/api/admin/categories/900"),
        ("POST", "/api/admin/tags"),
        ("PUT", "/api/admin/tags/909"),
    ] {
        let sample = "password=synthetic-example";
        let (status, reason) =
            request(&app, method, endpoint, Some(json!({"name":sample})), Some(&token)).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(!reason.to_string().contains(sample));
    }
    for table in ["SELECT name FROM categories WHERE id=900", "SELECT name FROM tags WHERE id=909"] {
        let name: String = sqlx::query_scalar(table).fetch_one(&pool).await.unwrap();
        assert!(matches!(name.as_str(), "Reports" | "Journey"));
    }
}

#[tokio::test]
async fn legacy_blank_categories_are_included_in_counts_lists_and_scenes_without_rewriting_sources() {
    let (app, pool) = test_app().await;
    sqlx::raw_sql(
        r#"UPDATE posts SET category='技術' WHERE id=2;
        INSERT INTO posts(id,title,content,category,status) VALUES
        (970,'Null category','Body',NULL,'draft'),
        (971,'Empty legacy draft','Body','','draft'),
        (972,'Empty live','Body','','published'),
        (973,'Out of catalogue','Body','Old category','draft'),
        (974,'Trash','Body','','draft'),
        (975,'In progress','Body','技術','published');
        INSERT INTO resource_meta(key,trashed_at) VALUES ('document:974',datetime('now'));
        INSERT INTO resource_edits(key,body) VALUES ('document:975','{"category":""}');"#,
    )
    .execute(&pool)
    .await
    .unwrap();
    let token = owner_token(true);
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    let (status, snapshot) = owner("GET", INVENTORY, None).await;
    assert_eq!(status, StatusCode::OK, "{snapshot}");
    let docs = snapshot["kinds"].as_array().unwrap().iter().find(|c| c["kind"] == "document").unwrap();
    assert_eq!(docs["uncategorized"], 5);
    assert_eq!(docs["uncategorized_drafts"], 3);
    let classified: u64 =
        snapshot["categories"].as_array().unwrap().iter().map(|c| c["direct"].as_u64().unwrap()).sum();
    let unassigned: u64 =
        snapshot["kinds"].as_array().unwrap().iter().map(|c| c["uncategorized"].as_u64().unwrap()).sum();
    let total: u64 = snapshot["kinds"].as_array().unwrap().iter().map(|c| c["total"].as_u64().unwrap()).sum();
    assert_eq!(classified + unassigned, total);
    let (_, all) = owner("GET", "/api/admin/resources?kind=document&category=0", None).await;
    assert_eq!(all["total"], docs["uncategorized"]);
    let (_, drafts) = owner("GET", "/api/admin/resources?kind=document&category=0&status=draft", None).await;
    assert_eq!(drafts["total"], docs["uncategorized_drafts"]);
    assert!(drafts["items"].as_array().unwrap().iter().any(|row| row["category"] == "Old category"));
    let mut spec = automatic();
    spec["rule"]["kind"] = json!("document");
    spec["rule"]["category_id"] = json!(0);
    spec["rule"]["status"] = json!("draft");
    let (_, selection) = owner("POST", PREVIEW, Some(spec)).await;
    assert_eq!(versions(&selection["items"]), versions(&drafts["items"]));
    let raw: Vec<Option<String>> =
        sqlx::query_scalar("SELECT category FROM posts WHERE id>=970 AND id<=975 ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(
        raw,
        vec![
            None,
            Some(String::new()),
            Some(String::new()),
            Some("Old category".into()),
            Some(String::new()),
            Some("技術".into())
        ]
    );
}
