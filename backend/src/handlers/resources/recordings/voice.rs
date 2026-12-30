//! Opt-in owner template. Never persist embeddings of other participants.
use super::{
    AppError, AppState, JsonBody, OwnerAuth, Path, Problem, Response, State, StatusCode, analysis, conflict,
    invalid, private,
};
use crate::handlers::ai_providers::{EncryptedSecret, decrypt_secret, encrypt};
use serde::{Deserialize, Serialize};
use sqlx::{SqliteConnection, SqlitePool, types::Json};

const MODEL: &str = "campp-zh-en-16k.53cab20b";
const DOMAIN: &str = "everme.owner-voice.v1:campp-zh-en-16k.53cab20b";
pub(super) const OWNER_LABEL: &str = "本人发言";

#[derive(Serialize, specta::Type, utoipa::ToSchema, sqlx::FromRow)]
pub struct VoiceProfile {
    revision: u32,
    enrolled: bool,
    registered_at: Option<String>,
    enabled: bool,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct EnrollVoice {
    pub revision: u32,
    pub profile_revision: u32,
    pub confirm_self: bool,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ForgetVoice {
    pub profile_revision: u32,
}

#[derive(Deserialize, Serialize)]
pub(super) struct Reference {
    model: String,
    vector: Vec<f32>,
}

impl Drop for Reference {
    fn drop(&mut self) {
        self.vector.fill(0.0);
    }
}

fn valid(vector: &[f32]) -> bool {
    vector.len() == 192 && (0.99..=1.01).contains(&vector.iter().map(|x| x * x).sum::<f32>())
}

impl Reference {
    pub(super) fn identify(&self, model: &str, candidates: &[analysis::Speaker]) -> Option<u32> {
        if model != MODEL || self.model != model || !valid(&self.vector) {
            return None;
        }
        let mut scores: Vec<_> = candidates
            .iter()
            .filter_map(|speaker| {
                let vector = speaker.vector.as_deref()?;
                if !valid(vector) {
                    return None;
                }
                let score = vector.iter().zip(self.vector.iter()).map(|(a, b)| a * b).sum::<f32>();
                Some((score, speaker.number))
            })
            .collect();
        scores.sort_unstable_by(|a, b| b.0.total_cmp(&a.0));
        let &(first, id) = scores.first()?;
        // This is a suggestion about a speaker, never a login decision.
        (first >= 0.74 && scores.get(1).is_none_or(|(s, _)| first - s >= 0.13)).then_some(id)
    }
}

pub(super) async fn reference(pool: &SqlitePool) -> Result<(u32, Option<Reference>), AppError> {
    let (generation, stored): (u32, Option<String>) =
        sqlx::query_as("SELECT revision,encrypted FROM recording_owner_voice WHERE singleton=1")
            .fetch_one(pool)
            .await?;
    let Some(stored) = stored else { return Ok((generation, None)) };
    let secret: EncryptedSecret =
        serde_json::from_str(&stored).map_err(|_| anyhow::anyhow!("Voice profile unavailable"))?;
    let mut bytes = decrypt_secret(&secret, DOMAIN).map_err(|_| anyhow::anyhow!("Voice key unavailable"))?;
    let result = serde_json::from_slice(&bytes);
    bytes.fill(0);
    Ok((generation, Some(result.map_err(|_| anyhow::anyhow!("Invalid voice reference"))?)))
}

async fn profile(conn: &mut SqliteConnection) -> Result<VoiceProfile, AppError> {
    Ok(sqlx::query_as("SELECT revision,encrypted IS NOT NULL enrolled,registered_at,? enabled FROM recording_owner_voice WHERE singleton=1")
        .bind(analysis::enabled()).fetch_one(conn).await?)
}

// Changing a template must also retract the old automatic attribution.
// A manual tag with the same text belongs to the owner and stays in place.
async fn clear_matches(conn: &mut SqliteConnection) -> Result<(), AppError> {
    sqlx::query(
        "UPDATE recordings SET revision=revision+1 WHERE id IN
        (SELECT recording_id FROM recording_jobs WHERE owner_number IS NOT NULL)",
    )
    .execute(&mut *conn)
    .await?;
    sqlx::query("DELETE FROM resource_tags WHERE tag_id IN (SELECT id FROM tags WHERE name=?)
        AND key IN (SELECT 'recording:'||recording_id FROM recording_auto_tags WHERE excluded=0 AND tag_id=resource_tags.tag_id)")
        .bind(OWNER_LABEL).execute(&mut *conn).await?;
    sqlx::query(
        "DELETE FROM recording_auto_tags WHERE excluded=0 AND tag_id IN (SELECT id FROM tags WHERE name=?)",
    )
    .bind(OWNER_LABEL)
    .execute(&mut *conn)
    .await?;
    sqlx::query("UPDATE recording_jobs SET owner_number=NULL WHERE owner_number IS NOT NULL")
        .execute(conn)
        .await?;
    Ok(())
}

#[utoipa::path(get,path="/api/admin/recordings/voiceprint",tag="admin",security(("bearer"=[])),responses((status=200,body=VoiceProfile)))]
pub async fn status(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    Ok(private(profile(&mut *state.pool.acquire().await?).await?))
}

fn unusable() -> Response {
    Problem::new("voice_reference_invalid", "Use 5 to 90 seconds of clear speech from yourself alone.")
        .respond(StatusCode::UNPROCESSABLE_ENTITY)
}

#[utoipa::path(post,path="/api/admin/recordings/{id}/voiceprint",tag="admin",params(("id"=u32,Path)),request_body=EnrollVoice,security(("bearer"=[])),responses((status=200,body=VoiceProfile),(status=409,description="Reference changed"),(status=422,description="Not a single-speaker sample")))]
pub async fn enroll(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(id): Path<u32>,
    JsonBody(request): JsonBody<EnrollVoice>,
) -> Result<Response, AppError> {
    if !request.confirm_self {
        return Ok(invalid());
    }
    if !analysis::enabled() {
        return Ok(analysis::unavailable());
    }
    let data:Option<Vec<u8>>=sqlx::query_scalar("SELECT a.data FROM recording_audio a JOIN recordings r ON r.id=a.recording_id
        LEFT JOIN resource_meta m ON m.key='recording:'||r.id WHERE r.id=? AND r.revision=? AND m.trashed_at IS NULL
        AND (SELECT revision FROM recording_owner_voice WHERE singleton=1)=?")
        .bind(id).bind(request.revision).bind(request.profile_revision).fetch_optional(&state.pool).await?;
    let Some(data) = data else { return Ok(conflict()) };
    let template = match analysis::infer::<Reference>("enroll", data).await {
        Ok(value) => value,
        Err(error)
            if error.downcast_ref::<reqwest::Error>().and_then(reqwest::Error::status)
                == Some(StatusCode::UNPROCESSABLE_ENTITY) =>
        {
            return Ok(unusable());
        }
        Err(_) => return Ok(analysis::unavailable()),
    };
    if template.model != MODEL || !valid(&template.vector) {
        return Ok(unusable());
    }
    let encoded = serde_json::to_string(&template).map_err(anyhow::Error::from)?;
    let Ok(encrypted) = encrypt(&encoded, DOMAIN) else {
        return Ok(Problem::new("voice_key_unavailable", "Profile encryption unavailable.")
            .respond(StatusCode::SERVICE_UNAVAILABLE));
    };
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let result=sqlx::query("UPDATE recording_owner_voice SET revision=revision+1,encrypted=?,registered_at=CURRENT_TIMESTAMP
        WHERE singleton=1 AND revision=? AND EXISTS (SELECT 1 FROM owner_resource_catalog WHERE key='recording:'||? AND status='draft' AND revision=?)")
        .bind(Json(encrypted)).bind(request.profile_revision).bind(id).bind(request.revision).execute(&mut *tx).await?;
    if result.rows_affected() != 1 {
        return Ok(conflict());
    }
    clear_matches(&mut tx).await?;
    let result = profile(&mut tx).await?;
    tx.commit().await?;
    Ok(private(result))
}

#[utoipa::path(delete,path="/api/admin/recordings/voiceprint",tag="admin",request_body=ForgetVoice,security(("bearer"=[])),responses((status=200,body=VoiceProfile),(status=409,description="Reference changed")))]
pub async fn forget(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(request): JsonBody<ForgetVoice>,
) -> Result<Response, AppError> {
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let result = sqlx::query(
        "UPDATE recording_owner_voice SET revision=revision+1,encrypted=NULL,registered_at=NULL
        WHERE singleton=1 AND revision=? AND encrypted IS NOT NULL",
    )
    .bind(request.profile_revision)
    .execute(&mut *tx)
    .await?;
    if result.rows_affected() != 1 {
        return Ok(conflict());
    }
    clear_matches(&mut tx).await?;
    let result = profile(&mut tx).await?;
    tx.commit().await?;
    Ok(private(result))
}
