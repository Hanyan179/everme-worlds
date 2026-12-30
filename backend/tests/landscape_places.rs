mod common;

use axum::http::StatusCode;
use common::{get, owner_token, request, test_app};
use serde_json::json;

#[tokio::test]
async fn landscapes_keep_order_and_share_public_sources_without_publishing_them() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    let edit = "/api/admin/pages/places/valley";
    let show = "/api/pages/places/valley";
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    sqlx::query("INSERT INTO posts(id,title,slug,content,status) VALUES(801,'River','river','A','published'),(802,'Snow','snow','B','published'),(803,'Private','private','C','draft')").execute(&pool).await.unwrap();
    let documents = json!([{"kind":"document","id":802},{"kind":"document","id":801}]);
    let draft = json!({"revision":0,"title":"","summary":"","items":documents,"scene":"valley"});
    let worlds = get(&app, "/api/pages/worlds").await.1;
    assert_eq!(get(&app, show).await.1, json!([]));
    assert_eq!(get(&app, edit).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(request(&app, "PUT", edit, Some(draft.clone()), None).await.0, StatusCode::UNAUTHORIZED);
    for refs in [
        json!([{"kind":"page","id":"about"}]),
        json!([{"kind":"document","id":803}]),
        json!([{"kind":"document","id":801},{"kind":"document","id":801}]),
    ] {
        let mut invalid = draft.clone();
        invalid["items"] = refs;
        assert_eq!(request(&app, "PUT", edit, Some(invalid), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    }
    assert_eq!(request(&app, "PUT", edit, Some(draft.clone()), Some(&owner)).await.0, StatusCode::OK);
    assert_eq!(request(&app, "PUT", edit, Some(draft), Some(&owner)).await.0, StatusCode::CONFLICT);
    let cards = get(&app, show).await.1;
    assert_eq!(cards[0]["url"], "/blog/snow");
    assert_eq!(cards[1]["url"], "/blog/river");
    let usage: String = sqlx::query_scalar("SELECT source FROM resource_usage WHERE target='document:801'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(usage, "world_place_valley");
    assert_eq!(get(&app, "/api/pages/places/alpine").await.1, json!([]));
    assert_eq!(get(&app, "/api/pages/places/home").await.0, StatusCode::BAD_REQUEST);
    assert_eq!(get(&app, "/api/pages/worlds").await.1, worlds);
    sqlx::query("UPDATE posts SET status='draft' WHERE id=802").execute(&pool).await.unwrap();
    let visible = get(&app, show).await.1;
    assert_eq!(visible, json!([cards[1]]));
    let saved = request(&app, "GET", edit, None, Some(&owner)).await.1;
    assert_eq!(saved["config"]["items"], documents);
    assert_eq!(saved["resolved"], visible);
    let resources = json!({"revision":0,"items":[{"id":"track","kind":"link","title":"Sound","author":"","note":"","url":"https://example.com/song","published":true}]});
    assert_eq!(
        request(&app, "PUT", "/api/admin/pages/library", Some(resources), Some(&owner)).await.0,
        StatusCode::OK
    );
    let music = json!({"revision":0,"title":"","summary":"","items":[{"kind":"resource","id":"track"}],"scene":"coast"});
    assert_eq!(
        request(&app, "PUT", "/api/admin/pages/places/coast", Some(music), Some(&owner)).await.0,
        StatusCode::OK
    );
    assert_eq!(get(&app, "/api/pages/places/coast").await.1[0]["title"], "Sound");
    assert_eq!(
        request(
            &app,
            "PUT",
            "/api/admin/site/config",
            Some(json!({"disabled_pages":["setup"]})),
            Some(&owner)
        )
        .await
        .0,
        StatusCode::OK
    );
    assert_eq!(get(&app, "/api/pages/places/coast").await.1, json!([]));
    assert_eq!(get(&app, show).await.1, visible);
    let empty = json!({"revision":1,"title":"","summary":"","items":[],"scene":"valley"});
    assert_eq!(request(&app, "PUT", edit, Some(empty), Some(&owner)).await.0, StatusCode::OK);
    assert_eq!(request(&app, "GET", edit, None, Some(&owner)).await.1["config"]["items"], json!([]));
    let uses: i64 = sqlx::query_scalar("SELECT count(*) FROM resource_usage WHERE target='document:801'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(uses, 0);
}

#[tokio::test]
async fn private_edition_never_changes_public_placements_and_can_be_replayed_safely() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    let edit = "/api/admin/pages/places/coast";
    let draft = "/api/admin/pages/places/coast/draft";
    let public = "/api/pages/places/coast";
    let options = "/api/admin/pages/place-options?kind=document&q=Hidden";
    sqlx::query("INSERT INTO posts(id,title,content,status) VALUES(801,'Sunlight','Public text','published'),(802,'Hidden page','Private text','draft')")
        .execute(&pool).await.unwrap();
    let live =
        json!({"revision":0,"scene":"coast","title":"","summary":"","items":[{"kind":"document","id":801}]});
    assert_eq!(request(&app, "PUT", edit, Some(live.clone()), Some(&owner)).await.0, StatusCode::OK);
    let original = get(&app, public).await.1;
    assert_eq!(original[0]["title"], "Sunlight");
    let private = json!({"revision":0,"scene":"coast","title":"","summary":"","items":[{"kind":"document","id":802},{"kind":"document","id":801}]});
    for url in [draft, options] {
        assert_eq!(get(&app, url).await.0, StatusCode::UNAUTHORIZED);
    }
    assert_eq!(request(&app, "PUT", draft, Some(private.clone()), None).await.0, StatusCode::UNAUTHORIZED);
    let choices = request(&app, "GET", options, None, Some(&owner)).await.1;
    assert_eq!(choices["total"], 1);
    assert_eq!(choices["items"][0]["title"], "Hidden page");
    let (status, saved) = request(&app, "PUT", draft, Some(private.clone()), Some(&owner)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(saved["config"]["revision"], 1);
    assert_eq!(saved["resolved"][0]["summary"], "Private text");
    assert_eq!(saved["resolved"][1]["title"], "Sunlight");
    assert_eq!(request(&app, "GET", draft, None, Some(&owner)).await.1, saved);
    assert_eq!(request(&app, "PUT", draft, Some(saved["config"].clone()), Some(&owner)).await.1, saved);
    assert_eq!(request(&app, "PUT", draft, Some(private), Some(&owner)).await.0, StatusCode::CONFLICT);
    assert_eq!(
        request(&app, "PUT", edit, Some(saved["config"].clone()), Some(&owner)).await.0,
        StatusCode::BAD_REQUEST
    );
    sqlx::query("UPDATE posts SET title='Edited in place' WHERE id=802").execute(&pool).await.unwrap();
    let refreshed = request(&app, "GET", draft, None, Some(&owner)).await.1;
    assert_eq!(refreshed["resolved"][0]["title"], "Edited in place");
    assert_eq!(get(&app, public).await.1, original);
    sqlx::query("UPDATE posts SET trashed_at=datetime('now') WHERE id=802").execute(&pool).await.unwrap();
    let inactive = request(&app, "GET", draft, None, Some(&owner)).await.1;
    assert_eq!(inactive["config"]["items"].as_array().unwrap().len(), 2);
    assert_eq!(inactive["resolved"].as_array().unwrap().len(), 1);
    assert_eq!(get(&app, public).await.1, original);
}

#[tokio::test]
async fn hundred_selections_keep_order_and_private_projects_do_not_join_the_fleet() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    let edit = "/api/admin/pages/places/prairie/draft";
    let register = json!({"revision":0,"projects":[{"id":"unreleased","name":"Private project","objective":"Only on the desk","showcase":{"published":false,"kind":"personal","summary":"","links":[]}}]});
    assert_eq!(
        request(&app, "PUT", "/api/admin/projects", Some(register), Some(&owner)).await.0,
        StatusCode::OK
    );
    sqlx::query("WITH RECURSIVE n(i) AS(SELECT 1001 UNION ALL SELECT i+1 FROM n WHERE i<1100) INSERT INTO posts(id,title,content,status) SELECT i,'Draft '||i,'Note','draft' FROM n").execute(&pool).await.unwrap();
    let mut items = vec![json!({"kind":"product","id":"unreleased"})];
    items.extend((1001..1101).rev().map(|id| json!({"kind":"document","id":id})));
    let mut candidate = json!({"revision":0,"scene":"prairie","title":"","summary":"","items":items});
    assert_eq!(
        request(&app, "PUT", edit, Some(candidate.clone()), Some(&owner)).await.0,
        StatusCode::BAD_REQUEST
    );
    candidate["items"].as_array_mut().unwrap().pop();
    let (code, status) = request(&app, "PUT", edit, Some(candidate), Some(&owner)).await;
    assert_eq!(code, StatusCode::OK);
    assert_eq!(status["resolved"].as_array().unwrap().len(), 100);
    assert_eq!(status["resolved"][0]["title"], "Private project");
    assert_eq!(status["resolved"][99]["title"], "Draft 1002");
    assert_eq!(get(&app, "/api/pages/places/prairie").await.1, json!([]));
    assert!(!get(&app, "/api/pages/worlds/comet").await.1.to_string().contains("unreleased"));
}

#[tokio::test]
async fn picker_defaults_are_owner_only_versioned_and_independent_of_publication() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let path = "/api/admin/pages/places/coast/source/private";
    let owner = |method, path, body| request(&app, method, path, body, Some(&token));
    assert_eq!(get(&app, path).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(owner("GET", path, None).await.1["revision"], 0);
    sqlx::query("INSERT INTO tags(id,name) VALUES(922,'Listening')").execute(&pool).await.unwrap();
    let data = json!({"revision":0,"kind":"thought","media":"music","tag_ids":[922],"match_any":false});
    let (code, saved) = owner("PUT", path, Some(data.clone())).await;
    assert_eq!(code, StatusCode::OK, "{saved}");
    assert_eq!(owner("PUT", path, Some(data)).await.0, StatusCode::CONFLICT);
    assert_eq!(owner("GET", path, None).await.1, saved);
    assert_eq!(owner("GET", "/api/admin/pages/places/coast/source/public", None).await.1["revision"], 0);
    assert_eq!(owner("GET", "/api/admin/pages/places/comet/source/private", None).await.1["revision"], 0);
    assert_eq!(get(&app, "/api/pages/places/coast").await.1, json!([]));
    let mut bad = saved.clone();
    bad["tag_ids"] = json!([922, 922]);
    assert_eq!(owner("PUT", path, Some(bad)).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(owner("GET", path, None).await.1, saved);
}
