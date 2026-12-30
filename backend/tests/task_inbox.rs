mod common;

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use common::{owner_token, request, request_full, test_app};
use http_body_util::BodyExt;
use ring::{
    digest,
    rand::SystemRandom,
    signature::{Ed25519KeyPair, KeyPair},
};
use serde_json::{Value, json};
use tower::ServiceExt;

const SOURCES: &str = "/api/admin/task-sources";
const INBOX: &str = "/api/admin/inbox";
const ENDPOINT: &str = "ep_123456789abcdefghijklm";
const ALERT: &str = r#"{"outcome":"attention","title":"复核两项","message":"<b>文本</b>\n请查看任务结果"}"#;

struct Sender {
    signing: Ed25519KeyPair,
    id: String,
}

impl Sender {
    fn new() -> Self {
        let pkcs8 = Ed25519KeyPair::generate_pkcs8(&SystemRandom::new()).unwrap();
        let signing = Ed25519KeyPair::from_pkcs8(pkcs8.as_ref()).unwrap();
        let id = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .encode(digest::digest(&digest::SHA256, signing.public_key().as_ref()));
        Self { signing, id }
    }

    fn details(&self) -> Value {
        let public = STANDARD.encode(self.signing.public_key().as_ref());
        json!({"name":"日报","pairingCode":format!("{ENDPOINT}.whpk_{public}")})
    }

    async fn enroll(&self, app: &Router) {
        let (s, h, v) =
            request_full(app, "POST", SOURCES, Some(self.details()), Some(&owner_token(true))).await;
        assert_eq!(s, StatusCode::CREATED, "{v}");
        assert_eq!(h[header::CACHE_CONTROL], "private, no-store");
        assert_eq!(v["id"], self.id);
        assert_eq!(v["includeSuccess"], false);
        assert_eq!(v["revision"], 1);
        assert!(!v.to_string().contains("whpk_"));
    }

    fn delivery(&self, event: &str, body: &str, skew: i64) -> Request<Body> {
        let ts = chrono::Utc::now().timestamp() + skew;
        let hash = digest::digest(&digest::SHA256, format!("{ENDPOINT}.{event}.{ts}.{body}").as_bytes());
        let sig = STANDARD.encode(self.signing.sign(hash.as_ref()));
        Request::post(format!("/api/integrations/harness/{}", self.id))
            .header("webhook-id", event)
            .header("webhook-timestamp", ts.to_string())
            .header("webhook-signature", format!("v2a,{sig}"))
            .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
            .body(Body::from(body.to_owned()))
            .unwrap()
    }

    async fn send(&self, app: &Router, event: &str, body: &str) -> (StatusCode, Value) {
        deliver(app, self.delivery(event, body, 0)).await
    }
}

async fn deliver(app: &Router, req: Request<Body>) -> (StatusCode, Value) {
    let response = app.clone().oneshot(req).await.unwrap();
    let status = response.status();
    assert_eq!(response.headers()[header::CACHE_CONTROL], "private, no-store");
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap())
}

async fn owner(app: &Router, method: &str, path: &str, data: Option<Value>) -> (StatusCode, Value) {
    request(app, method, path, data, Some(&owner_token(true))).await
}

#[tokio::test]
async fn only_owner_can_manage_or_read_and_bearer_alone_cannot_deliver() {
    let (app, pool) = test_app().await;
    sqlx::query("INSERT INTO oauth_users (id,provider,provider_id,display_name,role) VALUES (71,'github','fixture-task-admin','Admin','ADMIN')").execute(&pool).await.unwrap();
    let now = everme_backend::util::now_secs();
    let admin = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({"userId":71,"provider":"github","iat":now,"exp":now+3600}),
        &jsonwebtoken::EncodingKey::from_secret(common::TEST_SECRET.as_bytes()),
    )
    .unwrap();
    for (method, url) in [
        ("GET", SOURCES),
        ("POST", SOURCES),
        ("GET", INBOX),
        ("GET", "/api/admin/inbox/1"),
        ("PUT", "/api/admin/task-sources/invalid"),
        ("PUT", "/api/admin/inbox/1"),
    ] {
        for (token, status) in
            [(None, StatusCode::UNAUTHORIZED), (Some(admin.as_str()), StatusCode::FORBIDDEN)]
        {
            let (s, h, _) = request_full(&app, method, url, Some(json!({})), token).await;
            assert_eq!(s, status);
            assert_eq!(h[header::CACHE_CONTROL], "private, no-store");
        }
    }
    let sender = Sender::new();
    sender.enroll(&app).await;
    assert_eq!(
        owner(&app, "POST", &format!("/api/integrations/harness/{}", sender.id), Some(json!({}))).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(owner(&app, "GET", INBOX, None).await.1["total"], 0);
}

