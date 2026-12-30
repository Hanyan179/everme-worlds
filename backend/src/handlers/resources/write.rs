use super::{ResourceItem, Version, check_dependencies, conflict, drafts, invalid, item};
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody},
    handlers::{
        document_photos,
        profile_pages::{Library, LibraryItem, ResourceKind, private, save_revision, web_link},
        tags::{TaggedContent, replace_tags},
    },
    state::AppState,
};
use axum::{extract::State, response::Response};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{SqliteConnection, types::Json};
use std::collections::HashSet;

#[derive(Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Save {
    /// Leave out to keep the category. Explicit null clears it.
    #[serde(
        default,
        deserialize_with = "crate::handlers::categories::optional_change",
        skip_serializing_if = "Option::is_none"
    )]
    #[allow(clippy::option_option, reason = "A missing update preserves the assignment and null clears it")]
    #[specta(optional, type = Option<String>)]
    pub(super) category: Option<Option<String>>,
    /// Omitted by legacy clients. An explicit empty list clears the assignment.
    #[serde(default)]
    pub(super) tags: Option<Vec<String>>,
    pub(super) target: Option<Version>,
    pub(super) entry: Option<LibraryItem>,
    pub(super) image_url: Option<String>,
    pub(super) title: String,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
enum Action {
    Category,
    AddTags,
    RemoveTags,
    Trash,
    Restore,
    Withdraw,
    Publish,
}
#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Batch {
    action: Action,
    items: Vec<Version>,
    category: Option<String>,
    tags: Option<Vec<String>>,
    confirmed_resources: Option<Vec<Version>>,
}

pub(in crate::handlers) async fn library(conn: &mut SqliteConnection) -> Result<Library, AppError> {
    let current: Option<Json<Library>> =
        sqlx::query_scalar("SELECT value FROM page_content WHERE key='reading_library'")
            .fetch_optional(conn)
            .await?;
    Ok(current.map(|d| d.0).unwrap_or_default())
}
// Reuse the list's monotonic counter, but only stamp entries changed in
// this transaction. A sibling's edit must not invalidate a source receipt.
pub(in crate::handlers) async fn stamp_bookmarks(
    conn: &mut SqliteConnection,
    ids: &[&str],
    revision: u32,
) -> Result<(), AppError> {
    sqlx::query(
        "INSERT INTO resource_meta(key,bookmark_revision,bookmark_updated_at)
         SELECT 'resource:'||value,?,CURRENT_TIMESTAMP FROM json_each(?) WHERE true
         ON CONFLICT(key) DO UPDATE SET bookmark_revision=excluded.bookmark_revision,
             bookmark_updated_at=excluded.bookmark_updated_at",
    )
    .bind(revision)
    .bind(Json(ids))
    .execute(conn)
    .await?;
    Ok(())
}

pub(super) async fn store_library(
    conn: &mut SqliteConnection,
    data: &mut Library,
    changed: &[&str],
) -> Result<(), AppError> {
    let revision = data.revision;
    data.revision =
        revision.checked_add(1).ok_or_else(|| anyhow::anyhow!("Library revision limit reached"))?;
    if !save_revision(&mut *conn, "reading_library", revision, data).await? {
        return Err(anyhow::anyhow!("Library conflict").into());
    }
    stamp_bookmarks(conn, changed, data.revision).await
}
async fn clear_edit(conn: &mut SqliteConnection, key: &str) -> Result<(), AppError> {
    sqlx::query("DELETE FROM resource_edits WHERE key=?").bind(key).execute(conn).await?;
    Ok(())
}

pub(super) async fn valid_tags(conn: &mut SqliteConnection, names: &[String]) -> Result<bool, AppError> {
    let known: u32 =
        sqlx::query_scalar("SELECT count(*) FROM tags WHERE name IN (SELECT value FROM json_each(?))")
            .bind(Json(names))
            .fetch_one(conn)
            .await?;
    Ok(known as usize == names.len())
}

