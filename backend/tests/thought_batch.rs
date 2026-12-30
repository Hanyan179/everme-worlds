mod common;

use common::{get, owner_token, request, request_full, test_app};
use serde_json::{Value, json};

const PAGE: &str = "/api/admin/thoughts/page?status=draft";
const PUBLISH: &str = "/api/admin/thoughts/batch-publish";

#[tokio::test]
async fn pages_only_materialize_the_requested_slice_of_fifty_thousand_private_updates() {
    let (app, db) = test_app().await;
    let token = owner_token(true);
    let auth = Some(token.as_str());
    sqlx::query(
        "WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<50000)
        INSERT INTO thoughts(id,content,created_at) SELECT 100000+i, 'private-' || i, '2022-01-01' FROM n",
    )
    .execute(&db)
    .await
    .unwrap();
    assert_eq!(get(&app, PAGE).await.0, 401);
    let (status, headers, first) = request_full(&app, "GET", PAGE, None, auth).await;
    assert_eq!(status, 200);
    assert!(headers["cache-control"].to_str().unwrap().contains("no-store"));
    assert_eq!(first["total"], 50000);
    assert_eq!(first["page_size"], 20);
    let rows = first["thoughts"].as_array().unwrap();
    assert_eq!(rows.len(), 20);
    assert_eq!(rows[0]["id"], 150000);
    assert_eq!(rows[0]["revision"], 1);
    let (_, deep) = request(&app, "GET", &format!("{PAGE}&page=2499"), None, auth).await;
    assert_eq!(deep["thoughts"][0]["id"], 100040);
    let (_, end) = request(&app, "GET", &format!("{PAGE}&page=99999999&page_size=9999"), None, auth).await;
    assert_eq!(end["page"], 500);
    assert_eq!(end["thoughts"].as_array().unwrap().len(), 100);
    assert_eq!(end["thoughts"][99]["id"], 100001);
    let plan: Vec<(i64, i64, i64, String)> = sqlx::query_as(
        "EXPLAIN QUERY PLAN SELECT id FROM thoughts
        WHERE status='draft' ORDER BY created_at DESC,id DESC LIMIT 20 OFFSET 49960",
    )
    .fetch_all(&db)
    .await
    .unwrap();
    assert!(plan.iter().any(|row| row.3.contains("idx_thoughts_status_date")));
    assert!(!plan.iter().any(|row| row.3.contains("TEMP B-TREE")));
    assert!(!get(&app, "/api/thoughts").await.1.to_string().contains("private-"));
    let (_, legacy) = request(&app, "GET", "/api/admin/thoughts?status=draft&offset=50000", None, auth).await;
    assert_eq!(legacy["thoughts"], json!([]));

    let thousand: Vec<Value> = (100001..=101000).map(|id| json!({"id":id,"revision":1})).collect();
    let (status, written) = request(&app, "POST", PUBLISH, Some(json!({"items":thousand})), auth).await;
    assert_eq!(status, 200);
    assert_eq!(written, json!({"published":1000,"already_published":0}));
    let (_, remaining) = request(&app, "GET", &format!("{PAGE}&page=2500"), None, auth).await;
    assert_eq!(remaining["total"], 49000);
    assert_eq!(remaining["page"], 2450);
    assert_eq!(remaining["thoughts"][19]["id"], 101001);
}

