//! Private, named collections. Only references or a filter are persisted. No
//! visitor route, scheduler or publication workflow reads these page keys.
pub mod films;

use super::{FILTER, RECENT, ResourceItem, Usage, Version, media_filter, private, tag_predicate};
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody, Problem},
    handlers::{
        profile_pages::save_revision,
        worlds::{WorldScene, places::COLLECTIONS},
    },
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::Response,
};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteConnection, types::Json};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::LazyLock,
};

const MAX_ITEMS: usize = 100;
const SCENES: &str = "SELECT value FROM page_content WHERE key GLOB 'studio_scene_*' AND value->>'$.id' IS NOT NULL ORDER BY updated_at DESC,key";
static LOOKS: LazyLock<BTreeMap<String, SceneLook>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../../src/scenes/catalog.json"))
        .expect("Every registered scene look has a known place and a title")
});

#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct SceneLook {
    place: WorldScene,
    title: String,
}

#[derive(Clone, PartialEq, Eq, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneRule {
    /// An absent id includes all categories. Zero selects uncategorized items.
    category_id: Option<u32>,
    tag_ids: Vec<u32>,
    match_any: bool,
    untagged: bool,
    kind: String,
    media: String,
    status: String,
    q: String,
    limit: u32,
}

#[derive(Clone, PartialEq, Eq, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneSpec {
    id: String,
    revision: u32,
    name: String,
    summary: String,
    place: WorldScene,
    look: String,
    keys: Vec<String>,
    rule: Option<SceneRule>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct SceneSummary {
    id: String,
    revision: u32,
    name: String,
    summary: String,
    place: WorldScene,
    look: String,
    automatic: bool,
    count: u32,
    incomplete: bool,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct SceneIndex {
    scenes: Vec<SceneSummary>,
    places: Vec<WorldScene>,
    looks: BTreeMap<String, SceneLook>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema, FromRow)]
pub struct SceneCard {
    key: String,
    title: String,
    summary: String,
    kind: String,
    id: String,
    revision: u32,
    category: Option<String>,
    #[sqlx(json)]
    tags: Vec<String>,
    #[serde(skip)]
    matches: u32,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct SceneDetail {
    scene: SceneSpec,
    items: Vec<SceneCard>,
    total: u32,
    missing: Vec<String>,
    source_missing: bool,
    /// False for reads, previews and an already applied request.
    applied: bool,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneSave {
    scene: SceneSpec,
    selection: Vec<Version>,
}

#[derive(Deserialize, utoipa::IntoParams)]
pub struct DeleteScene {
    revision: u32,
}

fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}
fn storage_key(id: &str) -> String {
    format!("studio_scene_{id}")
}
fn valid_text(text: &str, max: usize) -> bool {
    text.chars().count() <= max && !text.chars().any(char::is_control)
}
fn valid_kind(kind: &str) -> bool {
    matches!(kind, "document" | "thought" | "image" | "recording" | "resource")
}

impl SceneRule {
    fn normalize(&mut self) -> bool {
        self.q = self.q.trim().to_owned();
        self.tag_ids.sort_unstable();
        valid_text(&self.q, 200)
            && !crate::util::contains_credential(&self.q)
            && (self.kind.is_empty() || valid_kind(&self.kind))
            && matches!(self.status.as_str(), "" | "draft" | "published" | "modified" | "scheduled")
            && matches!(self.media.as_str(), "" | "music" | "game" | "photo" | "book")
            && (1..=100).contains(&self.limit)
            && self.tag_ids.len() <= 100
            && (!self.untagged || self.tag_ids.is_empty())
            && !self.tag_ids.contains(&0)
            && !self.tag_ids.windows(2).any(|p| p[0] == p[1])
    }
}

impl SceneSpec {
    fn normalize(&mut self) -> bool {
        self.name = self.name.trim().to_owned();
        self.summary = self.summary.trim().to_owned();
        let mut seen = HashSet::new();
        valid_id(&self.id)
            && !self.name.is_empty()
            && valid_text(&self.name, 80)
            && valid_text(&self.summary, 280)
            && !crate::util::contains_credential(&self.name)
            && !crate::util::contains_credential(&self.summary)
            && COLLECTIONS.contains(&self.place)
            && (self.look.is_empty() || LOOKS.get(&self.look).is_some_and(|l| l.place == self.place))
            && if let Some(rule) = &mut self.rule {
                self.keys.is_empty() && rule.normalize()
            } else {
                self.keys.len() <= MAX_ITEMS
                    && self.keys.iter().all(|k| {
                        seen.insert(k)
                            && k.split_once(':').is_some_and(|(kind, id)| {
                                valid_kind(kind) && !id.is_empty() && valid_text(id, 160)
                            })
                    })
            }
    }
}

fn invalid() -> Response {
    Problem::new("scene_invalid", "Check the name, registered place, look and selection.")
        .respond(StatusCode::BAD_REQUEST)
}
fn changed() -> Response {
    Problem::new("scene_changed", "The scene or its selection has changed. Review it again.")
        .respond(StatusCode::CONFLICT)
}
fn missing_source() -> Response {
    Problem::new("scene_source_missing", "A filter or selected resource is unavailable.")
        .respond(StatusCode::CONFLICT)
}

async fn load(conn: &mut SqliteConnection, id: &str) -> Result<Option<SceneSpec>, AppError> {
    let row: Option<Json<SceneSpec>> =
        sqlx::query_scalar("SELECT value FROM page_content WHERE key=? AND value->>'$.id' IS NOT NULL")
            .bind(storage_key(id))
            .fetch_optional(conn)
            .await?;
    Ok(row.map(|j| j.0))
}

async fn all(conn: &mut SqliteConnection) -> Result<Vec<Json<SceneSpec>>, AppError> {
    Ok(sqlx::query_scalar(SCENES).fetch_all(conn).await?)
}

/// A filter may have no matches today. Its taxonomy is still in use.
/// Exclude free-text queries, summaries and source content from the inventory.
#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct SceneFilterUse {
    id: String,
    name: String,
    category_id: Option<u32>,
    tag_ids: Vec<u32>,
}

