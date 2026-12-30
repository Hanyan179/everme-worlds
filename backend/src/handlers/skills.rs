//! Read-only project guides and versioned, owner-authored text. No runtime
//! filesystem access, command execution or implicit access to writing styles.
use std::{collections::HashSet, sync::LazyLock};

use axum::{
    Json,
    extract::{Query, State, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};

use crate::{
    auth::OwnerAuth,
    error::{AppError, PathParam, Problem},
    state::AppState,
};

const KEY: &str = "skill_library";
const LIMIT: usize = 64;
static PROJECT: LazyLock<Vec<SkillDetail>> = LazyLock::new(|| {
    serde_json::from_str(include_str!(concat!(env!("OUT_DIR"), "/skill-catalog.json")))
        .expect("reviewed project skills match the API types")
});
#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum SkillTopic {
    Linking,
    Writing,
    Management,
    Scenes,
    Sources,
    Setup,
    Development,
}

#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum SkillAudience {
    Owner,
    Developer,
    Both,
}

#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SkillProfile {
    id: String,
    title: String,
    description: String,
    topic: SkillTopic,
    audience: SkillAudience,
    input: String,
    output: String,
    example: String,
    related: Vec<String>,
    enabled: bool,
    assistant: bool,
}

#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SkillText {
    profile: SkillProfile,
    instructions: String,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SkillWrite {
    expected_revision: u32,
    skill: SkillText,
}

#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SkillSummary {
    profile: SkillProfile,
    builtin: bool,
    tools: Vec<String>,
    files: Vec<String>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct SkillCatalog {
    revision: u32,
    items: Vec<SkillSummary>,
}

#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct SkillFile {
    name: String,
    content: String,
}

#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct SkillDetail {
    revision: u32,
    summary: SkillSummary,
    instructions: String,
    resources: Vec<SkillFile>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct SkillScope {
    /// Restrict the result and all relation edges to enabled skills available to the assistant.
    assistant: Option<bool>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct RemoveSkill {
    expected_revision: u32,
}

#[derive(Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Store {
    revision: u32,
    items: Vec<SkillText>,
}

impl Store {
    fn catalog(&self, assistant: bool) -> SkillCatalog {
        let mut items: Vec<_> = PROJECT.iter().map(|s| s.summary.clone()).collect();
        items.extend(
            self.items.iter().filter(|s| !assistant || (s.profile.enabled && s.profile.assistant)).map(|s| {
                SkillSummary {
                    profile: s.profile.clone(),
                    builtin: false,
                    tools: Vec::new(),
                    files: Vec::new(),
                }
            }),
        );
        // Follow-up references must never reveal a gated id, even through an open guide.
        let visible: HashSet<_> = items.iter().map(|s| s.profile.id.clone()).collect();
        for item in &mut items {
            item.profile.related.retain(|id| visible.contains(id));
        }
        SkillCatalog { revision: self.revision, items }
    }

    fn detail(&self, id: &str, assistant: bool) -> Option<SkillDetail> {
        let summary = self.catalog(assistant).items.into_iter().find(|s| s.profile.id == id)?;
        let (instructions, resources) = if summary.builtin {
            let entry = PROJECT.iter().find(|s| s.summary.profile.id == id)?;
            (entry.instructions.clone(), entry.resources.clone())
        } else {
            (self.items.iter().find(|s| s.profile.id == id)?.instructions.clone(), vec![])
        };
        Some(SkillDetail { revision: self.revision, summary, instructions, resources })
    }
}

async fn load(state: &AppState) -> Result<(Option<String>, Store), AppError> {
    let raw = sqlx::query_scalar::<_, String>("SELECT value FROM site_settings WHERE key=?")
        .bind(KEY)
        .fetch_optional(&state.pool)
        .await?;
    let store = raw
        .as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map_err(|_| anyhow::anyhow!("Invalid private skill catalog"))?
        .unwrap_or_default();
    Ok((raw, store))
}

fn conflict() -> Response {
    Problem::new("skill_conflict", "The library changed. Review the latest version.")
        .respond(StatusCode::CONFLICT)
}
fn invalid(code: &'static str) -> Response {
    Problem::new(code, "Invalid skill definition.").respond(StatusCode::BAD_REQUEST)
}
fn missing() -> Response {
    Problem::new("skill_missing", "Skill unavailable.").respond(StatusCode::NOT_FOUND)
}
fn valid_id(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && !id.starts_with('-')
        && !id.ends_with('-')
        && !id.contains("--")
        && id.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}
fn validate(entry: &mut SkillText, store: &Store) -> Option<&'static str> {
    let p = &mut entry.profile;
    if !valid_id(&p.id) || p.id.starts_with("everme-") {
        return Some("skill_id");
    }
    for s in [
        &mut p.title,
        &mut p.description,
        &mut p.input,
        &mut p.output,
        &mut p.example,
        &mut entry.instructions,
    ] {
        *s = s.trim().to_owned();
        if s.chars().any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t')) {
            return Some("skill_invalid");
        }
        if crate::util::contains_credential(s) {
            return Some("skill_sensitive");
        }
    }
    if p.title.is_empty()
        || p.title.chars().count() > 60
        || p.title.chars().any(char::is_control)
        || p.description.is_empty()
        || p.description.chars().count() > 1024
        || p.input.chars().count() > 300
        || p.output.chars().count() > 300
        || p.example.chars().count() > 1200
        || entry.instructions.is_empty()
        || entry.instructions.len() > 24_000
    {
        return Some("skill_invalid");
    }
    let all = store.catalog(false);
    let name = p.title.to_lowercase();
    if all.items.iter().any(|s| s.profile.id != p.id && s.profile.title.to_lowercase() == name) {
        return Some("skill_duplicate");
    }
    let mut unique = HashSet::new();
    if p.related.len() > 8
        || p.related.iter().any(|id| {
            *id == p.id || !unique.insert(id) || !all.items.iter().any(|other| other.profile.id == *id)
        })
    {
        return Some("skill_relation");
    }
    if !p.enabled {
        p.assistant = false;
    }
    None
}

