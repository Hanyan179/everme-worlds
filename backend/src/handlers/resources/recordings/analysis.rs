//! Durable owner-only recording jobs. The inference process runs without the
//! database, credentials, network access, or permission to save results.
use super::{
    AppError, AppState, JsonBody, OwnerAuth, Path, Problem, Response, State, StatusCode, conflict, private,
    speech, voice,
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use sqlx::{SqliteConnection, SqlitePool, types::Json};
use std::time::Duration;

pub fn enabled() -> bool {
    cfg!(unix) && std::env::var_os("EVERME_RECORDING_SOCKET").is_some_and(|v| !v.is_empty())
}
pub(super) fn unavailable() -> Response {
    Problem::new("recording_analysis_unavailable", "Local recording analysis is not enabled.")
        .respond(StatusCode::SERVICE_UNAVAILABLE)
}

#[cfg(unix)]
pub(super) async fn infer<T: DeserializeOwned>(task: &str, bytes: Vec<u8>) -> anyhow::Result<T> {
    let socket = std::env::var("EVERME_RECORDING_SOCKET")?;
    anyhow::ensure!(std::path::Path::new(&socket).is_absolute());
    let client = reqwest::Client::builder()
        .no_proxy()
        .unix_socket(std::path::PathBuf::from(socket))
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(if task == "enroll" { 90 } else { 1200 }))
        .build()?;
    let mut response =
        client.post(format!("http://localhost/{task}")).body(bytes).send().await?.error_for_status()?;
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        anyhow::ensure!(data.len() + chunk.len() <= 4 * 1024 * 1024);
        data.extend_from_slice(&chunk);
    }
    let result = serde_json::from_slice(&data);
    data.fill(0);
    Ok(result?)
}
#[cfg(not(unix))]
pub(super) async fn infer<T: DeserializeOwned>(_: &str, _: Vec<u8>) -> anyhow::Result<T> {
    anyhow::bail!("Use a Unix socket on the backend host")
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AnalyzeRecording {
    revision: u32,
}

#[derive(Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct Speaker {
    pub(super) number: u32,
    role: String,
    // Inbound from the isolated engine only. Never include this in the DB, API
    // schema or client-facing JSON. Stored results deserialize it as None.
    #[serde(default, skip_serializing)]
    #[schema(ignore)]
    #[specta(skip)]
    pub(super) vector: Option<Vec<f32>>,
}

impl Drop for Speaker {
    fn drop(&mut self) {
        if let Some(vector) = self.vector.as_mut() {
            vector.fill(0.0);
        }
    }
}

#[derive(Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct SpeakerTurn {
    start_ms: u32,
    end_ms: u32,
    text: String,
    speaker: u32,
    overlap: bool,
}

#[derive(Deserialize, Serialize, Default, specta::Type, utoipa::ToSchema)]
#[serde(default)]
pub struct Dialogue {
    engine: String,
    model: String,
    duration_ms: u32,
    quality: String,
    scene: String,
    topics: Vec<String>,
    speakers: Vec<Speaker>,
    segments: Vec<SpeakerTurn>,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema, sqlx::FromRow)]
pub struct RecordingAnalysis {
    state: String,
    attempts: u32,
    error: Option<String>,
    owner_number: Option<u32>,
    #[sqlx(json(nullable))]
    result: Option<Dialogue>,
    #[sqlx(json)]
    automatic_tags: Vec<String>,
}

