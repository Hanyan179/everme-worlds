//! Product pages link to canonical documents. Legacy private records remain owner-only.
use super::profile_pages::{enabled, private, read, save_revision, web_link};
use std::collections::{HashMap, HashSet};

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use chrono::{DateTime, NaiveDate};
use serde::{Deserialize, Serialize};

use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody, Problem},
    state::AppState,
};

const KEY: &str = "project_register";

#[derive(Debug, Default, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct ProjectRegister {
    pub revision: u32,
    pub projects: Vec<ProjectRecord>,
}

#[derive(Debug, Default, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct ProjectRecord {
    #[serde(default)]
    pub tag_ids: Vec<u32>,
    pub id: String,
    pub name: String,
    pub objective: String,
    pub contribution: String,
    pub result: String,
    pub methods: String,
    pub events: Vec<ProjectEvent>,
    #[serde(default)]
    pub showcase: Option<ProductShowcase>,
}

/// Old clients may still edit historical facts; current editors only send title and showcase.
#[derive(Deserialize, utoipa::ToSchema)]
pub struct RegisterEdit {
    pub confirmed_resources: Option<serde_json::Value>,
    pub revision: u32,
    pub projects: Vec<ProductEdit>,
}
#[derive(Deserialize, utoipa::ToSchema)]
pub struct ProductEdit {
    pub tag_ids: Option<Vec<u32>>,
    pub id: String,
    pub name: String,
    pub showcase: Option<ProductShowcase>,
    pub objective: Option<String>,
    pub contribution: Option<String>,
    pub result: Option<String>,
    pub methods: Option<String>,
    pub events: Option<Vec<ProjectEvent>>,
}
impl ProductEdit {
    fn apply(self, previous: Option<ProjectRecord>) -> ProjectRecord {
        let previous = previous.unwrap_or_default();
        ProjectRecord {
            tag_ids: self.tag_ids.unwrap_or(previous.tag_ids),
            id: self.id,
            name: self.name,
            showcase: self.showcase.or(previous.showcase),
            objective: self.objective.unwrap_or(previous.objective),
            contribution: self.contribution.unwrap_or(previous.contribution),
            result: self.result.unwrap_or(previous.result),
            methods: self.methods.unwrap_or(previous.methods),
            events: self.events.unwrap_or(previous.events),
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct ProjectEvent {
    /// Known precision only: year, month, day, or RFC 3339 with timezone. Empty means unknown.
    pub occurred: String,
    pub fact: String,
    pub source: String,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum ProductKind {
    Enterprise,
    Personal,
    Interactive,
}

#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct ProductLink {
    pub label: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct ProductShowcase {
    #[serde(default)]
    #[specta(optional)]
    pub documents: Option<ProductDocuments>,
    pub kind: ProductKind,
    pub summary: String,
    pub links: Vec<ProductLink>,
    pub published: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct ProductDocuments {
    pub introduction: Option<u32>,
    #[serde(default)]
    pub related: Vec<u32>,
}
impl ProductDocuments {
    fn ids(&self) -> impl Iterator<Item = u32> + '_ {
        self.introduction.into_iter().chain(self.related.iter().copied())
    }
    fn valid(&self) -> bool {
        let mut seen = HashSet::new();
        self.related.len() <= 100 && self.ids().all(|id| id > 0 && seen.insert(id))
    }
}
#[derive(Clone, Serialize, sqlx::FromRow, specta::Type, utoipa::ToSchema)]
pub struct ProductDocument {
    pub id: u32,
    pub title: String,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct PublicProduct {
    pub introduction: Option<ProductDocument>,
    pub related: Vec<ProductDocument>,
    pub id: String,
    pub name: String,
    pub kind: ProductKind,
    pub summary: String,
    pub links: Vec<ProductLink>,
}

#[utoipa::path(get,path="/api/pages/products",tag="pages",responses((status=200,body=Vec<PublicProduct>)))]
pub async fn products(State(state): State<AppState>) -> Result<Response, AppError> {
    if !enabled(&state.pool, "works").await? {
        return Ok(StatusCode::NOT_FOUND.into_response());
    }
    let register: ProjectRegister = read(&state.pool, KEY).await?;
    let ids: Vec<_> = register
        .projects
        .iter()
        .filter_map(|p| p.showcase.as_ref().filter(|s| s.published)?.documents.as_ref())
        .flat_map(ProductDocuments::ids)
        .collect();
    let ids = serde_json::to_string(&ids).map_err(anyhow::Error::from)?;
    let documents: HashMap<_, _> = sqlx::query_as::<_, ProductDocument>(
        "SELECT id,title FROM posts WHERE status='published' AND id IN (SELECT value FROM json_each(?))",
    )
    .bind(ids)
    .fetch_all(&state.pool)
    .await?
    .into_iter()
    .map(|d| (d.id, d))
    .collect();
    let items = register
        .projects
        .into_iter()
        .filter_map(|p| {
            let item = p.showcase.filter(|item| item.published)?;
            let refs = item.documents.unwrap_or_default();
            Some(PublicProduct {
                introduction: refs.introduction.and_then(|id| documents.get(&id).cloned()),
                related: refs.related.iter().filter_map(|id| documents.get(id).cloned()).collect(),
                id: p.id,
                name: p.name,
                kind: item.kind,
                summary: item.summary,
                links: item.links,
            })
        })
        .collect::<Vec<_>>();
    Ok(Json(items).into_response())
}

fn valid_time(s: &str) -> bool {
    if s.is_empty() {
        return true;
    }
    let bytes = s.as_bytes();
    let digits = |p: &[u8]| p.iter().all(u8::is_ascii_digit);
    match bytes.len() {
        4 => digits(bytes) && s != "0000",
        7 => {
            digits(&bytes[..4])
                && &bytes[..4] != b"0000"
                && bytes[4] == b'-'
                && digits(&bytes[5..])
                && (b"01".as_slice()..=b"12".as_slice()).contains(&&bytes[5..])
        }
        10 => NaiveDate::parse_from_str(s, "%Y-%m-%d").is_ok_and(|d| d.to_string() == s),
        _ => DateTime::parse_from_rfc3339(s).is_ok(),
    }
}

impl ProjectRegister {
    fn validate(&self) -> bool {
        let mut ids = HashSet::new();
        self.projects.len() <= 500
            && self.projects.iter().all(|p| {
                !p.id.is_empty()
                    && p.id.len() <= 64
                    && p.id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
                    && ids.insert(&p.id)
                    && !p.name.trim().is_empty()
                    && p.name.chars().count() <= 120
                    && [&p.objective, &p.contribution, &p.result, &p.methods]
                        .iter()
                        .all(|s| s.chars().count() <= 2000)
                    && p.showcase.as_ref().is_none_or(|s| {
                        s.summary.chars().count() <= 1500
                            && (!s.published
                                || !s.summary.trim().is_empty()
                                || s.documents.as_ref().is_some_and(|d| d.introduction.is_some()))
                            && s.documents.as_ref().is_none_or(ProductDocuments::valid)
                            && s.links.len() <= 12
                            && s.links.iter().all(|l| {
                                !l.label.trim().is_empty()
                                    && l.label.chars().count() <= 100
                                    && web_link(&l.url)
                            })
                    })
                    && p.events.len() <= 250
                    && p.events.iter().all(|e| {
                        valid_time(&e.occurred)
                            && !e.fact.trim().is_empty()
                            && e.fact.chars().count() <= 1000
                            && e.source.chars().count() <= 500
                    })
            })
    }
}

/// This is a projection of the private fields in the same register. The endpoint can never edit a showcase.
#[derive(PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ProjectFacts {
    pub objective: String,
    pub contribution: String,
    pub result: String,
    pub methods: String,
    pub events: Vec<ProjectEvent>,
}

#[derive(Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ProjectNotebook {
    pub revision: u32,
    pub id: String,
    pub name: String,
    pub facts: ProjectFacts,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct EditProjectFacts {
    pub revision: u32,
    pub facts: ProjectFacts,
}

impl ProjectRecord {
    fn facts(&self) -> ProjectFacts {
        ProjectFacts {
            objective: self.objective.clone(),
            contribution: self.contribution.clone(),
            result: self.result.clone(),
            methods: self.methods.clone(),
            events: self.events.clone(),
        }
    }
    fn notebook(&self, revision: u32) -> ProjectNotebook {
        ProjectNotebook { revision, id: self.id.clone(), name: self.name.clone(), facts: self.facts() }
    }
}

fn missing() -> Response {
    Problem::new("project_missing", "The project is no longer available").respond(StatusCode::NOT_FOUND)
}
fn conflict() -> Response {
    Problem::new("project_conflict", "Project register changed").respond(StatusCode::CONFLICT)
}

#[utoipa::path(get,path="/api/admin/projects/{id}/facts",tag="admin",security(("bearer"=[])),params(("id"=String,Path)),
    responses((status=200,body=ProjectNotebook),(status=404,description="Project not found")))]
pub async fn facts(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
) -> Result<Response, AppError> {
    let data = read::<ProjectRegister>(&state.pool, KEY).await?;
    Ok(data.projects.iter().find(|p| p.id == id).map_or_else(missing, |p| private(p.notebook(data.revision))))
}

#[utoipa::path(put,path="/api/admin/projects/{id}/facts",tag="admin",security(("bearer"=[])),params(("id"=String,Path)),request_body=EditProjectFacts,
    responses((status=200,body=ProjectNotebook),(status=404,description="Project not found"),(status=409,description="Conflicting revision")))]
