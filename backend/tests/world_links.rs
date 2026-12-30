mod common;
use axum::http::StatusCode;
use common::{get, owner_token, request, request_full, test_app};
use serde_json::{Value, json};

const EDIT: &str = "/api/admin/pages/world-links";
const DRAFT: &str = "/api/admin/pages/world-links/draft";
const PUBLIC: &str = "/api/pages/world-links";

fn stop(scene: &str, id: u32) -> Value {
    json!({"scene":scene,"reference":{"kind":"document","id":id}})
}
fn link(first: &Value, second: &Value, caption: &str) -> Value {
    json!({"from":first,"to":second,"caption":caption})
}

async fn place(app: &axum::Router, scene: &str, ids: &[u32], rev: u32, draft: bool) {
    let url = format!("/api/admin/pages/places/{scene}{}", if draft { "/draft" } else { "" });
    let items: Vec<Value> = ids.iter().map(|id| json!({"kind":"document","id":id})).collect();
    let data = json!({"revision":rev,"scene":scene,"title":"","summary":"","items":items});
    assert_eq!(request(app, "PUT", &url, Some(data), Some(&owner_token(true))).await.0, StatusCode::OK);
}

#[tokio::test]
async fn editor_reads_only_the_requested_edition_in_placement_order() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    let public = "/api/admin/pages/world-links/editor/public";
    let draft = "/api/admin/pages/world-links/editor/private";
    for url in [public, draft] {
        assert_eq!(get(&app, url).await.0, StatusCode::UNAUTHORIZED);
    }
    assert_eq!(
        request(&app, "GET", "/api/admin/pages/world-links/editor/all", None, Some(&owner)).await.0,
        StatusCode::BAD_REQUEST
    );
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    sqlx::query("INSERT INTO posts(id,title,slug,content,status) VALUES(811,'West','set-one','large-body','published'),(812,'East','set-two','large-body','published'),(813,'Ink','draft-only','private-body','draft')").execute(&pool).await.unwrap();
    place(&app, "prairie", &[812, 811], 0, false).await;
    place(&app, "coast", &[813, 812], 0, true).await;
    let pair = link(&stop("coast", 813), &stop("coast", 812), "Personal route");
    let links = json!({"revision":0,"links":[pair]});
    assert_eq!(request(&app, "PUT", DRAFT, Some(links), Some(&owner)).await.0, StatusCode::OK);
    let (status, headers, view) = request_full(&app, "GET", public, None, Some(&owner)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers["cache-control"], "private, no-store");
    assert_eq!(view["config"]["links"], json!([]));
    assert!(!view.to_string().contains("Ink"));
    let rows = view["choices"].as_array().unwrap();
    assert_eq!(rows.len(), 7);
    assert_eq!(rows[1]["scene"], "prairie");
    assert_eq!(rows[1]["items"][0], json!({"reference":{"kind":"document","id":812},"title":"East"}));
    assert_eq!(rows[1]["items"][1]["title"], "West");
    let private = request(&app, "GET", draft, None, Some(&owner)).await.1;
    assert_eq!(private["config"]["links"], json!([pair]));
    assert_eq!(private["choices"][1]["items"], json!([]));
    assert_eq!(private["choices"][2]["items"][0]["title"], "Ink");
    assert!(!private.to_string().contains("private-body"));
    sqlx::query("UPDATE posts SET status='draft' WHERE id=812").execute(&pool).await.unwrap();
    let updated = request(&app, "GET", public, None, Some(&owner)).await.1;
    assert_eq!(updated["choices"][1]["items"].as_array().unwrap().len(), 1);
    assert_eq!(updated["choices"][1]["items"][0]["title"], "West");
}

