use crate::error::Problem;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::types::Json;

#[derive(Debug, Clone, Copy, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum OriginPlatform {
    Site,
    X,
    Feishu,
    Douyin,
    Xiaohongshu,
    Other,
}

#[derive(Debug, Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ContentOrigin {
    pub platform: OriginPlatform,
    pub url: Option<String>,
    #[serde(default)]
    pub show_url: bool,
}

impl ContentOrigin {
    #[must_use]
    pub fn public(&self) -> Self {
        Self {
            platform: self.platform,
            url: self.url.clone().filter(|_| self.show_url),
            show_url: self.show_url,
        }
    }
}

/// Omitted fields are preserved by the caller on update; JSON null explicitly clears the origin.
pub fn parse(value: Option<&Value>) -> Result<Option<Json<ContentOrigin>>, Problem> {
    let Some(value) = value.filter(|v| !v.is_null()) else { return Ok(None) };
    let mut origin: ContentOrigin = serde_json::from_value(value.clone())
        .map_err(|_| Problem::new("content_origin_invalid", "Invalid content origin"))?;
    origin.url = origin.url.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned);
    if let Some(link) = &origin.url {
        let parsed = reqwest::Url::parse(link)
            .ok()
            .filter(|url| {
                link.len() <= 4096
                    && !link.chars().any(char::is_control)
                    && matches!(url.scheme(), "http" | "https")
                    && url.host_str().is_some()
                    && url.username().is_empty()
                    && url.password().is_none()
            })
            .ok_or_else(|| {
                Problem::new(
                    "content_origin_url_invalid",
                    "Expected an HTTP or HTTPS source URL without credentials",
                )
            })?;
        origin.url = Some(parsed.to_string());
    } else {
        origin.show_url = false;
    }
    Ok(Some(Json(origin)))
}

pub fn present_value<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Value>, D::Error> {
    Value::deserialize(d).map(Some)
}
