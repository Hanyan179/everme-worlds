//! Review copies live on the backed-up media volume, outside the public
//! YYYY/MM upload namespace. Store immutable revisions, never a client path.
use super::{
    AppError, AppState, OwnerAuth, Problem, StatusCode, conflict, load, private, review, save_revision,
    scenes, valid_id,
};
use crate::handlers::upload::uploads_base;
use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, header},
    response::{IntoResponse, Response},
};
use ring::digest::{SHA256, digest};
use serde::{Deserialize, Serialize};
use sqlx::{SqliteConnection, types::Json};
use std::{fmt::Write as _, path::PathBuf};

pub const MAX_BYTES: usize = 48 * 1024 * 1024;

#[derive(Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct FilmCut {
    track: String,
    revision: u32,
    plan_revision: u32,
    bytes: u32,
    sha256: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Binding {
    plan_revision: u32,
}

fn missing() -> AppError {
    AppError::not_found("film_cut_missing", "Review copy unavailable.")
}
fn valid(id: &str, track: &str) -> bool {
    valid_id(id) && matches!(track, "music" | "voice")
}
fn checksum(data: &[u8]) -> String {
    let mut s = String::with_capacity(64);
    for byte in digest(&SHA256, data).as_ref() {
        write!(s, "{byte:02x}").expect("String write");
    }
    s
}
fn folder() -> PathBuf {
    uploads_base().join(".scene-cuts")
}

