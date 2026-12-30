//! Statistics use the exact owner view that feeds the resource list, including
//! pending revisions. A category's roll-up includes its descendants once.
use super::private;
use crate::{auth::OwnerAuth, error::AppError, state::AppState};
use axum::{extract::State, response::Response};
use serde::Serialize;
use sqlx::FromRow;

#[derive(Serialize, specta::Type, utoipa::ToSchema, FromRow)]
pub struct ResourceCounts {
    kind: String,
    total: u32,
    /// No matching primary category. Includes legacy blank strings without editing them.
    uncategorized: u32,
    /// Subset that is eligible for private organization by the owner client.
    uncategorized_drafts: u32,
    untagged: u32,
    trashed: u32,
    drafts: u32,
    published: u32,
    modified: u32,
    scheduled: u32,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema, FromRow)]
pub struct CategoryCount {
    id: u32,
    direct: u32,
    total: u32,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema, FromRow)]
pub struct TagCount {
    id: u32,
    projects: u32,
    total: u32,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct ResourceInventory {
    kinds: Vec<ResourceCounts>,
    categories: Vec<CategoryCount>,
    tags: Vec<TagCount>,
    scene_filters: Vec<super::studio::SceneFilterUse>,
}

#[utoipa::path(get,path="/api/admin/resources/inventory",tag="admin",security(("bearer"=[])),responses((status=200,body=ResourceInventory)))]
pub async fn inventory(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    let mut tx = state.pool.begin().await?;
    let kinds = sqlx::query_as(
        "SELECT kind,
        sum(status!='trashed') total,
        sum(status!='trashed' AND c.id IS NULL) uncategorized,
        sum(status='draft' AND c.id IS NULL) uncategorized_drafts,
        sum(status!='trashed' AND json_array_length(tags)=0) untagged,
        sum(status='trashed') trashed,sum(status='draft') drafts,
        sum(status='published') published,sum(status='published' AND modified) modified,
        sum(status='scheduled') scheduled
        FROM owner_resource_catalog r LEFT JOIN categories c ON c.name=r.category GROUP BY r.kind ORDER BY r.kind",
    )
    .fetch_all(&mut *tx)
    .await?;
    let categories = sqlx::query_as(
        "WITH counts AS (
        SELECT category,count(*) n FROM owner_resource_catalog
        WHERE status!='trashed' AND category IS NOT NULL GROUP BY category)
        SELECT b.ancestor_id id,
            sum(CASE WHEN b.ancestor_id=c.id THEN coalesce(x.n,0) ELSE 0 END) direct,
            sum(coalesce(x.n,0)) total
        FROM category_branch b JOIN categories c ON c.id=b.category_id
        LEFT JOIN counts x ON x.category=c.name GROUP BY b.ancestor_id ORDER BY b.ancestor_id",
    )
    .fetch_all(&mut *tx)
    .await?;
    let tags = sqlx::query_as(
        "WITH counts AS (
        SELECT j.value name,count(DISTINCT r.key) total FROM owner_resource_catalog r,
            json_each(r.tags) j WHERE r.status!='trashed' GROUP BY j.value),
        projects AS (SELECT jt.value id, count(DISTINCT p.key) total FROM page_content pc,
            json_each(pc.value,'$.projects') p, json_each(p.value,'$.tag_ids') jt
            WHERE pc.key='project_register' GROUP BY jt.value)
        SELECT t.id,coalesce(counts.total,0) total,coalesce(projects.total,0) projects FROM tags t
        LEFT JOIN counts ON counts.name=t.name LEFT JOIN projects ON projects.id=t.id ORDER BY t.id",
    )
    .fetch_all(&mut *tx)
    .await?;
    let scene_filters = super::studio::filters(&mut tx).await?;
    tx.commit().await?;
    Ok(private(ResourceInventory { kinds, categories, tags, scene_filters }))
}
