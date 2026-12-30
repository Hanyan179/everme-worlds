//! Searchable, bounded choices shared by product documents and selected perspectives.
use super::profile_pages::{Selection, SelectionKind, private};
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody},
    state::AppState,
};
use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

#[derive(Default, Deserialize, utoipa::IntoParams)]
pub struct Filters {
    pub kind: Option<SelectionKind>,
    pub category: Option<u32>,
    pub q: Option<String>,
    pub page: Option<u32>,
    pub scope: Option<String>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct ContentOption {
    pub kind: SelectionKind,
    pub id: u32,
    pub title: String,
    pub category: Option<String>,
    pub status: String,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct ContentOptions {
    pub items: Vec<ContentOption>,
    pub total: u32,
}
#[derive(Deserialize, utoipa::ToSchema)]
pub struct ResolveOptions {
    pub items: Vec<Selection>,
    pub scope: Option<String>,
}

const SCOPE_SQL: &str = "
WITH choices AS (
 SELECT 'document' kind,p.id,p.title,p.status,c.id category_id,p.category,p.created_at,
        p.title searchable
 FROM posts p LEFT JOIN categories c ON c.name=p.category
 WHERE p.status='published' OR (?1 AND p.status IN ('draft','scheduled'))
 UNION ALL
 SELECT 'thought',t.id,coalesce(nullif(substr(trim(t.content),1,100),''),
    CASE WHEN json_valid(t.ref_json) THEN json_extract(t.ref_json,'$.title') END,
    nullif(t.ref_url,''),'#'||t.id),'published',c.id,c.name,t.created_at,t.content
 FROM thoughts t LEFT JOIN categories c ON c.id=t.category_id WHERE NOT ?1 AND t.status='published'
)
";
const FILTER: &str = " WHERE (?2 IS NULL OR kind=?2)
 AND (?3 IS NULL OR (?3=0 AND category_id IS NULL) OR category_id IN
      (SELECT category_id FROM category_branch WHERE ancestor_id=?3))
 AND (?4='' OR instr(lower(searchable),lower(?4))>0 OR instr(lower(title),lower(?4))>0)";
#[derive(FromRow)]
struct Row {
    kind: String,
    id: u32,
    title: String,
    category: Option<String>,
    status: String,
}
impl From<Row> for ContentOption {
    fn from(row: Row) -> Self {
        Self {
            kind: if row.kind == "document" { SelectionKind::Document } else { SelectionKind::Thought },
            id: row.id,
            title: row.title,
            category: row.category,
            status: row.status,
        }
    }
}
fn product_scope(scope: Option<&str>) -> Option<bool> {
    match scope {
        None | Some("perspectives") => Some(false),
        Some("product") => Some(true),
        _ => None,
    }
}
#[utoipa::path(get,path="/api/admin/pages/content-options",tag="pages",params(Filters),security(("bearer"=[])),responses((status=200,body=ContentOptions)))]
pub async fn search(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(f): Query<Filters>,
) -> Result<Response, AppError> {
    let Some(product) = product_scope(f.scope.as_deref()) else {
        return Ok(StatusCode::BAD_REQUEST.into_response());
    };
    let kind = f.kind.map(|k| match k {
        SelectionKind::Document => "document",
        SelectionKind::Thought => "thought",
    });
    let term = f.q.as_deref().unwrap_or("").trim();
    if term.chars().count() > 200 {
        return Ok(StatusCode::BAD_REQUEST.into_response());
    }
    let mut tx = state.pool.begin().await?;
    let count_sql = format!("{SCOPE_SQL} SELECT count(*) FROM choices {FILTER}");
    let total = sqlx::query_scalar::<_, u32>(sqlx::AssertSqlSafe(count_sql.as_str()))
        .bind(product)
        .bind(kind)
        .bind(f.category)
        .bind(term)
        .fetch_one(&mut *tx)
        .await?;
    let list_sql = format!(
        "{SCOPE_SQL} SELECT kind,id,title,category,status FROM choices {FILTER} ORDER BY created_at DESC,id DESC,kind LIMIT 20 OFFSET ?5"
    );
    let rows = sqlx::query_as::<_, Row>(sqlx::AssertSqlSafe(list_sql.as_str()))
        .bind(product)
        .bind(kind)
        .bind(f.category)
        .bind(term)
        .bind(i64::from(f.page.unwrap_or(1).saturating_sub(1)) * 20)
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(private(ContentOptions { items: rows.into_iter().map(Into::into).collect(), total }))
}
async fn selected(
    pool: &SqlitePool,
    product: bool,
    items: &[Selection],
) -> Result<Vec<ContentOption>, AppError> {
    let sql=format!("{SCOPE_SQL} SELECT a.kind,a.id,a.title,a.category,a.status FROM json_each(?2) j
      JOIN choices a ON a.id=json_extract(j.value,'$.id') AND a.kind=json_extract(j.value,'$.kind') ORDER BY j.key");
    let refs = serde_json::to_string(items).map_err(anyhow::Error::from)?;
    let rows = sqlx::query_as::<_, Row>(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(product)
        .bind(refs)
        .fetch_all(pool)
        .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}
#[utoipa::path(post,path="/api/admin/pages/content-options/resolve",tag="pages",security(("bearer"=[])),request_body=ResolveOptions,responses((status=200,body=Vec<ContentOption>)))]
pub async fn resolve(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(body): JsonBody<ResolveOptions>,
) -> Result<Response, AppError> {
    let Some(product) = product_scope(body.scope.as_deref()) else {
        return Ok(StatusCode::BAD_REQUEST.into_response());
    };
    if body.items.len() > 500 {
        return Ok(StatusCode::BAD_REQUEST.into_response());
    }
    Ok(private(selected(&state.pool, product, &body.items).await?))
}