// A bounded ISO BMFF envelope check. No external process decodes uploaded data.
fn atoms(mut data: &[u8], tag: &[u8], accepts: impl Fn(&[u8]) -> bool) -> bool {
    let mut found = false;
    while let Some(head) = data.get(..8) {
        let len = u32::from_be_bytes([head[0], head[1], head[2], head[3]]) as usize;
        if len < 8 || len > data.len() {
            return false;
        }
        if &head[4..] == tag && accepts(&data[8..len]) {
            found = true;
        }
        data = &data[len..];
    }
    data.is_empty() && found
}
fn is_video(data: &[u8]) -> bool {
    data.get(4..8) == Some(b"ftyp")
        && atoms(data, b"ftyp", |f| f.len() >= 8)
        && atoms(data, b"mdat", |f| !f.is_empty())
        && atoms(data, b"moov", |moov| {
            atoms(moov, b"trak", |trak| {
                atoms(trak, b"mdia", |m| atoms(m, b"hdlr", |h| h.get(8..12) == Some(b"vide")))
            })
        })
}
async fn entries(conn: &mut SqliteConnection, id: &str) -> Result<Vec<FilmCut>, AppError> {
    if !valid_id(id) || load(conn, id).await?.is_none() {
        return Err(missing());
    }
    let rows = sqlx::query_scalar::<_, Json<FilmCut>>(
        "SELECT value FROM page_content WHERE key GLOB ? ORDER BY json_extract(value,'$.revision') DESC, key",
    )
    .bind(format!("private_scene_cut_{id}_*"))
    .fetch_all(conn)
    .await?;
    Ok(rows.into_iter().map(|r| r.0).collect())
}
#[utoipa::path(get,path="/api/admin/scene-films/{id}/cuts",tag="admin",params(("id"=String,Path)),security(("bearer"=[])),responses((status=200,body=Vec<FilmCut>)))]
pub async fn list(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
) -> Result<Response, AppError> {
    let mut conn = state.pool.acquire().await?;
    Ok(private(entries(&mut conn, &id).await?))
}
#[utoipa::path(get,path="/api/admin/scene-films/{id}/cuts/{track}/{revision}",tag="admin",params(("id"=String,Path),("track"=String,Path),("revision"=u32,Path)),security(("bearer"=[])),responses((status=200,body=Vec<u8>,content_type="video/mp4"),(status=404,description="Unavailable")))]
pub async fn download(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path((id, track, rev)): Path<(String, String, u32)>,
) -> Result<Response, AppError> {
    if !valid(&id, &track) {
        return Err(missing());
    }
    let cut = {
        let mut conn = state.pool.acquire().await?;
        entries(&mut conn, &id)
            .await?
            .into_iter()
            .find(|c| c.track == track && c.revision == rev)
            .ok_or_else(missing)?
    };
    if cut.sha256.len() != 64
        || !cut.sha256.bytes().all(|c| c.is_ascii_hexdigit())
        || cut.bytes as usize > MAX_BYTES
    {
        return Err(missing());
    }
    let path = folder().join(&cut.sha256);
    let meta = tokio::fs::symlink_metadata(&path).await.map_err(|_| missing())?;
    if !meta.is_file() || meta.len() != u64::from(cut.bytes) {
        return Err(missing());
    }
    let bytes = tokio::fs::read(path).await.map_err(|_| missing())?;
    if checksum(&bytes) != cut.sha256 {
        return Err(missing());
    }
    Ok((
        [
            (header::CONTENT_TYPE, "video/mp4"),
            (header::CONTENT_DISPOSITION, "attachment"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            (header::CONTENT_SECURITY_POLICY, "default-src 'none'; sandbox"),
        ],
        bytes,
    )
        .into_response())
}

async fn store(bytes: &[u8], digest: &str) -> std::io::Result<()> {
    use tokio::{fs, io::AsyncWriteExt};
    let root = folder();
    fs::create_dir_all(&root).await?;
    let path = root.join(digest);
    if fs::symlink_metadata(&path).await.is_ok_and(|m| m.is_file() && m.len() == bytes.len() as u64)
        && fs::read(&path).await.is_ok_and(|b| b == bytes)
    {
        return Ok(());
    }
    let temp = root.join(format!("{:032x}.part", rand::random::<u128>()));
    let mut file = fs::File::create_new(&temp).await?;
    let result = async {
        file.write_all(bytes).await?;
        file.sync_all().await?;
        drop(file);
        fs::rename(&temp, &path).await
    }
    .await;
    if result.is_err() {
        let _ = fs::remove_file(&temp).await;
    }
    result
}

#[utoipa::path(put,path="/api/admin/scene-films/{id}/cuts/{track}/{revision}",tag="admin",params(("id"=String,Path),("track"=String,Path),("revision"=u32,Path,description="Current cut revision, zero for the first copy"),("plan_revision"=u32,Query)),security(("bearer"=[])),request_body(content=Vec<u8>,content_type="video/mp4"),responses((status=200,body=FilmCut),(status=409,description="Review newer plan, cut or sources")))]
pub async fn attach(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path((id, track, expected)): Path<(String, String, u32)>,
    Query(Binding { plan_revision }): Query<Binding>,
    headers: HeaderMap,
    bytes: Bytes,
) -> Result<Response, AppError> {
    if !valid(&id, &track) {
        return Err(missing());
    }
    if headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()) != Some("video/mp4")
        || bytes.len() > MAX_BYTES
        || !is_video(&bytes)
    {
        return Ok(Problem::new("film_cut_invalid", "Use an MP4 video review copy.")
            .respond(StatusCode::BAD_REQUEST));
    }
    let sha256 = checksum(&bytes);
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let plan = load(&mut tx, &id).await?.ok_or_else(missing)?;
    if plan.revision != plan_revision {
        return Ok(conflict());
    }
    let check = review(plan, &scenes(&mut tx).await?);
    if !check.missing.is_empty() || !check.changed.is_empty() {
        return Ok(conflict());
    }
    let prior = entries(&mut tx, &id).await?.into_iter().find(|c| c.track == track);
    let current = prior.as_ref().map_or(0, |c| c.revision);
    let same = prior.is_some_and(|c| c.sha256 == sha256 && c.plan_revision == plan_revision);
    if current != expected && !(same && expected.checked_add(1) == Some(current)) {
        return Ok(conflict());
    }
    let Some(revision) = current.checked_add(u32::from(!same)) else { return Ok(conflict()) };
    let cut = FilmCut {
        track,
        revision,
        plan_revision,
        bytes: u32::try_from(bytes.len()).expect("bounded upload"),
        sha256,
    };
    let key = format!("private_scene_cut_{id}_{}_{revision}", cut.track);
    if !same && !save_revision(&mut *tx, &key, 0, &cut).await? {
        return Ok(conflict());
    }
    store(&bytes, &cut.sha256).await.map_err(anyhow::Error::from)?;
    tx.commit().await?;
    Ok(private(cut))
}