#[tokio::test]
async fn only_enrolled_key_accepts_fresh_unmodified_single_signature_and_plain_results() {
    let (app, _) = test_app().await;
    let sender = Sender::new();
    assert_eq!(sender.send(&app, "unpaired", ALERT).await.0, StatusCode::UNAUTHORIZED);
    sender.enroll(&app).await;
    let mut forged = Sender::new();
    forged.id.clone_from(&sender.id);
    let mut edited = sender.delivery("changed", ALERT, 0);
    *edited.body_mut() = Body::from(ALERT.replace("复核", "已处理"));
    let mut repeated = sender.delivery("duplicate", ALERT, 0);
    repeated.headers_mut().append("webhook-id", "duplicate".parse().unwrap());
    for req in [
        edited,
        repeated,
        forged.delivery("forged", ALERT, 0),
        sender.delivery("late", ALERT, -310),
        sender.delivery("future", ALERT, 315),
        sender.delivery("id.invalid", ALERT, 0),
    ] {
        let (s, v) = deliver(&app, req).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        assert_eq!(v["code"], "taskUnauthorized");
    }
    for invalid in [
        r#"{"outcome":"failure","title":"x","message":"x","command":"shell"}"#,
        r#"{"outcome":"success","title":"x","message":""}"#,
        r#"{"outcome":"success","title":"x\u202e","message":"x"}"#,
        r#"{"outcome":"run","title":"x","message":"x"}"#,
        r#"{"outcome":"failure","title":"x","title":"y","message":"private_canary"}"#,
    ] {
        let (s, v) = sender.send(&app, "invalid", invalid).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        assert!(!v.to_string().contains("private_canary"));
    }
    assert_eq!(sender.send(&app, "large", &"a".repeat(12289)).await.0, StatusCode::PAYLOAD_TOO_LARGE);
    let mut wrong_type = sender.delivery("text", ALERT, 0);
    wrong_type.headers_mut().remove(header::CONTENT_TYPE);
    assert_eq!(deliver(&app, wrong_type).await.0, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    assert_eq!(owner(&app, "GET", INBOX, None).await.1["total"], 0);
}

#[tokio::test]
async fn duplicate_concurrent_retries_deliver_only_once_and_read_requires_revision() {
    let (app, _) = test_app().await;
    let sender = Sender::new();
    sender.enroll(&app).await;
    let (a, b) = tokio::join!(sender.send(&app, "once", ALERT), sender.send(&app, "once", ALERT));
    assert_eq!(a.0, StatusCode::OK);
    assert_eq!(b.0, StatusCode::OK);
    assert_ne!(a.1["duplicate"], b.1["duplicate"]);
    assert_eq!(a.1["eventId"], "once");
    assert!(a.1["receivedAt"].is_number());
    assert_eq!(a.1["receivedAt"], b.1["receivedAt"]);
    let receipts = owner(&app, "GET", "/api/admin/inbox?receipts=true", None).await.1;
    let counters = owner(&app, "GET", "/api/admin/inbox?counts_only=true", None).await.1;
    assert_eq!(counters["unread"], 1);
    assert_eq!(counters["messages"], json!([]));
    assert!(!counters.to_string().contains("once"));
    let receipt = owner(&app, "GET", "/api/admin/inbox?receipt_id=1", None).await.1;
    assert_eq!(receipt["messages"], receipts["messages"]);
    assert_eq!(owner(&app, "GET", "/api/admin/inbox?receipt_id=2", None).await.1["total"], 0);
    assert_eq!(receipts["messages"][0]["hasContent"], true);
    assert!(receipts["messages"][0]["message"].is_null());
    assert!(!receipts.to_string().contains("复核"));
    assert_eq!(owner(&app, "GET", "/api/admin/inbox/1", None).await.1["title"], "复核两项");
    assert_eq!(sender.send(&app, "once", &ALERT.replace("两项", "三项")).await.0, StatusCode::CONFLICT);
    let list = owner(&app, "GET", INBOX, None).await.1;
    assert_eq!(list["unread"], 1);
    assert_eq!(list["total"], 1);
    assert_eq!(list["messages"][0]["sourceName"], "日报");
    assert_eq!(list["messages"][0]["message"], "<b>文本</b>\n请查看任务结果");
    let mark = |revision: u32, read: bool| {
        owner(&app, "PUT", "/api/admin/inbox/1", Some(json!({"read":read,"revision":revision})))
    };
    assert_eq!(mark(1, true).await.0, StatusCode::NO_CONTENT);
    assert_eq!(mark(1, false).await.0, StatusCode::CONFLICT);
    assert_eq!(owner(&app, "GET", "/api/admin/inbox?unread=true", None).await.1["total"], 0);
    assert_eq!(mark(2, false).await.0, StatusCode::NO_CONTENT);
    assert_eq!(owner(&app, "GET", INBOX, None).await.1["unread"], 1);
}

#[tokio::test]
async fn suppressed_success_has_no_text_revocation_blocks_retries_and_cannot_be_reversed() {
    let (app, pool) = test_app().await;
    let sender = Sender::new();
    let (status, error) =
        owner(&app, "POST", SOURCES, Some(json!({"name":"bad","pairingCode":"whsk_private_canary"}))).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert!(!error.to_string().contains("private_canary"));
    sender.enroll(&app).await;
    assert_eq!(owner(&app, "POST", SOURCES, Some(sender.details())).await.0, StatusCode::CONFLICT);
    let success = ALERT.replace("attention", "success");
    assert_eq!(sender.send(&app, "ok", &success).await.0, StatusCode::OK);
    assert_eq!(owner(&app, "GET", INBOX, None).await.1["total"], 0);
    let hidden: bool = sqlx::query_scalar("SELECT title IS NULL AND message IS NULL FROM task_deliveries")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(hidden);
    let receipts = owner(&app, "GET", "/api/admin/inbox?receipts=true", None).await.1;
    assert_eq!(receipts["total"], 1);
    assert_eq!(receipts["unread"], 0);
    assert_eq!(receipts["messages"][0]["hasContent"], false);
    assert_eq!(owner(&app, "GET", "/api/admin/inbox/1", None).await.0, StatusCode::NOT_FOUND);
    assert_eq!(
        owner(&app, "PUT", "/api/admin/inbox/1", Some(json!({"read":true,"revision":1}))).await.0,
        StatusCode::CONFLICT
    );
    let path = format!("{SOURCES}/{}", sender.id);
    let change = |revision: u32, revoke: bool| {
        owner(&app, "PUT", &path, Some(json!({"includeSuccess":true,"revoke":revoke,"revision":revision})))
    };
    assert_eq!(change(1, false).await.0, StatusCode::NO_CONTENT);
    assert_eq!(change(1, true).await.0, StatusCode::CONFLICT);
    assert_eq!(sender.send(&app, "ok", &success).await.1["duplicate"], true);
    assert_eq!(sender.send(&app, "new", &success).await.0, StatusCode::OK);
    assert_eq!(change(2, true).await.0, StatusCode::NO_CONTENT);
    assert_eq!(change(3, false).await.0, StatusCode::CONFLICT);
    assert_eq!(sender.send(&app, "new", &success).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(sender.send(&app, "after", ALERT).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(owner(&app, "POST", SOURCES, Some(sender.details())).await.0, StatusCode::CONFLICT);
    assert_eq!(owner(&app, "GET", INBOX, None).await.1["total"], 1);
    let sources = owner(&app, "GET", SOURCES, None).await.1;
    assert!(sources[0]["revokedAt"].is_number() && sources[0]["lastReceivedAt"].is_number());
}

#[tokio::test]
async fn source_quota_limits_new_results_but_allows_exact_retries_and_inbox_paging() {
    let (app, pool) = test_app().await;
    let sender = Sender::new();
    sender.enroll(&app).await;
    for i in 0..30 {
        assert_eq!(sender.send(&app, &format!("event_{i}"), ALERT).await.0, StatusCode::OK);
    }
    assert_eq!(sender.send(&app, "over", ALERT).await.0, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(sender.send(&app, "event_0", ALERT).await.1["duplicate"], true);
    let list = owner(&app, "GET", "/api/admin/inbox?page=200", None).await.1;
    assert_eq!(list["total"], 30);
    assert_eq!(list["page"], 2);
    assert_eq!(list["messages"].as_array().unwrap().len(), 10);
    sqlx::query("UPDATE task_deliveries SET received_at=unixepoch()-65").execute(&pool).await.unwrap();
    sqlx::query(
        "WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<170)
        INSERT INTO task_deliveries(source_id,event_id,digest,outcome,received_at)
        SELECT ?,'filtered_'||i,zeroblob(32),'success',unixepoch()-120 FROM n",
    )
    .bind(&sender.id)
    .execute(&pool)
    .await
    .unwrap();
    assert_eq!(sender.send(&app, "daily", ALERT).await.0, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(owner(&app, "GET", INBOX, None).await.1["total"], 30);
}