pub(super) async fn change_category(
    conn: &mut SqliteConnection,
    key: &str,
    name: Option<&str>,
) -> Result<bool, AppError> {
    let category = if let Some(name) = name {
        let Some(id) = sqlx::query_scalar::<_, i64>("SELECT id FROM categories WHERE name=?")
            .bind(name)
            .fetch_optional(&mut *conn)
            .await?
        else {
            return Ok(false);
        };
        Some(id)
    } else {
        None
    };
    sqlx::query(
        "INSERT INTO resource_meta(key,category_id) VALUES(?,?)
        ON CONFLICT(key) DO UPDATE SET category_id=excluded.category_id",
    )
    .bind(key)
    .bind(category)
    .execute(&mut *conn)
    .await?;
    Ok(true)
}

pub(super) async fn assign_tags(
    conn: &mut SqliteConnection,
    key: &str,
    tags: &[String],
) -> Result<(), AppError> {
    if let Some(id) = key.strip_prefix("recording:") {
        super::recordings::analysis::manual_tags(conn, id, tags).await?;
    }
    sqlx::query("DELETE FROM resource_tags WHERE key=?").bind(key).execute(&mut *conn).await?;
    sqlx::query("INSERT INTO resource_tags(key,tag_id) SELECT ?,id FROM tags WHERE name IN (SELECT value FROM json_each(?))")
        .bind(key).bind(Json(tags)).execute(&mut *conn).await?;
    Ok(())
}

#[utoipa::path(post,path="/api/admin/resources",tag="admin",params(("Idempotency-Key"=Option<String>,Header,description="Stable UUID for a create retry")),request_body=Save,security(("bearer"=[])),responses((status=200,body=ResourceItem),(status=409,description="Changed resource")))]
pub async fn save(
    State(state): State<AppState>,
    owner: OwnerAuth,
    headers: axum::http::HeaderMap,
    JsonBody(input): JsonBody<Save>,
) -> Result<Response, AppError> {
    write_asset(state, owner, headers, input, None).await
}

