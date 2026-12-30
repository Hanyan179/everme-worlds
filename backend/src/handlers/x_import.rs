//! X source identity is independent of the mutable handle, local title and publication state.
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::SqliteConnection;

use super::content_origin::{ContentOrigin, OriginPlatform};
use crate::error::{AppError, Problem};

#[derive(Debug, Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct XSource {
    pub url: String,
    pub published_at: String,
    pub original_id: Option<String>,
}

pub(super) struct Source {
    id: String,
    pub date: String,
    pub origin: sqlx::types::Json<ContentOrigin>,
}

impl XSource {
    pub(super) fn validate(self) -> Result<Source, Problem> {
        let invalid = || {
            Problem::new(
                "x_source_invalid",
                "Expected an original X status URL and an RFC 3339 publication time",
            )
        };
        let url = reqwest::Url::parse(&self.url).map_err(|_| invalid())?;
        let parts: Vec<_> = url.path().trim_matches('/').split('/').collect();
        let [author, "status", id] = parts.as_slice() else { return Err(invalid()) };
        if url.scheme() != "https"
            || !matches!(url.host_str(), Some("x.com" | "twitter.com" | "www.x.com" | "www.twitter.com"))
            || !url.username().is_empty()
            || url.password().is_some()
            || url.port().is_some()
            || author.is_empty()
            || author.len() > 15
            || !author.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
            || id.is_empty()
            || id.len() > 20
            || !id.bytes().all(|c| c.is_ascii_digit())
            || id.starts_with('0')
        {
            return Err(invalid());
        }
        let date = DateTime::parse_from_rfc3339(&self.published_at)
            .map_err(|_| invalid())?
            .with_timezone(&Utc)
            .format("%Y-%m-%d %H:%M:%S")
            .to_string();
        let key = self.original_id.as_deref().unwrap_or(id);
        let stable = key.parse::<u64>().map_err(|_| invalid())?;
        if stable == 0 || key != stable.to_string() || stable > id.parse::<u64>().map_err(|_| invalid())? {
            return Err(invalid());
        }
        Ok(Source {
            id: key.to_owned(),
            date,
            origin: sqlx::types::Json(ContentOrigin {
                platform: OriginPlatform::X,
                url: Some(format!("https://x.com/{author}/status/{id}")),
                show_url: true,
            }),
        })
    }
}

pub(super) enum Item<'a> {
    Document {
        title: &'a str,
        content: &'a str,
        format: &'a str,
    },
    Update {
        content: &'a str,
        ref_type: Option<&'a str>,
        ref_url: Option<&'a str>,
        ref_json: Option<&'a str>,
    },
}

impl Item<'_> {
    const fn kind(&self) -> &'static str {
        match self {
            Self::Document { .. } => "document",
            Self::Update { .. } => "update",
        }
    }
    fn fingerprint(&self) -> Vec<u8> {
        let fields = match self {
            Self::Document { title, content, format } => json!([title, content, format]),
            Self::Update { content, ref_type, ref_url, ref_json } => {
                json!([content, ref_type, ref_url, ref_json])
            }
        };
        ring::digest::digest(&ring::digest::SHA256, fields.to_string().as_bytes()).as_ref().to_vec()
    }
}

#[derive(Serialize)]
pub(super) struct Receipt {
    pub id: i64,
    pub reused: bool,
    pub sync_result: &'static str,
    pub status: String,
}
impl Receipt {
    pub(super) fn body(self) -> Json<Value> {
        Json(json!({"data":self}))
    }
}

impl Source {
    /// Call inside the same immediate transaction as item creation and registration.
    pub(super) async fn existing(
        &self,
        conn: &mut SqliteConnection,
        item: &Item<'_>,
    ) -> Result<Option<Receipt>, AppError> {
        let row = sqlx::query_as::<_, (String, i64, Vec<u8>, i64, Option<String>)>(
            "SELECT x.kind,x.item_id,x.fingerprint,x.synced_revision,COALESCE(p.status,t.status)
             FROM x_imports x LEFT JOIN posts p ON x.kind='document' AND p.id=x.item_id
             LEFT JOIN thoughts t ON x.kind='update' AND t.id=x.item_id WHERE x.source_id=?",
        )
        .bind(&self.id)
        .fetch_optional(&mut *conn)
        .await?;
        let Some((kind, id, old, revision, status)) = row else { return Ok(None) };
        let status = status.unwrap_or_else(|| "removed".into());
        let hash = item.fingerprint();
        let outcome = if kind != item.kind() {
            "kind_conflict"
        } else if status == "removed" || status == "trashed" {
            "removed"
        } else if hash == old {
            "unchanged"
        } else if status != "draft" {
            "needs_review"
        } else {
            let changed = match item {
                    Item::Document {title,content,format} => sqlx::query(
                        "UPDATE posts SET title=?,content=?,format=?,content_origin=?,content_revision=content_revision+1,updated_at=datetime('now')
                         WHERE id=? AND status='draft' AND content_revision=?"
                    ).bind(title).bind(content).bind(format).bind(&self.origin).bind(id).bind(revision).execute(&mut *conn).await?,
                    Item::Update {content,ref_type,ref_url,ref_json} => sqlx::query(
                        "UPDATE thoughts SET content=?,ref_type=?,ref_url=?,ref_json=?,content_origin=?,updated_at=datetime('now')
                         WHERE id=? AND status='draft' AND edited=0"
                    ).bind(content).bind(ref_type).bind(ref_url).bind(ref_json).bind(&self.origin).bind(id).execute(&mut *conn).await?,
                };
            if changed.rows_affected() == 1 {
                if matches!(item, Item::Document { .. }) {
                    super::manuscript_images::sync_uses(conn, id).await?;
                }
                sqlx::query(
                    "UPDATE x_imports SET fingerprint=?,synced_revision=synced_revision+1 WHERE source_id=?",
                )
                .bind(hash)
                .bind(&self.id)
                .execute(&mut *conn)
                .await?;
                "updated"
            } else {
                "needs_review"
            }
        };
        Ok(Some(Receipt { id, reused: true, sync_result: outcome, status }))
    }

    pub(super) async fn register(
        &self,
        conn: &mut SqliteConnection,
        id: i64,
        item: &Item<'_>,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            "INSERT INTO x_imports(source_id,kind,item_id,fingerprint,synced_revision) VALUES(?,?,?,?,1)",
        )
        .bind(&self.id)
        .bind(item.kind())
        .bind(id)
        .bind(item.fingerprint())
        .execute(conn)
        .await?;
        Ok(())
    }
}