pub(super) async fn read(
    conn: &mut SqliteConnection,
    id: &str,
) -> Result<Option<RecordingAnalysis>, AppError> {
    Ok(sqlx::query_as("SELECT state,attempts,error,owner_number,result,
       (SELECT json_group_array(g.name ORDER BY g.name) FROM recording_auto_tags s JOIN tags g ON s.tag_id=g.id
        WHERE s.recording_id=j.recording_id AND s.excluded=0) automatic_tags FROM recording_jobs j WHERE recording_id=?")
        .bind(id).fetch_optional(conn).await?)
}

pub(super) async fn queue(conn: &mut SqliteConnection, id: i64, delay: u32) -> Result<(), AppError> {
    sqlx::query("INSERT OR IGNORE INTO resource_meta(key) VALUES('recording:'||?)")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    sqlx::query("INSERT INTO recording_jobs(recording_id,state,ready_at) VALUES(?,'waiting',unixepoch()+?)
        ON CONFLICT(recording_id) DO UPDATE SET state='waiting',ready_at=excluded.ready_at,attempts=0,error=NULL,lease=NULL,updated_at=CURRENT_TIMESTAMP")
        .bind(id).bind(delay).execute(conn).await?;
    Ok(())
}

#[utoipa::path(post,path="/api/admin/recordings/{id}/analyze",tag="admin",params(("id"=u32,Path)),request_body=AnalyzeRecording,security(("bearer"=[])),responses((status=200,body=RecordingAnalysis),(status=409,description="Recording changed or trashed")))]
pub async fn request(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<u32>,
    JsonBody(body): JsonBody<AnalyzeRecording>,
) -> Result<Response, AppError> {
    if !enabled() {
        return Ok(unavailable());
    }
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let Some(row) = super::super::item(&mut tx, &format!("recording:{id}")).await? else {
        return Ok(conflict());
    };
    if row.status != "draft" || row.revision != body.revision {
        return Ok(conflict());
    }
    let existing = read(&mut tx, &row.id).await?;
    if !existing.is_some_and(|job| matches!(job.state.as_str(), "waiting" | "processing")) {
        queue(&mut tx, i64::from(id), 0).await?;
    }
    let result = read(&mut tx, &row.id).await?.ok_or_else(|| anyhow::anyhow!("Missing recording job"))?;
    tx.commit().await?;
    Ok(private(result))
}

// The owner's removals are durable negative choices, not an empty slot for the
// next inference to refill. Re-adding a removed tag makes it a manual one.
pub(in crate::handlers::resources) async fn manual_tags(
    conn: &mut SqliteConnection,
    id: &str,
    names: &[String],
) -> Result<(), AppError> {
    sqlx::query(
        "DELETE FROM recording_auto_tags WHERE recording_id=? AND excluded=1 AND tag_id IN
        (SELECT id FROM tags WHERE name IN (SELECT value FROM json_each(?)))",
    )
    .bind(id)
    .bind(Json(names))
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "UPDATE recording_auto_tags SET excluded=1 WHERE recording_id=? AND excluded=0 AND tag_id NOT IN
        (SELECT id FROM tags WHERE name IN (SELECT value FROM json_each(?)))",
    )
    .bind(id)
    .bind(Json(names))
    .execute(conn)
    .await?;
    Ok(())
}

impl Dialogue {
    fn labels(&self, owner: Option<u32>) -> Vec<&'static str> {
        let mut names = Vec::new();
        let scene = match self.scene.as_str() {
            "meeting" => Some("会议"),
            "interview" => Some("访谈"),
            "lesson" => Some("课堂"),
            "memo" => Some("个人记录"),
            "conversation" => Some("日常对话"),
            _ => None,
        };
        names.extend(scene);
        if self.speakers.len() > 1 {
            names.push("多人对话");
        }
        if owner.is_some() {
            names.push(voice::OWNER_LABEL);
        }
        for topic in &self.topics {
            let name = match topic.as_str() {
                "project" => "项目进展",
                "product" => "产品需求",
                "engineering" => "开发测试",
                "study" => "学习",
                "travel" => "旅行",
                "exercise" => "运动",
                "planning" => "计划",
                _ => continue,
            };
            if !names.contains(&name) {
                names.push(name);
            }
        }
        names
    }

    fn transcript(&self) -> Option<speech::RecordingSpeech> {
        if self.speakers.len() > 24
            || self.topics.len() > 8
            || self.speakers.iter().any(|s| s.number == 0 || s.number > 24 || s.role.len() > 32)
            || self.segments.iter().any(|s| {
                s.speaker != 0 && (s.overlap || !self.speakers.iter().any(|p| p.number == s.speaker))
            })
        {
            return None;
        }
        speech::SpeechSubmission {
            revision: 0,
            audio_sha256: String::new(),
            engine: self.engine.clone(),
            duration_ms: self.duration_ms,
            quality: self.quality.clone(),
            segments: self
                .segments
                .iter()
                .map(|s| speech::SpeechSpan { start_ms: s.start_ms, end_ms: s.end_ms, text: s.text.clone() })
                .collect(),
        }
        .result()
    }
}

