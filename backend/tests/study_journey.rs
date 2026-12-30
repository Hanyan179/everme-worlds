mod common;

use axum::http::StatusCode;
use common::{get, owner_token, request, test_app};
use serde_json::json;

#[tokio::test]
async fn the_study_path_is_opt_in_and_does_not_change_profile_or_disclose_dormant_labels() {
    let (app, _) = test_app().await;
    let owner = owner_token(true);
    let path = "/api/admin/pages/study-journey";
    let public = "/api/pages/study-journey";
    request(&app, "PUT", "/api/admin/site/config", Some(json!({"disabled_pages":[]})), Some(&owner)).await;
    let before = get(&app, "/api/pages/profile").await.1;
    let blank = get(&app, public).await.1;
    assert_eq!(blank["enabled"], false);
    assert_eq!(get(&app, path).await.0, StatusCode::UNAUTHORIZED);
    let payload = json!({"revision":0,"enabled":true,"handset":{},"passage":{"en":"The river","_src":"stamp"},"dedication":{"zh-CN":"写给未来"}});
    assert_eq!(request(&app, "PUT", path, Some(payload.clone()), None).await.0, StatusCode::UNAUTHORIZED);
    let mut bad = payload.clone();
    bad["passage"]["en"] = json!("x".repeat(73));
    assert_eq!(request(&app, "PUT", path, Some(bad), Some(&owner)).await.0, StatusCode::BAD_REQUEST);
    let (ok, live) = request(&app, "PUT", path, Some(payload.clone()), Some(&owner)).await;
    assert_eq!(ok, StatusCode::OK);
    assert_eq!(live["revision"], 1);
    assert_eq!(get(&app, public).await.1["passage"], json!({"en":"The river"}));
    assert_eq!(request(&app, "PUT", path, Some(payload), Some(&owner)).await.0, StatusCode::CONFLICT);
    assert_eq!(request(&app, "PUT", path, Some(live.clone()), Some(&owner)).await.1, live);
    let mut hidden = live;
    hidden["enabled"] = json!(false);
    hidden["passage"]["en"] = json!("Private working label");
    let saved = request(&app, "PUT", path, Some(hidden), Some(&owner)).await.1;
    assert_eq!(get(&app, public).await.1, blank);
    assert_eq!(request(&app, "GET", path, None, Some(&owner)).await.1, saved);
    assert_eq!(get(&app, "/api/pages/profile").await.1, before);
}
