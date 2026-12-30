//! Editorial connections between placed works. A connection cannot grant access to either endpoint.
use super::{
    AppError, AppState, JsonBody, OwnerAuth, Path, Response, State, WorldConfig, WorldContentRef, WorldScene,
    availability, conflict, invalid, places, private, resolve, save_revision,
};
use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;
use std::collections::{HashMap, HashSet};

const PUBLIC: &str = "world_links_public";
const PERSONAL: &str = "world_links_private";
const MAX_LINKS: usize = 700;

#[derive(Clone, PartialEq, Eq, Hash, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WorldStop {
    pub scene: WorldScene,
    pub reference: WorldContentRef,
}

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WorldLink {
    pub from: WorldStop,
    pub to: WorldStop,
    pub caption: String,
}

#[derive(Default, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WorldLinks {
    pub revision: u32,
    pub links: Vec<WorldLink>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct AdminWorldLinks {
    pub config: WorldLinks,
    pub resolved: Vec<WorldLink>,
}

fn valid(data: &WorldLinks) -> bool {
    let mut seen = HashSet::new();
    data.links.len() <= MAX_LINKS
        && data.links.iter().all(|link| {
            link.from != link.to
                && places::key(link.from.scene).is_some()
                && places::key(link.to.scene).is_some()
                && !link.caption.trim().is_empty()
                && link.caption.chars().count() <= 120
                && !link.caption.chars().any(char::is_control)
                && !seen.contains(&(&link.to, &link.from))
                && seen.insert((&link.from, &link.to))
        })
}

async fn stored(conn: &mut SqliteConnection, name: &str) -> Result<WorldLinks, AppError> {
    Ok(sqlx::query_scalar::<_, sqlx::types::Json<WorldLinks>>("SELECT value FROM page_content WHERE key=?")
        .bind(name)
        .fetch_optional(conn)
        .await?
        .map(|v| v.0)
        .unwrap_or_default())
}

struct Inventory {
    placed: HashMap<WorldScene, Vec<WorldContentRef>>,
    titles: HashMap<WorldContentRef, String>,
}
impl Inventory {
    fn includes(&self, stop: &WorldStop) -> bool {
        self.titles.contains_key(&stop.reference)
            && self.placed.get(&stop.scene).is_some_and(|v| v.contains(&stop.reference))
    }
    fn active(&self, link: &WorldLink) -> bool {
        self.includes(&link.from) && self.includes(&link.to)
    }
}
/// The atlas and connections share the placement and source checks. Public requests never join
/// against working copies. Resolve each source once even when the same work appears in two views.
async fn inventory(
    conn: &mut SqliteConnection,
    personal: bool,
    scenes: &[WorldScene],
    enabled: [bool; 5],
) -> Result<Inventory, AppError> {
    let mut placed = HashMap::new();
    for &scene in scenes {
        if placed.contains_key(&scene) {
            continue;
        }
        let key = if personal { places::draft_key(scene) } else { places::key(scene) };
        let Some(key) = key else { continue };
        let config = sqlx::query_scalar::<_, sqlx::types::Json<WorldConfig>>(
            "SELECT value FROM page_content WHERE key=?",
        )
        .bind(key)
        .fetch_optional(&mut *conn)
        .await?;
        placed.insert(scene, config.map(|c| c.0.items).unwrap_or_default());
    }
    let unique: HashSet<_> = placed.values().flatten().cloned().collect();
    let items: Vec<_> = unique.into_iter().collect();
    let cards = if items.is_empty() {
        Vec::new()
    } else if personal {
        places::resolve_draft(conn, &items, enabled[2]).await?
    } else {
        resolve(conn, &items, enabled).await?
    };
    let titles = cards.into_iter().map(|c| (c.reference, c.title)).collect();
    Ok(Inventory { placed, titles })
}

