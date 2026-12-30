//! Curated personal spaces. References never grant visibility to their sources.
pub mod links;
pub mod places;
pub mod source;
pub mod study;
use std::collections::HashSet;

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::Response,
};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteConnection, SqlitePool};

use super::{
    profile_pages::{private, read, save_revision},
    site_config,
};
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody, Problem},
    state::AppState,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum WorldId {
    Earth,
    Comet,
    Blackhole,
    Saturn,
}

impl WorldId {
    const ALL: [Self; 4] = [Self::Earth, Self::Comet, Self::Blackhole, Self::Saturn];
    const fn key(self) -> &'static str {
        match self {
            Self::Earth => "world_earth",
            Self::Comet => "world_comet",
            Self::Blackhole => "world_blackhole",
            Self::Saturn => "world_saturn",
        }
    }
    const fn default_scene(self) -> WorldScene {
        match self {
            Self::Earth => WorldScene::Home,
            Self::Comet => WorldScene::Comet,
            Self::Blackhole => WorldScene::Blackhole,
            Self::Saturn => WorldScene::Saturn,
        }
    }
    fn initial(self) -> WorldConfig {
        let (title, summary) = match self {
            Self::Earth => ("生活", "走过山川与四季，回到自己的家园。"),
            Self::Comet => ("创造", "把想法付诸实践，留下创造的轨迹。"),
            Self::Blackhole => ("资料", "文档与随想，在这里慢慢汇集。"),
            Self::Saturn => ("收藏", "珍藏值得再次翻开的书、文章与灵感。"),
        };
        WorldConfig {
            title: title.into(),
            summary: summary.into(),
            scene: Some(self.default_scene()),
            ..WorldConfig::default()
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum WorldScene {
    Home,
    Comet,
    Blackhole,
    Saturn,
    Orbit,
    Valley,
    Prairie,
    Alpine,
    Coast,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum WorldPageId {
    About,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum WorldContentRef {
    Page { id: WorldPageId },
    Document { id: u32 },
    Thought { id: u32 },
    Product { id: String },
    Resource { id: String },
}

#[derive(Default, Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct WorldConfig {
    #[serde(default)]
    pub scene: Option<WorldScene>,
    pub revision: u32,
    pub title: String,
    pub summary: String,
    pub items: Vec<WorldContentRef>,
}

#[derive(Clone, Serialize, specta::Type, utoipa::ToSchema)]
pub struct WorldCard {
    pub reference: WorldContentRef,
    pub title: String,
    pub summary: String,
    pub url: String,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct PublicWorld {
    pub scene: WorldScene,
    pub resource: Option<WorldCard>,
    pub id: WorldId,
    pub title: String,
    pub summary: String,
    pub total: u32,
    pub page: u32,
    pub items: Vec<WorldCard>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct AdminWorld {
    pub config: WorldConfig,
    pub resolved: Vec<WorldCard>,
}

#[derive(Default, Deserialize, utoipa::IntoParams)]
pub struct WorldFilters {
    pub media: Option<String>,
    /// JSON array of tag names.
    pub tags: Option<String>,
    pub tag_mode: Option<String>,
    pub page: Option<u32>,
    pub kind: Option<String>,
    pub q: Option<String>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct WorldContentOptions {
    pub items: Vec<WorldCard>,
    pub total: u32,
}

#[derive(FromRow)]
struct CardRow {
    kind: String,
    id: String,
    title: String,
    summary: String,
    url: String,
}
impl TryFrom<CardRow> for WorldCard {
    type Error = AppError;
    fn try_from(row: CardRow) -> Result<Self, Self::Error> {
        let reference = match row.kind.as_str() {
            "page" if row.id == "about" => WorldContentRef::Page { id: WorldPageId::About },
            "document" => WorldContentRef::Document { id: row.id.parse().map_err(anyhow::Error::from)? },
            "thought" => WorldContentRef::Thought { id: row.id.parse().map_err(anyhow::Error::from)? },
            "product" => WorldContentRef::Product { id: row.id },
            "resource" => WorldContentRef::Resource { id: row.id },
            _ => return Err(anyhow::anyhow!("Invalid world content kind").into()),
        };
        Ok(Self { reference, title: row.title, summary: row.summary, url: row.url })
    }
}

// One projection for both the project formation and the owner's public content picker.
const PRODUCTS: &str = "WITH public_products AS (
 SELECT CAST(j.key AS INTEGER) ordinal, json_extract(j.value,'$.id') id, json_extract(j.value,'$.name') title,
 coalesce(json_extract(j.value,'$.showcase.summary'),'') summary, '/products/'||json_extract(j.value,'$.id') url
 FROM page_content p,json_each(p.value,'$.projects') j
 WHERE p.key='project_register' AND json_extract(j.value,'$.showcase.published')=1
) ";

const CHOICES: &str = ", choices AS (
 SELECT 'document' kind,CAST(id AS TEXT) id,title,coalesce(excerpt,'') summary,'/blog/'||coalesce(nullif(slug,''),CAST(id AS TEXT)) url
 FROM posts WHERE status='published' AND trashed_at IS NULL AND ?1
 UNION ALL
 SELECT 'thought',CAST(id AS TEXT),coalesce(nullif(substr(trim(content),1,100),''),CASE WHEN json_valid(ref_json) THEN json_extract(ref_json,'$.title') END,'#'||id),substr(trim(content),1,300),'/thinking/'||id
 FROM thoughts WHERE status='published' AND ?2
 UNION ALL
 SELECT 'product',id,title,summary,url FROM public_products WHERE ?3
 UNION ALL
 SELECT 'resource',json_extract(j.value,'$.id'),json_extract(j.value,'$.title'),
 coalesce(json_extract(j.value,'$.note'),''),coalesce(json_extract(j.value,'$.url'),'')
 FROM page_content p,json_each(p.value,'$.items') j
 WHERE p.key='reading_library' AND json_extract(j.value,'$.published')=1 AND ?4
 UNION ALL
 SELECT 'page','about','个人介绍','','/about' WHERE ?5
) ";

async fn availability(pool: &SqlitePool) -> Result<[bool; 5], AppError> {
    let config = site_config::load_or_seed(pool).await?;
    Ok(["notes", "moments", "works", "setup", "about"]
        .map(|key| !config.disabled_pages.iter().any(|p| p == key)))
}

async fn config(pool: &SqlitePool, id: WorldId) -> Result<WorldConfig, AppError> {
    let saved: WorldConfig = read(pool, id.key()).await?;
    if saved.revision == 0 {
        return Ok(id.initial());
    }
    Ok(WorldConfig { scene: Some(saved.scene.unwrap_or_else(|| id.default_scene())), ..saved })
}

async fn resolve(
    conn: &mut SqliteConnection,
    items: &[WorldContentRef],
    on: [bool; 5],
) -> Result<Vec<WorldCard>, AppError> {
    let sql = format!(
        "{PRODUCTS}{CHOICES} SELECT c.* FROM json_each(?6) s JOIN choices c ON c.kind=json_extract(s.value,'$.kind') AND c.id=CAST(json_extract(s.value,'$.id') AS TEXT) ORDER BY CAST(s.key AS INTEGER)"
    );
    let rows = sqlx::query_as::<_, CardRow>(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(on[0])
        .bind(on[1])
        .bind(on[2])
        .bind(on[3])
        .bind(on[4])
        .bind(sqlx::types::Json(items))
        .fetch_all(conn)
        .await?;
    rows.into_iter().map(TryInto::try_into).collect()
}

async fn public_world(
    pool: &SqlitePool,
    id: WorldId,
    page: u32,
    index: bool,
    on: [bool; 5],
) -> Result<PublicWorld, AppError> {
    let saved = config(pool, id).await?;
    let mut world = PublicWorld {
        id,
        title: saved.title,
        summary: saved.summary,
        total: 0,
        scene: saved.scene.unwrap_or_else(|| id.default_scene()),
        resource: None,
        page,
        items: vec![],
    };
    if let (WorldId::Comet, [WorldContentRef::Product { id: preferred }]) = (id, saved.items.as_slice()) {
        if on[2] {
            let offset = i64::from(page.saturating_sub(1)) * 20;
            let sql = format!(
                "{PRODUCTS}, ranked AS (
                 SELECT id,title,summary,url, row_number() OVER(ORDER BY id<>?1,ordinal) slot, count(*) OVER() total
                 FROM public_products)
                 SELECT 'product' kind,id,title,summary,url,slot,total FROM ranked
                 WHERE slot=1 OR (slot>?2 AND slot<=?3) ORDER BY slot"
            );
            #[derive(FromRow)]
            struct Flight {
                #[sqlx(flatten)]
                card: CardRow,
                slot: i64,
                total: u32,
            }
            let rows = sqlx::query_as::<_, Flight>(sqlx::AssertSqlSafe(sql.as_str()))
                .bind(preferred)
                .bind(offset)
                .bind(if index { 0 } else { offset + 20 })
                .fetch_all(pool)
                .await?;
            for row in rows {
                let card = WorldCard::try_from(row.card)?;
                if row.slot == 1 {
                    world.total = row.total;
                    world.resource = Some(card.clone());
                }
                if !index && row.slot > offset {
                    world.items.push(card);
                }
            }
        }
    } else if let Some(first) = saved.items.first() {
        // Other bindings and legacy multi-selection rows still open their original first resource.
        let mut conn = pool.acquire().await?;
        world.resource = resolve(&mut conn, std::slice::from_ref(first), on).await?.pop();
        world.total = u32::from(world.resource.is_some());
        if !index && page == 1 {
            world.items.extend(world.resource.iter().cloned());
        }
    }
    Ok(world)
}

#[utoipa::path(get,path="/api/pages/worlds",tag="pages",responses((status=200,body=Vec<PublicWorld>)))]
pub async fn index(State(state): State<AppState>) -> Result<Response, AppError> {
    let mut worlds = Vec::new();
    let on = availability(&state.pool).await?;
    for id in WorldId::ALL {
        worlds.push(public_world(&state.pool, id, 1, true, on).await?);
    }
    Ok(private(worlds))
}

#[utoipa::path(get,path="/api/pages/worlds/{id}",tag="pages",params(("id"=WorldId,Path),WorldFilters),responses((status=200,body=PublicWorld)))]
pub async fn get(
    State(state): State<AppState>,
    Path(id): Path<WorldId>,
    Query(f): Query<WorldFilters>,
) -> Result<Response, AppError> {
    Ok(private(
        public_world(&state.pool, id, f.page.unwrap_or(1).max(1), false, availability(&state.pool).await?)
            .await?,
    ))
}

#[utoipa::path(get,path="/api/admin/pages/worlds/{id}",tag="pages",params(("id"=WorldId,Path)),security(("bearer"=[])),responses((status=200,body=AdminWorld)))]
pub async fn edit(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<WorldId>,
) -> Result<Response, AppError> {
    let config = config(&state.pool, id).await?;
    let on = availability(&state.pool).await?;
    let mut conn = state.pool.acquire().await?;
    let resolved = resolve(&mut conn, &config.items, on).await?;
    Ok(private(AdminWorld { config, resolved }))
}

fn invalid() -> Response {
    Problem::new("world_invalid", "Check the space title and selected public content.")
        .respond(StatusCode::BAD_REQUEST)
}
fn conflict() -> Response {
    Problem::new("world_conflict", "This space changed. Reload before saving.").respond(StatusCode::CONFLICT)
}

#[utoipa::path(put,path="/api/admin/pages/worlds/{id}",tag="pages",params(("id"=WorldId,Path)),request_body=WorldConfig,security(("bearer"=[])),responses((status=200,body=WorldConfig),(status=409,description="Revision conflict")))]
pub async fn put(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<WorldId>,
    JsonBody(mut body): JsonBody<WorldConfig>,
) -> Result<Response, AppError> {
    body.title = body.title.trim().into();
    body.summary = body.summary.trim().into();
    let mut seen = HashSet::new();
    if body.title.is_empty()
        || body.title.chars().count() > 80
        || body.summary.chars().count() > 500
        || body.items.len() > 100
        || body.items.iter().any(|item| !seen.insert(item.clone()))
    {
        return Ok(invalid());
    }
    let on = availability(&state.pool).await?;
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let raw: Option<String> = sqlx::query_scalar("SELECT value FROM page_content WHERE key=?")
        .bind(id.key())
        .fetch_optional(&mut *tx)
        .await?;
    let old: WorldConfig = raw
        .as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map_err(anyhow::Error::from)?
        .unwrap_or_default();
    if old.revision != body.revision {
        return Ok(conflict());
    }
    // Keep historic selections intact on metadata-only saves. New or replaced bindings are singular.
    if body.items.len() > 1 && body.items != old.items {
        return Ok(invalid());
    }
    body.scene = Some(body.scene.or(old.scene).unwrap_or_else(|| id.default_scene()));
    let available: HashSet<_> =
        resolve(&mut tx, &body.items, on).await?.into_iter().map(|c| c.reference).collect();
    if body.items != old.items && body.items.iter().any(|item| !available.contains(item)) {
        return Ok(invalid());
    }
    let rev = body.revision;
    let Some(next) = rev.checked_add(1) else {
        return Ok(conflict());
    };
    body.revision = next;
    if !save_revision(&mut *tx, id.key(), rev, &body).await? {
        return Ok(conflict());
    }
    tx.commit().await?;
    tokio::spawn(crate::revalidate::fire());
    Ok(private(body))
}

// Public choices must match the published version even when a working copy exists.
// Project classifications stay owner-only and never enter a WorldCard.
const fn choice_tags(personal: bool) -> &'static str {
    if personal {
        "SELECT key,tags FROM resource_catalog"
    } else {
        "SELECT key,tags FROM resource_sources WHERE kind IN ('document','thought')
         UNION ALL SELECT rt.key,json_group_array(t.name) FROM resource_tags rt JOIN tags t ON t.id=rt.tag_id GROUP BY rt.key"
    }
}

fn choice_tag_field(personal: bool) -> String {
    let source = choice_tags(personal);
    format!(
        "(SELECT tags FROM ({source}
        UNION ALL SELECT 'product:'||(p.value->>'$.id'),(SELECT json_group_array(t.name) FROM tags t
          JOIN json_each(p.value,'$.tag_ids') jt ON jt.value=t.id)
        FROM page_content b,json_each(b.value,'$.projects') p WHERE b.key='project_register'
        ) available WHERE available.key=choices.kind||':'||choices.id)"
    )
}

#[utoipa::path(get,path="/api/admin/pages/world-content-options",tag="pages",params(WorldFilters),security(("bearer"=[])),responses((status=200,body=WorldContentOptions)))]
pub async fn options(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(f): Query<WorldFilters>,
) -> Result<Response, AppError> {
    let term = f.q.as_deref().unwrap_or("").trim();
    if term.chars().count() > 200
        || f.kind
            .as_deref()
            .is_some_and(|k| !["page", "document", "thought", "product", "resource"].contains(&k))
    {
        return Ok(invalid());
    }
    let on = availability(&state.pool).await?;
    let filter = " WHERE (?6 IS NULL OR kind=?6) AND (?7='' OR instr(lower(title),lower(?7))>0 OR instr(lower(summary),lower(?7))>0)";
    let Some((names, any)) = crate::handlers::resources::tag_filter(f.tags.as_deref(), f.tag_mode.as_deref())
    else {
        return Ok(invalid());
    };
    let field = choice_tag_field(false);
    let mut filter = format!("{filter}{}", crate::handlers::resources::tag_predicate(&field, "?8", "?9"));
    if f.media.is_some() {
        let Some(extra) =
            crate::handlers::resources::media_filter(f.media.as_deref(), false, "choices", &field)
        else {
            return Ok(invalid());
        };
        filter.push_str(&extra);
    }
    let count_sql = format!("{PRODUCTS}{CHOICES} SELECT count(*) FROM choices {filter}");
    let list_sql =
        format!("{PRODUCTS}{CHOICES} SELECT * FROM choices {filter} ORDER BY kind,id LIMIT 20 OFFSET ?10");
    let mut tx = state.pool.begin().await?;
    let total = sqlx::query_scalar::<_, u32>(sqlx::AssertSqlSafe(count_sql.as_str()))
        .bind(on[0])
        .bind(on[1])
        .bind(on[2])
        .bind(on[3])
        .bind(on[4])
        .bind(&f.kind)
        .bind(term)
        .bind(&names)
        .bind(any)
        .fetch_one(&mut *tx)
        .await?;
    let rows = sqlx::query_as::<_, CardRow>(sqlx::AssertSqlSafe(list_sql.as_str()))
        .bind(on[0])
        .bind(on[1])
        .bind(on[2])
        .bind(on[3])
        .bind(on[4])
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
