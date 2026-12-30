//! Only derived text is accepted here. Source revisions, raw audio and owner
//! annotations must never be rewritten by a recognition retry.
use super::{
    AppError, AppState, JsonBody, MAX_TEXT, OwnerAuth, Path, Response, State, conflict, invalid, private,
};
use serde::{Deserialize, Serialize};
use sqlx::types::Json;
use std::fmt::Write;

#[derive(Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RecordingCapture {
    pub session_id: String,
    pub part: u32,
    pub device: String,
    pub duration_ms: u32,
    pub marks_ms: Vec<u32>,
}

impl RecordingCapture {
    pub(super) fn valid(&self) -> bool {
        (1..=96).contains(&self.session_id.len())
            && self.session_id.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
            && (1..=10000).contains(&self.part)
            && matches!(self.device.as_str(), "watch" | "phone" | "mac" | "import")
            && (1..=86_400_000).contains(&self.duration_ms)
            && self.marks_ms.len() <= 300
            && self.marks_ms.windows(2).all(|p| p[0] < p[1])
            && self.marks_ms.last().is_none_or(|ms| *ms < self.duration_ms)
    }
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SpeechSpan {
    pub(super) start_ms: u32,
    pub(super) end_ms: u32,
    pub(super) text: String,
}
#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SpeechSubmission {
    pub revision: u32,
    pub audio_sha256: String,
    pub engine: String,
    pub duration_ms: u32,
    pub quality: String,
    pub segments: Vec<SpeechSpan>,
}

#[derive(Deserialize, Serialize, PartialEq, Eq, specta::Type, utoipa::ToSchema)]
pub struct RecordingSpeech {
    engine: String,
    duration_ms: u32,
    quality: String,
    raw_vtt: String,
    cleaned_vtt: String,
}

fn timestamp(ms: u32) -> String {
    format!("{:02}:{:02}:{:02}.{:03}", ms / 3_600_000, ms / 60_000 % 60, ms / 1000 % 60, ms % 1000)
}

// Presentation only. Preserve replies, quantities, negations and uncertain
// wording. Never infer an identity, a time or a task from recognized speech.
fn clean(raw: &str) -> String {
    let compact = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut line = compact.as_str();
    for prefix in ["呃呃", "嗯嗯", "呃，", "嗯，", "呃,", "嗯,"] {
        if let Some(body) = line.strip_prefix(prefix)
            && body.trim_start_matches(['，', ',', ' ']).chars().count() >= 4
        {
            line = body.trim_start_matches(['，', ',', ' ']);
            break;
        }
    }
    let mut result = line.to_owned();
    if line.chars().any(|c| ('\u{4e00}'..='\u{9fff}').contains(&c))
        && !line.ends_with(['。', '！', '？', '…', '.', '!', '?', '，', '、', ':', '：', '”'])
    {
        result.push(if line.ends_with('吗') { '？' } else { '。' });
    }
    result
}

impl SpeechSubmission {
    pub(super) fn result(&self) -> Option<RecordingSpeech> {
        if self.engine.is_empty()
            || self.engine.len() > 96
            || !self.engine.bytes().all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
            || !matches!(self.quality.as_str(), "clear" | "quiet" | "clipping" | "no_speech")
            || self.segments.is_empty() != (self.quality == "no_speech")
            || !(1..=86_400_000).contains(&self.duration_ms)
            || self.segments.len() > 10000
        {
            return None;
        }
        let mut raw = String::from("WEBVTT\n\n");
        let mut cleaned = raw.clone();
        let mut end = 0;
        for segment in &self.segments {
            let text = &segment.text;
            if text.trim().is_empty()
                || text.chars().any(char::is_control)
                || text.contains("-->")
                || text.len() > 16384
                || segment.start_ms < end
                || segment.end_ms <= segment.start_ms
                || segment.end_ms > self.duration_ms
            {
                return None;
            }
            end = segment.end_ms;
            let timing = format!("{} --> {}", timestamp(segment.start_ms), timestamp(end));
            writeln!(raw, "{timing}\n{text}\n").ok()?;
            writeln!(cleaned, "{timing}\n{}\n", clean(text)).ok()?;
            if raw.len() > MAX_TEXT || cleaned.len() > MAX_TEXT {
                return None;
            }
        }
        Some(RecordingSpeech {
            engine: self.engine.clone(),
            duration_ms: self.duration_ms,
            quality: self.quality.clone(),
            raw_vtt: raw,
            cleaned_vtt: cleaned,
        })
    }
}

#[utoipa::path(post,path="/api/admin/recordings/{id}/speech",tag="admin",params(("id"=u32,Path)),request_body=SpeechSubmission,security(("bearer"=[])),responses((status=200,body=crate::handlers::resources::ResourceItem),(status=409,description="Stale recording, different result or missing original")))]
pub async fn save(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<u32>,
    JsonBody(input): JsonBody<SpeechSubmission>,
) -> Result<Response, AppError> {
    let Some(result) = input.result() else { return Ok(invalid()) };
    let key = format!("recording:{id}");
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let Some(row) = super::super::item(&mut tx, &key).await? else { return Ok(conflict()) };
    if row.status != "draft" {
        return Ok(conflict());
    }
    let current = super::read(&mut tx, &row.id).await?;
    if current.audio_sha256.as_ref() != Some(&input.audio_sha256) {
        return Ok(conflict());
    }
    if let Some(existing) = current.speech {
        return Ok(if existing == result { private(row) } else { conflict() });
    }
    if row.revision != input.revision || current.transcript.is_some() {
        return Ok(conflict());
    }
    sqlx::query(
        "INSERT INTO recording_processing(recording_id,speech) VALUES(?,?)
                 ON CONFLICT(recording_id) DO UPDATE SET speech=excluded.speech",
    )
    .bind(id)
    .bind(Json(result))
    .execute(&mut *tx)
    .await?;
    super::touch(&mut tx, &row.id).await?;
    let saved = super::super::item(&mut tx, &key)
        .await?
        .ok_or_else(|| anyhow::anyhow!("Missing recording after transcription"))?;
    tx.commit().await?;
    Ok(private(saved))
}
