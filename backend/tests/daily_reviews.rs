mod common;
use axum::{
    Router,
    http::{StatusCode, header},
};
use common::{owner_token, request, request_full, test_app};
use serde_json::{Value, json};

const INDEX: &str = "/api/admin/daily-reviews";
const PREVIEW: &str = "/api/admin/daily-reviews/preview";
const IMPORT: &str = "/api/admin/daily-reviews/import";
const DAY: &str = "/api/admin/daily-reviews/2026-01-02";
const FIRST: &str = "【今日总结｜2026-01-02｜正式 v1】\n覆盖：MacBook 截至 22:30｜Mac Studio 截至 23:00\n## 我 的一天\n由 ChatGPT 整理\n\n我在书架上放了三本书。daily_secret_canary\n\n## AI 参与手记\n作者：ChatGPT\n我今天协助了分类。";
const SOURCE: &str = "https://chatgpt.com/c/11111111-2222-4333-8444-555555555555";

async fn owner(app: &Router, method: &str, path: &str, data: Option<Value>) -> (StatusCode, Value) {
    let (s, h, v) = request_full(app, method, path, data, Some(&owner_token(true))).await;
    assert_eq!(h[header::CACHE_CONTROL], "private, no-store");
    (s, v)
}
async fn import(app: &Router, text: &str, revision: u32) -> (StatusCode, Value) {
    owner(app, "POST", IMPORT, Some(json!({"text":text,"expectedRevision":revision}))).await
}

