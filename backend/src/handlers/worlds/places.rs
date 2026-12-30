//! Independent, ordered references for Earth and the spaces beyond it. These do not change the star-map entry.
use super::{
    AdminWorld, AppError, AppState, JsonBody, OwnerAuth, Path, Response, State, WorldCard, WorldConfig,
    WorldContentRef, WorldScene, availability, conflict, invalid, private, read, resolve, save_revision,
};
use super::{CardRow, Query, WorldContentOptions, WorldFilters};
use sqlx::SqliteConnection;
use std::collections::HashSet;

pub(in crate::handlers) const COLLECTIONS: [WorldScene; 7] = [
    WorldScene::Valley,
    WorldScene::Prairie,
    WorldScene::Coast,
    WorldScene::Alpine,
    WorldScene::Blackhole,
    WorldScene::Comet,
    WorldScene::Saturn,
];

/// Owner selections are stored separately. There is no join from the visitor
/// resolver to these rows, working-copy titles, or private project notes.
pub(super) const fn draft_key(scene: WorldScene) -> Option<&'static str> {
    match scene {
        WorldScene::Valley => Some("world_draft_place_valley"),
        WorldScene::Prairie => Some("world_draft_place_prairie"),
        WorldScene::Coast => Some("world_draft_place_coast"),
        WorldScene::Alpine => Some("world_draft_place_alpine"),
        WorldScene::Blackhole => Some("world_draft_place_blackhole"),
        WorldScene::Comet => Some("world_draft_place_comet"),
        WorldScene::Saturn => Some("world_draft_place_saturn"),
        _ => None,
    }
}

const PRIVATE_CHOICES: &str = "WITH choices(kind,id,title,summary,url) AS (
 SELECT r.kind,r.id,r.title,
   substr(coalesce(nullif(trim(r.summary),''),r.searchable,''),1,420),
   '/admin/resources?item='||r.key
 FROM resource_catalog r
 WHERE r.kind IN ('document','thought','resource') AND r.status!='trashed'
 AND NOT EXISTS(SELECT 1 FROM posts p WHERE r.kind='document' AND p.id=CAST(r.id AS INTEGER) AND p.trashed_at IS NOT NULL)
 UNION ALL
 SELECT 'product',j.value->>'$.id',j.value->>'$.name',
   substr(coalesce(nullif(j.value->>'$.showcase.summary',''),j.value->>'$.objective',''),1,420),
   CASE WHEN j.value->>'$.showcase.published'=1 AND ?1 THEN '/products/'||(j.value->>'$.id') ELSE '/admin/pages?tab=products' END
 FROM page_content p,json_each(p.value,'$.projects') j WHERE p.key='project_register'
) ";

