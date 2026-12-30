//! Private recordings. Source identity and source revisions belong to the sender.
//! The catalogue revision serializes owner edits, trash/restore and imports.
pub mod analysis;
pub mod audio;
pub mod speech;
pub mod voice;
use speech::{RecordingCapture, RecordingSpeech};

use super::{conflict, invalid, private, write};
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody, Problem},
    state::AppState,
};
use axum::{
    body::Bytes,
    extract::{Multipart, Path, State},
    http::StatusCode,
    response::Response,
};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteConnection};

pub const MAX_AUDIO: usize = 50 * 1024 * 1024;
pub const MAX_METADATA: usize = 3 * 1024 * 1024;
const MAX_TEXT: usize = 1024 * 1024;

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct RecordingCapabilities {
    protocol: u32,
    speech_protocol: u32,
    analysis_enabled: bool,
    private_only: bool,
    #[specta(type = specta_typescript::Number)]
    max_audio_bytes: usize,
    #[specta(type = specta_typescript::Number)]
    max_transcript_bytes: usize,
}

#[utoipa::path(get,path="/api/admin/recordings/capabilities",tag="admin",security(("bearer"=[])),responses((status=200,body=RecordingCapabilities)))]
pub async fn capabilities(_owner: OwnerAuth) -> Response {
    private(RecordingCapabilities {
        protocol: 1,
        speech_protocol: 1,
        analysis_enabled: analysis::enabled(),
        private_only: true,
        max_audio_bytes: MAX_AUDIO,
        max_transcript_bytes: MAX_TEXT,
    })
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RecordingInput {
    /// Stable alias for the authorized application and account on this site.
    scope: String,
    external_id: String,
    /// Increasing integer, independent of recording time and the site's own revision.
    #[specta(type = specta_typescript::Number)]
    source_version: i64,
    title: String,
    recorded_at: Option<String>,
    transcript: Option<String>,
    audio_sha256: Option<String>,
    #[serde(default)]
    capture: Option<RecordingCapture>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RecordingSubmission {
    input: RecordingInput,
    /// Zero on first import. Use the revision returned by the preview for updates.
    expected_revision: u32,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema, FromRow)]
pub struct Recording {
    scope: String,
    external_id: String,
    #[specta(type = specta_typescript::Number)]
    source_version: i64,
    source_title: String,
    custom_title: Option<String>,
    recorded_at: Option<String>,
    transcript: Option<String>,
    notes: String,
    audio_sha256: Option<String>,
    audio_mime: Option<String>,
    audio_bytes: Option<u32>,
    #[sqlx(json(nullable))]
    capture: Option<RecordingCapture>,
    #[sqlx(json(nullable))]
    speech: Option<RecordingSpeech>,
    #[sqlx(skip)]
    #[serde(skip_serializing_if = "Option::is_none")]
    analysis: Option<analysis::RecordingAnalysis>,
}

#[derive(Serialize, PartialEq, Eq, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
enum RecordingAction {
    Create,
    Update,
    Unchanged,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct RecordingReceipt {
    action: RecordingAction,
    key: Option<String>,
    revision: u32,
    #[specta(type = specta_typescript::Number)]
    source_version: i64,
    audio_required: bool,
    committed: bool,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RecordingEdit {
    /// Leave out to keep the category. Explicit null clears it.
    #[serde(default, deserialize_with = "crate::handlers::categories::optional_change")]
    #[allow(clippy::option_option, reason = "A missing update preserves the assignment and null clears it")]
    #[specta(optional, type = Option<String>)]
    category: Option<Option<String>>,
    revision: u32,
    /// Empty means follow the source title again. Omitted fields are preserved.
    title: Option<String>,
    notes: Option<String>,
    tags: Option<Vec<String>>,
}

fn valid_title(value: &str) -> bool {
    !value.trim().is_empty() && value.chars().count() <= 180 && !value.chars().any(char::is_control)
}

impl RecordingInput {
    fn valid(&self) -> bool {
        let valid_id = |s: &str, max| {
            !s.is_empty()
                && s.len() <= max
                && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_:.@".contains(&b))
        };
        valid_id(&self.scope, 64)
            && valid_id(&self.external_id, 200)
            && (1..=9_007_199_254_740_991).contains(&self.source_version)
            && valid_title(&self.title)
            && self.capture.as_ref().is_none_or(RecordingCapture::valid)
            && self
                .recorded_at
                .as_ref()
                .is_none_or(|v| v.len() <= 48 && chrono::DateTime::parse_from_rfc3339(v).is_ok())
            && self
                .transcript
                .as_ref()
                .is_none_or(|s| s.len() <= MAX_TEXT && !s.trim().is_empty() && !s.contains('\0'))
            && self.audio_sha256.as_ref().is_none_or(|s| {
                s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
            })
            && (self.audio_sha256.is_some() || self.transcript.is_some())
    }
}

pub(super) async fn read(conn: &mut SqliteConnection, id: &str) -> Result<Recording, AppError> {
    let mut row: Recording=sqlx::query_as(
        "SELECT r.scope,r.external_id,r.source_version,r.source_title,r.custom_title,r.recorded_at,
         t.body transcript,r.notes,a.sha256 audio_sha256,a.mime audio_mime,length(a.data) audio_bytes,p.capture,p.speech
         FROM recordings r LEFT JOIN recording_audio a ON a.recording_id=r.id
         LEFT JOIN recording_processing p ON p.recording_id=r.id
         LEFT JOIN recording_transcripts t ON t.recording_id=r.id AND t.source_version=r.transcript_version
         WHERE r.id=?",
    )
    .bind(id)
    .fetch_one(&mut *conn)
    .await?;
    row.analysis = analysis::read(conn, id).await?;
    Ok(row)
}

#[derive(FromRow)]
struct Current {
    id: i64,
    external_id: String,
    source_version: i64,
    revision: u32,
    trashed: bool,
    same_metadata: bool,
    same_text: bool,
    sha256: Option<String>,
}

async fn lookup(conn: &mut SqliteConnection, input: &RecordingInput) -> Result<Option<Current>, AppError> {
    Ok(sqlx::query_as(
        "SELECT r.id,r.external_id,r.source_version,r.revision,m.trashed_at IS NOT NULL trashed,
         (r.source_title=?1 AND (?2 IS NULL OR r.recorded_at IS ?2) AND (?7 IS NULL OR p.capture IS ?7)) same_metadata,
         (?3 IS NULL OR t.body IS ?3) same_text, a.sha256
         FROM recordings r LEFT JOIN resource_meta m ON m.key='recording:'||r.id
         LEFT JOIN recording_processing p ON p.recording_id=r.id
         LEFT JOIN recording_audio a ON a.recording_id=r.id
         LEFT JOIN recording_transcripts t ON t.recording_id=r.id AND t.source_version=r.transcript_version
         WHERE r.id=coalesce(
           (SELECT origin.id FROM recording_audio file JOIN recordings origin ON file.recording_id=origin.id
            WHERE file.sha256=?6 AND origin.scope=?4 AND origin.external_id!=?5
            AND (origin.external_id GLOB 'file:*' OR ?5 GLOB 'file:*') LIMIT 1),
           (SELECT id FROM recordings WHERE scope=?4 AND external_id=?5))",
    )
    .bind(&input.title)
    .bind(&input.recorded_at)
    .bind(&input.transcript)
    .bind(&input.scope)
    .bind(&input.external_id)
    .bind(&input.audio_sha256)
    .bind(input.capture.as_ref().map(sqlx::types::Json))
    .fetch_optional(conn)
    .await?)
}

fn preview(input: &RecordingInput, current: Option<&Current>) -> Result<RecordingReceipt, Problem> {
    let mut receipt = RecordingReceipt {
        action: RecordingAction::Create,
        key: None,
        revision: 0,
        source_version: input.source_version,
        audio_required: input.audio_sha256.is_some(),
        committed: false,
    };
    let Some(row) = current else { return Ok(receipt) };
    // A rename with only a file-based identity cannot establish authorship.
    // Never silently move a transcript or create a second copy of the audio.
    if row.external_id != input.external_id {
        return Err(Problem::new(
            "recording_duplicate_audio",
            "Audio already has another source ID. Check the original export.",
        ));
    }
    if row.trashed {
        return Err(Problem::new("recording_trashed", "Restore the recording before syncing."));
    }
    if row.sha256.is_some() && input.audio_sha256.is_some() && row.sha256 != input.audio_sha256 {
        return Err(Problem::new(
            "recording_audio_changed",
            "A different audio file already owns this identity.",
        ));
    }
    receipt.audio_required &= row.sha256.is_none();
    receipt.key = Some(format!("recording:{}", row.id));
    receipt.revision = row.revision;
    if input.source_version < row.source_version {
        return Err(Problem::new("recording_stale", "Source version is older than the stored version."));
    }
    if input.source_version == row.source_version {
        if receipt.audio_required || !row.same_text || !row.same_metadata {
            return Err(Problem::new(
                "recording_version_conflict",
                "The same source version has different content.",
            ));
        }
        receipt.action = RecordingAction::Unchanged;
    } else {
        receipt.action = RecordingAction::Update;
    }
    Ok(receipt)
}

#[utoipa::path(post,path="/api/admin/recordings/plan",tag="admin",request_body=RecordingInput,security(("bearer"=[])),responses((status=200,body=RecordingReceipt),(status=409,description="Conflict with an existing recording")))]
pub async fn plan(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(input): JsonBody<RecordingInput>,
) -> Result<Response, AppError> {
    if !input.valid() {
        return Ok(invalid());
    }
    let current = lookup(&mut *state.pool.acquire().await?, &input).await?;
    Ok(match preview(&input, current.as_ref()) {
        Ok(plan) => private(plan),
        Err(problem) => problem.respond(StatusCode::CONFLICT),
    })
}

#[derive(utoipa::ToSchema)]
#[allow(
    dead_code,
    reason = "Documents the multipart wire format; the handler validates the fields separately."
)]
struct RecordingForm {
    /// JSON-encoded RecordingSubmission.
    metadata: String,
    #[schema(value_type = Option<String>, format = Binary)]
    audio: Option<Vec<u8>>,
}

async fn parse(mut form: Multipart) -> Result<(RecordingSubmission, Option<Bytes>), StatusCode> {
    let mut metadata = None;
    let mut audio = None;
    while let Some(field) = form.next_field().await.map_err(|e| e.status())? {
        match field.name() {
            Some("metadata") if metadata.is_none() => {
                let bytes = field.bytes().await.map_err(|e| e.status())?;
                if bytes.len() > MAX_METADATA {
                    return Err(StatusCode::PAYLOAD_TOO_LARGE);
                }
                metadata = Some(serde_json::from_slice(&bytes).map_err(|_| StatusCode::BAD_REQUEST)?);
            }
            Some("audio") if audio.is_none() => {
                let bytes = field.bytes().await.map_err(|e| e.status())?;
                if bytes.len() > MAX_AUDIO {
                    return Err(StatusCode::PAYLOAD_TOO_LARGE);
                }
                audio = Some(bytes);
            }
            _ => return Err(StatusCode::BAD_REQUEST),
        }
    }
    Ok((metadata.ok_or(StatusCode::BAD_REQUEST)?, audio))
}

#[utoipa::path(post,path="/api/admin/recordings/import",tag="admin",request_body(content=RecordingForm,content_type="multipart/form-data"),security(("bearer"=[])),responses((status=200,body=RecordingReceipt),(status=409,description="Recording changed or is in the trash"),(status=415,description="Unsupported audio format")))]
pub async fn import(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    form: Multipart,
) -> Result<Response, AppError> {
    let (submission, file) = match parse(form).await {
        Ok(v) => v,
        Err(status) => return Ok(Problem::new("recording_form", "Invalid recording upload.").respond(status)),
    };
    let input = &submission.input;
    if !input.valid() {
        return Ok(invalid());
    }
    // Validate binary input before holding a SQLite writer lock, even on replays.
    let media = if let Some(bytes) = file {
        let Some(sha) = input.audio_sha256.as_deref() else { return Ok(invalid()) };
        let Some(mime) = audio::check(&bytes, sha) else {
            return Ok(Problem::new("recording_audio_invalid", "Unsupported audio or digest mismatch.")
                .respond(StatusCode::UNSUPPORTED_MEDIA_TYPE));
        };
        Some((bytes, mime, sha))
    } else {
        None
    };
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let row = lookup(&mut tx, input).await?;
    let mut receipt = match preview(input, row.as_ref()) {
        Ok(v) => v,
        Err(problem) => return Ok(problem.respond(StatusCode::CONFLICT)),
    };
    if receipt.action != RecordingAction::Unchanged {
        if receipt.revision != submission.expected_revision {
            return Ok(conflict());
        }
        if receipt.audio_required && media.is_none() {
            return Ok(invalid());
        }
        let write_text = input.transcript.is_some() && row.as_ref().is_none_or(|r| !r.same_text);
        let id: i64 = sqlx::query_scalar(
            "INSERT INTO recordings(scope,external_id,source_version,source_title,recorded_at,transcript_version)
             VALUES(?1,?2,?3,?4,?5,?6)
             ON CONFLICT(scope,external_id) DO UPDATE SET
                source_version=excluded.source_version,source_title=excluded.source_title,
                recorded_at=coalesce(excluded.recorded_at,recordings.recorded_at),
                transcript_version=coalesce(excluded.transcript_version,recordings.transcript_version),
                revision=recordings.revision+1,updated_at=CURRENT_TIMESTAMP
             RETURNING id"
        ).bind(&input.scope).bind(&input.external_id).bind(input.source_version).bind(&input.title)
            .bind(&input.recorded_at).bind(write_text.then_some(input.source_version)).fetch_one(&mut *tx).await?;
        if let Some(capture) = &input.capture {
            sqlx::query(
                "INSERT INTO recording_processing(recording_id,capture) VALUES(?,?)
              ON CONFLICT(recording_id) DO UPDATE SET capture=excluded.capture",
            )
            .bind(id)
            .bind(sqlx::types::Json(capture))
            .execute(&mut *tx)
            .await?;
        }
        if write_text {
            sqlx::query("INSERT INTO recording_transcripts(recording_id,source_version,body) VALUES(?,?,?)")
                .bind(id)
                .bind(input.source_version)
                .bind(&input.transcript)
                .execute(&mut *tx)
                .await?;
        }
        if receipt.audio_required
            && let Some((bytes, mime, sha)) = media
        {
            sqlx::query("INSERT INTO recording_audio(recording_id,sha256,mime,data) VALUES(?,?,?,?)")
                .bind(id)
                .bind(sha)
                .bind(mime)
                .bind(bytes.as_ref())
                .execute(&mut *tx)
                .await?;
        }
        if analysis::enabled() {
            analysis::queue(&mut tx, id, 3).await?;
        }
        receipt.key = Some(format!("recording:{id}"));
        receipt.revision += 1;
        receipt.audio_required = false;
    }
    tx.commit().await?;
    receipt.committed = true;
    Ok(private(receipt))
}

pub(super) async fn touch(conn: &mut SqliteConnection, id: &str) -> Result<(), AppError> {
    sqlx::query("UPDATE recordings SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

#[utoipa::path(put,path="/api/admin/recordings/{id}",tag="admin",params(("id"=u32,Path)),request_body=RecordingEdit,security(("bearer"=[])),responses((status=200,body=super::ResourceItem),(status=409,description="Changed recording")))]
pub async fn edit(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<u32>,
    JsonBody(input): JsonBody<RecordingEdit>,
) -> Result<Response, AppError> {
    if input.title.is_none() && input.notes.is_none() && input.tags.is_none() && input.category.is_none()
        || input.title.as_ref().is_some_and(|s| !s.is_empty() && !valid_title(s))
        || input.notes.as_ref().is_some_and(|s| s.len() > MAX_TEXT || s.contains('\0'))
    {
        return Ok(invalid());
    }
    let key = format!("recording:{id}");
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let Some(item) = super::item(&mut tx, &key).await? else { return Ok(conflict()) };
    if item.revision != input.revision || item.status != "draft" {
        return Ok(conflict());
    }
    if let Some(category) = &input.category
        && !write::change_category(&mut tx, &key, category.as_deref()).await?
    {
        return Ok(invalid());
    }
    if let Some(names) = input.tags {
        if names.len() > 100 || !write::valid_tags(&mut tx, &names).await? {
            return Ok(invalid());
        }
        sqlx::query("INSERT OR IGNORE INTO resource_meta(key) VALUES(?)")
            .bind(&key)
            .execute(&mut *tx)
            .await?;
        write::assign_tags(&mut tx, &key, &names).await?;
    }
    sqlx::query(
        "UPDATE recordings SET custom_title=CASE WHEN ?1 IS NULL THEN custom_title ELSE nullif(?1,'') END,
                 notes=coalesce(?2,notes),revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?3",
    )
    .bind(&input.title)
    .bind(&input.notes)
    .bind(id)
    .execute(&mut *tx)
    .await?;
    let result = super::item(&mut tx, &key).await?.ok_or_else(|| anyhow::anyhow!("Missing recording"))?;
    tx.commit().await?;
    Ok(private(result))
}