pub(super) async fn write_asset(
    state: AppState,
    owner: OwnerAuth,
    headers: axum::http::HeaderMap,
    input: Save,
    upload: Option<super::uploads::Commit>,
) -> Result<Response, AppError> {
    let title = input.title.trim();
    if title.is_empty() || title.chars().count() > 180 || title.chars().any(char::is_control) {
        return Ok(invalid());
    }
    if input.image_url.as_deref().is_some_and(|url| url.starts_with("/uploads/")) {
        document_photos::update_index(&state.pool).await?;
    }
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let receipt = match super::Creation::from_headers(&headers, "asset", owner.0.db_user_id, &input) {
        Ok(v) => v,
        Err(response) => return Ok(*response),
    };
    if let Some(request) = &receipt {
        if input.target.is_some() {
            return Ok(invalid());
        }
        if let Some(response) = request.replay(&mut tx).await? {
            return Ok(response);
        }
    }
    let previous = if let Some(version) = input.target {
        let Some(current) = item(&mut tx, &version.key).await? else { return Ok(conflict()) };
        if current.revision != version.revision || current.status == "trashed" {
            return Ok(conflict());
        }
        Some(current)
    } else {
        None
    };
    let id = previous.as_ref().map_or_else(|| format!("{:032x}", rand::random::<u128>()), |r| r.id.clone());
    let key = if let Some(mut entry) = input.entry {
        if previous.as_ref().is_some_and(|r| r.kind != "resource")
            || input.image_url.is_some()
            || entry.author.chars().count() > 180
            || entry.note.chars().count() > 1500
            || !(web_link(&entry.url) || (entry.url.is_empty() && matches!(entry.kind, ResourceKind::Book)))
        {
            return Ok(invalid());
        }
        let key = format!("resource:{id}");
        let mut data = library(&mut tx).await?;
        entry.id.clone_from(&id);
        entry.title = title.into();
        entry.published = false;
        if let Some(stored) = data.items.iter_mut().find(|v| v.id == entry.id) {
            if stored.published {
                let mut draft = json!(entry);
                draft["summary"] = json!(entry.note);
                draft["content"] = json!(entry.author);
                drafts::store(&mut tx, &key, &draft).await?;
            } else {
                *stored = entry;
            }
        } else {
            if data.items.len() >= 500 {
                return Ok(invalid());
            }
            data.items.insert(0, entry);
        }
        store_library(&mut tx, &mut data, &[&id]).await?;
        key
    } else {
        let key = format!("image:{id}");
        if let Some(row) = previous {
            if row.kind != "image" || input.image_url.as_ref().is_some_and(|url| *url != row.url) {
                return Ok(invalid());
            }
            if row.status == "published" {
                drafts::store(&mut tx, &key, &json!({"title":title})).await?;
            }
            sqlx::query("UPDATE resource_assets SET title=CASE WHEN published THEN title ELSE ? END,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?")
                .bind(title).bind(&id).execute(&mut *tx).await?;
        } else {
            let Some(url) = input.image_url else { return Ok(invalid()) };
            let known:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM manuscript_images WHERE '/api/manuscript-images/'||id=?1 UNION ALL SELECT 1 FROM document_photos WHERE url=?1 AND url LIKE '/uploads/%')")
                .bind(&url).fetch_one(&mut *tx).await?;
            if !known {
                return Ok(invalid());
            }
            // Promotion never opens a private file or breaks an already public URL.
            let inserted=sqlx::query("INSERT OR IGNORE INTO resource_assets(id,url,title,published)
                SELECT ?1,?2,?3,EXISTS(SELECT 1 FROM posts p JOIN manuscript_image_uses u ON u.post_id=p.id WHERE p.status='published' AND '/api/manuscript-images/'||u.image_id=?2
                UNION ALL SELECT 1 FROM posts p JOIN document_photos d ON d.post_id=p.id WHERE p.status='published' AND d.url=?2 AND d.url LIKE '/uploads/%'
                UNION ALL SELECT 1 FROM thoughts t JOIN thought_images i ON i.thought_id=t.id WHERE t.status='published' AND i.url=?2)")
                .bind(&id).bind(url).bind(title).execute(&mut *tx).await?;
            if inserted.rows_affected() != 1 {
                return Ok(conflict());
            }
        }
        key
    };
    if let Some(category) = &input.category
        && !change_category(&mut tx, &key, category.as_deref()).await?
    {
        return Ok(invalid());
    }
    if let Some(tags) = input.tags {
        if tags.len() > 100 || !valid_tags(&mut tx, &tags).await? {
            return Ok(invalid());
        }
        sqlx::query("INSERT OR IGNORE INTO resource_meta(key) VALUES(?)")
            .bind(&key)
            .execute(&mut *tx)
            .await?;
        assign_tags(&mut tx, &key, &tags).await?;
    }
    let result = item(&mut tx, &key).await?.ok_or_else(|| anyhow::anyhow!("Resource not indexed"))?;
    if let Some(request) = receipt {
        // The private creation contract cannot promote an already-public attachment.
        if result.status != "draft" {
            return Ok(conflict());
        }
        request.record(&mut tx, &key).await?;
    }
    if let Some(source) = upload {
        return source.finish(tx, &key).await;
    }
    tx.commit().await?;
    Ok(private(result))
}

fn updated_tags(row: &ResourceItem, body: &Batch) -> Vec<String> {
    let mut tags = row.tags.clone();
    if let Some(changes) = &body.tags {
        for name in changes {
            if matches!(body.action, Action::AddTags) && !tags.contains(name) {
                tags.push(name.clone());
            }
            if matches!(body.action, Action::RemoveTags) {
                tags.retain(|s| s != name);
            }
        }
    }
    tags
}

