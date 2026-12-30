//! The owner can select the reading path without making a specific author name part of the renderer.
use super::{
    AppError, AppState, JsonBody, OwnerAuth, Response, State, conflict, invalid, private, read, save_revision,
};
use crate::handlers::{
    page_content::{I18n, check_i18n},
    profile_pages::enabled,
};
use serde::{Deserialize, Serialize};

const KEY: &str = "study_journey";

#[derive(Debug, Default, Serialize, Deserialize, PartialEq, Eq, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct StudyJourney {
    pub revision: u32,
    pub enabled: bool,
    pub handset: I18n,
    pub passage: I18n,
    pub dedication: I18n,
}

impl StudyJourney {
    fn valid(&self) -> bool {
        [&self.handset, &self.passage, &self.dedication].iter().all(|labels| {
            check_i18n("title", labels).is_ok()
                && labels.iter().all(|(lang, value)| {
                    lang == "_src" || (value.chars().count() <= 72 && !value.chars().any(char::is_control))
                })
        })
    }
}

#[utoipa::path(get,path="/api/pages/study-journey",tag="pages",responses((status=200,body=StudyJourney)))]
pub async fn get(State(state): State<AppState>) -> Result<Response, AppError> {
    let mut data = read::<StudyJourney>(&state.pool, KEY).await?;
    if !data.enabled || !enabled(&state.pool, "about").await? {
        return Ok(private(StudyJourney::default()));
    }
    for field in [&mut data.handset, &mut data.passage, &mut data.dedication] {
        field.remove("_src");
    }
    Ok(private(data))
}

#[utoipa::path(get,path="/api/admin/pages/study-journey",tag="pages",security(("bearer"=[])),responses((status=200,body=StudyJourney)))]
pub async fn edit(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    Ok(private(read::<StudyJourney>(&state.pool, KEY).await?))
}

#[utoipa::path(put,path="/api/admin/pages/study-journey",tag="pages",security(("bearer"=[])),request_body=StudyJourney,responses((status=200,body=StudyJourney),(status=409,description="Revision conflict")))]
pub async fn save(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(mut data): JsonBody<StudyJourney>,
) -> Result<Response, AppError> {
    if !data.valid() {
        return Ok(invalid());
    }
    let old = read::<StudyJourney>(&state.pool, KEY).await?;
    if data.revision != old.revision {
        return Ok(conflict());
    }
    if data == old {
        return Ok(private(old));
    }
    let Some(next) = old.revision.checked_add(1) else { return Ok(conflict()) };
    data.revision = next;
    if !save_revision(&state.pool, KEY, old.revision, &data).await? {
        return Ok(conflict());
    }
    Ok(private(data))
}
