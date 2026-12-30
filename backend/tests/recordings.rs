mod common;

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use common::{get, owner_token, request, request_full, test_app};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

const PLAN: &str = "/api/admin/recordings/plan";
const IMPORT: &str = "/api/admin/recordings/import";
const RECORD: &str = "/api/admin/resources/recording:1";
const AUDIO: &str = "/api/admin/recordings/1/audio";

fn sound() -> Vec<u8> {
    // 8 kHz, mono, signed PCM silence.
    let mut bytes =
        b"RIFF\x44\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x80\x3e\0\0\x02\0\x10\0data\x20\0\0\0"
            .to_vec();
    bytes.resize(76, 0);
    bytes
}

fn hash(bytes: &[u8]) -> String {
    use std::fmt::Write;
    let mut out = String::new();
    for b in ring::digest::digest(&ring::digest::SHA256, bytes).as_ref() {
        write!(out, "{b:02x}").unwrap();
    }
    out
}

fn clip() -> Value {
    json!({"scope":"device-a","external_id":"memo-001","title":"First recording","source_version":1,"audio_sha256":hash(&sound())})
}

async fn submit(app: &Router, input: &Value, expected: u32, audio: Option<&[u8]>) -> (StatusCode, Value) {
    let meta = json!({"input":input,"expected_revision":expected});
    let mut body = format!("--form-x\r\nContent-Disposition: form-data; name=\"metadata\"\r\n\r\n{meta}\r\n")
        .into_bytes();
    if let Some(data) = audio {
        body.extend_from_slice(b"--form-x\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"untitled\"\r\nContent-Type: application/octet-stream\r\n\r\n");
        body.extend_from_slice(data);
        body.extend_from_slice(b"\r\n");
    }
    body.extend_from_slice(b"--form-x--\r\n");
    let req = Request::post(IMPORT)
        .header(header::AUTHORIZATION, format!("Bearer {}", owner_token(true)))
        .header(header::CONTENT_TYPE, "multipart/form-data; boundary=form-x")
        .body(Body::from(body))
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    assert_eq!(resp.headers()[header::CACHE_CONTROL], "private, no-store");
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap())
}