async fn metadata(
    conn: &mut SqliteConnection,
    row: &ResourceItem,
    body: &Batch,
    category: Option<i64>,
) -> Result<(), AppError> {
    let tags = updated_tags(row, body);
    if matches!(row.kind.as_str(), "document" | "thought") {
        let id = row.id.parse::<i64>().map_err(anyhow::Error::from)?;
        let document = row.kind == "document";
        if row.status == "published" {
            let mut data = if let Some(edit) = drafts::pending(conn, &row.key).await? {
                edit
            } else {
                drafts::capture(conn, &row.key, id).await?
            };
            if matches!(body.action, Action::Category) {
                data["category"] = json!(body.category);
            }
            data["tags"] = json!(tags);
            drafts::store(conn, &row.key, &data).await?;
        } else if matches!(body.action, Action::Category) {
            if document {
                sqlx::query("UPDATE posts SET category=? WHERE id=?")
                    .bind(&body.category)
                    .bind(id)
                    .execute(&mut *conn)
                    .await?;
            } else {
                sqlx::query("UPDATE thoughts SET category_id=? WHERE id=?")
                    .bind(category)
                    .bind(id)
                    .execute(&mut *conn)
                    .await?;
            }
        } else {
            replace_tags(
                conn,
                if document { TaggedContent::Post(id) } else { TaggedContent::Thought(id) },
                &tags,
            )
            .await?;
        }
        let sql = match (document, row.status.as_str()) {
            (true, "published") => "UPDATE posts SET content_revision=content_revision+1 WHERE id=?",
            (false, "published") => "UPDATE thoughts SET review_revision=review_revision+1 WHERE id=?",
            (true, _) => "UPDATE posts SET updated_at=CURRENT_TIMESTAMP WHERE id=?",
            (false, _) => {
                "UPDATE thoughts SET updated_at=CURRENT_TIMESTAMP,review_revision=review_revision+1 WHERE id=?"
            }
        };
        sqlx::query(sql).bind(id).execute(conn).await?;
    } else {
        sqlx::query("INSERT OR IGNORE INTO resource_meta(key) VALUES(?)")
            .bind(&row.key)
            .execute(&mut *conn)
            .await?;
        if matches!(body.action, Action::Category) {
            sqlx::query("UPDATE resource_meta SET category_id=? WHERE key=?")
                .bind(category)
                .bind(&row.key)
                .execute(&mut *conn)
                .await?;
        } else {
            assign_tags(conn, &row.key, &tags).await?;
        }
        if row.kind == "recording" {
            super::recordings::touch(conn, &row.id).await?;
        } else if row.kind == "image" {
            sqlx::query(
                "UPDATE resource_assets SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?",
            )
            .bind(&row.id)
            .execute(conn)
            .await?;
        }
    }
    Ok(())
}

