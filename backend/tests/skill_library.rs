mod common;
use axum::{
    Router,
    http::{StatusCode, header},
};
use common::{owner_token, request, request_full, test_app};
use serde_json::{Value, json};

const BASE: &str = "/api/admin/skills";

fn sample(id: &str, revision: u32) -> Value {
    json!({"expected_revision":revision,"skill":{
        "profile":{"id":id,"title":format!("Guide {id}"),"description":"Check references",
            "topic":"linking","audience":"both","input":"Two entries","output":"Preview",
            "example":"Compare the current revision.","related":["everme-links"],"enabled":true,"assistant":false},
        "instructions":"A private instruction to verify the sources."}})
}
async fn call(app: &Router, method: &str, path: &str, body: Option<Value>) -> (StatusCode, Value) {
    request(app, method, path, body, Some(&owner_token(true))).await
}

#[tokio::test]
async fn catalog_and_individual_guides_are_owner_only_no_store() {
    let (app, pool) = test_app().await;
    sqlx::query("INSERT INTO oauth_users (id,provider,provider_id,display_name,role) VALUES (72,'github','library-test','Admin','ADMIN')").execute(&pool).await.unwrap();
    let now = everme_backend::util::now_secs();
    let admin = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({"userId":72,"provider":"github","iat":now,"exp":now+3600}),
        &jsonwebtoken::EncodingKey::from_secret(common::TEST_SECRET.as_bytes()),
    )
    .unwrap();
    for (method, path) in [
        ("GET", BASE),
        ("POST", BASE),
        ("GET", "/api/admin/skills?assistant=true"),
        ("GET", "/api/admin/skills/everme-links?assistant=true"),
        ("PUT", "/api/admin/skills/x"),
        ("DELETE", "/api/admin/skills/x?expected_revision=0"),
    ] {
        for (identity, want) in
            [(None, StatusCode::UNAUTHORIZED), (Some(admin.as_str()), StatusCode::FORBIDDEN)]
        {
            let (status, headers, _) = request_full(&app, method, path, Some(sample("x", 0)), identity).await;
            assert_eq!(status, want);
            assert!(headers[header::CACHE_CONTROL].to_str().unwrap().contains("no-store"));
        }
    }
    let (status, headers, list) = request_full(&app, "GET", BASE, None, Some(&owner_token(true))).await;
    assert_eq!(status, 200);
    assert!(headers[header::CACHE_CONTROL].to_str().unwrap().contains("no-store"));
    assert_eq!(list["revision"], 0);
    assert!(!list.to_string().contains("\"instructions\""));
    assert!(!list.to_string().contains("\"resources\""));
    assert!(list["items"].as_array().unwrap().len() >= 9);
    for row in list["items"].as_array().unwrap() {
        let id = row["profile"]["id"].as_str().unwrap();
        let (s, entry) = call(&app, "GET", &format!("{BASE}/{id}"), None).await;
        assert_eq!(s, 200);
        assert_eq!(entry["summary"], *row);
        assert!(!entry["instructions"].as_str().unwrap().is_empty());
        assert_eq!(entry["resources"].as_array().unwrap().len(), row["files"].as_array().unwrap().len());
    }
    assert_eq!(call(&app, "POST", BASE, Some(sample("everme-links", 0))).await.0, 400);
    assert_eq!(call(&app, "DELETE", "/api/admin/skills/everme-links?expected_revision=0", None).await.0, 404);
    assert_ne!(request(&app, "GET", "/api/skills", None, None).await.0, StatusCode::OK);
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM site_settings WHERE key='skill_library'")
            .fetch_one(&pool)
            .await
            .unwrap(),
        0
    );
}

