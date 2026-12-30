//! Read-only gallery of local images in documents, including earlier /uploads attachments.
use super::profile_pages::{enabled, private};
use crate::{auth::OwnerAuth, error::AppError, state::AppState};
use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use regex::Regex;
use serde::{Deserialize, Serialize};
use sqlx::{Row, SqlitePool};
use std::{
    collections::{HashMap, HashSet},
    sync::LazyLock,
};

pub(super) static LOCAL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^/(?:api/manuscript-images/[0-9a-f]{32}|uploads/[0-9]{4}/[0-9]{2}/[a-zA-Z0-9_-]+\.(?i:png|jpe?g|webp|gif|avif))$").expect("fixed path pattern")
});
static IMAGE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"(?i)!\[([^\]]*)\]\(\s*<?([^\s)>]+)|!\[([^\]]*)\]\[([^\]]*)\]|<img\s[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>"#).expect("fixed image pattern")
});
static DEFINITION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?m)^\s{0,3}\[([^\]]+)\]:\s*<?([^\s>]+)").expect("fixed reference pattern")
});
static INLINE_CODE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"`+[^`\n]*`+").expect("fixed code pattern"));
static HIDDEN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?is)<!--.*?(?:-->|$)|<pre\b[^>]*>.*?</pre>|<code\b[^>]*>.*?</code>|<script\b[^>]*>.*?</script>|<style\b[^>]*>.*?</style>").expect("fixed non-content markup")
});
static ALT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(?i)\balt\s*=\s*["']([^"']*)["']"#).expect("fixed alt attribute"));
fn extract(body: &str) -> Vec<(String, String)> {
    let mut visible = String::new();
    let mut fence = None;
    for line in body.lines() {
        let s = line.trim_start();
        let marker = s.chars().next();
        let length = s.chars().take_while(|c| Some(*c) == marker).count();
        if let Some((ch, n)) = fence {
            if marker == Some(ch) && length >= n && s[length..].trim().is_empty() {
                fence = None;
            }
            continue;
        }
        if matches!(marker, Some('`' | '~')) && length >= 3 {
            fence = marker.map(|ch| (ch, length));
            continue;
        }
        if line.starts_with("    ") || line.starts_with('\t') {
            continue;
        }
        visible.push_str(&INLINE_CODE.replace_all(line, ""));
        visible.push('\n');
    }
    let visible = HIDDEN.replace_all(&visible, "");
    let defs: HashMap<_, _> =
        DEFINITION.captures_iter(&visible).map(|c| (c[1].to_lowercase(), c[2].to_string())).collect();
    IMAGE
        .captures_iter(&visible)
        .filter_map(|c| {
            let html_alt = c.get(5).and_then(|_| ALT.captures(c.get(0)?.as_str())?.get(1));
            let caption = c.get(1).or_else(|| c.get(3)).or(html_alt).map_or("", |m| m.as_str());
            let value = if let Some(m) = c.get(2).or_else(|| c.get(5)) {
                m.as_str()
            } else {
                let key = c.get(4)?.as_str();
                defs.get(&if key.is_empty() { caption.to_lowercase() } else { key.to_lowercase() })?.as_str()
            };
            let url = value.split(['#', '?']).next()?;
            LOCAL.is_match(url).then(|| (url.to_owned(), caption.chars().take(300).collect()))
        })
        .collect()
}
pub(super) async fn update_index(pool: &SqlitePool) -> Result<(), AppError> {
    if !sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM document_photos_pending)")
        .fetch_one(pool)
        .await?
    {
        return Ok(());
    }
    loop {
        let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
        let rows=sqlx::query("SELECT p.id,p.source_language,p.content,p.title_en,p.content_en,p.title_zh_cn,p.content_zh_cn,p.title_zh_tw,p.content_zh_tw,p.title_ja,p.content_ja,p.title_ko,p.content_ko FROM document_photos_pending q JOIN posts p ON p.id=q.post_id ORDER BY q.post_id LIMIT 32").fetch_all(&mut *tx).await?;
        let more = rows.len() == 32;
        for row in rows {
            let id: i64 = row.try_get("id")?;
            let mut images = extract(row.try_get::<&str, _>("content")?);
            let source = row.try_get::<Option<&str>, _>("source_language")?;
            for (lang, title, body) in [
                ("en", "title_en", "content_en"),
                ("zh-CN", "title_zh_cn", "content_zh_cn"),
                ("zh-TW", "title_zh_tw", "content_zh_tw"),
                ("ja", "title_ja", "content_ja"),
                ("ko", "title_ko", "content_ko"),
            ] {
                if source != Some(lang)
                    && row.try_get::<Option<&str>, _>(title)?.is_some_and(|v| !v.trim().is_empty())
                {
                    images.extend(extract(row.try_get::<Option<&str>, _>(body)?.unwrap_or("")));
                }
            }
            sqlx::query("DELETE FROM document_photos WHERE post_id=?").bind(id).execute(&mut *tx).await?;
            let mut seen = HashSet::new();
            for (index, (url, caption)) in images.into_iter().enumerate() {
                if seen.insert(url.clone()) {
                    sqlx::query("INSERT INTO document_photos(post_id,url,caption,ordinal) VALUES(?,?,?,?)")
                        .bind(id)
                        .bind(url)
                        .bind(caption)
                        .bind(i64::try_from(index).unwrap_or(i64::MAX))
                        .execute(&mut *tx)
                        .await?;
                }
            }
            sqlx::query("DELETE FROM document_photos_pending WHERE post_id=?")
                .bind(id)
                .execute(&mut *tx)
                .await?;
        }
        tx.commit().await?;
        if !more {
            break;
        }
    }
    Ok(())
}
#[derive(Deserialize, utoipa::IntoParams)]
pub struct PhotoFilter {
    pub page: Option<u32>,
    pub q: Option<String>,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema, sqlx::FromRow)]