#[tokio::test]
async fn batch_publishes_exact_reviewed_items_and_resists_edits_retries_and_withdrawal() {
    let (app, db) = test_app().await;
    let token = owner_token(true);
    let auth = Some(token.as_str());
    let (_, result) = request(&app,"POST","/api/admin/thoughts/import",Some(json!({
        "content":"reviewed X update","x_source":{"url":"https://x.com/example/status/123","published_at":"2020-04-02T08:31:54+08:00"}
    })),auth).await;
    let id = result["data"]["id"].as_i64().unwrap();
    sqlx::query("INSERT INTO thoughts(id,content) VALUES (7001,'second'), (7002,'unselected')")
        .execute(&db)
        .await
        .unwrap();
    let (_, before) = request(&app, "GET", PAGE, None, auth).await;
    let first = before["thoughts"].as_array().unwrap().iter().find(|v| v["id"] == id).unwrap();
    let items = json!({"items":[{"id":id,"revision":first["revision"]},{"id":7001,"revision":1}]});
    sqlx::query("INSERT INTO thoughts(id,content) VALUES (7003,'imported after review')")
        .execute(&db)
        .await
        .unwrap();
    assert_eq!(request(&app, "POST", PUBLISH, Some(items.clone()), None).await.0, 401);
    sqlx::query("UPDATE thoughts SET content='revised' WHERE id=7001").execute(&db).await.unwrap();
    let (status, conflict) = request(&app, "POST", PUBLISH, Some(items.clone()), auth).await;
    assert_eq!(status, 409);
    assert_eq!(conflict["conflicting_ids"], json!([7001]));
    assert_eq!(get(&app, &format!("/api/thoughts/{id}")).await.0, 404);
    let mut reviewed = items.clone();
    reviewed["items"][1]["revision"] = json!(2);
    let (status, r) = request(&app, "POST", PUBLISH, Some(reviewed.clone()), auth).await;
    assert_eq!(status, 200);
    assert_eq!(r, json!({"published":2,"already_published":0}));
    let (_, retry) = request(&app, "POST", PUBLISH, Some(reviewed.clone()), auth).await;
    assert_eq!(retry, json!({"published":0,"already_published":2}));
    assert_eq!(get(&app, "/api/thoughts/7001").await.1["thought"]["content"], "revised");
    for private in [7002, 7003] {
        assert_eq!(get(&app, &format!("/api/thoughts/{private}")).await.0, 404);
    }
    let (_, public) = request(&app, "GET", "/api/admin/thoughts/page?status=published", None, auth).await;
    let published = public["thoughts"].as_array().unwrap().iter().find(|v| v["id"] == id).unwrap();
    for key in ["content", "content_origin", "created_at"] {
        assert_eq!(published[key], first[key]);
    }
    request(&app, "PUT", &format!("/api/admin/thoughts/{id}"), Some(json!({"status":"draft"})), auth).await;
    assert_eq!(request(&app, "POST", PUBLISH, Some(reviewed), auth).await.0, 409);
    assert_eq!(get(&app, &format!("/api/thoughts/{id}")).await.0, 404);
}

#[tokio::test]
async fn invalid_or_deleted_selection_does_not_publish_the_remaining_draft() {
    let (app, db) = test_app().await;
    let token = owner_token(true);
    let auth = Some(token.as_str());
    sqlx::query("INSERT INTO thoughts(id,content) VALUES (9000,'still private')").execute(&db).await.unwrap();
    let good = json!({"id":9000,"revision":1});
    let too_many: Vec<Value> = (1..=1001).map(|i| json!({"id":i,"revision":1})).collect();
    for selection in [json!([]), json!([good, good]), json!([{"id":-1,"revision":1}]), json!(too_many)] {
        assert_eq!(request(&app, "POST", PUBLISH, Some(json!({"items":selection})), auth).await.0, 400);
    }
    let both = json!({"items":[good,{"id":9001,"revision":1}]});
    assert_eq!(request(&app, "POST", PUBLISH, Some(both), auth).await.0, 409);
    assert_eq!(get(&app, "/api/thoughts/9000").await.0, 404);
    sqlx::query("INSERT INTO thoughts(content,ref_type,ref_json) VALUES ('old association','media','{\"key\":\"track:42\"}')")
        .execute(&db).await.unwrap();
    let keys = "/api/admin/thoughts/linked-records?keys=%5B%22track%3A42%22%2C%22track%3A43%22%5D";
    assert_eq!(get(&app, keys).await.0, 401);
    assert_eq!(request(&app, "GET", keys, None, auth).await.1, json!(["track:42"]));
}
