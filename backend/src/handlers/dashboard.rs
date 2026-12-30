//! Read models for the private overview and document list. No document bodies,
//! comment bodies, sender payloads or credentials travel through these routes.
use axum::{
    Json,
    extract::{Query, State},
};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteConnection};

use super::{
    content_origin::ContentOrigin,
    site_config::{SiteConfig, get_site_config},
};
use crate::{auth::AdminAuth, error::AppError, state::AppState};

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminStats {
    total_posts: u32,
    published_posts: u32,
    draft_posts: u32,
    scheduled_posts: u32,
    trashed_posts: u32,
    next_scheduled_at: Option<String>,
    posts_this_month: u32,
    comments: u32,
    comments_this_week: u32,
    thoughts: u32,
    thoughts_this_month: u32,
    /// Legacy field name for cumulative views, not unique visitors.
    #[specta(type=specta_typescript::Number)]
    visitors: i64,
    message: String,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
pub struct AdminDocumentRow {
    #[specta(type=specta_typescript::Number)]
    id: i64,
    title: String,
    slug: Option<String>,
    category: Option<String>,
    status: String,
    created_at: String,
    updated_at: Option<String>,
    publish_at: Option<String>,
    trashed_at: Option<String>,
    source_language: Option<String>,
    title_en: Option<String>,
    title_zh_cn: Option<String>,
    title_zh_tw: Option<String>,
    title_ja: Option<String>,
    title_ko: Option<String>,
    #[sqlx(json(nullable))]
    content_origin: Option<ContentOrigin>,
    #[sqlx(json)]
    tags: Vec<String>,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
pub struct TranslationGaps {
    total: u32,
    en: u32,
    zh_tw: u32,
    ja: u32,
    ko: u32,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
pub struct PendingComment {
    author: String,
    post_title: Option<String>,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
pub struct PendingFriend {
    name: String,
    created_at: String,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminOverview {
    stats: AdminStats,
    recent: Vec<AdminDocumentRow>,
    oldest_draft: Option<AdminDocumentRow>,
    gaps: TranslationGaps,
    pending_comments: u32,
    latest_comment: Option<PendingComment>,
    pending_friends: u32,
    latest_friend: Option<PendingFriend>,
    unread_tasks: Option<u32>,
}

#[derive(Default, Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in=Query)]
pub struct IndexQuery {
    page: Option<u32>,
    status: Option<String>,
    missing: Option<bool>,
    search: Option<String>,
    project: Option<String>,
    reference: Option<String>,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
pub struct DocumentIndexCounts {
    all: u32,
    draft: u32,
    published: u32,
    scheduled: u32,
    trashed: u32,
    matched: u32,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DocumentIndexPage {
    rows: Vec<AdminDocumentRow>,
    counts: DocumentIndexCounts,
    page: u32,
    page_size: u32,
}

pub(super) async fn stats(conn: &mut SqliteConnection, owner: bool) -> Result<AdminStats, sqlx::Error> {
    sqlx::query_as(
        "SELECT COUNT(*) FILTER(WHERE status<>'trashed') AS total_posts,
            COUNT(*) FILTER(WHERE status='published') AS published_posts,
            COUNT(*) FILTER(WHERE status='draft') AS draft_posts,
            COUNT(*) FILTER(WHERE status='scheduled') AS scheduled_posts,
            COUNT(*) FILTER(WHERE status='trashed') AS trashed_posts,
            MIN(publish_at) FILTER(WHERE status='scheduled') AS next_scheduled_at,
            COUNT(*) FILTER(WHERE status<>'trashed' AND created_at>=date('now','-30 days')) AS posts_this_month,
            (SELECT COUNT(*) FROM comments WHERE status<>'spam') AS comments,
            (SELECT COUNT(*) FROM comments WHERE status<>'spam' AND unixepoch(created_at) BETWEEN
              unixepoch('now','+8 hours','start of day','-6 days','-8 hours') AND unixepoch('now')) AS comments_this_week,
            (SELECT COUNT(*) FROM thoughts WHERE status<>'trashed') AS thoughts,
            (SELECT COUNT(*) FROM thoughts WHERE status<>'trashed' AND unixepoch(created_at) BETWEEN
              unixepoch('now','+8 hours','start of month','-8 hours') AND unixepoch('now')) AS thoughts_this_month,
            COALESCE(SUM(view_count),0) AS visitors,'success' AS message
         FROM posts p WHERE ? OR NOT EXISTS(
            SELECT 1 FROM post_document_aliases a WHERE p.id=a.post_id OR p.id=a.working_copy_id)"
    ).bind(owner).fetch_one(conn).await
}

// Both counts and pages use the exact same visibility, language and search
// predicates. The SQL fragments at call sites are literals, never user input.
macro_rules! documents {
    ($row:ty, $owner:expr, $config:expr, $query:expr, $select:literal) => {{
        let config:&SiteConfig=$config;
        let query:&IndexQuery=$query;
        let enabled=|code:&str|config.locales.iter().any(|locale|locale==code);
        sqlx::query_as::<_, $row>(concat!(
            "WITH scope AS (
                SELECT p.id,p.slug,p.status,p.category,p.title,p.created_at,p.updated_at,p.publish_at,p.trashed_at,
                       p.source_language,p.title_en,p.title_ja,p.title_ko,p.title_zh_tw,p.title_zh_cn,p.content_origin,
                       COALESCE(source_language,?1) AS source
                FROM posts p
                WHERE (?2 OR NOT EXISTS (SELECT 1 FROM post_document_aliases a
                      WHERE p.id=a.post_id OR p.id=a.working_copy_id))
                  AND ((?3 IS NULL AND ?4 IS NULL) OR EXISTS (
                      SELECT 1 FROM post_document_aliases a JOIN retired_library_documents d ON d.id=a.document_id
                      JOIN retired_library_document_versions v ON v.document_id=d.id AND v.revision=d.revision
                      WHERE (p.id=a.post_id OR p.id=a.working_copy_id)
                        AND (?3 IS NULL OR v.project_id=?3) AND (?4 IS NULL OR d.source_ref=?4)))
            ), coverage AS (
                SELECT *,
                  ?5 AND trim(COALESCE(CASE WHEN source='en' THEN title ELSE title_en END,''))='' AS no_en,
                  ?6 AND trim(COALESCE(CASE WHEN source='zh-TW' THEN title ELSE title_zh_tw END,''))='' AS no_tw,
                  ?7 AND trim(COALESCE(CASE WHEN source='ja' THEN title ELSE title_ja END,''))='' AS no_ja,
                  ?8 AND trim(COALESCE(CASE WHEN source='ko' THEN title ELSE title_ko END,''))='' AS no_ko
                FROM scope
            ), docs AS (
                SELECT *,status='published' AND (no_en OR no_tw OR no_ja OR no_ko) AS gap FROM coverage
            ), filtered AS (
                SELECT d.*,(SELECT json_group_array(t.name) FROM post_tags pt JOIN tags t ON t.id=pt.tag_id
                  WHERE pt.post_id=d.id) AS tags FROM docs d WHERE
                  ((?9 IS NULL AND status<>'trashed') OR status=?9)
                  AND (NOT ?10 OR gap)
                  AND (?11='' OR instr(lower(title),lower(?11)) OR instr(lower(category),lower(?11))
                    OR EXISTS(SELECT 1 FROM post_tags pt JOIN tags t ON t.id=pt.tag_id
                              WHERE pt.post_id=d.id AND instr(lower(t.name),lower(?11))))
            ) ",$select
        )).bind(&config.default_locale).bind($owner).bind(query.project.as_deref())
            .bind(query.reference.as_deref()).bind(enabled("en")).bind(enabled("zh-TW"))
            .bind(enabled("ja")).bind(enabled("ko")).bind(query.status.as_deref())
            .bind(query.missing.unwrap_or(false)).bind(query.search.as_deref().unwrap_or_default().trim())
    }};
}

#[utoipa::path(get,path="/api/admin/dashboard",tag="admin",security(("bearer"=[])),
    responses((status=200,body=AdminOverview),(status=401),(status=403)))]
pub async fn overview(
    State(state): State<AppState>,
    auth: AdminAuth,
) -> Result<Json<AdminOverview>, AppError> {
    let owner = auth.0.role == "OWNER";
    let config = get_site_config(State(state.clone())).await?.0;
    let query = IndexQuery::default();
    let mut tx = state.pool.begin().await?;
    let stats = stats(&mut tx, owner).await?;
    let recent = documents!(
        AdminDocumentRow,
        owner,
        &config,
        &query,
        "SELECT * FROM filtered ORDER BY COALESCE(updated_at,created_at) DESC,id DESC LIMIT 5"
    )
    .fetch_all(&mut *tx)
    .await?;
    let oldest_draft = documents!(
        AdminDocumentRow,
        owner,
        &config,
        &query,
        "SELECT * FROM filtered WHERE status='draft' ORDER BY COALESCE(updated_at,created_at),id LIMIT 1"
    )
    .fetch_optional(&mut *tx)
    .await?;
    let gaps =
        documents!(TranslationGaps,owner,&config,&query,
        "SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE no_en) AS en,COUNT(*) FILTER(WHERE no_tw) AS zh_tw,
        COUNT(*) FILTER(WHERE no_ja) AS ja,COUNT(*) FILTER(WHERE no_ko) AS ko FROM filtered WHERE gap")
        .fetch_one(&mut *tx)
        .await?;
    let (pending_comments, pending_friends) = sqlx::query_as::<_, (u32, u32)>(
        "SELECT (SELECT COUNT(*) FROM comments WHERE status='pending'),
                (SELECT COUNT(*) FROM friend_links WHERE status='pending')",
    )
    .fetch_one(&mut *tx)
    .await?;
    let latest_comment=sqlx::query_as::<_,PendingComment>(
        "SELECT c.author,p.title AS post_title FROM comments c LEFT JOIN posts p ON c.post_id=p.id
           AND (? OR NOT EXISTS(SELECT 1 FROM post_document_aliases a WHERE p.id=a.post_id OR p.id=a.working_copy_id))
         WHERE c.status='pending' ORDER BY c.created_at DESC,c.id DESC LIMIT 1"
    ).bind(owner).fetch_optional(&mut *tx).await?;
    let latest_friend=sqlx::query_as::<_,PendingFriend>(
        "SELECT name,created_at FROM friend_links WHERE status='pending' ORDER BY created_at DESC,id DESC LIMIT 1"
    ).fetch_optional(&mut *tx).await?;
    let unread_tasks = if owner {
        Some(
            sqlx::query_scalar::<_, u32>(
                "SELECT COUNT(*) FROM task_deliveries WHERE title IS NOT NULL AND read_at IS NULL",
            )
            .fetch_one(&mut *tx)
            .await?,
        )
    } else {
        None
    };
    tx.commit().await?;
    Ok(Json(AdminOverview {
        stats,
        recent,
        oldest_draft,
        gaps,
        pending_comments,
        latest_comment,
        pending_friends,
        latest_friend,
        unread_tasks,
    }))
}

#[utoipa::path(get,path="/api/admin/post-index",tag="admin",security(("bearer"=[])),
    params(IndexQuery),responses((status=200,body=DocumentIndexPage),(status=401),(status=403)))]
pub async fn index(
    State(state): State<AppState>,
    auth: AdminAuth,
    Query(query): Query<IndexQuery>,
) -> Result<Json<DocumentIndexPage>, AppError> {
    const PAGE_SIZE: u32 = 30;
    let owner = auth.0.role == "OWNER";
    let config = get_site_config(State(state.clone())).await?.0;
    let mut tx = state.pool.begin().await?;
    let counts=documents!(DocumentIndexCounts,owner,&config,&query,
        "SELECT COUNT(*) FILTER(WHERE status<>'trashed') AS 'all',
            COUNT(*) FILTER(WHERE status='draft') AS draft,COUNT(*) FILTER(WHERE status='published') AS published,
            COUNT(*) FILTER(WHERE status='scheduled') AS scheduled,COUNT(*) FILTER(WHERE status='trashed') AS trashed,
            (SELECT COUNT(*) FROM filtered) AS matched FROM docs")
        .fetch_one(&mut *tx).await?;
    let page = query.page.unwrap_or(1).clamp(1, counts.matched.div_ceil(PAGE_SIZE).max(1));
    let rows = documents!(
        AdminDocumentRow,
        owner,
        &config,
        &query,
        "SELECT * FROM filtered ORDER BY created_at DESC,id DESC LIMIT ?12 OFFSET ?13"
    )
    .bind(PAGE_SIZE)
    .bind((page - 1) * PAGE_SIZE)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(DocumentIndexPage { counts, page, rows, page_size: PAGE_SIZE }))
}
