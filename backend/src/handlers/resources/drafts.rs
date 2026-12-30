//! Validate with the normal writers in a savepoint. A private save rolls back
//! every public change (including slugs, tags and image grants) before storing
//! the validated editor state. Publication applies only editorial columns.
use super::{ResourceItem, conflict};
use crate::{
    error::AppError,
    handlers::{
        admin::AdminPostFull,
        manuscript_images,
        posts::PostRow,
        tags::{TaggedContent, replace_tags},
        thoughts::{self, THOUGHT_SELECT, ThoughtOut, ThoughtRow},
    },
};
use axum::response::Response;
use serde_json::{Value, json};
use sqlx::{SqliteConnection, types::Json};

pub(in crate::handlers) async fn pending(
    conn: &mut SqliteConnection,
    key: &str,
) -> Result<Option<Value>, AppError> {
    Ok(sqlx::query_scalar::<_, Json<Value>>("SELECT body FROM resource_edits WHERE key=?")
        .bind(key)
        .fetch_optional(conn)
        .await?
        .map(|x| x.0))
}

async fn raw_thought(conn: &mut SqliteConnection, id: &str) -> Result<ThoughtOut, AppError> {
    let sql = format!("SELECT {THOUGHT_SELECT} FROM thoughts t WHERE t.id=?");
    Ok(sqlx::query_as::<_, ThoughtRow>(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(id)
        .fetch_one(conn)
        .await?
        .into_admin())
}

pub(in crate::handlers) async fn thought_view(
    conn: &mut SqliteConnection,
    id: &str,
) -> Result<ThoughtOut, AppError> {
    if let Some(mut body) = pending(conn, &format!("thought:{id}")).await? {
        let current = json!(raw_thought(conn, id).await?);
        for key in ["likes", "dislikes", "comment_count", "status", "updated_at"] {
            body[key] = current[key].clone();
        }
        return Ok(serde_json::from_value(body).map_err(anyhow::Error::from)?);
    }
    raw_thought(conn, id).await
}

pub(super) async fn capture(conn: &mut SqliteConnection, key: &str, id: i64) -> Result<Value, AppError> {
    if key.starts_with("thought:") {
        let mut data = json!(raw_thought(conn, &id.to_string()).await?);
        let content = data["content"].as_str().unwrap_or_default().trim();
        let title: String = content.chars().take(100).collect();
        let summary: String = content.chars().take(300).collect();
        data["title"] = if title.is_empty() { json!(format!("#{id}")) } else { json!(title) };
        data["summary"] = json!(summary);
        return Ok(data);
    }
    let row=sqlx::query_as::<_,PostRow>("SELECT p.*,GROUP_CONCAT(t.name) tags FROM posts p LEFT JOIN post_tags pt ON pt.post_id=p.id LEFT JOIN tags t ON t.id=pt.tag_id WHERE p.id=? GROUP BY p.id").bind(id).fetch_one(&mut *conn).await?;
    let mut data = json!(AdminPostFull::from_row(&row));
    let versions = crate::handlers::component_versions::load(conn, id).await?;
    let links: Vec<String> = sqlx::query_scalar("SELECT target FROM resource_document_links WHERE post_id=?")
        .bind(id)
        .fetch_all(&mut *conn)
        .await?;
    data["links"] = json!(links);
    data["component_versions"] = json!(versions);
    data["summary"] = json!(row.excerpt.unwrap_or_default());
    Ok(data)
}

pub(super) async fn store(conn: &mut SqliteConnection, key: &str, body: &Value) -> Result<(), AppError> {
    sqlx::query("INSERT INTO resource_edits(key,body) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body,updated_at=CURRENT_TIMESTAMP")
        .bind(key).bind(Json(body)).execute(conn).await?;
    Ok(())
}

pub(super) async fn materialize(
    conn: &mut SqliteConnection,
    row: &ResourceItem,
) -> Result<Option<Response>, AppError> {
    if !row.modified {
        return Ok(None);
    }
    let Some(body) = pending(conn, &row.key).await? else { return Ok(Some(conflict())) };
    let id = row.id.parse::<i64>().map_err(anyhow::Error::from)?;
    if let Some(category) = body["category"].as_str().filter(|s| !s.is_empty()) {
        let exists:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM categories WHERE name=? UNION ALL SELECT 1 FROM posts WHERE id=? AND category=?)")
            .bind(category).bind(if row.kind=="document"{id}else{-1}).bind(category).fetch_one(&mut *conn).await?;
        if !exists {
            return Ok(Some(conflict()));
        }
    }
    if row.kind == "document" {
        if let Some(slug) = body["slug"].as_str() {
            let taken:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM posts WHERE id<>? AND slug=? UNION ALL SELECT 1 FROM post_slug_history WHERE post_id<>? AND old_slug=?)")
                .bind(id).bind(slug).bind(id).bind(slug).fetch_one(&mut *conn).await?;
            if taken {
                return Ok(Some(conflict()));
            }
            sqlx::query("INSERT OR IGNORE INTO post_slug_history(old_slug,post_id) SELECT slug,id FROM posts WHERE id=? AND slug<>? AND slug<>''").bind(id).bind(slug).execute(&mut *conn).await?;
        }
        sqlx::query("UPDATE posts SET title=?1->>'$.title',content=?1->>'$.content',excerpt=?1->>'$.excerpt',category=?1->>'$.category',
            slug=?1->>'$.slug',format=?1->>'$.format',layout_type=?1->>'$.layout_type',source_language=?1->>'$.source_language',
            series_name=?1->>'$.series_name',series_order=?1->>'$.series_order',allow_comments=?1->>'$.allow_comments',excerpt_links=?1->>'$.excerpt_links',
            created_at=?1->>'$.created_at',content_origin=?1->>'$.content_origin',
            title_en=?1->>'$.title_en',content_en=?1->>'$.content_en',excerpt_en=?1->>'$.excerpt_en',
            title_ja=?1->>'$.title_ja',content_ja=?1->>'$.content_ja',excerpt_ja=?1->>'$.excerpt_ja',
            title_ko=?1->>'$.title_ko',content_ko=?1->>'$.content_ko',excerpt_ko=?1->>'$.excerpt_ko',
            title_zh_cn=?1->>'$.title_zh_cn',content_zh_cn=?1->>'$.content_zh_cn',excerpt_zh_cn=?1->>'$.excerpt_zh_cn',
            title_zh_tw=?1->>'$.title_zh_tw',content_zh_tw=?1->>'$.content_zh_tw',excerpt_zh_tw=?1->>'$.excerpt_zh_tw',updated_at=CURRENT_TIMESTAMP WHERE id=?2")
            .bind(Json(&body)).bind(id).execute(&mut *conn).await?;
        sqlx::query("INSERT INTO post_component_versions(post_id,versions) VALUES(?,?) ON CONFLICT(post_id) DO UPDATE SET versions=excluded.versions")
            .bind(id).bind(Json(&body["component_versions"])).execute(&mut *conn).await?;
        replace_tags(conn, TaggedContent::Post(id), &row.tags).await?;
        manuscript_images::sync_uses(conn, id).await?;
    } else {
        sqlx::query("UPDATE thoughts SET content=?1->>'$.content',content_origin=?1->>'$.content_origin',verb=?1->>'$.verb',ref_type=?1->>'$.ref_type',
            ref_json=?1->>'$.ref_json',ref_url=?1->>'$.ref_url',category_id=(SELECT id FROM categories WHERE name=?1->>'$.category'),
            edited=1,updated_at=CURRENT_TIMESTAMP WHERE id=?2").bind(Json(&body)).bind(id).execute(&mut *conn).await?;
        let images: Vec<thoughts::media::ThoughtImage> =
            serde_json::from_value(body.get("images").cloned().unwrap_or_else(|| json!([])))
                .map_err(anyhow::Error::from)?;
        thoughts::media::replace(conn, id, &images).await?;
        replace_tags(conn, TaggedContent::Thought(id), &row.tags).await?;
    }
    sqlx::query("DELETE FROM resource_edits WHERE key=?").bind(&row.key).execute(conn).await?;
    Ok(None)
}

/// Returns whether the validated changes must stay private.
pub(in crate::handlers) async fn begin_edit(
    conn: &mut SqliteConnection,
    key: &str,
    expected: Option<i64>,
    private_save: bool,
) -> Result<Result<bool, Response>, AppError> {
    let Some(row) = super::item(conn, key).await? else {
        return Err(if key.starts_with("document:") {
            AppError::not_found("post_missing", "Post not found")
        } else {
            AppError::not_found("thought_missing", "Update not found")
        });
    };
    if row.status == "trashed"
        || (row.modified && expected.is_none())
        || expected.is_some_and(|rev| rev != i64::from(row.revision))
    {
        return Ok(Err(conflict()));
    }
    let staging = private_save && row.status == "published";
    if staging {
        sqlx::query("SAVEPOINT editor").execute(&mut *conn).await?;
    }
    if let Some(error) = materialize(conn, &row).await? {
        return Ok(Err(error));
    }
    Ok(Ok(staging))
}

pub(in crate::handlers) async fn finish_edit(
    conn: &mut SqliteConnection,
    key: &str,
    id: i64,
) -> Result<i64, AppError> {
    let body = capture(conn, key, id).await?;
    sqlx::query("ROLLBACK TO editor").execute(&mut *conn).await?;
    sqlx::query("RELEASE editor").execute(&mut *conn).await?;
    store(conn, key, &body).await?;
    let sql = if key.starts_with("document:") {
        "UPDATE posts SET content_revision=content_revision+1 WHERE id=? RETURNING content_revision"
    } else {
        "UPDATE thoughts SET review_revision=review_revision+1 WHERE id=? RETURNING review_revision"
    };
    Ok(sqlx::query_scalar(sql).bind(id).fetch_one(conn).await?)
}
