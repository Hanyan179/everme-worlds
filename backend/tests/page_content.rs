//! 頁面內容（`/api/pages/*`、`/api/admin/pages/*`）。
//!
//! 驗的是「錯了會默默壞掉」的幾條：
//!   · 新安装和重命名均不写入其他站点的资料。
//!   · 存進去的就是讀出來的（含多語）
//!   · 沒登入不能改、不合法的整份擋下來而且不改動

mod common;

use axum::http::StatusCode;
use common::{get, owner_token, request, test_app};
use serde_json::json;

async fn set_site_name(pool: &sqlx::SqlitePool, name: &str) {
    sqlx::query("INSERT OR REPLACE INTO site_settings (key, value) VALUES ('site', ?)")
        .bind(json!({ "name": name, "disabled_pages": [] }).to_string())
        .execute(pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn 沒填過的關於頁是空的() {
    let (app, _pool) = test_app().await;
    let (status, v) = get(&app, "/api/pages/about").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(v["chapters"], json!([]));
    assert_eq!(v["skills"], json!([]));
}

#[tokio::test]
async fn new_sites_have_no_imported_pages() {
    let (app, pool) = test_app().await;
    set_site_name(&pool, "Empty site").await;
    let (_, v) = get(&app, "/api/pages/about").await;
    assert_eq!(v["chapters"], json!([]), "別人的站不能拿到原作者的關於頁");
    let (_, v) = get(&app, "/api/pages/log").await;
    assert_eq!(v["milestones"], json!([]), "別人的站不能拿到原作者的里程碑");
    let (_, v) = get(&app, "/api/pages/works").await;
    assert_eq!(v["items"], json!([]), "別人的站不能拿到原作者的作品");
    let (_, v) = get(&app, "/api/pages/qa").await;
    assert_eq!(v["items"], json!([]), "別人的站不能拿到原作者的問答");
    let (_, v) = get(&app, "/api/pages/setup").await;
    assert_eq!(v["bays"], json!([]), "別人的站不能拿到原作者的設備");

    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM page_content").fetch_one(&pool).await.unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
async fn 日誌的起點沒填就是第一篇文章那天_存的還是空的() {
    let (app, pool) = test_app().await;
    sqlx::query("DELETE FROM posts").execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO posts (title, content, status, created_at) VALUES ('草稿', 'x', 'draft', '2020-01-01 00:00:00')")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO posts (title, content, status, created_at) VALUES ('第一篇', 'x', 'published', '2024-05-06 09:00:00')")
        .execute(&pool)
        .await
        .unwrap();
    let (_, v) = get(&app, "/api/pages/log").await;
    assert_eq!(v["start"], "2024-05-06T00:00:00Z", "草稿不算");

    let token = owner_token(true);
    let (status, saved) = request(
        &app,
        "PUT",
        "/api/admin/pages/log",
        Some(json!({ "start": "", "milestones": [] })),
        Some(&token),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["start"], "", "存進去的是空的，下一篇文章更早的話起點會跟著變");
}

#[tokio::test]
async fn 存進去的就是讀出來的() {
    let (app, _pool) = test_app().await;
    let token = owner_token(true);
    let body = json!({
        "chapters": [{ "year": "2020", "title": { "zh-TW": "開始", "en": "Start" }, "subtitle": {}, "line": { "zh-TW": "一句話" } }],
        "skills": [{ "label": { "zh-TW": "前端" }, "items": ["React"] }],
        "jobs": [],
        "quote": null
    });
    let (status, v) = request(&app, "PUT", "/api/admin/pages/about", Some(body.clone()), Some(&token)).await;
    assert_eq!(status, StatusCode::OK, "{v}");
    let (_, again) = get(&app, "/api/pages/about").await;
    assert_eq!(again, body);
}

#[tokio::test]
async fn 沒登入不能改() {
    let (app, _pool) = test_app().await;
    let (status, _) =
        request(&app, "PUT", "/api/admin/pages/about", Some(json!({ "chapters": [] })), None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn 不合法的整份擋下來_而且不改動() {
    let (app, _pool) = test_app().await;
    let token = owner_token(true);
    let ok = json!({ "chapters": [{ "year": "2004", "title": { "zh-TW": "出生" } }] });
    request(&app, "PUT", "/api/admin/pages/about", Some(ok), Some(&token)).await;
    let (_, before) = get(&app, "/api/pages/about").await;

    let bad = json!({ "chapters": [{ "year": "2004", "title": { "fr": "naissance" } }] });
    let (status, v) = request(&app, "PUT", "/api/admin/pages/about", Some(bad), Some(&token)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{v}");
    assert!(v["error"].as_str().unwrap_or_default().contains("fr"));
    let (_, after) = get(&app, "/api/pages/about").await;
    assert_eq!(before, after);
}

#[tokio::test]
async fn 作品填過之後_github_works_照這份抓_不再看環境變數() {
    let (_app, pool) = test_app().await;
    assert_eq!(
        everme_backend::handlers::page_content::works_repos(&pool).await.unwrap(),
        None,
        "還沒填過：讓 /api/github/works 退回 GITHUB_WORKS"
    );
    sqlx::query("INSERT INTO page_content (key, value) VALUES ('works', ?)")
        .bind(json!({ "items": [{ "repo": "a/b" }, { "repo": "c/d" }] }).to_string())
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        everme_backend::handlers::page_content::works_repos(&pool).await.unwrap(),
        Some(vec!["a/b".to_string(), "c/d".to_string()])
    );
}

#[tokio::test]
async fn 作品的_repo_寫壞了擋下來_預覽要登入() {
    let (app, _pool) = test_app().await;
    let token = owner_token(true);
    let bad = json!({ "items": [{ "repo": "not a repo" }] });
    let (status, v) = request(&app, "PUT", "/api/admin/pages/works", Some(bad), Some(&token)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{v}");
    let (status, _) = get(&app, "/api/admin/github/works?repos=a/b").await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "預覽用的是站上的 token，不能讓人隨便打");
}

#[tokio::test]
async fn 問答的答案可以比一般欄位長_但有上限() {
    let (app, _pool) = test_app().await;
    let token = owner_token(true);
    let long = "字".repeat(1500);
    let ok = json!({ "items": [{ "q": { "zh-TW": "問" }, "a": { "zh-TW": long } }] });
    let (status, v) = request(&app, "PUT", "/api/admin/pages/qa", Some(ok), Some(&token)).await;
    assert_eq!(status, StatusCode::OK, "{v}");
    let too_long = json!({ "items": [{ "q": { "zh-TW": "問" }, "a": { "zh-TW": "字".repeat(2001) } }] });
    let (status, _) = request(&app, "PUT", "/api/admin/pages/qa", Some(too_long), Some(&token)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn 設備最多四艙_座標要在畫面裡() {
    let (app, _pool) = test_app().await;
    let token = owner_token(true);
    let five = json!({ "bays": [{}, {}, {}, {}, {}] });
    let (status, _) = request(&app, "PUT", "/api/admin/pages/setup", Some(five), Some(&token)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "貨艙只有四格");
    let off = json!({ "bays": [{ "on": true, "parts": [{ "name": "顯示卡", "at": [120, 50] }] }] });
    let (status, _) = request(&app, "PUT", "/api/admin/pages/setup", Some(off), Some(&token)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "落點跑出圖外");
    let ok = json!({ "bays": [{ "on": true, "image": { "url": "/uploads/a.webp", "ratio": 0.75 },
        "parts": [{ "key": "p1", "name": "顯示卡", "at": [40, 50], "b": [10, 90] }] }] });
    let (status, v) = request(&app, "PUT", "/api/admin/pages/setup", Some(ok), Some(&token)).await;
    assert_eq!(status, StatusCode::OK, "{v}");
}
