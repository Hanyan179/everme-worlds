//! Only accept recognized audio containers. File extensions, browser MIME and
//! filenames are untrusted. Never serve these bytes as a public attachment.
use crate::{auth::OwnerAuth, error::AppError, state::AppState};
use axum::{
    extract::{Path, State},
    http::header,
    response::{IntoResponse, Response},
};
use ring::digest::{SHA256, digest};
use std::fmt::Write;

fn contains(data: &[u8], marker: &[u8]) -> bool {
    data.windows(marker.len()).any(|w| w == marker)
}

fn wave(data: &[u8]) -> bool {
    let mut position = 12;
    let mut format = false;
    while let Some(header) = data.get(position..position + 8) {
        let size = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        position += 8;
        if size > data.len() - position {
            return false;
        }
        match &header[..4] {
            b"fmt " if size >= 16 => format = true,
            b"data" => return format && size > 0,
            _ => {}
        }
        position += size + size % 2;
    }
    false
}

fn audio_mp4(mut data: &[u8]) -> bool {
    let mut media = false;
    let mut audio = false;
    while data.len() >= 8 {
        let length = u32::from_be_bytes([data[0], data[1], data[2], data[3]]) as usize;
        let len = if length == 0 { data.len() } else { length };
        if len < 8 || len > data.len() {
            return false;
        }
        match &data[4..8] {
            b"moov" => {
                if contains(&data[..len], b"vide") {
                    return false;
                }
                audio = contains(&data[..len], b"soun");
            }
            b"mdat" if len > 8 => media = true,
            _ => {}
        }
        data = &data[len..];
    }
    media && audio && data.is_empty()
}

fn mime(data: &[u8]) -> Option<&'static str> {
    if data.len() < 32 {
        return None;
    }
    let header = &data[..data.len().min(4096)];
    match &data[..4] {
        b"RIFF" if &data[8..12] == b"WAVE" && wave(data) => return Some("audio/wav"),
        b"fLaC" if data.len() > 42 => return Some("audio/flac"),
        b"OggS" if contains(header, b"OpusHead") || contains(header, b"vorbis") => return Some("audio/ogg"),
        [0x1a, 0x45, 0xdf, 0xa3]
            if contains(header, b"webm")
                && contains(header, b"A_OPUS")
                && !contains(header, b"V_VP")
                && !contains(header, b"V_AV1") =>
        {
            return Some("audio/webm");
        }
        _ if &data[4..8] == b"ftyp" && audio_mp4(data) => return Some("audio/mp4"),
        _ => {}
    }
    // Skip an optional ID3v2 tag, then require a frame header.
    let frame = if data.starts_with(b"ID3") {
        let len = data[6..10]
            .iter()
            .try_fold(0usize, |acc, n| (*n < 128).then_some(acc * 128 + usize::from(*n)))?;
        data.get(10 + len..)?
    } else {
        data
    };
    if frame.len() < 7 || frame[0] != 0xff || frame[1] & 0xe0 != 0xe0 {
        return None;
    }
    if frame[1] & 0xf6 == 0xf0 {
        return Some("audio/aac");
    }
    (frame[1] & 0x06 != 0 && frame[1] & 0x18 != 0x08 && frame[2] & 0xf0 != 0xf0 && frame[2] & 0x0c != 0x0c)
        .then_some("audio/mpeg")
}

pub(super) fn check(data: &[u8], expected: &str) -> Option<&'static str> {
    let content_type = mime(data)?;
    let mut actual = String::with_capacity(64);
    for byte in digest(&SHA256, data).as_ref() {
        write!(actual, "{byte:02x}").ok()?;
    }
    (actual == expected).then_some(content_type)
}

#[utoipa::path(get,path="/api/admin/recordings/{id}/audio",tag="admin",params(("id"=u32,Path)),security(("bearer"=[])),responses((status=200,description="Original private recording",body=Vec<u8>,content_type="audio/*"),(status=404,description="No accessible audio")))]
pub async fn play(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<u32>,
) -> Result<Response, AppError> {
    let (mime, data): (String, Vec<u8>) = sqlx::query_as(
        "SELECT a.mime,a.data FROM recording_audio a
         LEFT JOIN resource_meta m ON m.key='recording:'||a.recording_id
         WHERE a.recording_id=? AND m.trashed_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::not_found("recording_unavailable", "Audio not available."))?;
    Ok((
        [
            (header::CONTENT_TYPE, mime.as_str()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            (header::CONTENT_DISPOSITION, "attachment"),
            (header::CONTENT_SECURITY_POLICY, "default-src 'none'; sandbox"),
        ],
        data,
    )
        .into_response())
}
