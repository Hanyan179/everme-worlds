mod common;

use axum::{Router, http::StatusCode};
use common::{get, owner_token, request, request_full, test_app};
use serde_json::{Value, json};

const ROOT: &str = "/api/admin/scene-films";
const PREVIEW: &str = "/api/admin/scene-films/preview";
const ID: &str = "bbbbaaaaccccdddd1111222233334444";
const FILM: &str = "/api/admin/scene-films/bbbbaaaaccccdddd1111222233334444";
const SCENE: &str = "aaaaaaaa1111bbbb2222cccc3333dddd";
async fn auth(app: &Router, method: &str, url: &str, data: Option<Value>) -> (StatusCode, Value) {
    request(app, method, url, data, Some(&owner_token(true))).await
}
fn film() -> Value {
    json!({"id":ID,"revision":0,"title":"Studio cut","channel":"douyin","stage":"draft","goal":"follow","shots":[
     {"scene_id":"","scene_revision":0,"place":"orbit","look":"","key":"","revision":0,"seconds":2,"direction":"Opening","line":"Look up"},
     {"scene_id":SCENE,"scene_revision":1,"place":"coast","look":"look-crosswind","key":"document:931","revision":1,"seconds":4,"direction":"Reveal note","line":"In the breeze"}
    ]})
}
async fn seed(app: &Router, pool: &sqlx::SqlitePool) {
    sqlx::raw_sql(r#"INSERT INTO posts(id,title,content,status) VALUES(931,'Original','Private body','draft');
        INSERT INTO thoughts(id,content,status) VALUES(935,'Post without link','draft');
        INSERT INTO x_imports(source_id,kind,item_id,fingerprint,synced_revision) VALUES('888','update',935,X'01',1);
        INSERT INTO recordings(id,scope,external_id,source_version,source_title) VALUES(933,'sample','record-1',1,'Restricted');
        INSERT INTO page_content(key,value) VALUES('reading_library','{"revision":1,"items":[
         {"id":"one","title":"Shot A","kind":"link","url":"https://www.douyin.com/video/111","author":"Origin","note":"Private memo","published":false},
         {"id":"two","title":"Shot B","kind":"link","url":"https://github.com/site/repo","author":"","note":"","published":false},
         {"id":"three","title":"Shot C","kind":"link","url":"https://github.com.example.org/site/repo","author":"","note":"","published":false}]}');"#).execute(pool).await.unwrap();
    let scene = json!({"id":SCENE,"revision":0,"name":"Selected","summary":"Private synopsis","place":"coast","look":"look-crosswind",
     "rule":null,"keys":["document:931","thought:935","resource:one","resource:two","resource:three","recording:933"]});
    let (status, p) = auth(app, "POST", "/api/admin/scenes/preview", Some(scene)).await;
    assert_eq!(status, StatusCode::OK, "{p}");
    let selection: Vec<_> = p["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| json!({"key":r["key"],"revision":r["revision"]}))
        .collect();
    let (code, r) = auth(
        app,
        "PUT",
        &format!("/api/admin/scenes/{SCENE}"),
        Some(json!({"scene":p["scene"],"selection":selection})),
    )
    .await;
    assert_eq!(code, StatusCode::OK, "{r}");
}

#[tokio::test]
async fn film_uses_the_named_selection_and_keeps_sources_out_of_the_copy() {
    let (app, pool) = test_app().await;
    seed(&app, &pool).await;
    let (status, headers, board) = request_full(&app, "GET", ROOT, None, Some(&owner_token(true))).await;
    assert_eq!(status, StatusCode::OK);
    assert!(headers["cache-control"].to_str().unwrap().contains("no-store"));
    let sources = board["scenes"][0]["sources"].as_array().unwrap();
    assert_eq!(
        sources.iter().map(|v| v["origin"].as_str().unwrap()).collect::<Vec<_>>(),
        ["document", "x", "douyin", "github", "resource"]
    );
    for secret in ["Private body", "Restricted", "Private memo", "Private synopsis", "https://"] {
        assert!(!board.to_string().contains(secret));
    }
    let (_, p) = auth(&app, "POST", PREVIEW, Some(film())).await;
    assert_eq!(p["missing"], json!([]));
    assert_eq!(p["private_count"], 1);
    assert_eq!(auth(&app, "GET", FILM, None).await.0, StatusCode::NOT_FOUND);
    let (code, saved) = auth(&app, "PUT", FILM, Some(film())).await;
    assert_eq!(code, StatusCode::OK, "{saved}");
    assert_eq!(saved["applied"], true);
    assert_eq!(saved["plan"]["revision"], 1);
    let retry = auth(&app, "PUT", FILM, Some(film())).await.1;
    assert_eq!(retry["applied"], false);
    assert_eq!(retry["plan"], saved["plan"]);
    let got = auth(&app, "GET", FILM, None).await.1;
    assert_eq!(got, retry);
    for k in ["Private body", "Original", "Private memo", "Private synopsis", "Restricted"] {
        assert!(!got.to_string().contains(k));
    }
    assert_eq!(get(&app, &format!("/api/pages/private_scene_film_{ID}")).await.0, StatusCode::NOT_FOUND);
    assert_eq!(get(&app, "/api/resources/document/931").await.0, StatusCode::NOT_FOUND);
    assert_eq!(auth(&app, "GET", "/api/admin/scenes", None).await.1["scenes"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn source_changes_require_explicit_rebinding_and_never_replace_the_shot() {
    let (app, pool) = test_app().await;
    seed(&app, &pool).await;
    let saved = auth(&app, "PUT", FILM, Some(film())).await.1;
    let mut next = saved["plan"].clone();
    next["shots"][1]["line"] = json!("Revised");
    let pre = auth(&app, "POST", PREVIEW, Some(next.clone())).await.1;
    assert_eq!(pre["changed"], json!([]));
    sqlx::query("UPDATE posts SET content='Changed by editor' WHERE id=931").execute(&pool).await.unwrap();
    let changed = auth(&app, "GET", FILM, None).await.1;
    assert_eq!(changed["changed"], json!([1]), "{changed}");
    assert_eq!(auth(&app, "PUT", FILM, Some(next.clone())).await.0, StatusCode::CONFLICT);
    assert_eq!(changed["plan"], saved["plan"]);
    let board = auth(&app, "GET", ROOT, None).await.1;
    next["shots"][1]["revision"] = board["scenes"][0]["sources"][0]["revision"].clone();
    let update = auth(&app, "PUT", FILM, Some(next.clone())).await.1;
    assert_eq!(update["plan"]["revision"], 2);
    next["title"] = json!("Late writer");
    assert_eq!(auth(&app, "PUT", FILM, Some(next)).await.0, StatusCode::CONFLICT);
    let mut newer = update["plan"].clone();
    newer["stage"] = json!("planned");
    sqlx::query("UPDATE page_content SET value=json_set(value,'$.revision',2) WHERE key=?")
        .bind(format!("studio_scene_{SCENE}"))
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(auth(&app, "GET", FILM, None).await.1["changed"], json!([1]));
    assert_eq!(auth(&app, "PUT", FILM, Some(newer.clone())).await.0, StatusCode::CONFLICT);
    sqlx::query("UPDATE page_content SET value=json_remove(value,'$.keys[0]') WHERE key=?")
        .bind(format!("studio_scene_{SCENE}"))
        .execute(&pool)
        .await
        .unwrap();
    let missing = auth(&app, "GET", FILM, None).await.1;
    assert_eq!(missing["missing"], json!([1]));
    assert_eq!(missing["plan"]["shots"][1]["key"], "document:931");
    assert_eq!(auth(&app, "PUT", FILM, Some(newer)).await.0, StatusCode::CONFLICT);
}

#[tokio::test]
async fn no_public_read_or_write_no_unsupported_source_or_hidden_fields() {
    let (app, _) = test_app().await;
    for (method, path) in [("GET", ROOT), ("GET", FILM), ("POST", PREVIEW), ("PUT", FILM)] {
        let (s, h, _) = request_full(&app, method, path, (method != "GET").then(film), None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        assert!(h["cache-control"].to_str().unwrap().contains("no-store"));
    }
    for (field, value) in [
        ("seconds", json!(0)),
        ("direction", json!("api_key=synthetic-example")),
        ("line", json!("bad\ncue")),
        ("line", json!("00:00 --> cue")),
        ("key", json!("recording:933")),
        ("look", json!("look-stars")),
        ("publish", json!(true)),
    ] {
        let mut input = film();
        input["shots"][1][field] = value;
        assert!(auth(&app, "PUT", FILM, Some(input)).await.0.is_client_error(), "{field}");
    }
    let mut input = film();
    input["shots"][0]["key"] = json!("document:931");
    assert_eq!(auth(&app, "PUT", FILM, Some(input)).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(auth(&app, "PUT", FILM, Some(film())).await.0, StatusCode::CONFLICT);
    let mut sky = film();
    sky["shots"].as_array_mut().unwrap().truncate(1);
    assert_eq!(auth(&app, "PUT", FILM, Some(sky)).await.0, StatusCode::OK);
}

fn mp4(video: &[u8], content: &[u8]) -> Vec<u8> {
    fn atom(kind: &[u8], data: &[u8]) -> Vec<u8> {
        [&u32::try_from(data.len() + 8).unwrap().to_be_bytes()[..], kind, data].concat()
    }
    let handler = atom(b"hdlr", &[&[0; 8][..], video].concat());
    [
        atom(b"ftyp", b"isom0001"),
        atom(b"moov", &atom(b"trak", &atom(b"mdia", &handler))),
        atom(b"mdat", content),
    ]
    .concat()
}
async fn cut_request(
    app: &Router,
    url: &str,
    body: Option<Vec<u8>>,
    owner: Option<bool>,
) -> (StatusCode, axum::http::HeaderMap, Vec<u8>) {
    use axum::{
        body::Body,
        http::{Request, header},
    };
    use http_body_util::BodyExt;
    use tower::ServiceExt;
    let mut req = Request::builder()
        .uri(url)
        .method(if body.is_some() { "PUT" } else { "GET" })
        .header(header::CONTENT_TYPE, "video/mp4");
    if let Some(role) = owner {
        req = req.header(header::AUTHORIZATION, format!("Bearer {}", owner_token(role)));
    }
    let res = app.clone().oneshot(req.body(Body::from(body.unwrap_or_default())).unwrap()).await.unwrap();
    let h = res.headers().clone();
    let s = res.status();
    (s, h, res.into_body().collect().await.unwrap().to_bytes().to_vec())
}

#[tokio::test]
async fn owner_review_cuts_are_private_versioned_and_verified() {
    let dir =
        std::env::temp_dir().join(format!("everme-cuts-{}-{}", std::process::id(), rand::random::<u64>()));
    // SAFETY: nextest starts a separate process with one isolated test.
    unsafe {
        std::env::set_var("UPLOAD_BASE_DIR", &dir);
    }
    let (app, pool) = test_app().await;
    seed(&app, &pool).await;
    let video = mp4(b"vide", b"test one");
    let other = mp4(b"vide", b"test two");
    let list = format!("{FILM}/cuts");
    let put = format!("{list}/voice/0?plan_revision=1");
    let play = format!("{list}/voice/1");
    let owner = Some(true);
    assert_eq!(cut_request(&app, &put, Some(video.clone()), owner).await.0, StatusCode::NOT_FOUND);
    assert_eq!(auth(&app, "PUT", FILM, Some(film())).await.0, StatusCode::OK);
    for unauth in [None, Some(false)] {
        for (url, data) in [(&list, None), (&put, Some(video.clone())), (&play, None)] {
            let (status, h, _) = cut_request(&app, url, data, unauth).await;
            assert!(matches!(status, StatusCode::FORBIDDEN | StatusCode::UNAUTHORIZED));
            assert!(h["cache-control"].to_str().unwrap().contains("no-store"));
        }
    }
    for bad in
        [mp4(b"soun", b"audio only"), vec![0; 60], mp4(b"vide", b""), [video.clone(), vec![1]].concat()]
    {
        assert_eq!(cut_request(&app, &put, Some(bad), owner).await.0, StatusCode::BAD_REQUEST);
    }
    for _ in 0..2 {
        let (s, _, v) = cut_request(&app, &put, Some(video.clone()), owner).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(serde_json::from_slice::<Value>(&v).unwrap()["revision"], 1);
    }
    assert_eq!(cut_request(&app, &put, Some(other.clone()), owner).await.0, StatusCode::CONFLICT);
    assert_eq!(
        cut_request(&app, &format!("{list}/voice/1?plan_revision=1"), Some(other.clone()), owner).await.0,
        StatusCode::OK
    );
    let clips = auth(&app, "GET", &list, None).await.1;
    assert_eq!(clips.as_array().unwrap().len(), 2);
    assert_eq!(clips[0]["revision"], 2);
    let (s, h, got) = cut_request(&app, &play, None, owner).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(h["content-type"], "video/mp4");
    assert_eq!(h["x-content-type-options"], "nosniff");
    assert!(h["cache-control"].to_str().unwrap().contains("no-store"));
    assert_eq!(got, video);
    let file = clips[1]["sha256"].as_str().unwrap();
    assert_eq!(get(&app, &format!("/api/uploads/.scene-cuts/{file}")).await.0, StatusCode::NOT_FOUND);
    assert_eq!(
        get(&app, &format!("/api/pages/private_scene_cut_{ID}_voice_1")).await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(cut_request(&app, &play, None, None).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(cut_request(&app, &format!("{list}/music/1"), None, owner).await.0, StatusCode::NOT_FOUND);
    assert_eq!(
        cut_request(&app, &format!("{list}/other/0?plan_revision=1"), Some(video.clone()), owner).await.0,
        StatusCode::NOT_FOUND
    );
    std::fs::write(dir.join(".scene-cuts").join(file), other.clone()).unwrap();
    assert_eq!(cut_request(&app, &play, None, owner).await.0, StatusCode::NOT_FOUND);
    let mut newer = film();
    newer["title"] = json!("Updated");
    newer["revision"] = json!(1);
    assert_eq!(auth(&app, "PUT", FILM, Some(newer)).await.0, StatusCode::OK);
    assert_eq!(
        cut_request(&app, &format!("{list}/music/0?plan_revision=1"), Some(video.clone()), owner).await.0,
        StatusCode::CONFLICT
    );
    sqlx::query("UPDATE posts SET content_revision=2 WHERE id=931").execute(&pool).await.unwrap();
    assert_eq!(
        cut_request(&app, &format!("{list}/music/0?plan_revision=2"), Some(video), owner).await.0,
        StatusCode::CONFLICT
    );
    assert_eq!(cut_request(&app, &format!("{list}/voice/2"), None, owner).await.2, other);
    std::fs::remove_dir_all(dir).unwrap();
}