#[tokio::test]
async fn preview_write_read_history_pinned_source_and_old_draft_survive() {
    // SAFETY: Nextest launches a separate process per test.
    unsafe { std::env::set_var("EVERME_DAILY_CONVERSATION_ID", SOURCE.rsplit('/').next().unwrap()) };
    let (app, pool) = test_app().await;
    sqlx::query("INSERT INTO posts(id,title,content,status) VALUES(99,'AI 使用回顾｜2026-01-02','legacy_secret','draft')").execute(&pool).await.unwrap();
    let payload = json!({"text":FIRST,"source":SOURCE,"expectedRevision":0});
    let (status, plan) = owner(&app, "POST", PREVIEW, Some(payload.clone())).await;
    assert_eq!(status, 200, "{plan}");
    assert_eq!(plan["action"], "create");
    assert_eq!(plan["expectedRevision"], 0);
    assert_eq!(plan["content"]["macbook"]["through"], "22:30");
    assert_eq!(plan["content"]["macStudio"]["through"], "23:00");
    assert_eq!(plan["content"]["body"], "我在书架上放了三本书。daily_secret_canary");
    assert_eq!(plan["content"]["note"], json!({"author":"ChatGPT","text":"我今天协助了分类。"}));
    assert_eq!(owner(&app, "GET", DAY, None).await.0, 404);
    let mut wrong = payload.clone();
    wrong["source"] = json!("https://chatgpt.com/c/99999999-2222-4333-8444-555555555555");
    assert_eq!(owner(&app, "POST", IMPORT, Some(wrong)).await.1["code"], "wrongSource");
    let (s, saved) = owner(&app, "POST", IMPORT, Some(payload.clone())).await;
    assert_eq!(s, 200, "{saved}");
    assert_eq!(saved["stamp"]["origin"], "import");
    assert_eq!(saved["source"], SOURCE);
    assert_eq!(saved["content"], plan["content"]);
    assert_eq!(owner(&app, "POST", IMPORT, Some(payload)).await.1, saved);
    assert_eq!(owner(&app, "GET", DAY, None).await.1, saved);
    let later = FIRST.replace("01-02", "01-03");
    assert_eq!(import(&app, &later, 0).await.0, 200);
    let backfill = FIRST.replace("01-02", "01-01");
    assert_eq!(import(&app, &backfill, 0).await.0, 200);
    let (_, list) = owner(&app, "GET", INDEX, None).await;
    assert_eq!(list["days"].as_array().unwrap().len(), 3);
    assert_eq!(list["days"][0]["day"], "2026-01-03");
    assert_eq!(list["days"][2]["day"], "2026-01-01");
    assert_eq!(list["legacy"][0]["postId"], 99);
    assert!(!list.to_string().contains("secret"));
    let old: String = sqlx::query_scalar("SELECT content FROM posts WHERE id=99 AND status='draft'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(old, "legacy_secret");
}

#[tokio::test]
async fn explicit_gaps_missing_devices_no_activity_and_ambiguous_byline_are_distinct() {
    let (app, _) = test_app().await;
    let base = "【今日总结｜2026-01-02｜正式 v1】";
    let preview = |body: &str| owner(&app, "POST", PREVIEW, Some(json!({"text":format!("{base}\n{body}")})));
    let (_, v) = preview(
        "MacBook：缺报\nMac Studio：截至 23:00\n缺口：未收到另一个设备\n我 的一天\n手稿已存，下周复核。",
    )
    .await;
    assert_eq!(v["content"]["macbook"]["status"], "missing");
    assert_eq!(v["content"]["macStudio"]["status"], "reported");
    assert_eq!(v["content"]["gaps"], json!(["未收到另一个设备"]));
    assert!(v["content"]["note"].is_null());
    assert_eq!(v["content"]["noActivity"], false);
    let (_, quiet) = preview("MacBook：无活动\nMac Studio：无活动\n今天没有活动。").await;
    assert_eq!(quiet["content"]["noActivity"], true);
    assert_eq!(quiet["content"]["macbook"]["status"], "noActivity");
    let (_, summary) = preview("只有正文。").await;
    assert_eq!(summary["content"]["macbook"]["status"], "unknown");
    assert_eq!(summary["content"]["macStudio"]["through"], Value::Null);
    let (_, ambiguous) = preview("正文原句。\n## AI 参与手记\n我观察到一句话。").await;
    assert_eq!(ambiguous["content"]["body"], "正文原句。");
    assert!(ambiguous["content"]["note"]["author"].is_null());
    assert_eq!(ambiguous["content"]["note"]["text"], "我观察到一句话。");
    let (_, signed) = preview("正文原句。\nAI 参与手记（作者：另一位助手）\n我记录了一次选择。").await;
    assert_eq!(signed["content"]["note"]["author"], "另一位助手");
    assert_eq!(signed["content"]["note"]["text"], "我记录了一次选择。");
}

#[tokio::test]
async fn coverage_ranges_gaps_and_conflicting_byline_do_not_consume_free_prose() {
    let (app, _) = test_app().await;
    let payload = "【今日总结｜2026-01-02｜正式 v1】\n**Mac Studio**：00:00—23:00\n缺口：未收到 MacBook 的当日简报\n\nMac Studio 23:00 后还在保存文件。\n\n## AI 参与手记\n作者：ChatGPT\n署名：我\n我是手记的第一人称。";
    let (status, view) = import(&app, payload, 0).await;
    assert_eq!(status, 200, "{view}");
    let c = &view["content"];
    assert_eq!(c["macStudio"]["through"], "23:00");
    assert_eq!(c["macbook"]["status"], "missing");
    assert_eq!(c["gaps"][0], "未收到 MacBook 的当日简报");
    assert_eq!(c["body"], "Mac Studio 23:00 后还在保存文件。");
    assert!(c["note"]["author"].is_null());
    assert!(c["note"]["text"].as_str().unwrap().contains("我是手记的第一人称。"));
    let backwards = payload.replace("00:00—23:00", "23:00—12:00");
    assert_eq!(import(&app, &backwards, 1).await.1["code"], "invalidTime");
    let note_only = "【今日总结｜2026-01-02｜正式 v2】\nAI 参与手记\n署名：ChatGPT\n我不能代替他的正文。";
    assert_eq!(import(&app, note_only, 1).await.1["code"], "noBody");
    assert_eq!(owner(&app, "GET", DAY, None).await.1, view);
}

#[tokio::test]
async fn ignores_nonfinal_messages_invalid_dates_secrets_and_note_only_content() {
    let (app, _) = test_app().await;
    for (text, code) in [
        ("【当日事项｜2026-01-02｜Mac Studio｜截至 23:00｜正式 v1】\n设备摘要", "brief"),
        ("【今日总结｜2026-01-02｜试报 v1】\n试报", "trial"),
        ("【收条｜2026-01-02｜正式 v1】", "receipt"),
        ("【今日总结｜2026-02-31｜正式 v1】\n无活动", "invalidDate"),
        ("【今日总结｜2099-01-01｜正式 v1】\n未来", "futureDate"),
        ("【今日总结｜2026-01-02｜正式 v0】\n零版", "header"),
        ("【今日总结｜2026-01-02｜正式 v1】\nAI 参与手记\n我做了很多。", "noBody"),
        ("【今日总结｜2026-01-02｜正式 v1】\nMacBook 截至 26:00\n正文", "invalidTime"),
        ("【今日总结｜2026-01-02｜正式 v1】\n正文\n【今日总结｜2026-01-03｜正式 v1】\n其他", "mixed"),
        ("【今日总结｜2026-01-02｜正式 v1】\n密码=private-test-value", "sensitive"),
    ] {
        let (status, error) = import(&app, text, 0).await;
        assert_eq!(status, 400, "{error}");
        assert_eq!(error["code"], code);
        assert!(!error.to_string().contains("private-test-value"));
    }
    assert_eq!(owner(&app, "POST", IMPORT, Some(json!({"text":FIRST}))).await.1["code"], "previewFirst");
    assert_eq!(owner(&app, "GET", INDEX, None).await.1["days"], json!([]));
}

#[tokio::test]
async fn corrections_are_append_only_and_replayed_deliveries_never_replace_a_manual_edit() {
    let (app, _) = test_app().await;
    let (a, b) = tokio::join!(import(&app, FIRST, 0), import(&app, FIRST, 0));
    assert_eq!(a.0, 200);
    assert_eq!(a, b);
    assert_eq!(a.1["history"].as_array().unwrap().len(), 1);
    let changed = FIRST.replace("三本", "五本");
    assert_eq!(import(&app, &changed, 1).await.1["code"], "sameVersion");
    let v2 = changed.replace("v1", "v2");
    assert_eq!(import(&app, &v2, 0).await.1["code"], "stale");
    let (status, second) = import(&app, &v2, 1).await;
    assert_eq!(status, 200);
    assert_eq!(second["stamp"]["sourceVersion"], 2);
    assert_eq!(second["history"].as_array().unwrap().len(), 2);
    assert_eq!(import(&app, FIRST, 2).await.1["code"], "older");
    assert_eq!(owner(&app, "GET", &format!("{DAY}?revision=1"), None).await.1["content"], a.1["content"]);
    let mut manual = second["content"].clone();
    manual["body"] = json!("本人校正。");
    let edit = json!({"expectedRevision":2,"content":manual});
    let (status, record) = owner(&app, "PUT", DAY, Some(edit.clone())).await;
    assert_eq!(status, 200);
    assert_eq!(record["stamp"]["origin"], "owner");
    assert_eq!(record["stamp"]["revision"], 3);
    assert_eq!(record["stamp"]["sourceVersion"], 2);
    assert_eq!(record["content"]["note"], a.1["content"]["note"]);
    assert_eq!(owner(&app, "PUT", DAY, Some(edit)).await.0, 409);
    assert_eq!(import(&app, &v2.replace("v2", "v3"), 3).await.1["code"], "edited");
    assert_eq!(owner(&app, "GET", DAY, None).await.1, record);
    assert_eq!(owner(&app, "GET", INDEX, None).await.1["days"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn owner_only_not_in_public_search_feeds_or_resource_indexes() {
    let (app, pool) = test_app().await;
    assert_eq!(import(&app, FIRST, 0).await.0, 200);
    sqlx::query("INSERT INTO oauth_users (id,provider,provider_id,display_name,role) VALUES (77,'github','daily-read','Admin','ADMIN')").execute(&pool).await.unwrap();
    let now = everme_backend::util::now_secs();
    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({"userId":77,"provider":"github","iat":now,"exp":now+3600}),
        &jsonwebtoken::EncodingKey::from_secret(common::TEST_SECRET.as_bytes()),
    )
    .unwrap();
    for (method, path) in [
        ("GET", INDEX),
        ("GET", DAY),
        ("GET", "/api/admin/daily-reviews/2026-01-02?revision=1"),
        ("POST", PREVIEW),
        ("POST", IMPORT),
        ("PUT", DAY),
    ] {
        for (auth, status) in [(None, 401), (Some(token.as_str()), 403)] {
            let (s, h, body) = request_full(&app, method, path, Some(json!({"text":FIRST})), auth).await;
            assert_eq!(s, status);
            assert_eq!(h[header::CACHE_CONTROL], "private, no-store");
            assert!(!body.to_string().contains("daily_secret_canary"));
        }
    }
    for path in [
        "/api/posts?search=daily_secret_canary",
        "/api/thoughts",
        "/rss",
        "/api/thoughts/rss",
        "/api/pages/worlds",
        "/api/pages/places/valley",
    ] {
        let (s, v) = request(&app, "GET", path, None, None).await;
        assert_eq!(s, 200, "{path}");
        assert!(!v.to_string().contains("daily_secret_canary"));
    }
    for path in ["/api/daily-reviews/2026-01-02", "/api/resources/daily/1"] {
        assert_eq!(request(&app, "GET", path, None, None).await.0, 404);
    }
    let (s, v) = owner(&app, "GET", "/api/admin/resources?q=daily_secret_canary", None).await;
    assert_eq!(s, 200);
    assert_eq!(v["total"], 0);
}

#[tokio::test]
async fn free_form_prose_and_owner_adjustments_preserve_the_original_atomically() {
    let (app, _) = test_app().await;
    let text = "**【今日总结｜2026-01-02｜正式 v1】**\nMacBook 上的笔记是在 18:30 写完的。\n\n短诗一首，留给自己。\n\n我陪着他写完了。";
    let (_, plan) = owner(&app, "POST", PREVIEW, Some(json!({"text":text}))).await;
    assert_eq!(plan["content"]["macbook"]["status"], "unknown");
    assert!(plan["content"]["body"].as_str().unwrap().contains("18:30"));
    let mut reviewed = plan["content"].clone();
    reviewed["body"] = json!("MacBook 上的笔记是在 18:30 写完的。\n\n短诗一首，留给自己。");
    reviewed["note"] = json!({"author":"ChatGPT","text":"我陪着他写完了。"});
    let payload = json!({"text":text,"expectedRevision":0,"reviewed":reviewed});
    let (s, record) = owner(&app, "POST", IMPORT, Some(payload.clone())).await;
    assert_eq!(s, 200, "{record}");
    assert_eq!(record["history"].as_array().unwrap().len(), 2);
    assert_eq!(record["stamp"]["origin"], "owner");
    assert_eq!(record["content"], reviewed);
    assert_eq!(owner(&app, "POST", IMPORT, Some(payload)).await.1, record);
    assert_eq!(owner(&app, "GET", &format!("{DAY}?revision=1"), None).await.1["content"], plan["content"]);
    assert_eq!(import(&app, &text.replace("v1", "v2"), 2).await.0, 409);
}
