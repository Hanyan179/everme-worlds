//! A draft create can finish even when the client never receives the response.
//! Store only a digest, a resource key and the first committed revision.
use super::{AppError, Json, ResourceItem, SqliteConnection, conflict, invalid, item, private};
use axum::{http::HeaderMap, response::Response};
use serde::Serialize;
use serde_json::json;

pub(in crate::handlers) struct Creation {
    key: String,
    digest: Vec<u8>,
}

impl Creation {
    pub(in crate::handlers) fn from_headers(
        headers: &HeaderMap,
        scope: &str,
        owner: Option<i64>,
        payload: &impl Serialize,
    ) -> Result<Option<Self>, Box<Response>> {
        let Some(raw) = headers.get("idempotency-key") else { return Ok(None) };
        let token = raw.to_str().map_err(|_| Box::new(invalid()))?;
        if token.len() != 36
            || !token
                .bytes()
                .enumerate()
                .all(|(i, b)| if matches!(i, 8 | 13 | 18 | 23) { b == b'-' } else { b.is_ascii_hexdigit() })
        {
            return Err(Box::new(invalid()));
        }
        let bytes = serde_json::to_vec(payload).map_err(|_| Box::new(invalid()))?;
        Ok(Some(Self {
            key: format!(
                "private_create_{scope}_{}_{}",
                owner.unwrap_or_default(),
                token.to_ascii_lowercase()
            ),
            digest: ring::digest::digest(&ring::digest::SHA256, &bytes).as_ref().to_vec(),
        }))
    }

    pub(in crate::handlers) async fn replay(
        &self,
        conn: &mut SqliteConnection,
    ) -> Result<Option<Response>, AppError> {
        let old: Option<Json<(Vec<u8>, String, u32)>> =
            sqlx::query_scalar("SELECT value FROM page_content WHERE key=?")
                .bind(&self.key)
                .fetch_optional(&mut *conn)
                .await?;
        let Some(Json((hash, key, revision))) = old else { return Ok(None) };
        if hash != self.digest {
            return Ok(Some(conflict()));
        }
        let Some(current) = item(conn, &key).await? else { return Ok(Some(conflict())) };
        if current.revision != revision || current.status == "trashed" {
            return Ok(Some(conflict()));
        }
        let id = current.id.parse::<i64>().ok();
        Ok(Some(match current.kind.as_str() {
            "document" => private(
                json!({"data":{"id":id,"status":current.status,"content_revision":revision,"reused":true}}),
            ),
            "thought" => private(json!({"message":"success","id":id,"status":current.status,"reused":true})),
            _ => private(current),
        }))
    }

    pub(in crate::handlers) async fn record(
        &self,
        conn: &mut SqliteConnection,
        key: &str,
    ) -> Result<(), AppError> {
        let row: ResourceItem =
            item(conn, key).await?.ok_or_else(|| anyhow::anyhow!("Missing create result"))?;
        sqlx::query("INSERT INTO page_content(key,value) VALUES(?,?)")
            .bind(&self.key)
            .bind(Json((&self.digest, key, row.revision)))
            .execute(conn)
            .await?;
        Ok(())
    }
}