pub async fn save_facts(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<String>,
    JsonBody(edit): JsonBody<EditProjectFacts>,
) -> Result<Response, AppError> {
    let mut data = read::<ProjectRegister>(&state.pool, KEY).await?;
    if data.revision != edit.revision {
        return Ok(conflict());
    }
    let Some(index) = data.projects.iter().position(|p| p.id == id) else { return Ok(missing()) };
    let record = &mut data.projects[index];
    if record.facts() == edit.facts {
        return Ok(private(record.notebook(data.revision)));
    }
    let Some(next) = edit.revision.checked_add(1) else { return Ok(conflict()) };
    record.objective = edit.facts.objective;
    record.contribution = edit.facts.contribution;
    record.result = edit.facts.result;
    record.methods = edit.facts.methods;
    record.events = edit.facts.events;
    data.revision = next;
    if !data.validate() {
        return Ok(Problem::new("project_invalid", "Invalid project record or event")
            .respond(StatusCode::BAD_REQUEST));
    }
    if !save_revision(&state.pool, KEY, edit.revision, &data).await? {
        return Ok(conflict());
    }
    Ok(private(data.projects[index].notebook(next)))
}

async fn tag_ids<'a>(db: impl sqlx::Executor<'a, Database = sqlx::Sqlite>) -> Result<HashSet<u32>, AppError> {
    Ok(sqlx::query_scalar("SELECT id FROM tags").fetch_all(db).await?.into_iter().collect())
}

