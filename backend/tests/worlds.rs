mod common;
use axum::http::StatusCode;
use common::{get, owner_token, request, test_app};
use serde_json::json;

#[tokio::test]
async fn binding_is_singular_versioned_and_never_publishes_the_source() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    sqlx::query("INSERT INTO posts(id,title,slug,content,status) VALUES(901,'Scene document','scene-doc','Body','published'),(902,'Private secret','secret','Body','draft')").execute(&pool).await.unwrap();
    let url = "/api/admin/pages/worlds/comet";
    let draft = json!({"revision":0,"title":"Create","summary":"","items":[{"kind":"document","id":901}],"scene":"prairie"});
    assert_eq!(get(&app, url).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(request(&app, "PUT", url, Some(draft.clone()), None).await.0, StatusCode::UNAUTHORIZED);
    let mut too_many = draft.clone();
    too_many["items"] = json!([{"kind":"document","id":901},{"kind":"page","id":"about"}]);
    assert_eq!(request(&app, "PUT", url, Some(too_many), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(request(&app, "PUT", url, Some(draft.clone()), Some(&owner)).await.0, StatusCode::OK);
    assert_eq!(request(&app, "PUT", url, Some(draft.clone()), Some(&owner)).await.0, StatusCode::CONFLICT);
    let (_, worlds) = get(&app, "/api/pages/worlds").await;
    assert_eq!(worlds.as_array().unwrap().len(), 4);
    let comet = &worlds[1];
    assert_eq!(comet["resource"]["url"], "/blog/scene-doc");
    assert_eq!(comet["scene"], "prairie");
    assert!(worlds[2]["resource"].is_null());
    let mut secret = draft.clone();
    secret["revision"] = 1.into();
    secret["items"] = json!([{"kind":"document","id":902}]);
    assert_eq!(request(&app, "PUT", url, Some(secret), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    sqlx::query("UPDATE posts SET status='draft' WHERE id=901").execute(&pool).await.unwrap();
    let (_, world) = get(&app, "/api/pages/worlds/comet").await;
    assert!(world["resource"].is_null());
    assert_eq!(world["total"], 0);
    assert!(!world.to_string().contains("Scene document"));
    let (_, admin) = request(&app, "GET", url, None, Some(&owner)).await;
    assert_eq!(admin["config"]["items"][0]["id"], 901);
    assert_eq!(admin["resolved"], json!([]));
}

#[tokio::test]
async fn legacy_selections_are_preserved_without_substituting_another_source() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    sqlx::query("INSERT INTO posts(id,title,content,status) VALUES(901,'Legacy first','A','draft'),(902,'Legacy second','B','published')").execute(&pool).await.unwrap();
    let old = json!({"revision":3,"title":"Legacy","summary":"","items":[{"kind":"document","id":901},{"kind":"document","id":902}]});
    sqlx::query("INSERT INTO page_content(key,value) VALUES('world_earth',?)")
        .bind(old.to_string())
        .execute(&pool)
        .await
        .unwrap();
    let url = "/api/admin/pages/worlds/earth";
    let (_, public) = get(&app, "/api/pages/worlds/earth").await;
    assert!(public["resource"].is_null());
    assert_eq!(public["items"], json!([]));
    let (_, admin) = request(&app, "GET", url, None, Some(&owner)).await;
    assert_eq!(admin["config"]["items"], old["items"]);
    assert_eq!(admin["config"]["scene"], "home");
    let mut same = old.clone();
    same["title"] = "Renamed".into();
    assert_eq!(request(&app, "PUT", url, Some(same), Some(&owner)).await.0, StatusCode::OK);
    let mut next = old;
    next["revision"] = 4.into();
    next["items"] = json!([{"kind":"page","id":"about"}]);
    assert_eq!(request(&app, "PUT", url, Some(next.clone()), Some(&owner)).await.0, StatusCode::OK);
    let (_, public) = get(&app, "/api/pages/worlds/earth").await;
    assert_eq!(public["resource"]["url"], "/about");
    assert_eq!(public["scene"], "home");
    next["revision"] = 5.into();
    next["items"] = json!([]);
    assert_eq!(request(&app, "PUT", url, Some(next), Some(&owner)).await.0, StatusCode::OK);
    assert!(get(&app, "/api/pages/worlds/earth").await.1["resource"].is_null());
}

#[tokio::test]
async fn candidates_page_and_product_and_book_bindings_follow_source_visibility() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    let resources = json!({"revision":0,"items":[{"id":"book-a","kind":"book","title":"Scene test book","author":"","note":"Keep","url":"","published":true},{"id":"secret","kind":"book","title":"Hidden book","author":"","note":"","url":"","published":false}]});
    assert_eq!(
        request(&app, "PUT", "/api/admin/pages/library", Some(resources), Some(&owner)).await.0,
        StatusCode::OK
    );
    let products = json!({"revision":0,"projects":[{"id":"site","name":"Scene test project","showcase":{"kind":"personal","summary":"My site","published":true,"links":[]}}]});
    assert_eq!(
        request(&app, "PUT", "/api/admin/projects", Some(products), Some(&owner)).await.0,
        StatusCode::OK
    );
    for id in 1000..1025 {
        sqlx::query(
            "INSERT INTO posts(id,title,content,status) VALUES (?,'Scene test document','Body','published')",
        )
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();
    }
    let (_, choices) = request(
        &app,
        "GET",
        "/api/admin/pages/world-content-options?page=2&q=Scene%20test",
        None,
        Some(&owner),
    )
    .await;
    assert_eq!(choices["total"], 27);
    assert_eq!(choices["items"].as_array().unwrap().len(), 7);
    let (_, profile) =
        request(&app, "GET", "/api/admin/pages/world-content-options?kind=page", None, Some(&owner)).await;
    assert_eq!(profile["items"][0]["reference"], json!({"kind":"page","id":"about"}));
    for (world, kind, id) in [("comet", "product", "site"), ("saturn", "resource", "book-a")] {
        let binding = json!({"revision":0,"title":"Space","summary":"","items":[{"kind":kind,"id":id}]});
        assert_eq!(
            request(&app, "PUT", &format!("/api/admin/pages/worlds/{world}"), Some(binding), Some(&owner))
                .await
                .0,
            StatusCode::OK
        );
        assert_eq!(
            get(&app, &format!("/api/pages/worlds/{world}")).await.1["resource"]["reference"]["id"],
            id
        );
    }
    request(
        &app,
        "PUT",
        "/api/admin/site/config",
        Some(json!({"disabled_pages":["works","setup"]})),
        Some(&owner),
    )
    .await;
    let (_, worlds) = get(&app, "/api/pages/worlds").await;
    assert!(worlds[1]["resource"].is_null());
    assert!(worlds[3]["resource"].is_null());
}

#[tokio::test]
async fn comet_follows_the_published_portfolio_in_order_and_withdrawals_keep_other_ships() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    let projects: Vec<_> = (0..24).map(|i| json!({
        "id":format!("ship-{i}"),"name":format!("Project {i}"),"showcase":{"kind":"personal","summary":"Public project summary","published":i!=1,"links":[]}
    })).collect();
    let register = json!({"revision":0,"projects":projects});
    assert_eq!(
        request(&app, "PUT", "/api/admin/projects", Some(register), Some(&owner)).await.0,
        StatusCode::OK
    );
    let entry = json!({"revision":0,"title":"Fleet","summary":"","items":[{"kind":"product","id":"ship-9"}]});
    let url = "/api/admin/pages/worlds/comet";
    assert_eq!(request(&app, "PUT", url, Some(entry), Some(&owner)).await.0, StatusCode::OK);
    let detail = "/api/pages/worlds/comet";
    let (_, first) = get(&app, detail).await;
    assert_eq!(first["total"], 23);
    assert_eq!(first["resource"]["reference"]["id"], "ship-9");
    let members = first["items"].as_array().unwrap();
    assert_eq!(members.len(), 20);
    assert_eq!(members[0], first["resource"]);
    assert_eq!(members[1]["reference"]["id"], "ship-0");
    assert!(members.iter().all(|m| m["reference"]["id"] != "ship-1"));
    let (_, second) = get(&app, "/api/pages/worlds/comet?page=2").await;
    assert_eq!(second["items"].as_array().unwrap().len(), 3);
    assert_eq!(second["items"][2]["reference"]["id"], "ship-23");
    assert_eq!(second["resource"], first["resource"]);
    assert_eq!(get(&app, "/api/pages/worlds/comet?page=99").await.1["items"], json!([]));
    let (_, map) = get(&app, "/api/pages/worlds").await;
    assert_eq!(map[1]["total"], 23);
    assert_eq!(map[1]["items"], json!([]));
    sqlx::query("UPDATE page_content SET value=json_set(value,'$.projects[9].showcase.published',json('false')) WHERE key='project_register'").execute(&pool).await.unwrap();
    let (_, remaining) = get(&app, detail).await;
    assert_eq!(remaining["total"], 22);
    assert_eq!(remaining["resource"]["reference"]["id"], "ship-0");
    assert_eq!(request(&app, "GET", url, None, Some(&owner)).await.1["config"]["items"][0]["id"], "ship-9");
    let unpublished = json!({"revision":1,"projects":[]});
    assert_eq!(
        request(&app, "PUT", "/api/admin/projects", Some(unpublished), Some(&owner)).await.0,
        StatusCode::OK
    );
    let (_, silent) = get(&app, detail).await;
    assert_eq!(silent["total"], 0);
    assert!(silent["resource"].is_null());
    assert_eq!(silent["items"], json!([]));
    let empty = json!({"revision":1,"title":"Fleet","summary":"","items":[]});
    assert_eq!(request(&app, "PUT", url, Some(empty), Some(&owner)).await.0, StatusCode::OK);
    assert_eq!(get(&app, detail).await.1["total"], 0);
}