async fn transition(
    conn: &mut SqliteConnection,
    row: &ResourceItem,
    action: &Action,
    entries: &mut Library,
) -> Result<Option<Response>, AppError> {
    let trash = matches!(action, Action::Trash);
    let publish = matches!(action, Action::Publish);
    let status = if publish { "published" } else { "draft" };
    if row.kind != "document" && (trash || matches!(action, Action::Restore)) {
        sqlx::query(
            "INSERT INTO resource_meta(key,trashed_at) VALUES(?,CASE WHEN ? THEN CURRENT_TIMESTAMP END)
        ON CONFLICT(key) DO UPDATE SET trashed_at=excluded.trashed_at",
        )
        .bind(&row.key)
        .bind(trash)
        .execute(&mut *conn)
        .await?;
    }
    match row.kind.as_str() {
        "recording" if matches!(action, Action::Trash | Action::Restore) => {
            super::recordings::touch(conn, &row.id).await?;
        }
        "document" | "thought" => {
            if let Some(error) = drafts::materialize(conn, row).await? {
                return Ok(Some(error));
            }
            if row.kind == "document" {
                sqlx::query("UPDATE posts SET status=?,trashed_at=CASE WHEN ? THEN CURRENT_TIMESTAMP END,trashed_from=CASE WHEN ? THEN 'draft' END,
                    publish_at=NULL,newsletter_pending=0,updated_at=CURRENT_TIMESTAMP WHERE id=?")
                    .bind(if trash{"trashed"}else{status}).bind(trash).bind(trash).bind(&row.id).execute(&mut *conn).await?;
            } else {
                sqlx::query("UPDATE thoughts SET status=?,edited=1,updated_at=CURRENT_TIMESTAMP WHERE id=?")
                    .bind(status)
                    .bind(&row.id)
                    .execute(&mut *conn)
                    .await?;
            }
        }
        "resource" => {
            let Some(entry) = entries.items.iter_mut().find(|v| v.id == row.id) else {
                return Ok(Some(conflict()));
            };
            if let Some(edit) = drafts::pending(conn, &row.key).await? {
                *entry = serde_json::from_value(edit).map_err(anyhow::Error::from)?;
            }
            entry.published = publish;
            clear_edit(conn, &row.key).await?;
        }
        "image" => {
            sqlx::query("UPDATE resource_assets SET title=?,published=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?")
                .bind(&row.title).bind(publish).bind(&row.id).execute(&mut *conn).await?;
            clear_edit(conn, &row.key).await?;
        }
        _ => return Ok(Some(invalid())),
    }
    Ok(None)
}

#[utoipa::path(post,path="/api/admin/resources/batch",tag="admin",request_body=Batch,security(("bearer"=[])),responses((status=200,description="Atomic update"),(status=409,description="Stale selection or publication confirmation required")))]
pub async fn batch(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(body): JsonBody<Batch>,
) -> Result<Response, AppError> {
    apply(state, body, Mode::Admin).await
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub enum Organization {
    Category { items: Vec<Version>, category: String },
    ClearCategory { items: Vec<Version> },
    AddTags { items: Vec<Version>, tags: Vec<String> },
    RemoveTags { items: Vec<Version>, tags: Vec<String> },
}

impl From<Organization> for Batch {
    fn from(input: Organization) -> Self {
        let (action, items, category, tags) = match input {
            Organization::Category { items, category } => (Action::Category, items, Some(category), None),
            Organization::ClearCategory { items } => (Action::Category, items, None, None),
            Organization::AddTags { items, tags } => (Action::AddTags, items, None, Some(tags)),
            Organization::RemoveTags { items, tags } => (Action::RemoveTags, items, None, Some(tags)),
        };
        Self { action, items, category, tags, confirmed_resources: None }
    }
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct OrganizationChange {
    key: String,
    revision: u32,
    before_category: Option<String>,
    category: Option<String>,
    before_tags: Vec<String>,
    tags: Vec<String>,
    changed: bool,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct OrganizationReport {
    changes: Vec<OrganizationChange>,
    updated: u32,
    verified: bool,
}

#[utoipa::path(post,path="/api/admin/resources/organize/plan",tag="admin",request_body=Organization,security(("bearer"=[])),responses((status=200,body=OrganizationReport),(status=409,description="Changed or non-draft selection")))]
pub async fn plan(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(input): JsonBody<Organization>,
) -> Result<Response, AppError> {
    apply(state, input.into(), Mode::Plan).await
}

#[utoipa::path(post,path="/api/admin/resources/organize",tag="admin",request_body=Organization,security(("bearer"=[])),responses((status=200,body=OrganizationReport),(status=409,description="Changed or non-draft selection")))]
pub async fn organize(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(input): JsonBody<Organization>,
) -> Result<Response, AppError> {
    apply(state, input.into(), Mode::Private).await
}

#[derive(PartialEq, Eq, Clone, Copy)]
enum Mode {
    Admin,
    Plan,
    Private,
}

fn changes_for(row: &ResourceItem, body: &Batch) -> OrganizationChange {
    let category =
        if matches!(body.action, Action::Category) { body.category.clone() } else { row.category.clone() };
    let tags = updated_tags(row, body);
    OrganizationChange {
        key: row.key.clone(),
        revision: row.revision,
        before_category: row.category.clone(),
        before_tags: row.tags.clone(),
        changed: category != row.category || tags != row.tags,
        category,
        tags,
    }
}

async fn apply(state: AppState, body: Batch, mode: Mode) -> Result<Response, AppError> {
    let mut seen = HashSet::new();
    if !(1..=200).contains(&body.items.len()) || !body.items.iter().all(|v| seen.insert(&v.key)) {
        return Ok(invalid());
    }
    let mut tx = if mode == Mode::Plan {
        state.pool.begin().await?
    } else {
        state.pool.begin_with("BEGIN IMMEDIATE").await?
    };
    let mut rows = Vec::new();
    for version in &body.items {
        let Some(row) = item(&mut tx, &version.key).await? else { return Ok(conflict()) };
        if row.revision != version.revision
            || (mode != Mode::Admin && row.status != "draft")
            || (row.status == "trashed") != matches!(body.action, Action::Restore)
        {
            return Ok(conflict());
        }
        rows.push(row);
    }
    let category = if matches!(body.action, Action::Category)
        && let Some(name) = &body.category
    {
        let Some(id) = sqlx::query_scalar::<_, i64>("SELECT id FROM categories WHERE name=?")
            .bind(name)
            .fetch_optional(&mut *tx)
            .await?
        else {
            return Ok(invalid());
        };
        Some(id)
    } else {
        None
    };
    if matches!(body.action, Action::AddTags | Action::RemoveTags) {
        let Some(names) = &body.tags else { return Ok(invalid()) };
        if names.is_empty() || names.len() > 50 || !valid_tags(&mut tx, names).await? {
            return Ok(invalid());
        }
    }
    let mut changes = Vec::new();
    if matches!(body.action, Action::Category | Action::AddTags | Action::RemoveTags) {
        changes = rows.iter().map(|row| changes_for(row, &body)).collect();
        if matches!(body.action, Action::AddTags) && changes.iter().any(|c| c.tags.len() > 100 && c.changed) {
            return Ok(invalid());
        }
        if mode == Mode::Plan {
            tx.commit().await?;
            return Ok(private(OrganizationReport { changes, updated: 0, verified: false }));
        }
    }
    let edited = |i: usize| changes.get(i).is_none_or(|c| c.changed);
    let bookmarks: Vec<_> = rows
        .iter()
        .enumerate()
        .filter(|(i, row)| edited(*i) && row.kind == "resource")
        .map(|(_, row)| row.id.as_str())
        .collect();
    let mut entries = if bookmarks.is_empty() { Library::default() } else { library(&mut tx).await? };
    let mut updated = 0;
    for (i, row) in rows.iter().enumerate() {
        if !edited(i) {
            continue;
        }
        updated += 1;
        if matches!(body.action, Action::Category | Action::AddTags | Action::RemoveTags) {
            metadata(&mut tx, row, &body, category).await?;
        } else if let Some(error) = transition(&mut tx, row, &body.action, &mut entries).await? {
            return Ok(error);
        }
    }
    if !bookmarks.is_empty() {
        store_library(&mut tx, &mut entries, &bookmarks).await?;
    }
    if matches!(body.action, Action::Publish) {
        let parents: Vec<_> = rows.iter().map(|r| r.key.clone()).collect();
        if let Some(error) =
            check_dependencies(&mut tx, &parents, Some(&json!(body.confirmed_resources)), true, false).await?
        {
            return Ok(error);
        }
    }
    if mode == Mode::Private {
        // Check the resulting assignments and each selected version before committing.
        for change in &mut changes {
            let Some(mut now) = item(&mut tx, &change.key).await? else { return Ok(conflict()) };
            now.tags.sort();
            change.tags.sort();
            if now.status != "draft"
                || now.category != change.category
                || now.tags != change.tags
                || (change.changed && now.revision == change.revision)
            {
                return Ok(conflict());
            }
            change.revision = now.revision;
        }
        tx.commit().await?;
        return Ok(private(OrganizationReport { changes, updated, verified: true }));
    }
    tx.commit().await?;
    if updated > 0 {
        tokio::spawn(crate::revalidate::fire());
    }
    Ok(private(json!({"updated":updated})))
}