#[tokio::test]
async fn private_authoring_and_assistant_eligibility_are_separate() {
    let (app, _) = test_app().await;
    let mut guide = sample("private-guide", 0);
    let target = "/api/admin/skills/private-guide";
    let scoped = "/api/admin/skills/private-guide?assistant=true";
    let before = call(&app, "GET", "/api/admin/writing-skills", None).await.1;
    assert_eq!(call(&app, "POST", BASE, Some(guide.clone())).await.0, 200);
    assert_eq!(call(&app, "GET", target, None).await.1["instructions"], guide["skill"]["instructions"]);
    assert_eq!(call(&app, "GET", scoped, None).await.0, 404);
    let mut public = sample("allowed", 1);
    public["skill"]["profile"]["assistant"] = json!(true);
    public["skill"]["profile"]["related"] = json!(["private-guide", "everme-links"]);
    assert_eq!(call(&app, "POST", BASE, Some(public)).await.0, 200);
    let allowed = call(&app, "GET", "/api/admin/skills/allowed?assistant=true", None).await.1;
    assert_eq!(allowed["summary"]["profile"]["related"], json!(["everme-links"]));
    assert!(
        !call(&app, "GET", "/api/admin/skills?assistant=true", None)
            .await
            .1
            .to_string()
            .contains("private-guide")
    );
    assert_eq!(call(&app, "PUT", target, Some(guide.clone())).await.0, 409);
    guide["expected_revision"] = json!(2);
    guide["skill"]["profile"]["assistant"] = json!(true);
    assert_eq!(call(&app, "PUT", target, Some(guide.clone())).await.0, 200);
    assert_eq!(call(&app, "GET", scoped, None).await.0, 200);
    guide["expected_revision"] = json!(3);
    guide["skill"]["profile"]["enabled"] = json!(false);
    assert_eq!(call(&app, "PUT", target, Some(guide)).await.0, 200);
    assert_eq!(call(&app, "GET", scoped, None).await.0, 404);
    assert_eq!(call(&app, "GET", target, None).await.1["summary"]["profile"]["assistant"], false);
    assert_eq!(
        call(&app, "DELETE", "/api/admin/skills/private-guide?expected_revision=4", None).await.1["code"],
        "skill_in_use"
    );
    assert_eq!(call(&app, "DELETE", "/api/admin/skills/allowed?expected_revision=4", None).await.0, 200);
    assert_eq!(
        call(&app, "DELETE", "/api/admin/skills/private-guide?expected_revision=4", None).await.0,
        409
    );
    assert_eq!(
        call(&app, "DELETE", "/api/admin/skills/private-guide?expected_revision=5", None).await.0,
        200
    );
    assert_eq!(call(&app, "GET", target, None).await.0, 404);
    assert_eq!(call(&app, "GET", "/api/admin/writing-skills", None).await.1, before);
}

#[tokio::test]
async fn invalid_input_and_sensitive_material_are_not_persisted_or_reflected() {
    let (app, _) = test_app().await;
    for id in ["a/b", "A", "-a", "test--one", "foo?bar", "../site", "everme-wrong"] {
        assert_eq!(call(&app, "POST", BASE, Some(sample(id, 0))).await.0, 400);
    }
    for related in [json!(["missing"]), json!(["alpha"]), json!(["everme-start", "everme-start"])] {
        let mut input = sample("alpha", 0);
        input["skill"]["profile"]["related"] = related;
        assert_eq!(call(&app, "POST", BASE, Some(input)).await.1["code"], "skill_relation");
    }
    for bad in [" ".to_owned(), "多".repeat(8001), "api_key=synthetic_credential_test".to_owned()] {
        let mut input = sample("alpha", 0);
        input["skill"]["instructions"] = json!(bad);
        let (status, v) = call(&app, "POST", BASE, Some(input)).await;
        assert_eq!(status, 400);
        assert!(!v.to_string().contains("synthetic_credential_test"));
    }
    let mut hidden = sample("alpha", 0);
    hidden["skill"]["profile"]["tools"] = json!(["shell"]);
    assert_eq!(call(&app, "POST", BASE, Some(hidden)).await.0, 400);
    assert_eq!(call(&app, "GET", BASE, None).await.1["revision"], 0);
}

#[tokio::test]
async fn simultaneous_writers_do_not_replace_each_other() {
    let (app, _) = test_app().await;
    let (a, b) = tokio::join!(
        call(&app, "POST", BASE, Some(sample("a", 0))),
        call(&app, "POST", BASE, Some(sample("b", 0)))
    );
    let mut codes = [a.0.as_u16(), b.0.as_u16()];
    codes.sort_unstable();
    assert_eq!(codes, [200, 409]);
    let saved = call(&app, "GET", BASE, None).await.1;
    assert_eq!(saved["revision"], 1);
    let rows = saved["items"].as_array().unwrap();
    assert_eq!(rows.iter().filter(|v| v["builtin"] == false).count(), 1);
}