#[tokio::test]
async fn owner_connections_never_cross_editions_even_with_matching_sources() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    sqlx::query("INSERT INTO posts(id,title,slug,content,status) VALUES(901,'A','post-a','A','published'),(902,'B','post-b','B','published'),(903,'C','post-c','C','draft')").execute(&pool).await.unwrap();
    let first = stop("blackhole", 901);
    let other = stop("comet", 902);
    let personal = stop("saturn", 903);
    let pair = link(&first, &other, "A private caption");
    let hidden = link(&other, &personal, "Private turn");
    let request_body = json!({"revision":0,"links":[pair,hidden]});
    for url in [EDIT, DRAFT] {
        assert_eq!(get(&app, url).await.0, StatusCode::UNAUTHORIZED);
        assert_eq!(
            request(&app, "PUT", url, Some(request_body.clone()), None).await.0,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            request(&app, "PUT", url, Some(request_body.clone()), Some(&owner)).await.0,
            StatusCode::BAD_REQUEST
        );
    }
    place(&app, "blackhole", &[901], 0, true).await;
    place(&app, "comet", &[902], 0, true).await;
    place(&app, "saturn", &[903], 0, true).await;
    let (code, headers, stored) =
        request_full(&app, "PUT", DRAFT, Some(request_body.clone()), Some(&owner)).await;
    assert_eq!(code, StatusCode::OK);
    assert_eq!(headers["cache-control"], "private, no-store");
    assert_eq!(stored["resolved"], request_body["links"]);
    let route = "/api/admin/pages/places/blackhole/draft/links";
    assert_eq!(get(&app, route).await.0, StatusCode::UNAUTHORIZED);
    let (status, cache, from_view) = request_full(&app, "GET", route, None, Some(&owner)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(cache["cache-control"], "private, no-store");
    assert_eq!(from_view, json!([pair]));
    assert_eq!(
        request(&app, "GET", "/api/admin/pages/places/comet/draft/links", None, Some(&owner)).await.1,
        request_body["links"]
    );
    assert_eq!(
        request(&app, "GET", "/api/admin/pages/places/saturn/draft/links", None, Some(&owner)).await.1,
        json!([hidden])
    );
    assert_eq!(get(&app, "/api/pages/places/comet/links").await.1, json!([]));
    assert_eq!(request(&app, "PUT", DRAFT, Some(request_body), Some(&owner)).await.0, StatusCode::CONFLICT);
    assert_eq!(request(&app, "PUT", DRAFT, Some(stored["config"].clone()), Some(&owner)).await.1, stored);
    place(&app, "blackhole", &[901], 0, false).await;
    place(&app, "comet", &[902], 0, false).await;
    assert_eq!(get(&app, PUBLIC).await.1, json!([]));
    assert_eq!(
        request(&app, "PUT", EDIT, Some(json!({"revision":0,"links":[hidden]})), Some(&owner)).await.0,
        StatusCode::BAD_REQUEST
    );
    let public = link(&first, &other, "Follow the work");
    for rejected in [
        json!([public, public]),
        json!([public, link(&other, &first, "Again")]),
        json!([link(&first, &first, "Loop")]),
        json!([link(&first, &stop("valley", 902), "Wrong placement")]),
        json!([link(&first, &stop("comet", 902), " ")]),
    ] {
        let bad = json!({"revision":0,"links":rejected});
        assert_eq!(request(&app, "PUT", EDIT, Some(bad), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    }
    let allowed = json!({"revision":0,"links":[public]});
    assert_eq!(request(&app, "PUT", EDIT, Some(allowed.clone()), Some(&owner)).await.0, StatusCode::OK);
    let (_, headers, visible) = request_full(&app, "GET", PUBLIC, None, None).await;
    assert_eq!(headers["cache-control"], "no-store");
    assert_eq!(visible, allowed["links"]);
    assert_eq!(request(&app, "GET", DRAFT, None, Some(&owner)).await.1, stored);
}

#[tokio::test]
async fn links_follow_reordering_and_vanish_on_removal_or_withdrawal() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    sqlx::query("INSERT INTO posts(id,title,slug,content,status) VALUES(951,'A','page-1','A','published'),(952,'B','page-2','B','published'),(953,'C','page-3','C','published')").execute(&pool).await.unwrap();
    place(&app, "valley", &[951, 953], 0, false).await;
    place(&app, "coast", &[952], 0, false).await;
    let row = link(&stop("valley", 951), &stop("coast", 952), "The next page");
    let data = json!({"revision":0,"links":[row]});
    assert_eq!(request(&app, "PUT", EDIT, Some(data.clone()), Some(&owner)).await.0, StatusCode::OK);
    place(&app, "valley", &[953, 951], 1, false).await;
    assert_eq!(get(&app, PUBLIC).await.1, data["links"]);
    assert_eq!(get(&app, "/api/pages/places/valley/links").await.1, data["links"]);
    assert_eq!(get(&app, "/api/pages/places/coast/links").await.1, data["links"]);
    assert_eq!(get(&app, "/api/pages/places/alpine/links").await.1, json!([]));
    place(&app, "valley", &[953], 2, false).await;
    assert_eq!(get(&app, "/api/pages/places/coast/links").await.1, json!([]));
    assert_eq!(get(&app, PUBLIC).await.1, json!([]));
    place(&app, "valley", &[951], 3, false).await;
    assert_eq!(get(&app, PUBLIC).await.1, data["links"]);
    sqlx::query("UPDATE posts SET status='draft' WHERE id=952").execute(&pool).await.unwrap();
    assert_eq!(get(&app, PUBLIC).await.1, json!([]));
    assert_eq!(get(&app, "/api/pages/places/valley/links").await.1, json!([]));
    let inactive = request(&app, "GET", EDIT, None, Some(&owner)).await.1;
    assert_eq!(inactive["config"]["links"], data["links"]);
    assert_eq!(inactive["resolved"], json!([]));
    assert_eq!(
        request(&app, "PUT", EDIT, Some(json!({"revision":1,"links":[]})), Some(&owner)).await.0,
        StatusCode::OK
    );
    assert_eq!(get(&app, PUBLIC).await.1, json!([]));
}

#[tokio::test]
async fn a_dry_run_does_not_change_the_map_and_the_map_deduplicates_visible_stops() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    let atlas = "/api/admin/pages/world-atlas";
    let plan = "/api/admin/pages/places/alpine/plan";
    sqlx::query("INSERT INTO posts(id,title,content,status) VALUES(981,'A','Private body','draft'),(982,'B','Editorial note','draft')").execute(&pool).await.unwrap();
    let input = json!({"revision":0,"title":"","summary":"","scene":"alpine","items":[{"kind":"document","id":981},{"kind":"document","id":982}]});
    assert_eq!(get(&app, atlas).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(request(&app, "POST", plan, Some(input.clone()), None).await.0, StatusCode::UNAUTHORIZED);
    let projected = request(&app, "POST", plan, Some(input.clone()), Some(&owner)).await.1;
    assert_eq!(projected["config"]["revision"], 0);
    assert_eq!(projected["resolved"][0]["title"], "A");
    assert_eq!(request(&app, "GET", atlas, None, Some(&owner)).await.1["distinct"], 0);
    let mut invalid = input.clone();
    invalid["items"][0]["id"] = json!(9999);
    assert_eq!(request(&app, "POST", plan, Some(invalid), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    place(&app, "alpine", &[981, 982], 0, true).await;
    place(&app, "blackhole", &[982], 0, true).await;
    let row = link(&stop("alpine", 981), &stop("blackhole", 982), "A private path");
    assert_eq!(
        request(&app, "PUT", DRAFT, Some(json!({"revision":0,"links":[row]})), Some(&owner)).await.0,
        StatusCode::OK
    );
    assert_eq!(request(&app, "POST", plan, Some(input), Some(&owner)).await.0, StatusCode::CONFLICT);
    let (status, headers, view) = request_full(&app, "GET", atlas, None, Some(&owner)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers["cache-control"], "private, no-store");
    assert_eq!(view["links"], 1);
    assert_eq!(view["distinct"], 2);
    assert_eq!(view["documents"], 2);
    assert_eq!(view["places"][3]["count"], 2);
    assert_eq!(view["places"][3]["first"]["title"], "A");
    assert_eq!(view["places"][4]["count"], 1);
    assert!(!view.to_string().contains("Private"));
    sqlx::query("UPDATE posts SET trashed_at=datetime('now') WHERE id=981").execute(&pool).await.unwrap();
    let removed = request(&app, "GET", atlas, None, Some(&owner)).await.1;
    assert_eq!(removed["distinct"], 1);
    assert_eq!(removed["links"], 0);
    assert_eq!(removed["places"][3]["count"], 1);
    assert_eq!(removed["places"][3]["first"]["title"], "B");
    assert_eq!(get(&app, "/api/pages/places/alpine").await.1, json!([]));
}
