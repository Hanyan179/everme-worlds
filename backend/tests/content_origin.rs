mod common;

use axum::http::StatusCode;
use common::{get, owner_token, request, test_app};
use serde_json::json;

#[tokio::test]
async fn private_origin_survives_edits_and_only_opted_in_links_reach_readers() {
    let (app, _) = test_app().await;
    let token = owner_token(true);
    let link = "https://example.feishu.cn/docx/private-source";
    let private = json!({"platform":"feishu", "url":link, "show_url":false});
    let public = json!({"platform":"x", "url":"https://x.com/example/status/123", "show_url":true});

    for kind in ["posts", "thoughts"] {
        let base = format!("/api/admin/{kind}");
        let input = json!({"title":"Origin fixture", "slug":"origin-fixture", "content":"Origin test", "status":"published", "content_origin":private});
        let (status, created) = request(&app, "POST", &base, Some(input), Some(&token)).await;
        assert!(status.is_success(), "{status} {created}");
        let id = if kind == "posts" { &created["data"]["id"] } else { &created["id"] };
        let edit = format!("{base}/{id}");
        let path = if kind == "posts" {
            "/api/posts/origin-fixture".to_owned()
        } else {
            format!("/api/thoughts/{id}")
        };
        let update = |body| request(&app, "PUT", &edit, Some(body), Some(&token));
        assert!(update(json!({"content":"Edited"})).await.0.is_success());
        let (status, owner) = request(&app, "GET", &base, None, Some(&token)).await;
        assert!(status.is_success());
        let record = owner[kind].as_array().unwrap().iter().find(|r| r["id"] == *id).unwrap();
        assert_eq!(record["content_origin"], private);
        let (status, rejected) =
            update(json!({"content_origin":{"platform":"feishu", "url":"javascript:alert(1)"}})).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{rejected}");
        for url in [&path, &format!("/api/{kind}")] {
            let (status, read) = get(&app, url).await;
            assert!(status.is_success(), "{status} {read}");
            assert!(read.to_string().contains("feishu"));
            assert!(!read.to_string().contains(link));
        }
        assert!(update(json!({"content_origin":public})).await.0.is_success());
        assert!(get(&app, &path).await.1.to_string().contains("x.com/example/status/123"));
        let douyin = json!({"platform":"douyin", "url":"https://www.douyin.com/video/123", "show_url":false});
        assert!(update(json!({"content_origin":douyin})).await.0.is_success());
        let (_, owner) = request(&app, "GET", &base, None, Some(&token)).await;
        let saved = owner[kind].as_array().unwrap().iter().find(|row| row["id"] == *id).unwrap();
        assert_eq!(saved["content_origin"], douyin);
        let reader = get(&app, &path).await.1;
        assert!(reader.to_string().contains("douyin"));
        assert!(!reader.to_string().contains("www.douyin.com/video/"));
        assert!(update(json!({"content_origin":null})).await.0.is_success());
        assert!(!get(&app, &path).await.1.to_string().contains("x.com/example/status/123"));
    }
    assert_eq!(get(&app, "/api/admin/thoughts").await.0, StatusCode::UNAUTHORIZED);
}
