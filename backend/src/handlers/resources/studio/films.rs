//! An owner-only shot list. References are editorial context; a public
//! resource is never evidence of permission to reuse it in a video.
pub mod cuts;

use super::{LOOKS, all, resolve, valid_id, valid_text};
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody, Problem},
    handlers::{
        profile_pages::{private, save_revision},
        worlds::WorldScene,
    },
    state::AppState,
    util::contains_credential,
};
use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::Response,
};
use serde::{Deserialize, Serialize};
use sqlx::{SqliteConnection, types::Json};
use std::collections::HashMap;

#[derive(Clone, PartialEq, Eq, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct FilmShot {
    place: WorldScene,
    look: String,
    /// Empty scene and key with zero revisions denote a landscape without a source.
    scene_id: String,
    scene_revision: u32,
    key: String,
    revision: u32,
    seconds: u32,
    direction: String,
    line: String,
}

#[derive(Clone, PartialEq, Eq, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct FilmPlan {
    id: String,
    revision: u32,
    title: String,
    channel: String,
    goal: String,
    stage: String,
    shots: Vec<FilmShot>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct FilmSource {
    key: String,
    revision: u32,
    title: String,
    kind: String,
    origin: String,
    status: String,
    modified: bool,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct FilmScene {
    id: String,
    revision: u32,
    place: WorldScene,
    look: String,
    name: String,
    sources: Vec<FilmSource>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct FilmReview {
    plan: FilmPlan,
    /// Zero-based shot indexes. These are resolved at read time.
    missing: Vec<u32>,
    changed: Vec<u32>,
    private_count: u32,
    applied: bool,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct FilmBoard {
    scenes: Vec<FilmScene>,
    films: Vec<FilmReview>,
}

fn safe(s: &str, limit: usize) -> bool {
    valid_text(s, limit) && !contains_credential(s) && !s.contains(['\u{2028}', '\u{2029}'])
}

impl FilmShot {
    fn valid(&self) -> bool {
        if !(1..=60).contains(&self.seconds)
            || !safe(&self.direction, 300)
            || !safe(&self.line, 120)
            || self.line.contains("-->")
            || self.line.contains(['<', '>'])
            || (self.line.trim().is_empty() && self.direction.trim().is_empty())
        {
            return false;
        }
        if !self.look.is_empty() && LOOKS.get(&self.look).is_none_or(|l| l.place != self.place) {
            return false;
        }
        if self.scene_id.is_empty() {
            return self.key.is_empty() && self.revision == 0 && self.scene_revision == 0;
        }
        valid_id(&self.scene_id)
            && self.scene_revision > 0
            && self.revision > 0
            && self.key.split_once(':').is_some_and(|(kind, id)| {
                matches!(kind, "resource" | "document" | "thought" | "image")
                    && !id.is_empty()
                    && safe(id, 160)
            })
    }
}

impl FilmPlan {
    fn valid(&self) -> bool {
        valid_id(&self.id)
            && !self.title.trim().is_empty()
            && safe(&self.title, 96)
            && matches!(self.channel.as_str(), "douyin" | "x" | "other")
            && matches!(self.goal.as_str(), "follow" | "comment" | "visit" | "build")
            && matches!(self.stage.as_str(), "draft" | "planned" | "archived")
            && (1..=36).contains(&self.shots.len())
            && self.shots.iter().all(FilmShot::valid)
            && self.shots.iter().map(|s| s.seconds).sum::<u32>() <= 300
    }
}

fn invalid() -> Response {
    Problem::new("film_invalid", "Check the title, shot timing and source selection.")
        .respond(StatusCode::BAD_REQUEST)
}
fn conflict() -> Response {
    Problem::new("film_changed", "Review the latest plan and selected sources.").respond(StatusCode::CONFLICT)
}
fn storage(id: &str) -> String {
    format!("private_scene_film_{id}")
}

async fn load(conn: &mut SqliteConnection, id: &str) -> Result<Option<FilmPlan>, AppError> {
    Ok(sqlx::query_scalar::<_, Json<FilmPlan>>("SELECT value FROM page_content WHERE key=?")
        .bind(storage(id))
        .fetch_optional(conn)
        .await?
        .map(|r| r.0))
}

// Prefer the original platform receipt. Link hosts describe the destination
// only. A link or an arbitrary tag cannot grant authorship or publishing rights.
#[derive(sqlx::FromRow)]
struct Origin {
    key: String,
    status: String,
    modified: bool,
    url: String,
    from_x: bool,
    supplied: Option<String>,
}
impl Origin {
    fn label(&self, kind: &str) -> String {
        if self.from_x {
            return "x".into();
        }
        if kind == "resource"
            && let Ok(url) = reqwest::Url::parse(&self.url)
            && matches!(url.scheme(), "https" | "http")
            && url.username().is_empty()
            && url.password().is_none()
        {
            match url.host_str() {
                Some("www.douyin.com" | "douyin.com" | "v.douyin.com" | "m.douyin.com") => {
                    return "douyin".into();
                }
                Some("github.com" | "www.github.com") => return "github".into(),
                Some("x.com" | "www.x.com" | "twitter.com" | "www.twitter.com") => return "x".into(),
                _ => {}
            }
        }
        if let Some(alias) = &self.supplied
            && (alias == "codex" || alias.starts_with("codex-"))
        {
            return "codex".into();
        }
        kind.to_owned()
    }
}

// Limit this projection to current studio members. Neither raw URLs, scripts,
// transcripts nor document bodies are part of the board.
async fn scenes(conn: &mut SqliteConnection) -> Result<Vec<FilmScene>, AppError> {
    let mut selected = Vec::new();
    let mut keys = Vec::new();
    for Json(scene) in all(conn).await? {
        let detail = resolve(conn, scene).await?;
        keys.extend(detail.items.iter().filter(|r| r.kind != "recording").map(|r| r.key.clone()));
        selected.push(detail);
    }
    let lookup:HashMap<_,_>=sqlx::query_as::<_,Origin>(
        "SELECT r.key,r.status,r.modified,r.url,x.source_id IS NOT NULL AS from_x,
         p.value->>'$.scope' supplied FROM owner_resource_catalog r
         LEFT JOIN x_imports x ON ((r.kind='thought' AND x.kind='update') OR (r.kind='document' AND x.kind='document'))
           AND x.item_id=CAST(r.id AS INTEGER)
         LEFT JOIN page_content p ON p.key GLOB 'private_upload_*' AND p.value->>'$.key'=r.key
         WHERE r.key IN (SELECT value FROM json_each(?)) AND r.status!='trashed' AND r.kind!='recording'")
        .bind(Json(&keys)).fetch_all(&mut *conn).await?.into_iter().map(|v|(v.key.clone(),v)).collect();
    Ok(selected
        .into_iter()
        .map(|d| {
            let s = d.scene;
            let sources = d
                .items
                .into_iter()
                .filter_map(|r| {
                    let o = lookup.get(&r.key)?;
                    Some(FilmSource {
                        key: r.key,
                        revision: r.revision,
                        title: r.title,
                        origin: o.label(&r.kind),
                        kind: r.kind,
                        status: o.status.clone(),
                        modified: o.modified,
                    })
                })
                .collect();
            FilmScene { id: s.id, revision: s.revision, name: s.name, place: s.place, look: s.look, sources }
        })
        .collect())
}

fn review(plan: FilmPlan, options: &[FilmScene]) -> FilmReview {
    let mut missing = Vec::new();
    let mut changed = Vec::new();
    let mut private_count = 0;
    for (i, shot) in plan.shots.iter().enumerate() {
        if shot.scene_id.is_empty() {
            continue;
        }
        let n = u32::try_from(i).expect("bounded shot count");
        let Some((scene, item)) = options
            .iter()
            .find(|s| s.id == shot.scene_id)
            .and_then(|s| s.sources.iter().find(|r| r.key == shot.key).map(|r| (s, r)))
        else {
            missing.push(n);
            continue;
        };
        if item.status != "published" || item.modified {
            private_count += 1;
        }
        if scene.revision != shot.scene_revision
            || item.revision != shot.revision
            || scene.place != shot.place
            || scene.look != shot.look
        {
            changed.push(n);
        }
    }
    FilmReview { plan, missing, changed, private_count, applied: false }
}

#[utoipa::path(get,path="/api/admin/scene-films",tag="admin",security(("bearer"=[])),responses((status=200,body=FilmBoard)))]
pub async fn index(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    let mut tx = state.pool.begin().await?;
    let options = scenes(&mut tx).await?;
    let films=sqlx::query_scalar::<_,Json<FilmPlan>>(
        "SELECT value FROM page_content WHERE key GLOB 'private_scene_film_*' ORDER BY updated_at DESC,rowid DESC")
        .fetch_all(&mut *tx).await?.into_iter().map(|r|review(r.0,&options)).collect();
    tx.commit().await?;
    Ok(private(FilmBoard { scenes: options, films }))
}

#[utoipa::path(get,path="/api/admin/scene-films/{id}",tag="admin",params(("id"=String,Path)),security(("bearer"=[])),responses((status=200,body=FilmReview),(status=404,description="Unknown plan")))]
pub async fn read(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
) -> Result<Response, AppError> {
    if !valid_id(&id) {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin().await?;
    let Some(plan) = load(&mut tx, &id).await? else {
        return Ok(Problem::new("film_missing", "Unknown film.").respond(StatusCode::NOT_FOUND));
    };
    let result = review(plan, &scenes(&mut tx).await?);
    tx.commit().await?;
    Ok(private(result))
}

async fn write(state: AppState, mut plan: FilmPlan, commit: bool) -> Result<Response, AppError> {
    if !plan.valid() {
        return Ok(invalid());
    }
    let mut tx =
        if commit { state.pool.begin_with("BEGIN IMMEDIATE").await? } else { state.pool.begin().await? };
    let prior = load(&mut tx, &plan.id).await?;
    let revision = prior.as_ref().map_or(0, |p| p.revision);
    let expected = plan.revision;
    plan.revision = revision;
    let same = prior.as_ref() == Some(&plan);
    if expected != revision && !(same && expected.checked_add(1) == Some(revision)) {
        return Ok(conflict());
    }
    let mut result = review(plan, &scenes(&mut tx).await?);
    if commit && !same {
        if !result.changed.is_empty() || !result.missing.is_empty() {
            return Ok(conflict());
        }
        let Some(next) = revision.checked_add(1) else { return Ok(conflict()) };
        result.plan.revision = next;
        if !save_revision(&mut *tx, &storage(&result.plan.id), revision, &result.plan).await? {
            return Ok(conflict());
        }
        result.applied = true;
    }
    tx.commit().await?;
    Ok(private(result))
}

#[utoipa::path(post,path="/api/admin/scene-films/preview",tag="admin",request_body=FilmPlan,security(("bearer"=[])),responses((status=200,body=FilmReview),(status=409,description="Stale plan")))]
pub async fn preview(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(plan): JsonBody<FilmPlan>,
) -> Result<Response, AppError> {
    write(state, plan, false).await
}

#[utoipa::path(put,path="/api/admin/scene-films/{id}",tag="admin",params(("id"=String,Path)),request_body=FilmPlan,security(("bearer"=[])),responses((status=200,body=FilmReview),(status=409,description="Review sources")))]
pub async fn save(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
    JsonBody(plan): JsonBody<FilmPlan>,
) -> Result<Response, AppError> {
    if id != plan.id {
        return Ok(invalid());
    }
    write(state, plan, true).await
}