async fn apply_tags(conn: &mut SqliteConnection, id: i64, labels: &[&str]) -> Result<(), AppError> {
    // Drop only assignments owned by the previous automatic pass.
    sqlx::query(
        "DELETE FROM resource_tags WHERE key='recording:'||? AND tag_id IN
        (SELECT tag_id FROM recording_auto_tags WHERE recording_id=? AND excluded=0)",
    )
    .bind(id)
    .bind(id)
    .execute(&mut *conn)
    .await?;
    sqlx::query("DELETE FROM recording_auto_tags WHERE recording_id=? AND excluded=0")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    for name in labels {
        sqlx::query("INSERT OR IGNORE INTO tags(name) VALUES(?)").bind(name).execute(&mut *conn).await?;
        let assigned=sqlx::query("INSERT OR IGNORE INTO resource_tags(key,tag_id)
            SELECT 'recording:'||?1,g.id FROM tags g WHERE g.name=?2
            AND NOT EXISTS(SELECT 1 FROM recording_auto_tags x WHERE x.recording_id=?1 AND x.tag_id=g.id AND excluded=1)
            AND (SELECT count(*) FROM resource_tags WHERE key='recording:'||?1)<100")
            .bind(id).bind(name).execute(&mut *conn).await?;
        if assigned.rows_affected() == 1 {
            sqlx::query(
                "INSERT INTO recording_auto_tags(recording_id,tag_id) SELECT ?,id FROM tags WHERE name=?",
            )
            .bind(id)
            .bind(name)
            .execute(&mut *conn)
            .await?;
        }
    }
    Ok(())
}

struct Work {
    id: i64,
    lease: String,
}

async fn claim(pool: &SqlitePool) -> Result<Option<Work>, AppError> {
    let id: Option<i64> = sqlx::query_scalar(
        "SELECT recording_id FROM recording_jobs WHERE state IN ('waiting','processing')
        AND ready_at<=unixepoch() ORDER BY ready_at,recording_id LIMIT 1",
    )
    .fetch_optional(pool)
    .await?;
    let Some(id) = id else { return Ok(None) };
    let lease = format!("{:032x}", rand::random::<u128>());
    let result=sqlx::query("UPDATE recording_jobs SET state='processing',attempts=attempts+1,ready_at=unixepoch()+1260,lease=?,error=NULL,updated_at=CURRENT_TIMESTAMP
        WHERE recording_id=? AND state IN ('waiting','processing') AND ready_at<=unixepoch()")
        .bind(&lease).bind(id).execute(pool).await?;
    Ok((result.rows_affected() == 1).then_some(Work { id, lease }))
}

async fn process(pool: &SqlitePool, job: &Work) -> Result<(), AppError> {
    let (generation, profile) = voice::reference(pool).await?;
    let audio: Option<Vec<u8>> = sqlx::query_scalar("SELECT data FROM recording_audio WHERE recording_id=?")
        .bind(job.id)
        .fetch_optional(pool)
        .await?;
    let has_audio = audio.is_some();
    let mut dialogue: Dialogue = if let Some(data) = audio {
        infer(if profile.is_some() { "compare" } else { "analyze" }, data).await?
    } else {
        Dialogue::default()
    };
    let source:Option<String>=sqlx::query_scalar("SELECT t.body FROM recording_transcripts t JOIN recordings r ON t.recording_id=r.id AND r.transcript_version=t.source_version WHERE r.id=?")
        .bind(job.id).fetch_optional(pool).await?;
    // Prefer a transcript delivered by the source for topic classification;
    // keep the independently timed acoustic turns for playback and comparison.
    if let Some(body) = source {
        let labels: Dialogue = infer("text", body.into_bytes()).await?;
        dialogue.scene = labels.scene;
        dialogue.topics = labels.topics;
    }
    let transcript = if has_audio {
        Some(dialogue.transcript().ok_or_else(|| anyhow::anyhow!("Invalid speech result"))?)
    } else {
        None
    };
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let valid:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM recording_jobs j JOIN resource_meta m ON m.key='recording:'||j.recording_id
        WHERE j.recording_id=? AND j.lease=? AND j.state='processing' AND m.trashed_at IS NULL)")
        .bind(job.id).bind(&job.lease).fetch_one(&mut *tx).await?;
    if !valid {
        return Ok(());
    }
    let current: u32 = sqlx::query_scalar("SELECT revision FROM recording_owner_voice WHERE singleton=1")
        .fetch_one(&mut *tx)
        .await?;
    let owner = profile
        .filter(|_| generation == current)
        .and_then(|p| p.identify(&dialogue.model, &dialogue.speakers));
    if let Some(speech) = transcript {
        // Existing transcripts and owner additions remain authoritative. A
        // legacy local client may have finished its own recognition first.
        sqlx::query("INSERT INTO recording_processing(recording_id,speech)
            SELECT id,? FROM recordings WHERE id=? AND transcript_version IS NULL
            ON CONFLICT(recording_id) DO UPDATE SET speech=excluded.speech WHERE recording_processing.speech IS NULL")
            .bind(Json(speech)).bind(job.id).execute(&mut *tx).await?;
    }
    apply_tags(&mut tx, job.id, &dialogue.labels(owner)).await?;
    sqlx::query("UPDATE recording_jobs SET state='done',result=?,owner_number=?,lease=NULL,error=NULL,updated_at=CURRENT_TIMESTAMP WHERE recording_id=? AND lease=?")
        .bind(Json(&dialogue)).bind(owner).bind(job.id).bind(&job.lease).execute(&mut *tx).await?;
    super::touch(&mut tx, &job.id.to_string()).await?;
    tx.commit().await?;
    Ok(())
}

pub fn spawn(pool: SqlitePool) {
    if !enabled() {
        return;
    }
    tokio::spawn(async move {
        // There is one backend per installation. The previous process may have
        // stopped while a clip was in inference. No stale result can commit.
        let _=sqlx::query("UPDATE recording_jobs SET state='waiting',lease=NULL,ready_at=unixepoch() WHERE state='processing'").execute(&pool).await;
        loop {
            let Ok(Some(job)) = claim(&pool).await else {
                tokio::time::sleep(Duration::from_secs(2)).await;
                continue;
            };
            if process(&pool, &job).await.is_err() {
                let _=sqlx::query("UPDATE recording_jobs SET state=CASE WHEN attempts>=5 THEN 'failed' ELSE 'waiting' END,
                    ready_at=unixepoch()+CASE attempts WHEN 1 THEN 10 WHEN 2 THEN 30 WHEN 3 THEN 90 ELSE 300 END,
                    lease=NULL,error='analysis_failed',updated_at=CURRENT_TIMESTAMP WHERE recording_id=? AND lease=?")
                    .bind(job.id).bind(&job.lease).execute(&pool).await;
            }
        }
    });
}