pub(super) async fn resolve_draft(
    conn: &mut SqliteConnection,
    items: &[WorldContentRef],
    products_enabled: bool,
) -> Result<Vec<WorldCard>, AppError> {
    let sql = format!(
        "{PRIVATE_CHOICES} SELECT c.* FROM json_each(?2) s JOIN choices c
      ON c.kind=json_extract(s.value,'$.kind') AND c.id=CAST(json_extract(s.value,'$.id') AS TEXT)
      ORDER BY CAST(s.key AS INTEGER)"
    );
    sqlx::query_as::<_, CardRow>(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(products_enabled)
        .bind(sqlx::types::Json(items))
        .fetch_all(conn)
        .await?
        .into_iter()
        .map(TryInto::try_into)
        .collect()
}

#[utoipa::path(get,path="/api/admin/pages/place-options",tag="pages",params(WorldFilters),security(("bearer"=[])),responses((status=200,body=WorldContentOptions)))]
pub async fn options(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(f): Query<WorldFilters>,
) -> Result<Response, AppError> {
    let term = f.q.as_deref().unwrap_or("").trim();
    if term.chars().count() > 200
        || f.kind.as_deref().is_some_and(|k| !["document", "thought", "product", "resource"].contains(&k))
    {
        return Ok(invalid());
    }
    let enabled = availability(&state.pool).await?[2];
    let filter = " WHERE (?2 IS NULL OR kind=?2) AND (?3='' OR instr(lower(title),lower(?3))>0 OR instr(lower(summary),lower(?3))>0)";
    let Some((names, any)) = crate::handlers::resources::tag_filter(f.tags.as_deref(), f.tag_mode.as_deref())
    else {
        return Ok(invalid());
    };
    let field = super::choice_tag_field(true);
    let mut filter = format!("{filter}{}", crate::handlers::resources::tag_predicate(&field, "?4", "?5"));
    if f.media.is_some() {
        let Some(extra) =
            crate::handlers::resources::media_filter(f.media.as_deref(), true, "choices", &field)
        else {
            return Ok(invalid());
        };
        filter.push_str(&extra);
    }
    let count = format!("{PRIVATE_CHOICES} SELECT count(*) FROM choices {filter}");
    let list =
        format!("{PRIVATE_CHOICES} SELECT * FROM choices {filter} ORDER BY kind,id LIMIT 20 OFFSET ?6");
    let mut tx = state.pool.begin().await?;
    let total = sqlx::query_scalar::<_, u32>(sqlx::AssertSqlSafe(count.as_str()))
        .bind(enabled)
        .bind(&f.kind)
        .bind(term)
        .bind(&names)
        .bind(any)
        .fetch_one(&mut *tx)
        .await?;
    let rows = sqlx::query_as::<_, CardRow>(sqlx::AssertSqlSafe(list.as_str()))
        .bind(enabled)
        .bind(&f.kind)
        .bind(term)
        .bind(&names)
        .bind(any)
        .bind(i64::from(f.page.unwrap_or(1).saturating_sub(1)) * 20)
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(private(WorldContentOptions {
        items: rows.into_iter().map(TryInto::try_into).collect::<Result<_, _>>()?,
        total,
    }))
}

#[utoipa::path(get,path="/api/admin/pages/places/{place}/draft",tag="pages",params(("place"=WorldScene,Path)),security(("bearer"=[])),responses((status=200,body=AdminWorld)))]
pub async fn draft(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(scene): Path<WorldScene>,
) -> Result<Response, AppError> {
    let Some(name) = draft_key(scene) else { return Ok(invalid()) };
    let mut config: WorldConfig = read(&state.pool, name).await?;
    config.scene = Some(scene);
    let enabled = availability(&state.pool).await?[2];
    let mut conn = state.pool.acquire().await?;
    let resolved = resolve_draft(&mut conn, &config.items, enabled).await?;
    Ok(private(AdminWorld { config, resolved }))
}

#[utoipa::path(put,path="/api/admin/pages/places/{place}/draft",tag="pages",params(("place"=WorldScene,Path)),security(("bearer"=[])),request_body=WorldConfig,responses((status=200,body=AdminWorld),(status=409,description="Revision conflict")))]
pub async fn save_draft(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(scene): Path<WorldScene>,
    JsonBody(body): JsonBody<WorldConfig>,
) -> Result<Response, AppError> {
    let Some(name) = draft_key(scene) else { return Ok(invalid()) };
    save(&state, scene, name, body, WriteMode::Personal).await
}

// The resource library's reverse index reads world_* rows without copying their content.
pub(super) const fn key(scene: WorldScene) -> Option<&'static str> {
    match scene {
        WorldScene::Valley => Some("world_place_valley"),
        WorldScene::Prairie => Some("world_place_prairie"),
        WorldScene::Coast => Some("world_place_coast"),
        WorldScene::Alpine => Some("world_place_alpine"),
        WorldScene::Blackhole => Some("world_place_blackhole"),
        WorldScene::Comet => Some("world_place_comet"),
        WorldScene::Saturn => Some("world_place_saturn"),
        _ => None,
    }
}

async fn load(state: &AppState, scene: WorldScene, name: &str) -> Result<AdminWorld, AppError> {
    let mut config: WorldConfig = read(&state.pool, name).await?;
    config.scene = Some(scene);
    let resolved = if config.items.is_empty() {
        Vec::new()
    } else {
        let on = availability(&state.pool).await?;
        let mut conn = state.pool.acquire().await?;
        resolve(&mut conn, &config.items, on).await?
    };
    Ok(AdminWorld { config, resolved })
}

