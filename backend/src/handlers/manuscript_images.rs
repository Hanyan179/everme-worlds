//! An inserted image belongs to a draft until a published manuscript actually references it.
use crate::{auth::AdminAuth, error::AppError, state::AppState};
use axum::{
    Json,
    body::Bytes,
    extract::{Path, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};

use sqlx::{Row, SqliteConnection};
use std::collections::BTreeSet;

pub const MAX_IMAGE: usize = 8 * 1024 * 1024;
const PATH: &str = "/api/manuscript-images/";

#[derive(serde::Serialize, specta::Type, utoipa::ToSchema)]
pub struct ManuscriptImageRef {
    pub url: String,
}
#[utoipa::path(post,path="/api/admin/manuscript-images",tag="admin",security(("bearer"=[])), request_body(content=Vec<u8>,content_type="application/octet-stream"), responses((status=201,body=ManuscriptImageRef),(status=415,description="Unsupported raster format")))]
pub async fn upload(
    State(state): State<AppState>,
    auth: AdminAuth,
    bytes: Bytes,
) -> Result<Response, AppError> {
    store(&state, auth.0.db_user_id, &bytes).await
}

pub(crate) fn validated_mime(bytes: &[u8]) -> Result<&'static str, StatusCode> {
    let mime = match image::guess_format(bytes) {
        Ok(image::ImageFormat::Png) => "image/png",
        Ok(image::ImageFormat::Jpeg) => "image/jpeg",
        Ok(image::ImageFormat::WebP) => "image/webp",
        Ok(image::ImageFormat::Gif) => "image/gif",
        _ => return Err(StatusCode::UNSUPPORTED_MEDIA_TYPE),
    };
    let dimensions = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .ok()
        .and_then(|r| r.into_dimensions().ok());
    if bytes.len() > MAX_IMAGE
        || !dimensions.is_some_and(|(w, h)| w > 0 && h > 0 && u64::from(w) * u64::from(h) <= 48_000_000)
    {
        return Err(StatusCode::UNPROCESSABLE_ENTITY);
    }
    Ok(mime)
}

pub(crate) async fn store(
    state: &AppState,
    uploader: Option<i64>,
    bytes: &[u8],
) -> Result<Response, AppError> {
    let mime = match validated_mime(bytes) {
        Ok(mime) => mime,
        Err(status) => return Ok(status.into_response()),
    };
    let id = format!("{:032x}", rand::random::<u128>());
    sqlx::query("INSERT INTO manuscript_images (id,uploader,mime,image) VALUES (?,?,?,?)")
        .bind(&id)
        .bind(uploader)
        .bind(mime)
        .bind(bytes)
        .execute(&state.pool)
        .await?;
    Ok((StatusCode::CREATED, Json(ManuscriptImageRef { url: format!("{PATH}{id}") })).into_response())
}

fn raster(row: Option<(String, Vec<u8>)>) -> Response {
    let Some((mime, bytes)) = row else { return StatusCode::NOT_FOUND.into_response() };
    (
        [
            (header::CONTENT_TYPE, mime.as_str()),
            (header::CACHE_CONTROL, "private, no-store"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            (header::CONTENT_SECURITY_POLICY, "default-src 'none'"),
        ],
        bytes,
    )
        .into_response()
}
#[utoipa::path(get,path="/api/admin/manuscript-images/{id}",tag="admin",security(("bearer"=[])),params(("id"=String,Path,description="Image ID")),responses((status=200,body=Vec<u8>,content_type="image/*"),(status=404,description="Image unavailable")))]
pub async fn preview(
    State(state): State<AppState>,
    auth: AdminAuth,
    Path(id): Path<String>,
) -> Result<Response, AppError> {
    let row =
        sqlx::query_as("SELECT mime,image FROM manuscript_images WHERE id=? AND (uploader=? OR ?='OWNER')")
            .bind(id)
            .bind(auth.0.db_user_id)
            .bind(auth.0.role)
            .fetch_optional(&state.pool)
            .await?;
    Ok(raster(row))
}
#[utoipa::path(get,path="/api/manuscript-images/{id}",tag="posts",params(("id"=String,Path,description="Image ID")),responses((status=200,body=Vec<u8>,content_type="image/*"),(status=404,description="No published manuscript references this image")))]
pub async fn public(State(state): State<AppState>, Path(id): Path<String>) -> Result<Response, AppError> {
    let row=sqlx::query_as("SELECT mime,image FROM manuscript_images i WHERE id=? AND coalesce((SELECT a.published FROM resource_assets a WHERE a.url='/api/manuscript-images/'||i.id),EXISTS(SELECT 1 FROM manuscript_image_uses u JOIN posts p ON p.id=u.post_id WHERE u.image_id=i.id AND p.status='published') OR EXISTS(SELECT 1 FROM thought_images ti JOIN thoughts t ON t.id=ti.thought_id WHERE ti.url='/api/manuscript-images/'||i.id AND t.status='published'))").bind(id).fetch_optional(&state.pool).await?;
    Ok(raster(row))
}
pub(super) async fn sync_uses(conn: &mut SqliteConnection, id: i64) -> Result<(), sqlx::Error> {
    let row=sqlx::query("SELECT source_language,content,title_en,content_en,title_zh_cn,content_zh_cn,title_zh_tw,content_zh_tw,title_ja,content_ja,title_ko,content_ko FROM posts WHERE id=?").bind(id).fetch_one(&mut *conn).await?;
    let source = row.try_get::<Option<String>, _>("source_language")?.unwrap_or_else(|| "zh-TW".into());
    let mut ids = BTreeSet::new();
    let mut links = BTreeSet::new();
    for (locale, title, content) in [
        ("", "", "content"),
        ("en", "title_en", "content_en"),
        ("ja", "title_ja", "content_ja"),
        ("ko", "title_ko", "content_ko"),
        ("zh-CN", "title_zh_cn", "content_zh_cn"),
        ("zh-TW", "title_zh_tw", "content_zh_tw"),
    ] {
        if !title.is_empty()
            && (locale == source
                || row.try_get::<Option<&str>, _>(title)?.is_none_or(|s| s.trim().is_empty()))
        {
            continue;
        }
        let text = row.try_get::<Option<&str>, _>(content)?.unwrap_or("");
        links.extend(super::resources::extract_links(text));
        for rest in text.split(PATH).skip(1) {
            if let Some(key) = rest.get(..32)
                && key.bytes().all(|b| b.is_ascii_hexdigit())
                && !rest.as_bytes().get(32).is_some_and(u8::is_ascii_alphanumeric)
            {
                ids.insert(key.to_owned());
            }
        }
    }
    sqlx::query("DELETE FROM resource_document_links WHERE post_id=?").bind(id).execute(&mut *conn).await?;
    for target in links {
        sqlx::query("INSERT INTO resource_document_links(post_id,target) VALUES(?,?)")
            .bind(id)
            .bind(target)
            .execute(&mut *conn)
            .await?;
    }
    sqlx::query("DELETE FROM manuscript_image_uses WHERE post_id=?").bind(id).execute(&mut *conn).await?;
    for key in ids {
        sqlx::query("INSERT INTO manuscript_image_uses SELECT ?,id FROM manuscript_images WHERE id=?")
            .bind(id)
            .bind(key)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}