pub(super) async fn filters(conn: &mut SqliteConnection) -> Result<Vec<SceneFilterUse>, AppError> {
    Ok(all(conn)
        .await?
        .into_iter()
        .filter_map(|Json(s)| {
            let rule = s.rule?;
            let category_id = rule.category_id.filter(|id| *id != 0);
            if category_id.is_none() && rule.tag_ids.is_empty() {
                return None;
            }
            Some(SceneFilterUse { id: s.id, name: s.name, category_id, tag_ids: rule.tag_ids })
        })
        .collect())
}

// Bind identifiers to current names inside the same snapshot as the resource
// lookup. A deleted category or tag can never turn into an unrestricted filter.
async fn names(conn: &mut SqliteConnection, rule: &SceneRule) -> Result<Option<Vec<String>>, AppError> {
    if let Some(id) = rule.category_id.filter(|n| *n != 0)
        && !sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM categories WHERE id=?)")
            .bind(id)
            .fetch_one(&mut *conn)
            .await?
    {
        return Ok(None);
    }
    if rule.tag_ids.is_empty() {
        return Ok(Some(Vec::new()));
    }
    let found: Vec<String> =
        sqlx::query_scalar("SELECT name FROM tags WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id")
            .bind(Json(&rule.tag_ids))
            .fetch_all(conn)
            .await?;
    Ok((found.len() == rule.tag_ids.len()).then_some(found))
}

const CARD: &str = "r.key,r.id,r.kind,substr(r.title,1,280) title,substr(r.summary,1,420) summary,r.revision,r.category,r.tags,count(*) OVER() matches";