#[utoipa::path(get, path = "/api/admin/projects", tag = "admin", security(("bearer" = [])),
    responses((status = 200, body = ProjectRegister), (status = 403, description = "Owner access required")))]
pub async fn get(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    let mut data = read::<ProjectRegister>(&state.pool, KEY).await?;
    let valid = tag_ids(&state.pool).await?;
    for project in &mut data.projects {
        project.tag_ids.retain(|id| valid.contains(id));
    }
    Ok(private(data))
}

#[utoipa::path(put, path = "/api/admin/projects", tag = "admin", request_body = RegisterEdit,
    security(("bearer" = [])), responses((status = 200, body = ProjectRegister),
    (status = 400, description = "Invalid project or event"), (status = 409, description = "Revision conflict")))]
pub async fn put(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(edits): JsonBody<RegisterEdit>,
) -> Result<Response, AppError> {
    let expected = edits.revision;
    let Some(next) = expected.checked_add(1) else { return Ok(conflict()) };
    let current: ProjectRegister = read(&state.pool, KEY).await?;
    if current.revision != expected {
        return Ok(conflict());
    }
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let valid = tag_ids(&mut *tx).await?;
    let mut previous: HashMap<_, _> = current.projects.into_iter().map(|p| (p.id.clone(), p)).collect();
    let mut added = HashSet::new();
    let mut to_publish = HashSet::new();
    let mut projects = Vec::with_capacity(edits.projects.len());
    for mut edit in edits.projects {
        let mut prior = previous.remove(&edit.id);
        if let Some(project) = &mut prior {
            project.tag_ids.retain(|id| valid.contains(id));
        }
        if let Some(showcase) = &mut edit.showcase {
            let was_public = prior.as_ref().and_then(|p| p.showcase.as_ref()).is_some_and(|s| s.published);
            let old = prior.as_mut().and_then(|p| p.showcase.as_mut()).and_then(|s| s.documents.take());
            let old_ids: HashSet<_> = old.iter().flat_map(ProductDocuments::ids).collect();
            if let Some(refs) = &showcase.documents {
                added.extend(refs.ids().filter(|id| !old_ids.contains(id)));
            } else {
                showcase.documents = old;
            }
            if showcase.published
                && let Some(refs) = &showcase.documents
            {
                to_publish.extend(refs.ids().filter(|id| !was_public || !old_ids.contains(id)));
            }
        }
        projects.push(edit.apply(prior));
    }
    let data = ProjectRegister { revision: next, projects };
    if !data.validate() {
        return Ok(Problem::new("project_invalid", "Invalid product or document links")
            .respond(StatusCode::BAD_REQUEST));
    }
    for project in &data.projects {
        let mut seen = HashSet::new();
        if project.tag_ids.iter().any(|id| !valid.contains(id) || !seen.insert(*id)) {
            return Ok(
                Problem::new("project_invalid", "Invalid project tag").respond(StatusCode::BAD_REQUEST)
            );
        }
    }
    let supplied = serde_json::to_string(&added).map_err(anyhow::Error::from)?;
    let count:u32=sqlx::query_scalar("SELECT COUNT(*) FROM posts WHERE status IN ('draft','scheduled','published') AND id IN (SELECT value FROM json_each(?))")
        .bind(supplied).fetch_one(&mut *tx).await?;
    if count as usize != added.len() {
        return Ok(Problem::new("project_invalid", "A selected document is no longer available")
            .respond(StatusCode::BAD_REQUEST));
    }
    // Older clients may keep links private. The resource picker opts into coordinated publication.
    if let Some(confirmation) = &edits.confirmed_resources
        && let Some(error) = super::resources::check_products(&mut tx, &to_publish, confirmation).await?
    {
        return Ok(error);
    }
    if !save_revision(&mut *tx, KEY, expected, &data).await? {
        return Ok(conflict());
    }
    tx.commit().await?;
    tokio::spawn(crate::revalidate::fire());
    Ok(private(data))
}