#[tokio::test]
async fn audio_arrival_then_transcript_and_manual_edits_share_one_private_resource() {
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let owner = |m, p, b| request(&app, m, p, b, Some(&token));
    let mut first = clip();
    let caps = owner("GET", "/api/admin/recordings/capabilities", None).await.1;
    assert_eq!(caps["protocol"], 1);
    assert_eq!(caps["private_only"], true);
    assert_eq!(caps["max_audio_bytes"], 52428800);
    let preview = owner("POST", PLAN, Some(first.clone())).await.1;
    assert_eq!(preview["action"], "create");
    assert_eq!(preview["committed"], false);
    assert_eq!(preview["audio_required"], true);
    assert_eq!(owner("GET", "/api/admin/resources?kind=recording", None).await.1["total"], 0);
    assert_eq!(submit(&app, &first, 0, None).await.0, StatusCode::BAD_REQUEST);
    let audio = sound();
    let (a, b) = tokio::join!(submit(&app, &first, 0, Some(&audio)), submit(&app, &first, 0, Some(&audio)));
    assert_eq!((a.0, b.0), (StatusCode::OK, StatusCode::OK), "{a:?} {b:?}");
    assert_ne!(a.1["action"], b.1["action"]);
    for r in [a.1, b.1] {
        assert_eq!(r["key"], "recording:1");
        assert_eq!(r["revision"], 1);
        assert_eq!(r["committed"], true);
    }
    let saved = owner("GET", RECORD, None).await.1;
    let mut renamed = first.clone();
    renamed["external_id"] = json!("file:renamed");
    assert_eq!(owner("POST", PLAN, Some(renamed)).await.1["code"], "recording_duplicate_audio");
    assert_eq!(saved["recording"]["audio_bytes"], 76);
    assert!(saved["recording"]["recorded_at"].is_null());
    assert!(saved["recording"]["transcript"].is_null());
    assert_eq!(saved["item"]["url"], "");
    let req = Request::get(AUDIO)
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .body(Body::empty())
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    assert_eq!(resp.headers()[header::CACHE_CONTROL], "private, no-store");
    assert_eq!(resp.headers()[header::CONTENT_TYPE], "audio/wav");
    assert_eq!(resp.into_body().collect().await.unwrap().to_bytes(), audio);
    first["source_version"] = json!(2);
    first["transcript"] = json!("a searchable verbatim text");
    first["recorded_at"] = json!("2026-12-01T18:20:00+08:00");
    assert_eq!(owner("POST", PLAN, Some(first.clone())).await.1["audio_required"], false);
    sqlx::query("INSERT INTO tags(name) VALUES('journal'),('voice')").execute(&pool).await.unwrap();
    let edit =
        json!({"revision":1,"title":"A human title","notes":"Keep my note.","tags":["voice","journal"]});
    let (status, saved) = owner("PUT", "/api/admin/recordings/1", Some(edit.clone())).await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(owner("PUT", "/api/admin/recordings/1", Some(edit)).await.0, StatusCode::CONFLICT);
    assert_eq!(submit(&app, &first, 1, None).await.0, StatusCode::CONFLICT);
    assert_eq!(submit(&app, &first, 2, None).await.1["action"], "update");
    assert_eq!(submit(&app, &first, 2, None).await.1["action"], "unchanged");
    first["source_version"] = json!(3);
    first["transcript"] = json!("verbatim correction");
    first["title"] = json!("renamed by sender");
    first.as_object_mut().unwrap().remove("audio_sha256");
    assert_eq!(submit(&app, &first, 3, None).await.1["revision"], 4);
    let updated = owner("GET", RECORD, None).await.1;
    assert_eq!(updated["item"]["title"], "A human title");
    assert_eq!(updated["recording"]["notes"], "Keep my note.");
    assert_eq!(updated["recording"]["source_title"], "renamed by sender");
    assert_eq!(updated["recording"]["transcript"], "verbatim correction");
    assert_eq!(updated["recording"]["audio_sha256"], hash(&audio));
    assert_eq!(updated["item"]["tags"], json!(["journal", "voice"]));
    let rows = owner(
        "GET",
        "/api/admin/resources?kind=recording&q=correction&tags=%5B%22voice%22%2C%22journal%22%5D",
        None,
    )
    .await
    .1;
    assert_eq!(rows["total"], 1);
    assert_eq!(
        sqlx::query_scalar::<_, u32>("SELECT count(*) FROM recording_transcripts")
            .fetch_one(&pool)
            .await
            .unwrap(),
        2
    );
    assert_eq!(
        sqlx::query_scalar::<_, u32>("SELECT count(*) FROM recording_audio").fetch_one(&pool).await.unwrap(),
        1
    );
}