pub struct DocumentPhoto {
    pub url: String,
    pub caption: String,
    pub document_id: u32,
    pub document_title: String,
    pub status: String,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct DocumentPhotoPage {
    pub items: Vec<DocumentPhoto>,
    pub total: u32,
}
async fn list(pool: &SqlitePool, owner: bool, filter: PhotoFilter) -> Result<Response, AppError> {
    let term = filter.q.as_deref().unwrap_or("").trim();
    if term.chars().count() > 200 {
        return Ok(StatusCode::BAD_REQUEST.into_response());
    }
    let page = filter.page.unwrap_or(1);
    update_index(pool).await?;
    let eligible=" FROM document_photos i JOIN posts p ON p.id=i.post_id WHERE (p.status='published' OR (?1 AND p.status IN ('draft','scheduled')))
      AND (?1 OR NOT EXISTS(SELECT 1 FROM resource_assets a WHERE a.url=i.url AND a.published=0))
      AND (?2='' OR instr(lower(p.title),lower(?2))>0 OR instr(lower(i.caption),lower(?2))>0)
      AND (i.url LIKE '/uploads/%' OR EXISTS(SELECT 1 FROM manuscript_image_uses u WHERE u.post_id=p.id AND u.image_id=substr(i.url,length('/api/manuscript-images/')+1)))";
    let count = format!("SELECT count(DISTINCT i.url){eligible}");
    let entries=format!("WITH ranked AS (SELECT i.url,i.caption,p.id document_id,p.title document_title,p.status,p.created_at,i.ordinal,
       row_number() OVER (PARTITION BY i.url ORDER BY (p.status='published') DESC,p.created_at DESC,p.id DESC,i.ordinal) AS priority {eligible})
       SELECT url,caption,document_id,document_title,status FROM ranked WHERE priority=1 ORDER BY created_at DESC,document_id DESC,ordinal,url LIMIT 24 OFFSET ?3");
    let mut tx = pool.begin().await?;
    let total = sqlx::query_scalar::<_, u32>(sqlx::AssertSqlSafe(count.as_str()))
        .bind(owner)
        .bind(term)
        .fetch_one(&mut *tx)
        .await?;
    let items = sqlx::query_as::<_, DocumentPhoto>(sqlx::AssertSqlSafe(entries.as_str()))
        .bind(owner)
        .bind(term)
        .bind(i64::from(page.saturating_sub(1)) * 24)
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(private(DocumentPhotoPage { items, total }))
}
#[utoipa::path(get,path="/api/admin/pages/photos",tag="pages",params(PhotoFilter),security(("bearer"=[])),responses((status=200,body=DocumentPhotoPage)))]
pub async fn admin(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(f): Query<PhotoFilter>,
) -> Result<Response, AppError> {
    list(&state.pool, true, f).await
}
#[utoipa::path(get,path="/api/pages/photos",tag="pages",params(PhotoFilter),responses((status=200,body=DocumentPhotoPage),(status=404,description="Section disabled")))]
pub async fn public(
    State(state): State<AppState>,
    Query(f): Query<PhotoFilter>,
) -> Result<Response, AppError> {
    if !enabled(&state.pool, "photos").await? {
        return Ok(StatusCode::NOT_FOUND.into_response());
    }
    list(&state.pool, false, f).await
}