// Reuse the resource library's predicates including owner working copies, media
// and descendant categories. The projection is fixed by the caller.
async fn matched<T>(
    conn: &mut SqliteConnection,
    rule: &SceneRule,
    columns: &str,
) -> Result<Option<Vec<T>>, AppError>
where
    T: for<'r> FromRow<'r, sqlx::sqlite::SqliteRow> + Send + Unpin,
{
    let Some(tags) = names(conn, rule).await? else { return Ok(None) };
    let mut extra = tag_predicate("r.tags", "?7", "?8");
    if !rule.media.is_empty() {
        let Some(filter) = media_filter(Some(&rule.media), true, "r", "r.tags") else { return Ok(None) };
        extra.push_str(&filter);
    }
    if rule.untagged {
        extra.push_str(super::UNTAGGED);
    }
    let sql = format!("SELECT {columns} FROM owner_resource_catalog r {FILTER}{extra} {RECENT} LIMIT ?9");
    let rows = sqlx::query_as(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(&rule.kind)
        .bind(&rule.status)
        .bind(rule.category_id)
        .bind("")
        .bind(&rule.q)
        .bind("")
        .bind(Json(tags))
        .bind(rule.match_any)
        .bind(rule.limit)
        .fetch_all(conn)
        .await?;
    Ok(Some(rows))
}

async fn resolve(conn: &mut SqliteConnection, scene: SceneSpec) -> Result<SceneDetail, AppError> {
    let cards = if let Some(rule) = &scene.rule {
        matched::<SceneCard>(conn, rule, CARD).await?
    } else if scene.keys.is_empty() {
        Some(Vec::new())
    } else {
        let sql = format!(
            "SELECT {CARD} FROM json_each(?) j JOIN owner_resource_catalog r ON r.key=j.value WHERE r.status!='trashed' ORDER BY CAST(j.key AS INTEGER)"
        );
        Some(sqlx::query_as(sqlx::AssertSqlSafe(sql.as_str())).bind(Json(&scene.keys)).fetch_all(conn).await?)
    };
    let source_missing = cards.is_none();
    let items = cards.unwrap_or_default();
    let total = items.first().map_or(0, |i| i.matches);
    let missing = scene.keys.iter().filter(|k| !items.iter().any(|i| i.key == **k)).cloned().collect();
    Ok(SceneDetail { scene, items, total, missing, source_missing, applied: false })
}

// Read the current memberships once per page, not once per item. Manual
// references survive trash/restore so the owner can find and repair a gap.
pub(super) async fn usage(
    conn: &mut SqliteConnection,
    rows: &mut [ResourceItem],
) -> Result<Vec<Usage>, AppError> {
    let mut targets: HashMap<_, _> = rows.iter_mut().map(|r| (r.key.as_str(), &mut r.usages)).collect();
    let mut used = Vec::new();
    if targets.is_empty() {
        return Ok(used);
    }
    each_membership(conn, |key, id, name| {
        if let Some(count) = targets.get_mut(key) {
            **count += 1;
            if targets.len() == 1 {
                used.push(Usage { source: format!("scene:{id}"), label: name.to_owned() });
            }
        }
    })
    .await?;
    Ok(used)
}

pub(super) async fn each_membership(
    conn: &mut SqliteConnection,
    mut visit: impl FnMut(&str, &str, &str),
) -> Result<(), AppError> {
    for Json(scene) in all(conn).await? {
        let keys = if let Some(rule) = &scene.rule {
            matched::<(String,)>(conn, rule, "r.key")
                .await?
                .unwrap_or_default()
                .into_iter()
                .map(|r| r.0)
                .collect()
        } else {
            scene.keys
        };
        for key in keys {
            visit(&key, &scene.id, &scene.name);
        }
    }
    Ok(())
}

#[utoipa::path(get,path="/api/admin/scenes",tag="admin",security(("bearer"=[])),responses((status=200,body=SceneIndex)))]
pub async fn index(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    let mut tx = state.pool.begin().await?;
    let mut scenes = Vec::new();
    for Json(scene) in all(&mut tx).await? {
        let s = scene;
        let (count, incomplete) = if let Some(rule) = &s.rule {
            let keys = matched::<(String,)>(&mut tx, rule, "r.key").await?;
            (keys.as_ref().map_or(0, Vec::len), keys.is_none())
        } else {
            let count:u32=sqlx::query_scalar("SELECT count(*) FROM owner_resource_catalog WHERE key IN (SELECT value FROM json_each(?)) AND status!='trashed'")
                .bind(Json(&s.keys)).fetch_one(&mut *tx).await?;
            (count as usize, count as usize != s.keys.len())
        };
        scenes.push(SceneSummary {
            id: s.id,
            revision: s.revision,
            name: s.name,
            summary: s.summary,
            place: s.place,
            look: s.look,
            automatic: s.rule.is_some(),
            count: u32::try_from(count).expect("Selection bounded to 100"),
            incomplete,
        });
    }
    tx.commit().await?;
    Ok(private(SceneIndex { scenes, places: COLLECTIONS.to_vec(), looks: LOOKS.clone() }))
}

#[utoipa::path(get,path="/api/admin/scenes/{id}",tag="admin",params(("id"=String,Path)),security(("bearer"=[])),responses((status=200,body=SceneDetail)))]
pub async fn read(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
) -> Result<Response, AppError> {
    if !valid_id(&id) {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin().await?;
    let scene =
        load(&mut tx, &id).await?.ok_or_else(|| AppError::not_found("scene_missing", "No such scene"))?;
    let result = resolve(&mut tx, scene).await?;
    tx.commit().await?;
    Ok(private(result))
}

async fn check(
    conn: &mut SqliteConnection,
    mut scene: SceneSpec,
    saving: bool,
) -> Result<Result<(SceneDetail, bool), Response>, AppError> {
    let previous = load(conn, &scene.id).await?;
    let revision = previous.as_ref().map_or(0, |s| s.revision);
    let expected = scene.revision;
    scene.revision = revision;
    let same = previous.as_ref() == Some(&scene);
    let retry = saving && same && expected.checked_add(1) == Some(revision);
    if revision != expected && !retry {
        return Ok(Err(changed()));
    }
    let result = resolve(conn, scene).await?;
    if result.source_missing
        || result.missing.iter().any(|k| previous.as_ref().is_none_or(|p| !p.keys.contains(k)))
    {
        return Ok(Err(missing_source()));
    }
    Ok(Ok((result, same)))
}

#[utoipa::path(post,path="/api/admin/scenes/preview",tag="admin",request_body=SceneSpec,security(("bearer"=[])),responses((status=200,body=SceneDetail),(status=409,description="Changed selection")))]
pub async fn preview(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(mut scene): JsonBody<SceneSpec>,
) -> Result<Response, AppError> {
    if !scene.normalize() {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin().await?;
    let result = check(&mut tx, scene, false).await?;
    tx.commit().await?;
    Ok(result.map_or_else(|e| e, |(detail, _)| private(detail)))
}

#[utoipa::path(put,path="/api/admin/scenes/{id}",tag="admin",params(("id"=String,Path)),request_body=SceneSave,security(("bearer"=[])),responses((status=200,body=SceneDetail),(status=409,description="Changed selection or stale version")))]
pub async fn save(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
    JsonBody(mut input): JsonBody<SceneSave>,
) -> Result<Response, AppError> {
    if input.scene.id != id || !input.scene.normalize() || input.selection.len() > MAX_ITEMS {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let (mut result, same) = match check(&mut tx, input.scene, true).await? {
        Ok(result) => result,
        Err(e) => return Ok(e),
    };
    if !result
        .items
        .iter()
        .map(|r| (&r.key, r.revision))
        .eq(input.selection.iter().map(|v| (&v.key, v.revision)))
    {
        return Ok(changed());
    }
    let revision = result.scene.revision;
    if !same {
        let Some(next) = revision.checked_add(1) else { return Ok(changed()) };
        result.scene.revision = next;
        if !save_revision(&mut *tx, &storage_key(&id), revision, &result.scene).await? {
            return Ok(changed());
        }
        result.applied = true;
    }
    tx.commit().await?;
    Ok(private(result))
}

#[utoipa::path(delete,path="/api/admin/scenes/{id}",tag="admin",params(("id"=String,Path),DeleteScene),security(("bearer"=[])),responses((status=200,description="Scene removed"),(status=409,description="Stale version")))]
pub async fn remove(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
    Query(q): Query<DeleteScene>,
) -> Result<Response, AppError> {
    if !valid_id(&id) || q.revision == 0 {
        return Ok(invalid());
    }
    // Retain just a tombstone so a delayed creation retry cannot resurrect it.
    let deleted=sqlx::query("UPDATE page_content SET value='{}',updated_at=datetime('now') WHERE key=? AND value->>'$.revision'=?")
        .bind(storage_key(&id)).bind(q.revision).execute(&state.pool).await?;
    if deleted.rows_affected() != 1 {
        return Ok(changed());
    }
    Ok(private(serde_json::json!({"removed":true})))
}
