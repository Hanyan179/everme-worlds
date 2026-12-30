//! Owner-only picker defaults. No public resolver reads these keys.
use super::{
    AppError, AppState, JsonBody, OwnerAuth, Path, Response, State, WorldScene, conflict, invalid,
    places::draft_key, private, read, save_revision,
};
use serde::{Deserialize, Serialize};

#[derive(Default, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneSource {
    pub revision: u32,
    pub kind: String,
    pub media: String,
    pub tag_ids: Vec<u32>,
    pub match_any: bool,
}

fn key(scene: WorldScene, edition: &str) -> Option<String> {
    if !matches!(edition, "public" | "private") {
        return None;
    }
    Some(format!("picker_{edition}_{}", draft_key(scene)?))
}

#[utoipa::path(get,path="/api/admin/pages/places/{place}/source/{edition}",tag="pages",
    params(("place"=WorldScene,Path),("edition"=String,Path)),security(("bearer"=[])),
    responses((status=200,body=SceneSource)))]
pub async fn get(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path((scene, edition)): Path<(WorldScene, String)>,
) -> Result<Response, AppError> {
    let Some(name) = key(scene, &edition) else { return Ok(invalid()) };
    let source: SceneSource = read(&state.pool, &name).await?;
    Ok(private(source))
}

#[utoipa::path(put,path="/api/admin/pages/places/{place}/source/{edition}",tag="pages",
    params(("place"=WorldScene,Path),("edition"=String,Path)),security(("bearer"=[])),request_body=SceneSource,
    responses((status=200,body=SceneSource),(status=409,description="Stale source settings")))]
pub async fn put(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path((scene, edition)): Path<(WorldScene, String)>,
    JsonBody(mut source): JsonBody<SceneSource>,
) -> Result<Response, AppError> {
    let Some(name) = key(scene, &edition) else { return Ok(invalid()) };
    if !matches!(source.kind.as_str(), "" | "document" | "thought" | "product" | "resource")
        || !matches!(source.media.as_str(), "" | "music" | "photo" | "book" | "game")
        || source.tag_ids.len() > 100
    {
        return Ok(invalid());
    }
    let expected = source.revision;
    let Some(next) = expected.checked_add(1) else { return Ok(conflict()) };
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let known: u32 =
        sqlx::query_scalar("SELECT count(*) FROM tags WHERE id IN (SELECT value FROM json_each(?))")
            .bind(sqlx::types::Json(&source.tag_ids))
            .fetch_one(&mut *tx)
            .await?;
    if known as usize != source.tag_ids.len() {
        return Ok(invalid());
    }
    source.revision = next;
    if !save_revision(&mut *tx, &name, expected, &source).await? {
        return Ok(conflict());
    }
    tx.commit().await?;
    Ok(private(source))
}
