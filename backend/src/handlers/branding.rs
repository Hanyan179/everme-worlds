//! Personal/site images and admin navigation icons share one persisted configuration.
//! The independent `site_settings.branding` row is never rewritten by legacy site-config saves.
//! Images are public uploads; the public response deliberately omits admin navigation choices.

use std::collections::BTreeMap;

use axum::{
    Json,
    extract::State,
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::{
    auth::AdminAuth,
    error::{AppError, JsonBody, Problem},
    state::AppState,
};

const KEY: &str = "branding";

pub const NAVIGATION_KEYS: &[&str] = &[
    "dashboard",
    "activity",
    "inbox",
    "daily",
    "integrations",
    "analytics",
    "posts",
    "documents",
    "thoughts",
    "pages",
    "products",
    "perspectives",
    "library",
    "worlds",
    "categories",
    "tags",
    "collection",
    "books",
    "photos",
    "recordings",
    "comments",
    "friends",
    "subscribers",
    "personalization",
    "siteSettings",
    "aiSettings",
    "aiServices",
    "writingSkills",
    "accounts",
    "viewSite",
    "logout",
];

pub const ICON_IDS: [&str; 31] = [
    "LayoutGrid",
    "ChartNoAxesCombined",
    "FileText",
    "NotebookPen",
    "PanelsTopLeft",
    "Folder",
    "Tags",
    "Bookmark",
    "LibraryBig",
    "Images",
    "MessageSquare",
    "Users",
    "Mail",
    "SlidersHorizontal",
    "Settings",
    "UserRound",
    "ExternalLink",
    "LogOut",
    "House",
    "Compass",
    "Globe2",
    "Star",
    "Briefcase",
    "BookOpen",
    "Layers",
    "Camera",
    "AudioLines",
    "SquarePen",
    "Search",
    "Bell",
    "Heart",
];

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct BrandingConfig {
    pub revision: u32,
    /// Public personal portrait, also used for the single owner's admin profile.
    pub avatar_url: Option<String>,
    pub logo_url: Option<String>,
    pub favicon_url: Option<String>,
    /// Missing keys use the frontend's default icons. IDs come from ICON_IDS.
    pub navigation_icons: BTreeMap<String, String>,
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct PublicBranding {
    pub revision: u32,
    pub avatar_url: Option<String>,
    pub logo_url: Option<String>,
    pub favicon_url: Option<String>,
}

impl From<BrandingConfig> for PublicBranding {
    fn from(value: BrandingConfig) -> Self {
        Self {
            revision: value.revision,
            avatar_url: value.avatar_url,
            logo_url: value.logo_url,
            favicon_url: value.favicon_url,
        }
    }
}

/// Full replacement. `null` removes an image and an empty map restores all default icons.
#[derive(Debug, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct BrandingUpdate {
    pub expected_revision: u32,
    pub avatar_url: Option<String>,
    pub logo_url: Option<String>,
    pub favicon_url: Option<String>,
    pub navigation_icons: BTreeMap<String, String>,
}

/// Only raster image paths emitted by our upload service are accepted.
/// Clients remove the upload service's optional thumbhash/dimension URL fragment before saving.
fn valid_image_url(value: &str) -> bool {
    if value.len() > 1024 {
        return false;
    }
    let Some(relative) = value.strip_prefix("/uploads/") else {
        return false;
    };
    let parts: Vec<_> = relative.split('/').collect();
    if parts.len() != 3
        || parts[0].len() != 4
        || !parts[0].bytes().all(|b| b.is_ascii_digit())
        || parts[1].len() != 2
        || !parts[1].bytes().all(|b| b.is_ascii_digit())
        || !matches!(parts[1].parse::<u8>(), Ok(1..=12))
    {
        return false;
    }
    let Some((name, extension)) = parts[2].rsplit_once('.') else {
        return false;
    };
    !name.is_empty()
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b))
        && matches!(extension.to_ascii_lowercase().as_str(), "png" | "jpg" | "jpeg" | "webp")
}