#[utoipa::path(get,path="/api/pages/places/{place}",tag="pages",params(("place"=WorldScene,Path)),responses((status=200,body=Vec<WorldCard>)))]
pub async fn get(State(state): State<AppState>, Path(scene): Path<WorldScene>) -> Result<Response, AppError> {
    let Some(name) = key(scene) else { return Ok(invalid()) };
    let visible: Vec<WorldCard> = load(&state, scene, name).await?.resolved;
    Ok(private(visible))
}

#[utoipa::path(get,path="/api/admin/pages/places/{place}",tag="pages",params(("place"=WorldScene,Path)),security(("bearer"=[])),responses((status=200,body=AdminWorld)))]
pub async fn edit(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(scene): Path<WorldScene>,
) -> Result<Response, AppError> {
    let Some(name) = key(scene) else { return Ok(invalid()) };
    Ok(private(load(&state, scene, name).await?))
}

#[utoipa::path(put,path="/api/admin/pages/places/{place}",tag="pages",params(("place"=WorldScene,Path)),security(("bearer"=[])),request_body=WorldConfig,responses((status=200,body=AdminWorld),(status=409,description="Revision conflict")))]
pub async fn put(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(scene): Path<WorldScene>,
    JsonBody(body): JsonBody<WorldConfig>,
) -> Result<Response, AppError> {
    let Some(name) = key(scene) else { return Ok(invalid()) };
    save(&state, scene, name, body, WriteMode::Published).await
}

#[utoipa::path(post,path="/api/admin/pages/places/{place}/plan",tag="pages",params(("place"=WorldScene,Path)),security(("bearer"=[])),request_body=WorldConfig,responses((status=200,body=AdminWorld),(status=409,description="Revision conflict")))]
pub async fn plan(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(scene): Path<WorldScene>,
    JsonBody(body): JsonBody<WorldConfig>,
) -> Result<Response, AppError> {
    let Some(name) = draft_key(scene) else { return Ok(invalid()) };
    save(&state, scene, name, body, WriteMode::Plan).await
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum WriteMode {
    Published,
    Personal,
    Plan,
}

async fn save(
    state: &AppState,
    scene: WorldScene,
    name: &str,
    body: WorldConfig,
    mode: WriteMode,
) -> Result<Response, AppError> {
    let mut seen = HashSet::new();
    if body.scene != Some(scene)
        || body.items.len() > 100
        || body.items.iter().any(|item| matches!(item, WorldContentRef::Page { .. }) || !seen.insert(item))
    {
        return Ok(invalid());
    }
    let on = availability(&state.pool).await?;
    let draft = mode != WriteMode::Published;
    let mut tx = if mode == WriteMode::Plan {
        state.pool.begin().await?
    } else {
        state.pool.begin_with("BEGIN IMMEDIATE").await?
    };
    let old: WorldConfig =
        sqlx::query_scalar::<_, sqlx::types::Json<WorldConfig>>("SELECT value FROM page_content WHERE key=?")
            .bind(name)
            .fetch_optional(&mut *tx)
            .await?
            .map(|v| v.0)
            .unwrap_or_default();
    if body.revision != old.revision {
        return Ok(conflict());
    }
    let Some(revision) = old.revision.checked_add(1) else { return Ok(conflict()) };
    let resolved = if draft {
        resolve_draft(&mut tx, &body.items, on[2]).await?
    } else {
        resolve(&mut tx, &body.items, on).await?
    };
    if draft && old.revision > 0 && old.items == body.items {
        tx.commit().await?;
        return Ok(private(AdminWorld { config: old, resolved }));
    }
    // An unavailable old entry may be kept or removed, never newly placed.
    if body
        .items
        .iter()
        .any(|item| !old.items.contains(item) && !resolved.iter().any(|c| c.reference == *item))
    {
        return Ok(invalid());
    }
    if mode == WriteMode::Plan {
        tx.commit().await?;
        let config = WorldConfig {
            revision: old.revision,
            scene: Some(scene),
            items: body.items,
            ..WorldConfig::default()
        };
        return Ok(private(AdminWorld { config, resolved }));
    }
    let config = WorldConfig { revision, scene: Some(scene), items: body.items, ..WorldConfig::default() };
    if !save_revision(&mut *tx, name, old.revision, &config).await? {
        return Ok(conflict());
    }
    tx.commit().await?;
    Ok(private(AdminWorld { config, resolved }))
}