// Recheck the entire catalog at commit, including inbound references. A
// concurrent delete and a new reference cannot both succeed on the same base.
async fn commit(state: &AppState, raw: Option<String>, mut store: Store) -> Result<Response, AppError> {
    let Some(revision) = store.revision.checked_add(1) else { return Ok(conflict()) };
    store.revision = revision;
    let value = serde_json::to_string(&store).map_err(anyhow::Error::from)?;
    let result = if let Some(raw) = raw {
        sqlx::query("UPDATE site_settings SET value=?, updated_at=datetime('now') WHERE key=? AND value=?")
            .bind(value)
            .bind(KEY)
            .bind(raw)
            .execute(&state.pool)
            .await?
    } else {
        sqlx::query("INSERT INTO site_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO NOTHING")
            .bind(KEY)
            .bind(value)
            .execute(&state.pool)
            .await?
    };
    if result.rows_affected() != 1 {
        return Ok(conflict());
    }
    Ok(Json(store.catalog(false)).into_response())
}

#[utoipa::path(get,path="/api/admin/skills",tag="admin",security(("bearer"=[])),params(SkillScope),responses((status=200,body=SkillCatalog)))]
pub async fn list(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(scope): Query<SkillScope>,
) -> Result<Response, AppError> {
    Ok(Json(load(&state).await?.1.catalog(scope.assistant == Some(true))).into_response())
}

#[utoipa::path(get,path="/api/admin/skills/{id}",tag="admin",security(("bearer"=[])),params(("id"=String,Path),SkillScope),responses((status=200,body=SkillDetail),(status=404,description="Unavailable skill")))]
pub async fn read(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    PathParam(id): PathParam<String>,
    Query(scope): Query<SkillScope>,
) -> Result<Response, AppError> {
    Ok(load(&state)
        .await?
        .1
        .detail(&id, scope.assistant == Some(true))
        .map_or_else(missing, |d| Json(d).into_response()))
}

async fn write(
    state: &AppState,
    path: Option<&str>,
    body: Result<Json<SkillWrite>, JsonRejection>,
) -> Result<Response, AppError> {
    let Ok(Json(SkillWrite { expected_revision, mut skill })) = body else {
        return Ok(invalid("skill_invalid"));
    };
    let (raw, mut store) = load(state).await?;
    if expected_revision != store.revision {
        return Ok(conflict());
    }
    if path.is_some_and(|id| id != skill.profile.id) {
        return Ok(invalid("skill_id"));
    }
    if let Some(code) = validate(&mut skill, &store) {
        return Ok(invalid(code));
    }
    let full = store.items.len() >= LIMIT;
    let current = store.items.iter_mut().find(|s| s.profile.id == skill.profile.id);
    match (path, current) {
        (None, None) if full => return Ok(invalid("skill_limit")),
        (None, None) => store.items.push(skill),
        (None, Some(_)) => return Ok(invalid("skill_duplicate")),
        (Some(_), Some(item)) => *item = skill,
        (Some(_), None) => return Ok(missing()),
    }
    commit(state, raw, store).await
}

#[utoipa::path(post,path="/api/admin/skills",tag="admin",security(("bearer"=[])),request_body=SkillWrite,responses((status=200,body=SkillCatalog),(status=400,description="Invalid skill"),(status=409,description="Stale version")))]
pub async fn create(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    body: Result<Json<SkillWrite>, JsonRejection>,
) -> Result<Response, AppError> {
    write(&state, None, body).await
}

#[utoipa::path(put,path="/api/admin/skills/{id}",tag="admin",security(("bearer"=[])),params(("id"=String,Path)),request_body=SkillWrite,responses((status=200,body=SkillCatalog),(status=400,description="Invalid skill"),(status=409,description="Stale version")))]
pub async fn edit(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    PathParam(id): PathParam<String>,
    body: Result<Json<SkillWrite>, JsonRejection>,
) -> Result<Response, AppError> {
    write(&state, Some(&id), body).await
}

#[utoipa::path(delete,path="/api/admin/skills/{id}",tag="admin",security(("bearer"=[])),params(("id"=String,Path),RemoveSkill),responses((status=200,body=SkillCatalog),(status=409,description="Stale version or in use")))]
pub async fn remove(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    PathParam(id): PathParam<String>,
    Query(q): Query<RemoveSkill>,
) -> Result<Response, AppError> {
    let (raw, mut store) = load(&state).await?;
    if q.expected_revision != store.revision {
        return Ok(conflict());
    }
    let Some(index) = store.items.iter().position(|s| s.profile.id == id) else { return Ok(missing()) };
    if store.items.iter().any(|s| s.profile.related.contains(&id)) {
        return Ok(Problem::new("skill_in_use", "Remove inbound skill references first.")
            .respond(StatusCode::CONFLICT));
    }
    store.items.remove(index);
    commit(&state, raw, store).await
}
