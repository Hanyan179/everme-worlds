//! The source alias, external id and monotonic version survive client restarts.
//! Only a receipt is stored separately. Every write uses the normal content
//! writer and commits the receipt in that same SQLite transaction.
use super::{ResourceItem, conflict, invalid, item, private, write};
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody},
    handlers::{
        admin,
        profile_pages::{LibraryItem, ResourceKind, web_link},
        thoughts,
    },
    state::AppState,
    util::contains_credential,
};
use axum::{
    extract::{Query, State},
    response::Response,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use sqlx::{Sqlite, SqliteConnection, Transaction, types::Json};
use std::{collections::BTreeMap, fmt::Write as _};

#[derive(Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UploadSource {
    scope: String,
    external_id: String,
}

#[derive(Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UploadBookmark {
    kind: ResourceKind,
    #[serde(default)]
    url: String,
    #[serde(default)]
    author: String,
    #[serde(default)]
    note: String,
}

#[derive(Clone, Copy, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum UploadKind {
    Document,
    Thought,
    Resource,
    Image,
}
impl UploadKind {
    const fn name(self) -> &'static str {
        match self {
            Self::Document => "document",
            Self::Thought => "thought",
            Self::Resource => "resource",
            Self::Image => "image",
        }
    }
}

#[derive(Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UploadInput {
    source: UploadSource,
    #[specta(type = specta_typescript::Number)]
    source_version: i64,
    kind: UploadKind,
    #[specta(optional)]
    title: Option<String>,
    #[specta(optional)]
    content: Option<String>,
    #[specta(optional)]
    entry: Option<UploadBookmark>,
    #[specta(optional)]
    image_url: Option<String>,
    #[specta(optional)]
    category: Option<String>,
    #[specta(optional)]
    tags: Option<Vec<String>>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UploadSubmission {
    input: UploadInput,
    preview_id: String,
}