#[tokio::test]
async fn transcript_can_precede_audio_conflicting_replays_cannot_replace_it() {
    let (app, _) = test_app().await;
    let mut text = clip();
    text.as_object_mut().unwrap().remove("audio_sha256");
    text["transcript"] = json!("private");
    assert_eq!(submit(&app, &text, 0, None).await.0, StatusCode::OK);
    let mut later = clip();
    assert_eq!(submit(&app, &later, 1, Some(&sound())).await.0, StatusCode::CONFLICT);
    later["source_version"] = json!(2);
    assert_eq!(submit(&app, &later, 1, Some(&sound())).await.1["revision"], 2);
    assert_eq!(submit(&app, &text, 2, None).await.1["code"], "recording_stale");
    let mut other = sound();
    other[60] = 42;
    later["audio_sha256"] = json!(hash(&other));
    later["source_version"] = json!(3);
    assert_eq!(submit(&app, &later, 2, Some(&other)).await.1["code"], "recording_audio_changed");
    assert_eq!(
        request(&app, "GET", RECORD, None, Some(&owner_token(true))).await.1["recording"]["transcript"],
        "private"
    );
    text["scope"] = json!("device-b");
    let (status, second) = submit(&app, &text, 0, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_ne!(second["key"], "recording:1");
    let readback = request(
        &app,
        "GET",
        &format!("/api/admin/resources/{}", second["key"].as_str().unwrap()),
        None,
        Some(&owner_token(true)),
    )
    .await
    .1;
    assert_eq!(readback["recording"]["scope"], "device-b");
    assert!(readback["recording"]["audio_sha256"].is_null());
}

#[tokio::test]
async fn no_guest_reads_no_public_links_and_trash_holds_until_owner_restores() {
    let (app, _) = test_app().await;
    let token = owner_token(true);
    let owner = |m, p, b| request(&app, m, p, b, Some(&token));
    for (method, path) in [
        ("GET", "/api/admin/recordings/capabilities"),
        ("GET", "/api/admin/recordings/voiceprint"),
        ("POST", "/api/admin/recordings/1/voiceprint"),
        ("DELETE", "/api/admin/recordings/voiceprint"),
        ("POST", "/api/admin/recordings/1/analyze"),
        ("POST", PLAN),
        ("POST", IMPORT),
        ("GET", AUDIO),
        ("GET", RECORD),
        ("PUT", "/api/admin/recordings/1"),
    ] {
        let (status, headers, _) = request_full(&app, method, path, None, None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(headers[header::CACHE_CONTROL], "private, no-store");
    }
    let input = clip();
    assert_eq!(submit(&app, &input, 0, Some(&sound())).await.0, StatusCode::OK);
    assert_eq!(get(&app, "/api/resources/recording/1").await.0, StatusCode::NOT_FOUND);
    assert_eq!(get(&app, AUDIO).await.0, StatusCode::UNAUTHORIZED);
    for scope in ["links", "product", "images", "perspectives"] {
        let path = format!("/api/admin/resources?kind=recording&scope={scope}");
        assert_eq!(request(&app, "GET", &path, None, Some(&token)).await.1["total"], 0);
    }
    let batch = |action: &str, rev: u32| {
        owner(
            "POST",
            "/api/admin/resources/batch",
            Some(json!({"action":action,"items":[{"key":"recording:1","revision":rev}]})),
        )
    };
    assert_eq!(batch("publish", 1).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(batch("trash", 1).await.0, StatusCode::OK);
    assert_eq!(owner("GET", AUDIO, None).await.0, StatusCode::NOT_FOUND);
    assert_eq!(submit(&app, &input, 0, None).await.1["code"], "recording_trashed");
    assert_eq!(owner("GET", "/api/admin/resources?kind=recording", None).await.1["total"], 0);
    assert_eq!(batch("restore", 2).await.0, StatusCode::OK);
    assert_eq!(owner("GET", AUDIO, None).await.0, StatusCode::OK);
    assert_eq!(submit(&app, &input, 0, None).await.1["revision"], 3);
}

#[tokio::test]
async fn rejects_unknown_metadata_wrong_bytes_and_mislabeled_files_without_writing() {
    let (app, _) = test_app().await;
    let mut input = clip();
    let fake = b"<html>invalid attachment</html>          ";
    assert_eq!(submit(&app, &input, 0, Some(fake)).await.0, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    input["audio_sha256"] = json!(hash(fake));
    assert_eq!(submit(&app, &input, 0, Some(fake)).await.0, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    input["status"] = json!("published");
    assert_eq!(submit(&app, &input, 0, None).await.0, StatusCode::BAD_REQUEST);
    input = clip();
    input["recorded_at"] = json!("yesterday");
    assert_eq!(submit(&app, &input, 0, None).await.0, StatusCode::BAD_REQUEST);
    input = clip();
    input["external_id"] = json!("../../outside");
    assert_eq!(submit(&app, &input, 0, None).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(
        request(&app, "GET", "/api/admin/resources?kind=recording", None, Some(&owner_token(true))).await.1["total"],
        0
    );
}
#[tokio::test]
async fn other_roles_cannot_import_or_observe_owner_recordings() {
    let (app, pool) = test_app().await;
    sqlx::query("INSERT INTO oauth_users(id, provider,provider_id,display_name,role) VALUES(51,'github','reader1','Reader','USER')")
        .execute(&pool).await.unwrap();
    let now = everme_backend::util::now_secs();
    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({"userId":51,"provider":"github","iat":now,"exp":now+3600}),
        &jsonwebtoken::EncodingKey::from_secret(common::TEST_SECRET.as_bytes()),
    )
    .unwrap();
    assert_eq!(submit(&app, &clip(), 0, Some(&sound())).await.0, StatusCode::OK);
    for (method, path) in [
        ("GET", "/api/admin/recordings/voiceprint"),
        ("POST", "/api/admin/recordings/1/voiceprint"),
        ("DELETE", "/api/admin/recordings/voiceprint"),
        ("POST", "/api/admin/recordings/1/analyze"),
        ("POST", PLAN),
        ("POST", IMPORT),
        ("GET", AUDIO),
        ("GET", RECORD),
        ("PUT", "/api/admin/recordings/1"),
        ("GET", "/api/admin/resources?kind=recording"),
    ] {
        let (status, headers, body) = request_full(&app, method, path, None, Some(&token)).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert!(!body.to_string().contains("First recording"));
        assert_eq!(headers[header::CACHE_CONTROL], "private, no-store");
    }
}
#[tokio::test]
async fn speech_is_bound_to_the_audio_digest_and_cannot_overwrite_a_human_or_source() {
    let (app, _) = test_app().await;
    let token = owner_token(true);
    let owner = |m, p, b| request(&app, m, p, b, Some(&token));
    let path = "/api/admin/recordings/1/speech";
    let mut input = clip();
    input["capture"] =
        json!({"session_id":"test-run","part":2,"device":"watch","duration_ms":6000,"marks_ms":[1000,4000]});
    assert_eq!(submit(&app, &input, 0, Some(&sound())).await.0, StatusCode::OK);
    assert_eq!(owner("POST", PLAN, Some(input.clone())).await.1["action"], "unchanged");
    let mut conflicting = input.clone();
    conflicting["capture"]["marks_ms"] = json!([1100]);
    assert_eq!(owner("POST", PLAN, Some(conflicting)).await.0, StatusCode::CONFLICT);
    assert_eq!(
        owner("PUT", "/api/admin/recordings/1", Some(json!({"notes":"Keep","revision":1}))).await.0,
        StatusCode::OK
    );
    let mut speech = json!({"engine":"test-v1","revision":1,"audio_sha256":input["audio_sha256"],"quality":"quiet","duration_ms":6000,
       "segments":[{"start_ms":1000,"end_ms":4000,"text":"嗯嗯  明天不要出发"}]});
    assert_eq!(request(&app, "POST", path, Some(speech.clone()), None).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(owner("POST", path, Some(speech.clone())).await.0, StatusCode::CONFLICT);
    speech["revision"] = json!(2);
    speech["audio_sha256"] = json!("wrong");
    assert_eq!(owner("POST", path, Some(speech.clone())).await.0, StatusCode::CONFLICT);
    speech["audio_sha256"] = input["audio_sha256"].clone();
    let (status, headers, saved) = request_full(&app, "POST", path, Some(speech.clone()), Some(&token)).await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(headers[header::CACHE_CONTROL], "private, no-store");
    assert_eq!(saved["revision"], 3);
    assert_eq!(owner("POST", path, Some(speech.clone())).await.1["revision"], 3);
    let details = owner("GET", RECORD, None).await.1;
    let recording = &details["recording"];
    assert_eq!(recording["notes"], "Keep");
    assert_eq!(recording["source_version"], 1);
    assert_eq!(recording["capture"], input["capture"]);
    assert!(recording["transcript"].is_null());
    assert_eq!(
        recording["speech"]["raw_vtt"],
        "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n嗯嗯  明天不要出发\n\n"
    );
    assert_eq!(
        recording["speech"]["cleaned_vtt"],
        "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n明天不要出发。\n\n"
    );
    assert_eq!(
        owner("GET", "/api/admin/resources?kind=recording&q=%E4%B8%8D%E8%A6%81", None).await.1["total"],
        1
    );
    speech["segments"][0]["text"] = json!("changed");
    speech["revision"] = json!(3);
    assert_eq!(owner("POST", path, Some(speech.clone())).await.0, StatusCode::CONFLICT);
    input["source_version"] = json!(2);
    input["transcript"] = json!("original source arrived late");
    assert_eq!(submit(&app, &input, 3, None).await.1["revision"], 4);
    let after = owner("GET", RECORD, None).await.1;
    assert_eq!(after["recording"]["transcript"], input["transcript"]);
    assert_eq!(after["recording"]["speech"], recording["speech"]);
    assert_eq!(after["recording"]["notes"], "Keep");
}

#[tokio::test]
async fn rejects_bad_marks_overlapping_cues_and_arbitrary_payloads() {
    let (app, _) = test_app().await;
    let token = owner_token(true);
    let mut input = clip();
    for marks in [json!([5000]), json!([2, 1]), json!([3, 3])] {
        input["capture"] =
            json!({"session_id":"s","part":1,"device":"phone","duration_ms":5000,"marks_ms":marks});
        assert_eq!(submit(&app, &input, 0, Some(&sound())).await.0, StatusCode::BAD_REQUEST);
    }
    assert_eq!(submit(&app, &clip(), 0, Some(&sound())).await.0, StatusCode::OK);
    let path = "/api/admin/recordings/1/speech";
    let mut body = json!({"revision":1,"engine":"offline","audio_sha256":hash(&sound()),"quality":"clear","duration_ms":5000,"segments":[]});
    for spans in [
        json!([{"start_ms":5000,"end_ms":5001,"text":"x"}]),
        json!([{"start_ms":0,"end_ms":499,"text":"x"},{"start_ms":300,"end_ms":500,"text":"y"}]),
        json!([{"start_ms":0,"end_ms":5,"text":"x\n\nWEBVTT"}]),
        json!([]),
    ] {
        body["segments"] = spans;
        assert_eq!(
            request(&app, "POST", path, Some(body.clone()), Some(&token)).await.0,
            StatusCode::BAD_REQUEST
        );
    }
    body["quality"] = json!("no_speech");
    assert_eq!(request(&app, "POST", path, Some(body), Some(&token)).await.0, StatusCode::OK);
    let row = request(&app, "GET", RECORD, None, Some(&token)).await.1;
    assert_eq!(row["recording"]["speech"]["raw_vtt"], "WEBVTT\n\n");
    assert_eq!(row["item"]["revision"], 2);
}

#[cfg(unix)]
#[tokio::test]
async fn background_speaker_analysis_is_private_versioned_and_reversible() {
    use base64::{Engine, engine::general_purpose::STANDARD};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let path = std::env::temp_dir().join(format!("ev-{:016x}.sock", rand::random::<u64>()));
    let socket = tokio::net::UnixListener::bind(&path).unwrap();
    // SAFETY: each Nextest case runs in its own process; never a real deployment secret.
    unsafe {
        std::env::set_var("EVERME_RECORDING_SOCKET", &path);
        std::env::set_var("AI_CONFIG_ENCRYPTION_KEY", STANDARD.encode([18u8; 32]));
    }
    let (app, pool) = test_app().await;
    let fake = tokio::spawn(async move {
        let mut sample = vec![0.0; 192];
        sample[0] = 1.;
        for operation in ["enroll", "compare", "compare"] {
            let (mut stream, _) = socket.accept().await.unwrap();
            let mut buf = vec![0u8; 4096];
            let mut filled = 0;
            loop {
                let n = stream.read(&mut buf[filled..]).await.unwrap();
                assert_ne!(n, 0);
                filled += n;
                if buf[..filled].ends_with(&sound()) {
                    break;
                }
            }
            assert!(buf.starts_with(format!("POST /{operation} ").as_bytes()));
            let response = if operation == "enroll" {
                json!({"model":"campp-zh-en-16k.53cab20b","vector":sample})
            } else {
                json!({"engine":"test","model":"campp-zh-en-16k.53cab20b","duration_ms":5000,"quality":"clear",
                    "scene":"meeting","topics":["project","unrecognized"],"speakers":[{"role":"host","number":1,"vector":sample}],
                    "segments":[{"speaker":1,"start_ms":100,"end_ms":4900,"overlap":false,"text":"项目周会"}]})
            };
            let body = response.to_string();
            stream
                .write_all(
                    format!(
                        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    )
                    .as_bytes(),
                )
                .await
                .unwrap();
        }
    });
    let token = owner_token(true);
    let owner = |m, p, b| request(&app, m, p, b, Some(&token));
    let profile = "/api/admin/recordings/voiceprint";
    let register = "/api/admin/recordings/1/voiceprint";
    let action = "/api/admin/recordings/1/analyze";
    assert_eq!(submit(&app, &clip(), 0, Some(&sound())).await.0, StatusCode::OK);
    let bad = json!({"revision":1,"profile_revision":0,"confirm_self":false});
    assert_eq!(owner("POST", register, Some(bad)).await.0, StatusCode::BAD_REQUEST);
    let ok = json!({"revision":1,"profile_revision":0,"confirm_self":true});
    let status = owner("POST", register, Some(ok.clone())).await.1;
    assert_eq!(status["enrolled"], true);
    assert!(!status.to_string().contains("vector"));
    assert_eq!(owner("POST", register, Some(ok)).await.0, StatusCode::CONFLICT);
    let secret: String =
        sqlx::query_scalar("SELECT encrypted FROM recording_owner_voice").fetch_one(&pool).await.unwrap();
    assert!(secret.contains("ciphertext") && !secret.contains("vector"));
    sqlx::query("UPDATE recording_jobs SET ready_at=0").execute(&pool).await.unwrap();
    everme_backend::handlers::resources::recordings::analysis::spawn(pool.clone());
    let done = || async {
        for _ in 0..80 {
            let row = owner("GET", RECORD, None).await.1;
            if row["recording"]["analysis"]["state"] == "done" {
                return row;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        panic!("Analysis did not finish")
    };
    let row = done().await;
    assert_eq!(row["recording"]["analysis"]["owner_number"], 1);
    assert_eq!(row["item"]["tags"], json!(["会议", "本人发言", "项目进展"]));
    assert!(!row.to_string().contains("vector"));
    let persisted: String =
        sqlx::query_scalar("SELECT result FROM recording_jobs").fetch_one(&pool).await.unwrap();
    assert!(!persisted.contains("vector"));
    sqlx::query("INSERT INTO tags(name) VALUES('私人批注')").execute(&pool).await.unwrap();
    let edit = json!({"revision":2,"notes":"保留","tags":["会议","本人发言","私人批注"]});
    assert_eq!(owner("PUT", "/api/admin/recordings/1", Some(edit)).await.0, StatusCode::OK);
    assert_eq!(owner("POST", action, Some(json!({"revision":2}))).await.0, StatusCode::CONFLICT);
    assert_eq!(owner("POST", action, Some(json!({"revision":3}))).await.0, StatusCode::OK);
    let repeated = done().await;
    assert_eq!(repeated["item"]["tags"], json!(["会议", "本人发言", "私人批注"]));
    assert_eq!(repeated["recording"]["notes"], "保留");
    fake.await.unwrap();
    assert_eq!(owner("DELETE", profile, Some(json!({"profile_revision":0}))).await.0, StatusCode::CONFLICT);
    assert_eq!(owner("DELETE", profile, Some(json!({"profile_revision":1}))).await.1["enrolled"], false);
    let forgotten = owner("GET", RECORD, None).await.1;
    assert!(forgotten["recording"]["analysis"]["owner_number"].is_null());
    assert_eq!(forgotten["item"]["tags"], json!(["会议", "私人批注"]));
    assert_eq!(forgotten["recording"]["notes"], "保留");
    std::fs::remove_file(path).unwrap();
}

#[cfg(unix)]
#[tokio::test]
async fn trash_cancels_pending_work_before_it_can_overwrite_owner_choices() {
    // SAFETY: Nextest isolates this fixture. No inference process is started.
    unsafe {
        std::env::set_var("EVERME_RECORDING_SOCKET", "/tmp/nonexistent-fixture.sock");
    }
    let (app, pool) = test_app().await;
    let token = owner_token(true);
    let owner = |m, p, b| request(&app, m, p, b, Some(&token));
    assert_eq!(submit(&app, &clip(), 0, Some(&sound())).await.0, StatusCode::OK);
    assert_eq!(owner("GET", RECORD, None).await.1["recording"]["analysis"]["state"], "waiting");
    let batch = json!({"action":"trash","items":[{"key":"recording:1","revision":1}]});
    assert_eq!(owner("POST", "/api/admin/resources/batch", Some(batch)).await.0, StatusCode::OK);
    let job: String = sqlx::query_scalar("SELECT state FROM recording_jobs").fetch_one(&pool).await.unwrap();
    assert_eq!(job, "cancelled");
    assert_eq!(
        owner("POST", "/api/admin/recordings/1/analyze", Some(json!({"revision":2}))).await.0,
        StatusCode::CONFLICT
    );
}