async fn visible(
    conn: &mut SqliteConnection,
    name: &str,
    links: &[WorldLink],
    enabled: [bool; 5],
) -> Result<Vec<WorldLink>, AppError> {
    if links.is_empty() {
        return Ok(Vec::new());
    }
    let scenes: Vec<_> = links.iter().flat_map(|l| [l.from.scene, l.to.scene]).collect();
    let catalog = inventory(conn, name == PERSONAL, &scenes, enabled).await?;
    Ok(links.iter().filter(|link| catalog.active(link)).cloned().collect())
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct AtlasEntry {
    pub reference: WorldContentRef,
    pub title: String,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct SceneSources {
    pub scene: WorldScene,
    pub items: Vec<AtlasEntry>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct WorldLinkEditor {
    pub config: WorldLinks,
    pub choices: Vec<SceneSources>,
}

/// One owner-only snapshot of both ends of every path. The editor has no need for bodies, summaries or URLs.
#[utoipa::path(get,path="/api/admin/pages/world-links/editor/{edition}",tag="pages",params(("edition"=String,Path,description="public or private")),security(("bearer"=[])),responses((status=200,body=WorldLinkEditor),(status=400,description="Unknown edition")))]
pub async fn editor(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(edition): Path<String>,
) -> Result<Response, AppError> {
    let name = match edition.as_str() {
        "public" => PUBLIC,
        "private" => PERSONAL,
        _ => return Ok(invalid()),
    };
    let enabled = availability(&state.pool).await?;
    let mut tx = state.pool.begin().await?;
    let config = stored(&mut tx, name).await?;
    let catalog = inventory(&mut tx, name == PERSONAL, &places::COLLECTIONS, enabled).await?;
    tx.commit().await?;
    let choices = places::COLLECTIONS
        .into_iter()
        .map(|scene| {
            let items = catalog
                .placed
                .get(&scene)
                .into_iter()
                .flatten()
                .filter_map(|key| {
                    catalog
                        .titles
                        .get(key)
                        .map(|title| AtlasEntry { reference: key.clone(), title: title.clone() })
                })
                .collect();
            SceneSources { scene, items }
        })
        .collect();
    Ok(private(WorldLinkEditor { config, choices }))
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct AtlasPlace {
    pub scene: WorldScene,
    pub count: u32,
    pub first: Option<AtlasEntry>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct PersonalAtlas {
    pub places: Vec<AtlasPlace>,
    pub distinct: u32,
    pub links: u32,
    pub documents: u32,
    pub thoughts: u32,
    pub projects: u32,
    pub resources: u32,
}

#[utoipa::path(get,path="/api/admin/pages/world-atlas",tag="pages",security(("bearer"=[])),responses((status=200,body=PersonalAtlas)))]
pub async fn atlas(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    let enabled = availability(&state.pool).await?;
    let mut tx = state.pool.begin().await?;
    let catalog = inventory(&mut tx, true, &places::COLLECTIONS, enabled).await?;
    let paths = stored(&mut tx, PERSONAL).await?;
    tx.commit().await?;
    let mut summary = PersonalAtlas {
        places: Vec::new(),
        distinct: 0,
        links: 0,
        documents: 0,
        thoughts: 0,
        projects: 0,
        resources: 0,
    };
    for key in catalog.titles.keys() {
        match key {
            WorldContentRef::Document { .. } => summary.documents += 1,
            WorldContentRef::Thought { .. } => summary.thoughts += 1,
            WorldContentRef::Product { .. } => summary.projects += 1,
            WorldContentRef::Resource { .. } => summary.resources += 1,
            WorldContentRef::Page { .. } => continue,
        }
        summary.distinct += 1;
    }
    for link in paths.links {
        if catalog.active(&link) {
            summary.links += 1;
        }
    }
    for scene in places::COLLECTIONS {
        let mut place = AtlasPlace { scene, count: 0, first: None };
        for key in catalog.placed.get(&scene).into_iter().flatten() {
            if let Some(title) = catalog.titles.get(key) {
                place.count += 1;
                if place.first.is_none() {
                    let title = title.chars().take(96).collect();
                    place.first = Some(AtlasEntry { reference: key.clone(), title });
                }
            }
        }
        summary.places.push(place);
    }
    Ok(private(summary))
}

async fn read_links(state: &AppState, name: &str) -> Result<AdminWorldLinks, AppError> {
    let on = availability(&state.pool).await?;
    let mut tx = state.pool.begin().await?;
    let config = stored(&mut tx, name).await?;
    let resolved = visible(&mut tx, name, &config.links, on).await?;
    tx.commit().await?;
    Ok(AdminWorldLinks { config, resolved })
}

// A reader only needs paths touching the current place. Keep the original unfiltered contracts
// for editors and external clients, and never send the stored configuration to a reader.
async fn at_scene(state: &AppState, name: &str, scene: WorldScene) -> Result<Response, AppError> {
    if places::key(scene).is_none() {
        return Ok(invalid());
    }
    let on = availability(&state.pool).await?;
    let mut tx = state.pool.begin().await?;
    let mut config = stored(&mut tx, name).await?;
    config.links.retain(|link| link.from.scene == scene || link.to.scene == scene);
    let active = visible(&mut tx, name, &config.links, on).await?;
    tx.commit().await?;
    Ok(private(active))
}

#[utoipa::path(get,path="/api/pages/places/{place}/links",tag="pages",params(("place"=WorldScene,Path)),responses((status=200,body=Vec<WorldLink>)))]
pub async fn at_public(
    State(state): State<AppState>,
    Path(scene): Path<WorldScene>,
) -> Result<Response, AppError> {
    at_scene(&state, PUBLIC, scene).await
}

#[utoipa::path(get,path="/api/admin/pages/places/{place}/draft/links",tag="pages",params(("place"=WorldScene,Path)),security(("bearer"=[])),responses((status=200,body=Vec<WorldLink>)))]
pub async fn at_private(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(scene): Path<WorldScene>,
) -> Result<Response, AppError> {
    at_scene(&state, PERSONAL, scene).await
}

async fn save(state: &AppState, name: &str, mut body: WorldLinks) -> Result<Response, AppError> {
    if !valid(&body) {
        return Ok(invalid());
    }
    let on = availability(&state.pool).await?;
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let old = stored(&mut tx, name).await?;
    if old.revision != body.revision {
        return Ok(conflict());
    }
    let resolved = visible(&mut tx, name, &body.links, on).await?;
    if old.links != body.links {
        // Preserve unavailable connections for repair but refuse to create or edit one.
        if body.links.iter().any(|link| !resolved.contains(link) && !old.links.contains(link)) {
            return Ok(invalid());
        }
        let Some(next) = old.revision.checked_add(1) else { return Ok(conflict()) };
        body.revision = next;
        if !save_revision(&mut *tx, name, old.revision, &body).await? {
            return Ok(conflict());
        }
    }
    tx.commit().await?;
    Ok(private(AdminWorldLinks { config: body, resolved }))
}

#[utoipa::path(get,path="/api/pages/world-links",tag="pages",responses((status=200,body=Vec<WorldLink>)))]
pub async fn get(State(state): State<AppState>) -> Result<Response, AppError> {
    Ok(private(read_links(&state, PUBLIC).await?.resolved))
}

#[utoipa::path(get,path="/api/admin/pages/world-links",tag="pages",security(("bearer"=[])),responses((status=200,body=AdminWorldLinks)))]
pub async fn edit(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    Ok(private(read_links(&state, PUBLIC).await?))
}

#[utoipa::path(put,path="/api/admin/pages/world-links",tag="pages",security(("bearer"=[])),responses((status=200,body=AdminWorldLinks),(status=409,description="Revision conflict")))]
pub async fn put(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(body): JsonBody<WorldLinks>,
) -> Result<Response, AppError> {
    save(&state, PUBLIC, body).await
}

#[utoipa::path(get,path="/api/admin/pages/world-links/draft",tag="pages",security(("bearer"=[])),responses((status=200,body=AdminWorldLinks)))]
pub async fn draft(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    Ok(private(read_links(&state, PERSONAL).await?))
}

#[utoipa::path(put,path="/api/admin/pages/world-links/draft",tag="pages",security(("bearer"=[])),responses((status=200,body=AdminWorldLinks),(status=409,description="Revision conflict")))]
pub async fn save_draft(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(body): JsonBody<WorldLinks>,
) -> Result<Response, AppError> {
    save(&state, PERSONAL, body).await
}