#[derive(Serialize, Deserialize, PartialEq, Eq, Clone)]
struct Stored {
    scope: String,
    external_id: String,
    source_version: i64,
    key: String,
    revision: u32,
    digest: String,
    preview_id: String,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum UploadState {
    Current,
    Edited,
    Unavailable,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct UploadReceipt {
    scope: String,
    external_id: String,
    #[specta(type = specta_typescript::Number)]
    source_version: i64,
    key: String,
    revision: u32,
    current_revision: Option<u32>,
    state: UploadState,
    received_at: String,
}

#[derive(Serialize, Clone, Copy, PartialEq, Eq, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum UploadAction {
    Create,
    Update,
    Unchanged,
    Conflict,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct UploadResult {
    action: UploadAction,
    reason: Option<String>,
    preview_id: Option<String>,
    receipt: Option<UploadReceipt>,
    committed: bool,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct UploadScene {
    id: String,
    name: String,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct UploadHistory {
    items: Vec<UploadReceipt>,
    /// Current membership, not a snapshot of the upload-time rule.
    scenes: BTreeMap<String, Vec<UploadScene>>,
    total: u32,
    page: u32,
    page_size: u32,
}
#[derive(Deserialize, utoipa::IntoParams)]
pub struct HistoryPage {
    page: Option<u32>,
    q: Option<String>,
    state: Option<String>,
    /// Exact, case-sensitive source identity, independent of the UI search.
    scope: Option<String>,
}

fn hash(value: &impl Serialize) -> Result<String, AppError> {
    let bytes = serde_json::to_vec(value).map_err(anyhow::Error::from)?;
    let digest = ring::digest::digest(&ring::digest::SHA256, &bytes);
    let mut text = String::with_capacity(64);
    for b in digest.as_ref() {
        write!(text, "{b:02x}").map_err(anyhow::Error::from)?;
    }
    Ok(text)
}

impl UploadSource {
    fn valid_id(s: &str, max: usize) -> bool {
        s.len() <= max
            && s.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)
            && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_:.".contains(&b))
            && !s.contains("..")
            && !contains_credential(s)
    }

    fn valid(&self) -> bool {
        Self::valid_id(&self.scope, 64) && Self::valid_id(&self.external_id, 160)
    }

    fn key(&self) -> Result<String, AppError> {
        Ok(format!("private_upload_{}", hash(self)?))
    }
}

fn label(s: &str, n: usize) -> bool {
    !s.trim().is_empty()
        && s.trim() == s
        && s.chars().count() <= n
        && !s.chars().any(char::is_control)
        && !contains_credential(s)
}

impl UploadInput {
    fn normalize(&mut self) -> bool {
        if !self.source.valid()
            || !(1..=9_007_199_254_740_991).contains(&self.source_version)
            || self.category.as_deref().is_some_and(|s| !label(s, 120))
        {
            return false;
        }
        if let Some(tags) = &mut self.tags {
            tags.sort();
            if tags.len() > 100
                || tags.windows(2).any(|p| p[0] == p[1])
                || tags.iter().any(|s| !label(s, 80) || s.contains(','))
            {
                return false;
            }
        }
        if let Some(title) = &mut self.title {
            *title = title.trim().to_owned();
            if !label(title, 180) {
                return false;
            }
        }
        if let Some(body) = &mut self.content {
            if matches!(self.kind, UploadKind::Thought) {
                *body = body.trim().to_owned();
            }
            if body.trim().is_empty()
                || body.contains('\0')
                || body.len() > 512 * 1024
                || contains_credential(body)
            {
                return false;
            }
        }
        let plain = self.entry.is_none() && self.image_url.is_none();
        match self.kind {
            UploadKind::Document => plain && self.title.is_some() && self.content.is_some(),
            UploadKind::Thought => plain && self.title.is_none() && self.content.is_some(),
            UploadKind::Resource => {
                self.title.is_some()
                    && self.content.is_none()
                    && self.image_url.is_none()
                    && self.entry.as_ref().is_some_and(|e| {
                        e.author.chars().count() <= 180
                            && e.note.chars().count() <= 1500
                            && ![&e.author, &e.note, &e.url]
                                .into_iter()
                                .any(|s| s.contains('\0') || contains_credential(s))
                            && ((matches!(e.kind, ResourceKind::Book) && e.url.is_empty())
                                || web_link(&e.url))
                    })
            }
            UploadKind::Image => {
                self.title.is_some()
                    && self.content.is_none()
                    && self.entry.is_none()
                    && self
                        .image_url
                        .as_deref()
                        .and_then(|s| s.strip_prefix("/api/manuscript-images/"))
                        .is_some_and(|id| {
                            id.len() == 32
                                && id.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
                        })
            }
        }
    }
}

impl Stored {
    // An older installation only recorded the shared list revision. Only
    // reuse an earlier version if the *complete* current draft recreates the
    // original upload digest, including every current label and entry field.
    fn matches_bookmark(&self, entry: LibraryItem, row: &ResourceItem) -> Result<bool, AppError> {
        if self.key != row.key
            || entry.published
            || row.status != "draft"
            || row.modified
            || self.revision == 0
            || self.revision > row.revision
        {
            return Ok(false);
        }
        let mut tags = row.tags.clone();
        tags.sort();
        let mut input = UploadInput {
            source: UploadSource { scope: self.scope.clone(), external_id: self.external_id.clone() },
            source_version: self.source_version,
            kind: UploadKind::Resource,
            title: Some(entry.title),
            entry: Some(UploadBookmark {
                kind: entry.kind,
                url: entry.url,
                author: entry.author,
                note: entry.note,
            }),
            category: row.category.clone(),
            tags: Some(tags),
            content: None,
            image_url: None,
        };
        if hash(&input)? == self.digest {
            return Ok(true);
        }
        // Both an omitted tag list and an explicit empty list are supported.
        if row.tags.is_empty() {
            input.tags = None;
            return Ok(hash(&input)? == self.digest);
        }
        Ok(false)
    }

    fn view(&self, date: String, current: Option<&ResourceItem>) -> UploadReceipt {
        self.with_status(date, current.map(|r| r.status.as_str()), current.map(|r| r.revision))
    }
    fn with_status(&self, date: String, status: Option<&str>, revision: Option<u32>) -> UploadReceipt {
        let state = match status {
            Some("draft") if revision == Some(self.revision) => UploadState::Current,
            Some("draft") => UploadState::Edited,
            _ => UploadState::Unavailable,
        };
        UploadReceipt {
            scope: self.scope.clone(),
            external_id: self.external_id.clone(),
            source_version: self.source_version,
            key: self.key.clone(),
            revision: self.revision,
            current_revision: revision,
            state,
            received_at: date,
        }
    }
}

/// Seed metadata once for pre-existing bookmarks. Never rewrite a source
/// receipt, a user entry, or a version already assigned by the new writer.
pub async fn initialize_bookmarks(pool: &sqlx::SqlitePool) -> Result<(), AppError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let entries = sqlx::query_scalar::<_, Json<LibraryItem>>(
        "SELECT json(j.value) FROM page_content p,json_each(p.value,'$.items') j
         LEFT JOIN resource_meta m ON m.key='resource:'||(j.value->>'$.id')
         WHERE p.key='reading_library' AND m.bookmark_revision IS NULL",
    )
    .fetch_all(&mut *tx)
    .await?;
    for Json(entry) in entries {
        let key = format!("resource:{}", entry.id);
        let Some(row) = item(&mut tx, &key).await? else { continue };
        let mut revision = row.revision;
        let mut updated = row.updated_at.clone();
        if let Some((Json(source), date)) = source_for_item(&mut tx, &key).await?
            && source.matches_bookmark(entry, &row)?
        {
            revision = source.revision;
            updated = date;
        }
        sqlx::query(
            "INSERT INTO resource_meta(key,bookmark_revision,bookmark_updated_at) VALUES(?,?,?)
             ON CONFLICT(key) DO UPDATE SET bookmark_revision=excluded.bookmark_revision,
                bookmark_updated_at=excluded.bookmark_updated_at WHERE bookmark_revision IS NULL",
        )
        .bind(key)
        .bind(revision)
        .bind(updated)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

async fn stored(conn: &mut SqliteConnection, key: &str) -> Result<Option<(Json<Stored>, String)>, AppError> {
    Ok(sqlx::query_as("SELECT value,updated_at FROM page_content WHERE key=?")
        .bind(key)
        .fetch_optional(conn)
        .await?)
}

async fn source_for_item(
    conn: &mut SqliteConnection,
    key: &str,
) -> Result<Option<(Json<Stored>, String)>, AppError> {
    Ok(sqlx::query_as(
        "SELECT value,updated_at FROM page_content WHERE key GLOB 'private_upload_*' AND value->>'$.key'=? LIMIT 1"
    ).bind(key).fetch_optional(conn).await?)
}

pub(super) async fn for_item(
    conn: &mut SqliteConnection,
    row: &ResourceItem,
) -> Result<Option<UploadReceipt>, AppError> {
    let source = source_for_item(conn, &row.key).await?;
    Ok(source.map(|(Json(s), date)| s.view(date, Some(row))))
}

#[utoipa::path(post,path="/api/admin/resources/uploads/lookup",tag="admin",security(("bearer"=[])),request_body=UploadSource,responses((status=200,body=Option<UploadReceipt>)))]
pub async fn lookup(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(source): JsonBody<UploadSource>,
) -> Result<Response, AppError> {
    if !source.valid() {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin().await?;
    let value = if let Some((Json(s), date)) = stored(&mut tx, &source.key()?).await? {
        Some(s.view(date, item(&mut tx, &s.key).await?.as_ref()))
    } else {
        None
    };
    tx.commit().await?;
    Ok(private(value))
}

#[utoipa::path(get,path="/api/admin/resources/uploads",tag="admin",params(HistoryPage),security(("bearer"=[])),responses((status=200,body=UploadHistory)))]
pub async fn history(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(q): Query<HistoryPage>,
) -> Result<Response, AppError> {
    const FILTER: &str=" FROM page_content p LEFT JOIN owner_resource_catalog r ON r.key=p.value->>'$.key'
        WHERE p.key GLOB 'private_upload_*'
        AND (?1='' OR instr(lower(p.value->>'$.scope'),lower(?1))>0 OR instr(lower(p.value->>'$.external_id'),lower(?1))>0)
        AND (?2='' OR ?2=CASE WHEN r.status IS NOT 'draft' THEN 'unavailable'
        WHEN r.revision=p.value->>'$.revision' THEN 'current' ELSE 'edited' END)
        AND (?3 IS NULL OR p.value->>'$.scope'=?3)";
    let term = q.q.as_deref().unwrap_or_default().trim();
    let filter = q.state.as_deref().unwrap_or_default();
    let scope = q.scope.as_deref();
    if !matches!(filter, "" | "current" | "edited" | "unavailable")
        || scope.is_some_and(|s| !UploadSource::valid_id(s, 64))
        || term.len() > 160
        || contains_credential(term)
    {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin().await?;
    let count = format!("SELECT count(*){FILTER}");
    let total: u32 = sqlx::query_scalar(sqlx::AssertSqlSafe(count.as_str()))
        .bind(term)
        .bind(filter)
        .bind(scope)
        .fetch_one(&mut *tx)
        .await?;
    let page_size = 10;
    let page = q.page.unwrap_or(1).clamp(1, total.div_ceil(page_size).max(1));
    let query = format!(
        "SELECT p.value,p.updated_at,r.status,r.revision{FILTER} ORDER BY p.updated_at DESC,p.rowid DESC LIMIT ?4 OFFSET ?5"
    );
    let sources = sqlx::query_as::<_, (Json<Stored>, String, Option<String>, Option<u32>)>(
        sqlx::AssertSqlSafe(query.as_str()),
    )
    .bind(term)
    .bind(filter)
    .bind(scope)
    .bind(page_size)
    .bind((page - 1) * page_size)
    .fetch_all(&mut *tx)
    .await?;
    let mut items = Vec::with_capacity(sources.len());
    let mut scenes = BTreeMap::new();
    for (Json(s), date, status, revision) in sources {
        if status.as_deref().is_some_and(|state| state != "trashed") {
            scenes.insert(s.key.clone(), Vec::new());
        }
        items.push(s.with_status(date, status.as_deref(), revision));
    }
    if !scenes.is_empty() {
        super::studio::each_membership(&mut tx, |key, id, name| {
            if let Some(rows) = scenes.get_mut(key) {
                rows.push(UploadScene { id: id.to_owned(), name: name.to_owned() });
            }
        })
        .await?;
    }
    tx.commit().await?;
    Ok(private(UploadHistory { items, scenes, total, page, page_size }))
}

// Bind the reviewed category and tags to their current ids. Renaming or
// recreating a label between preview and submit invalidates that preview.
async fn assignments(
    conn: &mut SqliteConnection,
    category: Option<&str>,
    tags: &[String],
) -> Result<Option<Vec<i64>>, AppError> {
    let mut ids: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM tags WHERE name IN (SELECT value FROM json_each(?)) ORDER BY name",
    )
    .bind(Json(tags))
    .fetch_all(&mut *conn)
    .await?;
    if ids.len() != tags.len() {
        return Ok(None);
    }
    if let Some(name) = category {
        let Some(id) = sqlx::query_scalar::<_, i64>("SELECT id FROM categories WHERE name=?")
            .bind(name)
            .fetch_optional(conn)
            .await?
        else {
            return Ok(None);
        };
        ids.push(id);
    }
    Ok(Some(ids))
}

pub(in crate::handlers) struct Commit {
    slot: String,
    previous: Option<Stored>,
    next: Stored,
    labels: Vec<i64>,
    category: Option<String>,
    tags: Option<Vec<String>>,
}

impl Commit {
    // Called only by the ordinary draft writers, before they would commit.
    // The original status/revision is also checked by each writer.
    pub(in crate::handlers) async fn finish(
        self,
        mut tx: Transaction<'_, Sqlite>,
        key: &str,
    ) -> Result<Response, AppError> {
        let Self { slot, previous, mut next, labels, category, tags } = self;
        let old = stored(&mut tx, &slot).await?.map(|(Json(v), _)| v);
        if old != previous
            || old.as_ref().is_some_and(|v| v.key != key)
            || assignments(&mut tx, category.as_deref(), tags.as_deref().unwrap_or_default()).await?.as_ref()
                != Some(&labels)
        {
            return Ok(conflict());
        }
        let Some(row) = item(&mut tx, key).await? else { return Ok(conflict()) };
        if row.status != "draft"
            || category.as_ref().is_some_and(|v| row.category.as_ref() != Some(v))
            || tags.is_some_and(|t| {
                let mut actual = row.tags.clone();
                actual.sort();
                actual != t
            })
        {
            return Ok(conflict());
        }
        next.key = key.to_owned();
        next.revision = row.revision;
        let date:String=sqlx::query_scalar(
            "INSERT INTO page_content(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=datetime('now') RETURNING updated_at")
            .bind(slot).bind(Json(&next)).fetch_one(&mut *tx).await?;
        tx.commit().await?;
        let action = if old.is_some() { UploadAction::Update } else { UploadAction::Create };
        Ok(private(UploadResult {
            action,
            committed: true,
            preview_id: None,
            reason: None,
            receipt: Some(next.view(date, Some(&row))),
        }))
    }
}

async fn assess(
    conn: &mut SqliteConnection,
    input: &UploadInput,
) -> Result<(UploadResult, Option<Commit>), AppError> {
    let slot = input.source.key()?;
    let digest = hash(input)?;
    let mut plan = UploadResult {
        action: UploadAction::Create,
        reason: None,
        preview_id: None,
        receipt: None,
        committed: false,
    };
    let mut previous = None;
    if let Some((Json(old), date)) = stored(conn, &slot).await? {
        let current = item(conn, &old.key).await?;
        let seen = old.view(date, current.as_ref());
        let issue = if !old.key.starts_with(&format!("{}:", input.kind.name())) {
            Some("kind_changed")
        } else if matches!(seen.state, UploadState::Unavailable) {
            Some("unavailable")
        } else if matches!(seen.state, UploadState::Edited) {
            Some("edited")
        } else if input.source_version < old.source_version {
            Some("older_version")
        } else if input.source_version == old.source_version && old.digest != digest {
            Some("version_mismatch")
        } else if input.image_url.as_ref().is_some_and(|url| current.as_ref().is_none_or(|r| r.url != *url)) {
            Some("image_changed")
        } else {
            None
        };
        plan.receipt = Some(seen);
        if let Some(reason) = issue {
            plan.action = UploadAction::Conflict;
            plan.reason = Some(reason.to_owned());
            return Ok((plan, None));
        }
        if input.source_version == old.source_version {
            plan.action = UploadAction::Unchanged;
            plan.preview_id = Some(old.preview_id);
            return Ok((plan, None));
        }
        plan.action = UploadAction::Update;
        previous = Some(old);
    } else if let Some(url) = &input.image_url {
        let free:bool=sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM manuscript_images WHERE '/api/manuscript-images/'||id=?1)
             AND NOT EXISTS(SELECT 1 FROM resource_assets WHERE url=?1)
             AND NOT EXISTS(SELECT 1 FROM posts p JOIN manuscript_image_uses u ON u.post_id=p.id WHERE p.status='published' AND '/api/manuscript-images/'||u.image_id=?1)
             AND NOT EXISTS(SELECT 1 FROM thoughts t JOIN thought_images i ON i.thought_id=t.id WHERE t.status='published' AND i.url=?1)")
            .bind(url).fetch_one(&mut *conn).await?;
        if !free {
            plan.action = UploadAction::Conflict;
            plan.reason = Some("image_unavailable".to_owned());
            return Ok((plan, None));
        }
    }
    let Some(labels) =
        assignments(conn, input.category.as_deref(), input.tags.as_deref().unwrap_or_default()).await?
    else {
        plan.action = UploadAction::Conflict;
        plan.reason = Some("missing_label".to_owned());
        return Ok((plan, None));
    };
    let preview_id = hash(&(&digest, &previous, &labels))?;
    plan.preview_id = Some(preview_id.clone());
    let next = Stored {
        scope: input.source.scope.clone(),
        external_id: input.source.external_id.clone(),
        source_version: input.source_version,
        key: String::new(),
        revision: 0,
        digest,
        preview_id,
    };
    Ok((
        plan,
        Some(Commit {
            slot,
            previous,
            next,
            labels,
            category: input.category.clone(),
            tags: input.tags.clone(),
        }),
    ))
}

#[utoipa::path(post,path="/api/admin/resources/uploads/plan",tag="admin",security(("bearer"=[])),request_body=UploadInput,responses((status=200,body=UploadResult),(status=400,description="Invalid source or draft")))]
pub async fn plan(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(mut input): JsonBody<UploadInput>,
) -> Result<Response, AppError> {
    if !input.normalize() {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin().await?;
    let (plan, _) = assess(&mut tx, &input).await?;
    tx.commit().await?;
    Ok(private(plan))
}

#[utoipa::path(post,path="/api/admin/resources/uploads",tag="admin",security(("bearer"=[])),request_body=UploadSubmission,responses((status=200,body=UploadResult),(status=409,description="Upload changed, inspect the receipt")))]
pub async fn save(
    State(state): State<AppState>,
    owner: OwnerAuth,
    JsonBody(UploadSubmission { mut input, preview_id }): JsonBody<UploadSubmission>,
) -> Result<Response, AppError> {
    if !input.normalize() {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin().await?;
    let (mut plan, commit) = assess(&mut tx, &input).await?;
    tx.commit().await?;
    if plan.preview_id.as_ref() != Some(&preview_id) {
        return Ok(conflict());
    }
    if plan.action == UploadAction::Unchanged {
        plan.committed = true;
        plan.preview_id = None;
        return Ok(private(plan));
    }
    let Some(commit) = commit else { return Ok(conflict()) };
    let prior = commit.previous.as_ref().map(|v| super::Version { key: v.key.clone(), revision: v.revision });
    if matches!(input.kind, UploadKind::Resource | UploadKind::Image) {
        let title = input.title.unwrap_or_default();
        let entry = input.entry.map(|e| LibraryItem {
            id: String::new(),
            title: title.clone(),
            kind: e.kind,
            author: e.author,
            note: e.note,
            url: e.url,
            published: false,
        });
        let data = write::Save {
            title,
            entry,
            image_url: input.image_url,
            category: input.category.map(Some),
            tags: input.tags,
            target: prior,
        };
        return write::write_asset(state, owner, axum::http::HeaderMap::new(), data, Some(commit)).await;
    }
    let mut fields = Map::<String, Value>::new();
    fields.insert("content".into(), json!(input.content));
    if let Some(tags) = input.tags {
        fields.insert("tags".into(), json!(tags));
    }
    if let Some(category) = input.category {
        fields.insert("category".into(), json!(category));
    }
    let id = if let Some(ref target) = prior {
        fields.insert("expected_revision".into(), json!(target.revision));
        fields.insert("save_working_copy".into(), json!(true));
        let Some((_, id)) = target.key.split_once(':') else { return Ok(conflict()) };
        Some(id.parse::<i64>().map_err(anyhow::Error::from)?)
    } else {
        fields.insert("status".into(), json!("draft"));
        None
    };
    if matches!(input.kind, UploadKind::Document) {
        fields.insert("title".into(), json!(input.title));
        fields.insert("format".into(), json!("markdown"));
        return Ok(if let Some(id) = id {
            admin::update_post(
                state,
                crate::auth::PostAdminAuth(owner.0.role == "OWNER"),
                id,
                fields,
                Some(commit),
            )
            .await
        } else {
            admin::create_post(state, fields, false, None, true, None, Some(commit)).await
        });
    }
    let draft = serde_json::from_value(Value::Object(fields)).map_err(anyhow::Error::from)?;
    Ok(if let Some(id) = id {
        thoughts::update_thought(state, id.to_string(), crate::auth::AdminAuth(owner.0), draft, Some(commit))
            .await
    } else {
        thoughts::create_thought(state, draft, &owner.0, None, Some(commit)).await
    })
}
