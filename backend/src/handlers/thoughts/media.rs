use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;

use crate::{auth::AdminUser, error::Problem};

pub const MAX_IMAGES: usize = 4;
const MANAGED: &str = "/api/manuscript-images/";

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ThoughtImage {
    pub url: String,
    #[serde(default)]
    pub alt: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

fn x_photo(value: &str) -> bool {
    reqwest::Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url.host_str() == Some("pbs.twimg.com")
            && url.port().is_none()
            && url.username().is_empty()
            && url.password().is_none()
            && url.fragment().is_none()
            && url.path().strip_prefix("/media/").is_some_and(|key| {
                !key.is_empty()
                    && key.bytes().all(|v| v.is_ascii_alphanumeric() || matches!(v, b'_' | b'-' | b'.'))
            })
    })
}

fn asset_id(value: &str) -> Option<&str> {
    value
        .strip_prefix(MANAGED)
        .filter(|id| id.len() == 32 && id.bytes().all(|v| v.is_ascii_digit() || (b'a'..=b'f').contains(&v)))
}

pub(super) fn validate(images: &[ThoughtImage], x_only: bool) -> Result<(), Problem> {
    let mut seen = HashSet::new();
    if images.len() > MAX_IMAGES
        || images.iter().any(|photo| {
            photo.url.len() > 2048
                || photo.url.chars().any(char::is_control)
                || !seen.insert(&photo.url)
                || photo.alt.chars().count() > 1000
                || !(x_photo(&photo.url)
                    || (!x_only && crate::handlers::document_photos::LOCAL.is_match(&photo.url)))
                || !matches!((photo.width, photo.height), (None, None) | (Some(1..=65535), Some(1..=65535)))
        })
    {
        return Err(Problem::new("thought_images_invalid", "Expected up to four valid attached images"));
    }
    Ok(())
}

pub(super) async fn available(
    conn: &mut SqliteConnection,
    images: &[ThoughtImage],
    actor: &AdminUser,
) -> Result<bool, sqlx::Error> {
    for photo in images.iter().filter(|v| v.url.starts_with("/uploads/")) {
        let known:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM resource_assets WHERE url=?1 UNION ALL SELECT 1 FROM document_photos WHERE url=?1 UNION ALL SELECT 1 FROM thought_images WHERE url=?1)")
            .bind(&photo.url).fetch_one(&mut *conn).await?;
        if !known || actor.role != "OWNER" {
            return Ok(false);
        }
    }
    for id in images.iter().filter_map(|i| asset_id(&i.url)) {
        let found: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM manuscript_images WHERE id=? AND (uploader=? OR ?='OWNER'))",
        )
        .bind(id)
        .bind(actor.db_user_id)
        .bind(&actor.role)
        .fetch_one(&mut *conn)
        .await?;
        if !found {
            return Ok(false);
        }
    }
    Ok(true)
}

pub(super) async fn read(conn: &mut SqliteConnection, id: i64) -> Result<Vec<ThoughtImage>, sqlx::Error> {
    let rows: Vec<sqlx::types::Json<ThoughtImage>> = sqlx::query_scalar(
        "SELECT json_object('url',url,'alt',alt,'width',width,'height',height)
        FROM thought_images WHERE thought_id=? ORDER BY ordinal",
    )
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(rows.into_iter().map(|r| r.0).collect())
}

pub(in crate::handlers) async fn replace(
    conn: &mut SqliteConnection,
    id: i64,
    images: &[ThoughtImage],
) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM thought_images WHERE thought_id=?").bind(id).execute(&mut *conn).await?;
    for (i, photo) in images.iter().enumerate() {
        sqlx::query(
            "INSERT INTO thought_images(thought_id,ordinal,url,alt,width,height) VALUES(?,?,?,?,?,?)",
        )
        .bind(id)
        .bind(i64::try_from(i).map_err(|_| sqlx::Error::Protocol("Too many images".into()))?)
        .bind(&photo.url)
        .bind(&photo.alt)
        .bind(photo.width)
        .bind(photo.height)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}
