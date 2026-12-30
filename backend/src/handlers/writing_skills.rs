//! Owner-maintained writing styles. The bundled skill supplies the initial catalog for existing installations.
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody, Problem},
    state::AppState,
};
use axum::{
    Json,
    extract::State,
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

const KEY: &str = "writing_skills";
const STUDIO: &str = include_str!("../../../.agents/skills/everme-studio/SKILL.md");

#[derive(Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WritingSkill {
    pub id: String,
    pub name: String,
    pub instructions: String,
    pub tools: bool,
    pub enabled: bool,
}

#[derive(Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct WritingSkills {
    pub revision: u32,
    pub skills: Vec<WritingSkill>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WritingSkillsUpdate {
    pub expected_revision: u32,
    pub skills: Vec<WritingSkill>,
}

impl Default for WritingSkills {
    fn default() -> Self {
        let body = STUDIO.split_once("\n---\n").map_or(STUDIO, |(_, text)| text).trim();
        Self {
            revision: 0,
            skills: vec![WritingSkill {
                id: "studio".into(),
                name: "精品".into(),
                instructions: body.into(),
                tools: true,
                enabled: true,
            }],
        }
    }
}

async fn load(state: &AppState) -> Result<(Option<String>, WritingSkills), AppError> {
    let raw = sqlx::query_scalar::<_, String>("SELECT value FROM site_settings WHERE key=?")
        .bind(KEY)
        .fetch_optional(&state.pool)
        .await?;
    let catalog = raw
        .as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map_err(|_| anyhow::anyhow!("Invalid writing skill catalog"))?
        .unwrap_or_default();
    Ok((raw, catalog))
}

pub(crate) async fn enabled(state: &AppState, id: &str) -> Result<Option<WritingSkill>, AppError> {
    Ok(load(state).await?.1.skills.into_iter().find(|s| s.id == id && s.enabled))
}
fn valid(skills: &[WritingSkill]) -> bool {
    let mut ids = HashSet::new();
    let mut names = HashSet::new();
    skills.len() <= 48
        && skills.iter().any(|s| s.id == "studio")
        && skills.iter().all(|s| {
            !s.id.is_empty()
                && s.id.len() <= 64
                && s.id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
                && ids.insert(&s.id)
                && !s.name.is_empty()
                && s.name.chars().count() <= 48
                && !s.name.chars().any(|c| c.is_control() || c == '@')
                && names.insert(s.name.to_lowercase())
                && !s.instructions.is_empty()
                && s.instructions.len() <= 24000
        })
}
fn clash() -> Response {
    Problem::new("writing_skills_conflict", "Writing skills changed. Reload before saving.")
        .respond(StatusCode::CONFLICT)
}

#[utoipa::path(get,path="/api/admin/writing-skills",tag="admin",security(("bearer"=[])),responses((status=200,body=WritingSkills)))]
pub async fn get(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    Ok(([(header::CACHE_CONTROL, "no-store")], Json(load(&state).await?.1)).into_response())
}
#[utoipa::path(put,path="/api/admin/writing-skills",tag="admin",request_body=WritingSkillsUpdate,security(("bearer"=[])),responses((status=200,body=WritingSkills),(status=400,description="Invalid skill"),(status=409,description="Stale revision")))]
pub async fn update(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(mut input): JsonBody<WritingSkillsUpdate>,
) -> Result<Response, AppError> {
    for s in &mut input.skills {
        s.name = s.name.trim().to_owned();
        s.instructions = s.instructions.trim().to_owned();
    }
    if !valid(&input.skills) {
        return Ok(Problem::new("writing_skills_invalid", "Invalid or duplicate writing skill")
            .respond(StatusCode::BAD_REQUEST));
    }
    let (raw, current) = load(&state).await?;
    if input.expected_revision != current.revision {
        return Ok(clash());
    }
    let Some(revision) = current.revision.checked_add(1) else { return Ok(clash()) };
    let next = WritingSkills { revision, skills: input.skills };
    let value = serde_json::to_string(&next).map_err(anyhow::Error::from)?;
    let result = if let Some(raw) = raw {
        sqlx::query("UPDATE site_settings SET value=?,updated_at=datetime('now') WHERE key=? AND value=?")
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
        return Ok(clash());
    }
    Ok(([(header::CACHE_CONTROL, "no-store")], Json(next)).into_response())
}