impl BrandingUpdate {
    fn validate(&self) -> Result<(), Problem> {
        for (field, value) in [
            ("avatar_url", &self.avatar_url),
            ("logo_url", &self.logo_url),
            ("favicon_url", &self.favicon_url),
        ] {
            if value.as_deref().is_some_and(|url| !valid_image_url(url)) {
                return Err(Problem::new(
                    "branding_image_invalid",
                    "Choose an image from this site's uploads",
                )
                .param("field", field));
            }
        }
        for (key, icon) in &self.navigation_icons {
            if !NAVIGATION_KEYS.contains(&key.as_str()) {
                return Err(Problem::new("branding_navigation_invalid", "Unknown navigation item")
                    .param("field", key.as_str()));
            }
            if !ICON_IDS.contains(&icon.as_str()) {
                return Err(Problem::new("branding_icon_invalid", "Unknown navigation icon")
                    .param("field", key.as_str()));
            }
        }
        Ok(())
    }
}

async fn load(pool: &SqlitePool) -> Result<(Option<String>, BrandingConfig), AppError> {
    let raw = sqlx::query_scalar::<_, String>("SELECT value FROM site_settings WHERE key = ?")
        .bind(KEY)
        .fetch_optional(pool)
        .await?;
    let branding = raw
        .as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map_err(anyhow::Error::from)?
        .unwrap_or_default();
    Ok((raw, branding))
}

fn conflict() -> Response {
    Problem::new("branding_conflict", "Branding changed in another session; reload before saving")
        .respond(StatusCode::CONFLICT)
}

#[utoipa::path(get, path = "/api/site/branding", tag = "site", responses((status = 200, body = PublicBranding)))]
pub async fn get_branding(State(state): State<AppState>) -> Result<Response, AppError> {
    let (_, branding) = load(&state.pool).await?;
    Ok(([(header::CACHE_CONTROL, "no-cache")], Json(PublicBranding::from(branding))).into_response())
}

#[utoipa::path(get, path = "/api/admin/site/branding", tag = "site", security(("bearer" = [])),
    responses((status = 200, body = BrandingConfig), (status = 401, description = "Authentication required")))]
pub async fn get_admin_branding(
    State(state): State<AppState>,
    _auth: AdminAuth,
) -> Result<Response, AppError> {
    let (_, branding) = load(&state.pool).await?;
    Ok(([(header::CACHE_CONTROL, "no-store")], Json(branding)).into_response())
}

#[utoipa::path(put, path = "/api/admin/site/branding", tag = "site", request_body = BrandingUpdate,
    security(("bearer" = [])), responses(
        (status = 200, body = BrandingConfig),
        (status = 400, description = "Invalid image or icon"),
        (status = 401, description = "Authentication required"),
        (status = 409, description = "Branding revision changed")
    ))]
pub async fn update_branding(
    State(state): State<AppState>,
    _auth: AdminAuth,
    JsonBody(body): JsonBody<BrandingUpdate>,
) -> Result<Response, AppError> {
    if let Err(problem) = body.validate() {
        return Ok(problem.respond(StatusCode::BAD_REQUEST));
    }
    let (raw, current) = load(&state.pool).await?;
    if current.revision != body.expected_revision {
        return Ok(conflict());
    }
    let Some(revision) = current.revision.checked_add(1) else {
        return Ok(conflict());
    };
    let next = BrandingConfig {
        revision,
        avatar_url: body.avatar_url,
        logo_url: body.logo_url,
        favicon_url: body.favicon_url,
        navigation_icons: body.navigation_icons,
    };
    let value = serde_json::to_string(&next).map_err(anyhow::Error::from)?;
    // Compare the original serialized value in the same atomic SQLite write. A revision check
    // followed by an unconditional UPDATE would silently lose one of two simultaneous saves.
    let changed = if let Some(raw) = raw {
        sqlx::query(
            "UPDATE site_settings SET value = ?, updated_at = datetime('now') WHERE key = ? AND value = ?",
        )
        .bind(&value)
        .bind(KEY)
        .bind(raw)
        .execute(&state.pool)
        .await?
        .rows_affected()
    } else {
        sqlx::query("INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING")
            .bind(KEY)
            .bind(&value)
            .execute(&state.pool)
            .await?
            .rows_affected()
    };
    if changed != 1 {
        return Ok(conflict());
    }
    tokio::spawn(crate::revalidate::fire());
    Ok(([(header::CACHE_CONTROL, "no-store")], Json(next)).into_response())
}
