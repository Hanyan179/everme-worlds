//! One-time transfer into posts. The two old numeric URL spaces can contain the same ID.
use super::{admin::unique_post_slug, document_origin_file};
use crate::{
    auth::OwnerAuth,
    error::{AppError, PathParam},
    state::AppState,
};
use axum::{
    extract::State,
    http::header,
    response::{IntoResponse, Redirect, Response},
};
use sqlx::{FromRow, SqliteConnection, SqlitePool};

#[derive(FromRow)]
struct Version {
    title: String,
    body: String,
    visibility: String,
    saved_at: String,
}

async fn version(conn: &mut SqliteConnection, id: i64, revision: i64) -> anyhow::Result<Version> {
    Ok(sqlx::query_as("SELECT title,body,visibility,saved_at FROM retired_library_document_versions WHERE document_id=? AND revision=?")
        .bind(id).bind(revision).fetch_one(&mut *conn).await?)
}

async fn insert_post(
    conn: &mut SqliteConnection,
    base: &str,
    v: &Version,
    status: &str,
    created: &str,
) -> anyhow::Result<i64> {
    let slug = unique_post_slug(conn, Some(base), None, &v.title, None).await;
    let result = sqlx::query("INSERT INTO posts (slug,title,content,status,author,source_language,format,created_at,updated_at,allow_comments)
        VALUES (?,?,?,?,?,?,'markdown',datetime(?),datetime(?),0)")
        .bind(slug).bind(&v.title).bind(&v.body).bind(status).bind(crate::identity::site_author())
        .bind(super::site_config::default_locale()).bind(created).bind(&v.saved_at).execute(&mut *conn).await?;
    Ok(result.last_insert_rowid())
}

pub async fn migrate(pool: &SqlitePool) -> anyhow::Result<()> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let pending: Vec<(i64, String, String, i64, Option<i64>, bool)> = sqlx::query_as(
        "SELECT d.id,d.source,d.source_ref,d.revision,d.published_revision,d.archived
         FROM retired_library_documents d LEFT JOIN post_document_aliases a ON a.document_id=d.id
         WHERE a.document_id IS NULL ORDER BY d.id",
    )
    .fetch_all(&mut *tx)
    .await?;
    for (id, source, reference, head_rev, release_rev, archived) in pending {
        let mut head = version(&mut tx, id, head_rev).await?;
        let first = version(&mut tx, id, 1).await?;
        if source == "repository" {
            head.body = document_origin_file::read(&reference)
                .await
                .map_err(|_| anyhow::anyhow!("cannot migrate registered repository document {id}"))?;
        }
        let release = if let Some(rev) = release_rev
            && !archived
            && source != "repository"
            && head.visibility == "public"
        {
            Some(version(&mut tx, id, rev).await?).filter(|v| v.visibility == "public")
        } else {
            None
        };
        let slug = format!("document-{id}");
        let (post_id, working_id) = if let Some(live) = release {
            let published = insert_post(&mut tx, &slug, &live, "published", &live.saved_at).await?;
            // An unpublished edit must never replace the public snapshot during migration.
            let draft = if (head.title.as_str(), head.body.as_str())
                == (live.title.as_str(), live.body.as_str())
            {
                None
            } else {
                Some(insert_post(&mut tx, &format!("{slug}-draft"), &head, "draft", &first.saved_at).await?)
            };
            (published, draft)
        } else {
            (insert_post(&mut tx, &slug, &head, "draft", &first.saved_at).await?, None)
        };
        sqlx::query("INSERT INTO post_document_aliases(document_id,post_id,working_copy_id) VALUES (?,?,?)")
            .bind(id)
            .bind(post_id)
            .bind(working_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(())
}

fn alias(id: Option<i64>, base: &str) -> Result<Response, AppError> {
    let id = id.ok_or_else(|| AppError::not_found("post_missing", "Document not found"))?;
    Ok(([(header::CACHE_CONTROL, "private, no-store")], Redirect::temporary(&format!("{base}/{id}")))
        .into_response())
}

pub async fn admin_alias(
    State(s): State<AppState>,
    _owner: OwnerAuth,
    PathParam(id): PathParam<i64>,
) -> Result<Response, AppError> {
    let mapped = sqlx::query_scalar(
        "SELECT COALESCE(working_copy_id,post_id) FROM post_document_aliases WHERE document_id=?",
    )
    .bind(id)
    .fetch_optional(&s.pool)
    .await?
    .flatten();
    alias(mapped, "/api/admin/posts")
}
pub async fn public_alias(
    State(s): State<AppState>,
    PathParam(id): PathParam<i64>,
) -> Result<Response, AppError> {
    let mapped = sqlx::query_scalar("SELECT p.id FROM post_document_aliases a JOIN posts p ON p.id=a.post_id WHERE a.document_id=? AND p.status='published'")
        .bind(id).fetch_optional(&s.pool).await?;
    alias(mapped, "/api/posts")
}
