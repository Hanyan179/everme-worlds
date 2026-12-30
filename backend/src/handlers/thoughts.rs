pub mod feed;
pub mod management;
pub mod media;

use std::fmt::Write as _;

use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::handlers::posts::{CommentRow, CommentsResponse};
use crate::{error::AppError, state::AppState};

/// 從 DB 取出的 thought 列（欄位順序對齊 live `thoughts` 表的實際 `t.*` 展開：
/// dislikes 是後加欄位、排在最後）。
#[derive(Debug, FromRow)]
pub(super) struct ThoughtRow {
    images: sqlx::types::Json<Vec<media::ThoughtImage>>,
    status: String,
    content_origin: Option<sqlx::types::Json<super::content_origin::ContentOrigin>>,
    id: i64,
    content: String,
    ref_type: Option<String>,
    ref_url: Option<String>,
    ref_json: Option<String>,
    likes: i64,
    created_at: String,
    updated_at: Option<String>,
    // edited 在 sqlite 是 INTEGER 0/1；sqlx 直接解成 bool，對齊 Express 的 `!!r.edited`
    edited: bool,
    dislikes: i64,
    comment_count: i64,
    verb: Option<String>,
    category: Option<String>,
    tags: sqlx::types::Json<Vec<String>>,
}

/// `ref` 裡少數幾個「字串或數字都可能」的欄位。enrich 自己寫的是字串
/// （`rating` 走 `format!("{:.1}")`、`year` 取日期前 4 碼），但同一個 key 也可能
/// 來自呼叫端 `ref.json` 的原值，那邊沒有任何東西保證它是字串。
///
/// 與 gallery 的 `ExifValue` 刻意各自一份：兩邊的 union 是不同原因造成的
/// （那邊是兩個寫入端格式不同，這邊是 enrich 覆值與呼叫端原值並存），
/// 綁在一起只會讓其中一邊的註解變成謊話。
#[derive(Debug, Clone, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(untagged)]
pub enum ThoughtRefScalar {
    Num(#[specta(type = specta_typescript::Number)] f64),
    Text(String),
}

impl Serialize for ThoughtRefScalar {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        match self {
            // 走 ser_js_number 而非直接寫 f64：ref_json 裡的 tmdbId 是 123，
            // 原樣讀進來就該原樣寫回去，不該變成 123.0
            Self::Num(n) => crate::util::ser_js_number(n, s),
            Self::Text(t) => s.serialize_str(t),
        }
    }
}

#[derive(Debug, Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct ReferenceLink {
    pub title: String,
    pub url: String,
}

/// `ref_json` 解析後的物件。這欄不是自由格式——本 repo 裡只有兩個產生者：
///   - `unfurl_url`（`ref_type="link"`）→ title / desc / image / site
///   - `enrich_media_ref`（`ref_type="media"`）→ source / url / title / overview /
///     rating / genres / year / poster，外加呼叫端 `ref.json` 帶進來的
///     kind / mediaType / tmdbId（那三個 enrich 只是 spread 過去，自己不產）
///
/// 線上 5 則碎念裡 2 則有 ref，兩則都是 link。media 這條路目前沒有任何 client
/// 走得到（MCP 只送 content/refUrl/clearRef），欄位是照 enrich_media_ref 的
/// 實作列的，不是猜的。
///
/// 未列到的 key 會在 `ref` 裡被丟掉，但同一個回應的 `ref_json` 是原封不動的
/// 字串，所以資料不會不見。
#[derive(Debug, Clone, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct ThoughtRef {
    #[serde(default)]
    #[specta(optional)]
    pub links: Option<Vec<ReferenceLink>>,

    pub title: Option<String>,
    pub desc: Option<String>,
    pub image: Option<String>,
    pub site: Option<String>,
    // 以下是 media（TMDb 卡片）用的
    pub kind: Option<String>,
    pub url: Option<String>,
    pub source: Option<String>,
    pub overview: Option<String>,
    pub genres: Option<String>,
    pub poster: Option<String>,
    #[serde(rename = "mediaType")]
    pub media_type: Option<String>,
    pub rating: Option<ThoughtRefScalar>,
    pub year: Option<ThoughtRefScalar>,
    #[serde(rename = "tmdbId")]
    pub tmdb_id: Option<ThoughtRefScalar>,
    // 以下是後台從同步紀錄附上的（書、歌沒有 TMDb，資料由後台備好）
    /// 歌手、作者
    pub creator: Option<String>,
    /// 進度，例如動畫看到的那一集 `EP 12`。前台原樣顯示，所以只寫不分語系的寫法
    pub progress: Option<String>,
    /// 附上的是哪一筆紀錄（`anime:<sn>`、`track:<id>`…），後台用來標「已經寫過」
    pub key: Option<String>,
}

/// 對外輸出的 thought：欄位順序 = Express `{ ...r, edited, ref }` 後的實際 key 順序。
#[derive(Debug, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct ThoughtOut {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[specta(optional)]
    images: Vec<media::ThoughtImage>,
    status: String,
    #[specta(optional)]
    pub content_origin: Option<super::content_origin::ContentOrigin>,
    #[specta(type = specta_typescript::Number)]
    id: i64,
    content: String,
    ref_type: Option<String>,
    ref_url: Option<String>,
    ref_json: Option<String>,
    #[specta(type = specta_typescript::Number)]
    likes: i64,
    created_at: String,
    updated_at: Option<String>,
    edited: bool,
    #[specta(type = specta_typescript::Number)]
    dislikes: i64,
    #[specta(type = specta_typescript::Number)]
    comment_count: i64,
    /// watched / read / listened / played / shared；null 是一般的碎念
    verb: Option<String>,
    category: Option<String>,
    tags: Vec<String>,
    /// Express 的 `ref: safeParse(r.ref_json)`：解析成功→物件、失敗或 null→JSON null。
    #[serde(rename = "ref")]
    ref_val: Option<ThoughtRef>,
}

impl ThoughtRow {
    pub(super) fn into_admin(mut self) -> ThoughtOut {
        let content_origin = self.content_origin.take().map(|value| value.0);
        ThoughtOut { content_origin, ..self.into() }
    }
}

impl From<ThoughtRow> for ThoughtOut {
    fn from(r: ThoughtRow) -> Self {
        // safeParse 等價：解析 ref_json；None 或形狀不符 → null。形狀不符會 warn ——
        // 原字串仍在 ref_json 欄位裡，不會靜靜掉資料。
        let ref_val = r.ref_json.as_deref().and_then(|s| match serde_json::from_str::<ThoughtRef>(s) {
            Ok(v) => Some(v),
            Err(e) => {
                tracing::warn!("[thoughts] id={} 的 ref_json 形狀不符（ref 回 null）：{e}", r.id);
                None
            }
        });
        Self {
            content_origin: r.content_origin.as_ref().map(|o| o.public()),
            images: r.images.0,
            status: r.status,
            id: r.id,
            content: r.content,
            ref_type: r.ref_type,
            ref_url: r.ref_url,
            ref_json: r.ref_json,
            likes: r.likes,
            created_at: r.created_at,
            updated_at: r.updated_at,
            edited: r.edited,
            dislikes: r.dislikes,
            comment_count: r.comment_count,
            verb: r.verb,
            category: r.category,
            tags: r.tags.0,
            ref_val,
        }
    }
}

/// 顯式列出 `t.*` 的欄位（依 live 表實際順序），加上 comment_count 子查詢。
/// 用顯式欄位而非 `t.*`，讓 FromRow 穩定、也不依賴實體欄位順序變動。
pub(super) const THOUGHT_SELECT: &str = r"
    t.id, t.status, t.content, t.ref_type, t.ref_url, t.ref_json, t.likes,
    t.content_origin, t.created_at, t.updated_at, t.edited, t.dislikes, t.verb,
    (SELECT json_group_array(json_object('url',i.url,'alt',i.alt,'width',i.width,'height',i.height) ORDER BY i.ordinal)
     FROM thought_images i WHERE i.thought_id=t.id) AS images,
    (SELECT name FROM categories WHERE id=t.category_id) AS category,
    (SELECT json_group_array(g.name ORDER BY g.name) FROM thought_tags tt JOIN tags g ON g.id=tt.tag_id
     WHERE tt.thought_id=t.id) AS tags,
    (SELECT COUNT(*) FROM comments c WHERE c.thought_id = t.id AND c.status = 'approved') AS comment_count
";

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    status: Option<ThoughtStatus>,
    limit: Option<String>,
    offset: Option<String>,
    category: Option<String>,
    tag: Option<String>,
}

/// 模擬 JS `parseInt(s, 10)`：略過前導空白、吃可選正負號與後續數字；無數字→default。
fn js_parse_int(s: &str, default: i64) -> i64 {
    let t = s.trim_start();
    let mut out = String::new();
    let mut chars = t.chars().peekable();
    if let Some(&c) = chars.peek()
        && (c == '+' || c == '-')
    {
        out.push(c);
        chars.next();
    }
    while let Some(&c) = chars.peek() {
        if c.is_ascii_digit() {
            out.push(c);
            chars.next();
        } else {
            break;
        }
    }
    if out.is_empty() || out == "+" || out == "-" { default } else { out.parse().unwrap_or(default) }
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct ThoughtsListResponse {
    message: &'static str,
    thoughts: Vec<ThoughtOut>,
    /// 与当前视角、状态、分类和标签相符的条目总数，不受 limit/offset 影响。
    #[specta(type = specta_typescript::Number)]
    total: i64,
}

/// `GET /api/thoughts` —— 公開列表。limit/offset 夾擠規則照抄 Express。
#[utoipa::path(get, path = "/api/thoughts", tag = "thoughts",
    params(("limit" = Option<String>, Query), ("offset" = Option<String>, Query), ("category" = Option<String>, Query), ("tag" = Option<String>, Query)),
    responses((status = 200, body = ThoughtsListResponse)))]
pub async fn list_thoughts(
    State(state): State<AppState>,
    Query(q): Query<ListQuery>,
) -> Result<Json<ThoughtsListResponse>, AppError> {
    thought_page(&state, &q, false).await
}

#[utoipa::path(get, path = "/api/admin/thoughts", tag = "admin", security(("bearer" = [])),
    params(("limit" = Option<String>, Query), ("offset" = Option<String>, Query), ("status" = Option<String>, Query), ("category" = Option<String>, Query), ("tag" = Option<String>, Query)),
    responses((status = 200, body = ThoughtsListResponse), (status = 401, description = "Unauthorized")))]
pub async fn admin_list_thoughts(
    State(state): State<AppState>,
    _auth: crate::auth::AdminAuth,
    Query(q): Query<ListQuery>,
) -> Result<Json<ThoughtsListResponse>, AppError> {
    thought_page(&state, &q, true).await
}

// Offset lists, cursor feeds and month totals share these visibility and taxonomy checks.
const THOUGHT_SCOPE: &str = "FROM thoughts t
        WHERE NOT EXISTS (SELECT 1 FROM resource_meta m WHERE m.key='thought:'||t.id AND m.trashed_at IS NOT NULL)
          AND (?1 OR t.status='published') AND (?2 IS NULL OR t.status=?2)
          AND (?3 IS NULL OR t.category_id IN (SELECT b.category_id FROM category_branch b
              JOIN categories c ON c.id=b.ancestor_id WHERE c.name=?3))
          AND (?4 IS NULL OR EXISTS (SELECT 1 FROM thought_tags tt JOIN tags g ON g.id=tt.tag_id
              WHERE tt.thought_id=t.id AND g.name=?4))";

async fn thought_page(
    state: &AppState,
    q: &ListQuery,
    admin: bool,
) -> Result<Json<ThoughtsListResponse>, AppError> {
    // Express: min(parseInt(limit||'30'),100) / max(parseInt(offset||'0'),0)
    let limit = q.limit.as_deref().map_or(30, |s| js_parse_int(s, 30)).min(100);
    let limit = if limit < 0 { 100 } else { limit };
    let offset = q.offset.as_deref().map_or(0, |s| js_parse_int(s, 0)).max(0);

    let count = format!("SELECT COUNT(*) {THOUGHT_SCOPE}");
    let sql = format!(
        "SELECT {THOUGHT_SELECT} {THOUGHT_SCOPE} ORDER BY t.created_at DESC, t.id DESC LIMIT ?5 OFFSET ?6"
    );
    let status = q.status.map(ThoughtStatus::as_str);
    let mut tx = state.pool.begin().await?;
    let total = sqlx::query_scalar(sqlx::AssertSqlSafe(count.as_str()))
        .bind(admin)
        .bind(status)
        .bind(&q.category)
        .bind(&q.tag)
        .fetch_one(&mut *tx)
        .await?;
    let rows = sqlx::query_as::<_, ThoughtRow>(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(admin)
        .bind(status)
        .bind(&q.category)
        .bind(&q.tag)
        .bind(limit)
        .bind(offset)
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;

    Ok(Json(ThoughtsListResponse {
        total,
        message: "success",
        thoughts: rows.into_iter().map(|row| if admin { row.into_admin() } else { row.into() }).collect(),
    }))
}

#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct ThoughtDetailResponse {
    message: &'static str,
    thought: ThoughtOut,
}

/// `GET /api/thoughts/:id` —— 公開單篇。找不到回 404 `{"error":"not found"}`（對齊 Express）。
#[utoipa::path(get, path = "/api/thoughts/{id}", tag = "thoughts",
    params(("id" = String, Path)),
    responses((status = 200, body = ThoughtDetailResponse), (status = 404, description = "找不到")))]
pub async fn get_thought(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<ThoughtDetailResponse>, AppError> {
    let sql = format!("SELECT {THOUGHT_SELECT} FROM thoughts t WHERE t.id = ? AND t.status='published'");
    let row = sqlx::query_as::<_, ThoughtRow>(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(&id)
        .fetch_optional(&state.pool)
        .await?;

    match row {
        Some(r) => Ok(Json(ThoughtDetailResponse { message: "success", thought: r.into() })),
        // Express 回 404 + {"error":"not found"}；用 AppError 之外的明確分支處理
        None => Err(AppError::not_found("thought_missing", "not found")),
    }
}

/// `GET /api/thoughts/:id/comments` —— 與 blog 留言共用同一張 comments 表，
/// 只是 key 在 thought_id。重用 `posts::CommentRow`（公開欄位，不含 email 與 IP）。
#[utoipa::path(get, path = "/api/thoughts/{id}/comments", tag = "thoughts",
    params(("id" = String, Path)),
    responses((status = 200, body = CommentsResponse)))]
pub async fn list_thought_comments(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<CommentsResponse>, AppError> {
    let comments = sqlx::query_as::<_, CommentRow>(
        "SELECT id, post_id, author, content, likes, created_at, is_admin, website, status, parent_id, avatar_url, thought_id \
         FROM comments WHERE thought_id = ? AND status = 'approved' AND thought_id IN (SELECT id FROM thoughts WHERE status='published') ORDER BY created_at ASC",
    )
    .bind(&id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(CommentsResponse::new(comments)))
}

#[derive(Debug, Deserialize, utoipa::ToSchema)]
pub struct ReactBody {
    prev: Option<String>,
    next: Option<String>,
}

/// 反應值是否合法：like / dislike / '' / null。
fn react_ok(v: Option<&str>) -> bool {
    matches!(v, Some("like" | "dislike" | "") | None)
}

/// `POST /api/thoughts/:id/react` 的回應。
#[derive(Debug, Serialize, specta::Type, utoipa::ToSchema)]
pub struct ThoughtReactResponse {
    pub message: &'static str,
    #[specta(type = specta_typescript::Number)]
    pub likes: i64,
    #[specta(type = specta_typescript::Number)]
    pub dislikes: i64,
}

/// `POST /api/thoughts/:id/react` —— 讚/倒讚切換（依 prev→next 差值調整，clamp 0）。
/// 信任 client 的 prev（個人站可接受）。找不到 id 也回 success+0/0（對齊 Express，不 404）。
#[utoipa::path(post, path = "/api/thoughts/{id}/react", tag = "thoughts",
    params(("id" = String, Path)),
    responses((status = 200, body = ThoughtReactResponse)))]
pub async fn thought_react(
    State(state): State<AppState>,
    Path(id): Path<String>,
    headers: axum::http::HeaderMap,
    crate::error::JsonBody(body): crate::error::JsonBody<ReactBody>,
) -> Response {
    if !react_ok(body.prev.as_deref()) || !react_ok(body.next.as_deref()) {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": "bad reaction" }))).into_response();
    }
    let d_like =
        i64::from(body.next.as_deref() == Some("like")) - i64::from(body.prev.as_deref() == Some("like"));
    let d_dislike = i64::from(body.next.as_deref() == Some("dislike"))
        - i64::from(body.prev.as_deref() == Some("dislike"));

    let changed = match sqlx::query(
        "UPDATE thoughts SET likes = MAX(0, likes + ?), dislikes = MAX(0, dislikes + ?) WHERE id = ? AND status='published'",
    )
    .bind(d_like)
    .bind(d_dislike)
    .bind(&id)
    .execute(&state.pool)
    .await
    {
        Ok(r) => r.rows_affected(),
        Err(e) => return crate::error::internal_error(StatusCode::BAD_REQUEST, e),
    };
    if changed == 0 {
        return Json(ThoughtReactResponse { message: "success", likes: 0, dislikes: 0 }).into_response();
    }
    // 喜歡換成不喜歡是兩筆：收回一個、按下另一個
    let ctx = super::reaction_log::VisitCtx::from_headers(&headers);
    for (value, delta) in [("like", d_like), ("dislike", d_dislike)] {
        if delta != 0 {
            super::reaction_log::record(&state, "thought", id.parse().ok(), value, delta, &ctx).await;
        }
    }

    let row = sqlx::query_as::<_, (i64, i64)>(
        "SELECT likes, dislikes FROM thoughts WHERE id = ? AND status='published'",
    )
    .bind(&id)
    .fetch_optional(&state.pool)
    .await
    .ok()
    .flatten();
    let (likes, dislikes) = row.unwrap_or((0, 0));
    Json(ThoughtReactResponse { message: "success", likes, dislikes }).into_response()
}

// ════════════════ admin thoughts CRUD（requireAdmin）════════════════
use serde_json::Map;

use crate::util::{js_interp, js_truthy};

/// html entity decode，複製 Express `dec()`（同序替換；`&#0?39;` 兩型都處理）。
fn dec(s: Option<String>) -> Option<String> {
    s.map(|v| {
        v.replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#039;", "'")
            .replace("&#39;", "'")
    })
}

/// 從 html 抽 og meta（複製 Express 的兩條 regex：property/name 在 content 前或後）。
fn og(html: &str, prop: &str) -> Option<String> {
    let p = regex::escape(prop);
    let a = regex::RegexBuilder::new(&format!(
        r#"<meta[^>]+(?:property|name)=["']{p}["'][^>]+content=["']([^"']+)["']"#
    ))
    .case_insensitive(true)
    .build()
    .ok()?;
    if let Some(c) = a.captures(html).and_then(|c| c.get(1)) {
        return Some(c.as_str().to_string());
    }
    let b = regex::RegexBuilder::new(&format!(
        r#"<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']{p}["']"#
    ))
    .case_insensitive(true)
    .build()
    .ok()?;
    b.captures(html).and_then(|c| c.get(1)).map(|m| m.as_str().to_string())
}

/// 簡易 unfurl：抓 URL 的 og:title/description/image/site_name（複製 Express `unfurlUrl`）。
/// 失敗（非 http(s)/逾時/非 2xx）回 None。
async fn unfurl_url(http: &reqwest::Client, url: &str) -> Option<Value> {
    let parsed = reqwest::Url::parse(url).ok()?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return None;
    }
    let resp = http
        .get(url)
        .timeout(std::time::Duration::from_secs(6))
        .header("User-Agent", format!("Mozilla/5.0 (compatible; {})", crate::identity::user_agent("bot")))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let full = resp.text().await.ok()?;
    // JS html.slice(0, 200000)：UTF-16 code unit 截斷
    let html: String = if full.encode_utf16().count() > 200_000 {
        let units: Vec<u16> = full.encode_utf16().take(200_000).collect();
        String::from_utf16_lossy(&units)
    } else {
        full
    };

    let title_tag = regex::RegexBuilder::new(r"<title[^>]*>([^<]+)</title>")
        .case_insensitive(true)
        .build()
        .ok()?
        .captures(&html)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string());

    let title = dec(og(&html, "og:title").or(title_tag));
    let desc = dec(og(&html, "og:description").or_else(|| og(&html, "description")));
    let image = og(&html, "og:image");
    let host = parsed.host_str().unwrap_or("");
    let site = dec(og(&html, "og:site_name"))
        .unwrap_or_else(|| host.strip_prefix("www.").unwrap_or(host).to_string());

    Some(serde_json::json!({ "title": title, "desc": desc, "image": image, "site": site }))
}

/// 媒體 ref enrich：給 tmdbId + mediaType，向 TMDb 補完整卡片資料（複製 Express `enrichMediaRef`）。
/// key 順序：先 spread 原 json、再 source/url/title/…（serde Map insert 對既有 key 保位、新 key 追加，
/// 語意同 JS 物件賦值 → stringify 後 byte 對齊）。
async fn enrich_media_ref(http: &reqwest::Client, json: &Map<String, Value>) -> Map<String, Value> {
    let mut out = json.clone();
    out.insert("source".into(), Value::from("www.themoviedb.org"));
    let mt = if json.get("mediaType").and_then(|v| v.as_str()) == Some("movie") { "movie" } else { "tv" };
    let tmdb_id = json.get("tmdbId").filter(|v| js_truthy(Some(v))).map(js_interp);
    out.insert(
        "url".into(),
        match &tmdb_id {
            Some(id) => Value::from(format!("https://www.themoviedb.org/{mt}/{id}")),
            None => Value::Null,
        },
    );
    if let Some(token) = crate::util::tmdb_token()
        && let Some(id) = &tmdb_id
        && let Some(d) =
            crate::util::tmdb_get_json(http, &token, &format!("/3/{mt}/{id}?language=zh-TW")).await
    {
        let pick = |v: Option<&Value>| -> Option<String> {
            v.filter(|x| js_truthy(Some(x))).and_then(|x| x.as_str()).map(String::from)
        };
        let title = pick(json.get("title"))
            .or_else(|| pick(d.get("title")))
            .or_else(|| pick(d.get("name")))
            .unwrap_or_default();
        out.insert("title".into(), Value::from(title));
        out.insert("overview".into(), Value::from(pick(d.get("overview")).unwrap_or_default()));
        let rating = d
            .get("vote_average")
            .and_then(serde_json::Value::as_f64)
            .filter(|&v| v != 0.0)
            .map(|v| format!("{v:.1}"));
        out.insert("rating".into(), rating.map_or(Value::Null, Value::from));
        let genres = d
            .get("genres")
            .and_then(|g| g.as_array())
            .map(|a| {
                a.iter().filter_map(|g| g.get("name").and_then(|n| n.as_str())).collect::<Vec<_>>().join(", ")
            })
            .filter(|s| !s.is_empty());
        out.insert("genres".into(), genres.map_or(Value::Null, Value::from));
        // (release_date || first_air_date || '').slice(0,4) || json.year || null
        let date = pick(d.get("release_date")).or_else(|| pick(d.get("first_air_date"))).unwrap_or_default();
        let y: String = date.chars().take(4).collect();
        let year = if !y.is_empty() {
            Value::from(y)
        } else if js_truthy(json.get("year")) {
            json.get("year").cloned().unwrap_or(Value::Null)
        } else {
            Value::Null
        };
        out.insert("year".into(), year);
        let poster = if js_truthy(json.get("poster")) {
            json.get("poster").cloned().unwrap_or(Value::Null)
        } else if let Some(p) = pick(d.get("poster_path")) {
            Value::from(format!("https://image.tmdb.org/t/p/w500{p}"))
        } else {
            Value::Null
        };
        out.insert("poster".into(), poster);
    }
    out
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
enum ThoughtStatus {
    Draft,
    Published,
}
impl ThoughtStatus {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::Published => "published",
        }
    }
}

#[derive(Debug, Default, Deserialize, Serialize, utoipa::ToSchema)]
pub struct AdminThoughtBody {
    save_working_copy: Option<bool>,
    confirmed_resources: Option<Value>,
    images: Option<Vec<media::ThoughtImage>>,
    expected_revision: Option<i64>,
    status: Option<ThoughtStatus>,
    #[serde(skip)]
    x_source: Option<super::x_import::XSource>,

    #[serde(default, deserialize_with = "super::content_origin::present_value")]
    content_origin: Option<Value>,
    #[serde(default, deserialize_with = "super::categories::optional_change")]
    #[schema(value_type = Option<String>)]
    #[allow(clippy::option_option, reason = "PATCH distinguishes an omitted field from an explicit null")]
    category: Option<Option<String>>,
    tags: Option<Vec<String>>,
    content: Option<String>,
    #[serde(rename = "refUrl")]
    ref_url: Option<String>,
    #[serde(rename = "ref")]
    ref_obj: Option<Value>,
    #[serde(rename = "clearRef")]
    clear_ref: Option<Value>,
    /// 動詞的 key（見 `VERBS`）；編輯時給空字串是拿掉
    verb: Option<String>,
}

/// 碎念能用的動詞。存 key 不存字：前台五個語系各自翻
pub const VERBS: &[&str] = &["watched", "read", "listened", "played", "shared"];

/// 把 body 的 verb 整理成要存的值：`Ok(None)` 是沒有動詞，不認得的回 `Err`
fn clean_verb(v: Option<&str>) -> Result<Option<String>, ()> {
    match v.map(str::trim) {
        None | Some("") => Ok(None),
        Some(v) if VERBS.contains(&v) => Ok(Some(v.to_string())),
        Some(_) => Err(()),
    }
}

fn bad_verb() -> Response {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "error": "verb must be one of watched/read/listened/played/shared" })),
    )
        .into_response()
}

/// 依 body 解析出 (ref_type, ref_url, ref_json)（POST 分支邏輯；PUT 不做 media enrich）。
async fn resolve_ref_for_create(
    http: &reqwest::Client,
    body: &AdminThoughtBody,
) -> (Option<String>, Option<String>, Option<String>) {
    if let Some(r) = &body.ref_obj {
        let rtype = r.get("type").and_then(|v| v.as_str()).unwrap_or("");
        let json_truthy = js_truthy(r.get("json"));
        // 只有帶 tmdbId 的才去 TMDb 補卡片；書與歌（後台從書架、Spotify 帶來的）原樣存下
        let has_tmdb = js_truthy(r.get("json").and_then(|j| j.get("tmdbId")));
        if rtype == "media" && json_truthy && has_tmdb {
            let obj = r.get("json").and_then(|v| v.as_object()).cloned().unwrap_or_default();
            let m = enrich_media_ref(http, &obj).await;
            let url = m.get("url").filter(|v| js_truthy(Some(v))).and_then(|v| v.as_str()).map(String::from);
            let s = serde_json::to_string(&Value::Object(m)).ok();
            return (Some("media".into()), url, s);
        }
        if !rtype.is_empty() && json_truthy {
            let url = r.get("url").filter(|v| js_truthy(Some(v))).and_then(|v| v.as_str()).map(String::from);
            let s = r.get("json").and_then(|j| serde_json::to_string(j).ok());
            return (Some(rtype.to_string()), url, s);
        }
    }
    if let Some(u) = body.ref_url.as_deref().filter(|s| !s.is_empty()) {
        let meta = unfurl_url(http, u).await.unwrap_or_else(|| serde_json::json!({}));
        return (Some("link".into()), Some(u.to_string()), serde_json::to_string(&meta).ok());
    }
    (None, None, None)
}

/// Absence keeps an existing assignment. Null or an empty name clears it.
async fn set_taxonomy(
    conn: &mut sqlx::SqliteConnection,
    id: i64,
    body: &AdminThoughtBody,
) -> Result<(), AppError> {
    if let Some(change) = &body.category {
        let category_id = match change.as_deref().map(str::trim).filter(|name| !name.is_empty()) {
            None => None,
            Some(name) => Some(
                sqlx::query_scalar::<_, i64>("SELECT id FROM categories WHERE name=?")
                    .bind(name)
                    .fetch_optional(&mut *conn)
                    .await?
                    .ok_or_else(|| AppError::not_found("category_missing", "Category not found"))?,
            ),
        };
        sqlx::query("UPDATE thoughts SET category_id=? WHERE id=?")
            .bind(category_id)
            .bind(id)
            .execute(&mut *conn)
            .await?;
    }
    if let Some(tags) = &body.tags {
        super::tags::replace_tags(conn, super::tags::TaggedContent::Thought(id), tags).await?;
    }
    Ok(())
}

/// `POST /api/admin/thoughts` —— 建立碎念（可帶 refUrl 自動 unfurl，或 ref:{type,url,json}；帶 tmdbId 的 media 會 TMDb enrich）。
/// 附了東西的話內容可以空著（「看了」一部，不多說）。
#[utoipa::path(post, path = "/api/admin/thoughts", tag = "admin",params(("Idempotency-Key"=Option<String>,Header)), security(("bearer" = [])),
    responses((status = 200, description = "建立動態紀錄（動態 JSON）"), (status = 401, description = "未授權")))]
pub async fn admin_create_thought(
    State(state): State<AppState>,
    auth: crate::auth::AdminAuth,
    headers: axum::http::HeaderMap,
    crate::error::JsonBody(body): crate::error::JsonBody<AdminThoughtBody>,
) -> Response {
    let receipt =
        match super::resources::Creation::from_headers(&headers, "thought", auth.0.db_user_id, &body) {
            Ok(v) => v,
            Err(reply) => return *reply,
        };
    create_thought(state, body, &auth.0, receipt, None).await
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct DraftUpdate {
    images: Option<Vec<media::ThoughtImage>>,
    content: String,
    x_source: super::x_import::XSource,
    #[serde(rename = "ref")]
    attachment: Option<Value>,
}

#[utoipa::path(post, path="/api/admin/thoughts/import", tag="admin", security(("bearer"=[])), request_body=DraftUpdate,
    responses((status=200,description="Private X update receipt"),(status=403,description="Owner required")))]
pub async fn import_update(
    State(state): State<AppState>,
    owner: crate::auth::OwnerAuth,
    crate::error::JsonBody(input): crate::error::JsonBody<DraftUpdate>,
) -> Response {
    if input.content.len() > 512 * 1024
        || input.content.contains('\0')
        || input.attachment.as_ref().is_some_and(|r| {
            r.get("type").and_then(Value::as_str) != Some("link")
                || !r.get("json").is_some_and(Value::is_object)
        })
    {
        return crate::error::Problem::new(
            "x_update_invalid",
            "Expected plain text and an optional resolved link card",
        )
        .respond(StatusCode::BAD_REQUEST);
    }
    create_thought(
        state,
        AdminThoughtBody {
            images: input.images,
            content: Some(input.content),
            x_source: Some(input.x_source),
            ref_obj: input.attachment,
            ..Default::default()
        },
        &owner.0,
        None,
        None,
    )
    .await
}

pub(super) async fn create_thought(
    state: AppState,
    mut body: AdminThoughtBody,
    actor: &crate::auth::AdminUser,
    receipt: Option<super::resources::Creation>,
    upload: Option<super::resources::uploads::Commit>,
) -> Response {
    let images = body.images.as_deref().unwrap_or_default();
    if let Err(e) = media::validate(images, body.x_source.is_some()) {
        return e.respond(StatusCode::BAD_REQUEST);
    }
    let origin = match super::content_origin::parse(body.content_origin.as_ref()) {
        Ok(value) => value,
        Err(e) => return e.respond(StatusCode::BAD_REQUEST),
    };

    let source = match body.x_source.take().map(super::x_import::XSource::validate).transpose() {
        Ok(source) => source,
        Err(e) => return e.respond(StatusCode::BAD_REQUEST),
    };
    if source.is_some() && (matches!(body.status, Some(ThoughtStatus::Published)) || body.ref_url.is_some()) {
        return crate::error::Problem::new(
            "x_import_private",
            "X imports require draft status and previously resolved references",
        )
        .respond(StatusCode::BAD_REQUEST);
    }
    let status = body.status.unwrap_or(ThoughtStatus::Draft).as_str();
    let origin = source.as_ref().map(|x| x.origin.clone()).or(origin);
    let content = body.content.clone().unwrap_or_default();
    let attaches = body.ref_obj.is_some() || body.ref_url.as_deref().is_some_and(|u| !u.trim().is_empty());
    if content.trim().is_empty() && images.is_empty() && !attaches {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": "content required" }))).into_response();
    }
    let Ok(verb) = clean_verb(body.verb.as_deref()) else { return bad_verb() };
    let (ref_type, r_url, ref_json) = resolve_ref_for_create(&state.http, &body).await;
    if content.trim().is_empty() && images.is_empty() && ref_type.is_none() {
        // 給了 ref 物件但形狀不對（沒有 type 或 json），等於什麼都沒附
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": "content required" }))).into_response();
    }
    let result: Result<_, AppError> = async {
        let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
        if let Some(create)=&receipt {
            if status!="draft"{return Ok(StatusCode::BAD_REQUEST.into_response());}
            if let Some(reply)=create.replay(&mut tx).await?{return Ok(reply);}
        }
        let input = super::x_import::Item::Update {content: content.trim(), ref_type:ref_type.as_deref(), ref_url:r_url.as_deref(),ref_json:ref_json.as_deref()};
        if !media::available(&mut tx, images, actor).await? {
            return Ok(crate::error::Problem::new("thought_image_unavailable","Image unavailable").respond(StatusCode::BAD_REQUEST));
        }
        if let Some(s) = &source && let Some(mut receipt) = s.existing(&mut tx, &input).await? {
            if !matches!(receipt.sync_result,"kind_conflict"|"removed")
                && body.images.is_some() && media::read(&mut tx,receipt.id).await? != images
                    && receipt.sync_result!="needs_review" {
                    let writable: bool=sqlx::query_scalar("SELECT status='draft' AND edited=0 FROM thoughts WHERE id=?")
                        .bind(receipt.id).fetch_one(&mut *tx).await?;
                    if writable {media::replace(&mut tx,receipt.id,images).await?; receipt.sync_result="updated";}
                    else {receipt.sync_result="needs_review";}
            }
            tx.commit().await?;
            return Ok(receipt.body().into_response());
        }
        let id = sqlx::query("INSERT INTO thoughts (content_origin,content,ref_type,ref_url,ref_json,verb,status,created_at) VALUES (?,?,?,?,?,?,?,COALESCE(?,datetime('now')))")
            .bind(&origin).bind(content.trim()).bind(&ref_type).bind(&r_url).bind(&ref_json).bind(verb).bind(status)
            .bind(source.as_ref().map(|x|&x.date)).execute(&mut *tx).await?.last_insert_rowid();
        if let Some(s) = &source {s.register(&mut tx,id,&input).await?;}
        if !images.is_empty() {media::replace(&mut tx,id,images).await?;}
        set_taxonomy(&mut tx, id, &body).await?;
        if status=="published" && let Some(error)=super::resources::check_dependencies(&mut tx,&[format!("thought:{id}")],body.confirmed_resources.as_ref(),actor.role=="OWNER",false).await?{return Ok(error)}
        if let Some(create)=receipt {create.record(&mut tx,&format!("thought:{id}")).await?;}
        if let Some(source)=upload {return source.finish(tx,&format!("thought:{id}")).await;}
        tx.commit().await?;
        Ok((if source.is_some() { Json(json!({"data":{"id":id,"reused":false,"sync_result":"created","status":"draft"}})) } else { Json(json!({ "message": "success", "id": id, "status":status })) }).into_response())
    }.await;
    result.into_response()
}

/// `PUT /api/admin/thoughts/:id` —— 編輯（標記 edited + updated_at）。
/// ref 分支對齊 Express：clearRef → 清空；ref{type,json} → 直接覆寫（**不** enrich）；
/// refUrl 且與現值不同 → 重新 unfurl；否則保留原 ref。
#[utoipa::path(put, path = "/api/admin/thoughts/{id}", tag = "admin", security(("bearer" = [])),
    params(("id" = String, Path)),
    responses((status = 200, description = "更新動態紀錄（動態 JSON）"), (status = 401, description = "未授權")))]
pub async fn admin_update_thought(
    State(state): State<AppState>,
    Path(id): Path<String>,
    auth: crate::auth::AdminAuth,
    crate::error::JsonBody(body): crate::error::JsonBody<AdminThoughtBody>,
) -> Response {
    update_thought(state, id, auth, body, None).await
}
pub(super) async fn update_thought(
    state: AppState,
    id: String,
    auth: crate::auth::AdminAuth,
    body: AdminThoughtBody,
    upload: Option<super::resources::uploads::Commit>,
) -> Response {
    if let Some(images) = &body.images
        && let Err(e) = media::validate(images, false)
    {
        return e.respond(StatusCode::BAD_REQUEST);
    }
    if body.x_source.is_some() {
        return crate::error::Problem::new("x_source_immutable", "Use the import endpoint to sync a source")
            .respond(StatusCode::BAD_REQUEST);
    }
    let origin = match super::content_origin::parse(body.content_origin.as_ref()) {
        Ok(value) => value,
        Err(e) => return e.respond(StatusCode::BAD_REQUEST),
    };

    type Row =
        (String, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, String);
    let row = sqlx::query_as::<_, Row>(
        "SELECT content, ref_type, ref_url, ref_json, verb, content_origin, status FROM thoughts WHERE id = ?",
    )
    .bind(&id)
    .fetch_optional(&state.pool)
    .await;
    let original = match row {
        Err(e) => return crate::error::internal_error(StatusCode::INTERNAL_SERVER_ERROR, e),
        Ok(None) => return (StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))).into_response(),
        Ok(Some(r)) => r,
    };

    let Ok(numeric_id) = id.parse::<i64>() else { return StatusCode::NOT_FOUND.into_response() };
    let key = format!("thought:{numeric_id}");
    let pending = match sqlx::query_scalar::<_, sqlx::types::Json<Value>>(
        "SELECT body FROM resource_edits WHERE key=?",
    )
    .bind(&key)
    .fetch_optional(&state.pool)
    .await
    {
        Ok(row) => row,
        Err(e) => return AppError::from(e).into_response(),
    };
    let mut original = original;
    if let Some(sqlx::types::Json(data)) = pending {
        let field = |k: &str| data[k].as_str().map(str::to_owned);
        original.0 = field("content").unwrap_or_default();
        original.1 = field("ref_type");
        original.2 = field("ref_url");
        original.3 = field("ref_json");
        original.4 = field("verb");
    }
    let (old_content, mut ref_type, mut r_url, mut ref_json, old_verb, _, _) = original.clone();
    if js_truthy(body.clear_ref.as_ref()) {
        ref_type = None;
        r_url = None;
        ref_json = None;
    } else if let Some(r) = &body.ref_obj {
        let rtype = r.get("type").and_then(|v| v.as_str()).unwrap_or("");
        if !rtype.is_empty() && js_truthy(r.get("json")) {
            ref_type = Some(rtype.to_string());
            r_url = r.get("url").filter(|v| js_truthy(Some(v))).and_then(|v| v.as_str()).map(String::from);
            ref_json = r.get("json").and_then(|j| serde_json::to_string(j).ok());
        }
    } else if let Some(u) = body.ref_url.as_deref().filter(|s| !s.is_empty())
        && Some(u.to_string()) != r_url
    {
        let meta = unfurl_url(&state.http, u).await.unwrap_or_else(|| serde_json::json!({}));
        ref_type = Some("link".into());
        r_url = Some(u.to_string());
        ref_json = serde_json::to_string(&meta).ok();
    }

    let new_content = match &body.content {
        Some(c) => c.trim().to_string(),
        None => old_content,
    };
    let verb = match &body.verb {
        None => old_verb,
        Some(v) => match clean_verb(Some(v)) {
            Ok(v) => v,
            Err(()) => return bad_verb(),
        },
    };
    let result: Result<_, AppError> = async {
        let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
        let private_save=!matches!(body.status,Some(ThoughtStatus::Published)) && (body.save_working_copy==Some(true) || (body.expected_revision.is_some() && (body.content.is_some()||body.category.is_some()||body.tags.is_some()||body.images.is_some()||body.ref_obj.is_some()||body.ref_url.is_some()||body.verb.is_some()||body.clear_ref.is_some()||body.content_origin.is_some())));
        let staging=match super::resources::begin_edit(&mut tx,&key,body.expected_revision,private_save).await?{
            Ok(v)=>v,Err(error)=>return Ok(error)
        };
        if let Some(images)=&body.images && !media::available(&mut tx,images,&auth.0).await? {
            return Ok(crate::error::Problem::new("thought_image_unavailable","Image unavailable").respond(StatusCode::BAD_REQUEST));
        }
        if new_content.is_empty() && ref_type.is_none() {
            let has_images=if let Some(images)=&body.images {!images.is_empty()} else {
                sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM thought_images WHERE thought_id=?)").bind(&id).fetch_one(&mut *tx).await?
            };
            if !has_images {return Ok((StatusCode::BAD_REQUEST,Json(json!({"error":"content required"}))).into_response());}
        }
        let written = sqlx::query_scalar::<_, i64>(
            "UPDATE thoughts SET status=COALESCE(?,status), content_origin=CASE WHEN ? THEN ? ELSE content_origin END, content=?, ref_type=?, ref_url=?, ref_json=?, verb=?, updated_at=CURRENT_TIMESTAMP,
             edited=1 WHERE id=? AND content=? AND ref_type IS ? AND ref_url IS ? AND ref_json IS ? AND verb IS ? AND status=? RETURNING id"
        ).bind(body.status.map(ThoughtStatus::as_str)).bind(body.content_origin.is_some()).bind(&origin).bind(new_content).bind(ref_type).bind(r_url).bind(ref_json).bind(verb).bind(&id)
         .bind(&original.0).bind(&original.1).bind(&original.2).bind(&original.3).bind(&original.4).bind(&original.6)
         .fetch_optional(&mut *tx).await?;
        let Some(written) = written else {
            return Ok(crate::error::Problem::new("thought_changed", "This update changed; reload before saving")
                .respond(StatusCode::CONFLICT));
        };
        if let Some(images)=&body.images && media::read(&mut tx,written).await? != *images {media::replace(&mut tx,written,images).await?;}
        set_taxonomy(&mut tx, written, &body).await?;
        if staging {super::resources::finish_edit(&mut tx,&key,numeric_id).await?;}
        else if body.status.map_or(original.6=="published",|status|matches!(status,ThoughtStatus::Published)) &&
            let Some(error)=super::resources::check_dependencies(&mut tx,&[key],body.confirmed_resources.as_ref(),auth.0.role=="OWNER",false).await?{return Ok(error)}
        if let Some(source)=upload {return source.finish(tx,&format!("thought:{numeric_id}")).await;}
        tx.commit().await?;
        Ok(Json(json!({ "message": "success" })).into_response())
    }.await;
    result.into_response()
}

/// `DELETE /api/admin/thoughts/:id` —— 刪碎念（連同其留言）。
/// 注意：Express 此端點**不回 404**（刪 0 列也回 success），照抄。
#[utoipa::path(delete, path = "/api/admin/thoughts/{id}", tag = "admin", security(("bearer" = [])),
    params(("id" = String, Path)),
    responses((status = 200, description = "刪除動態紀錄"), (status = 401, description = "未授權")))]
pub async fn admin_delete_thought(
    State(state): State<AppState>,
    _auth: crate::auth::AdminAuth,
    Path(id): Path<String>,
) -> Response {
    if let Err(e) =
        sqlx::query("DELETE FROM comments WHERE thought_id = ?").bind(&id).execute(&state.pool).await
    {
        tracing::warn!("[thoughts] 刪 thought {id} 連帶留言失敗: {e}");
    }
    match sqlx::query("DELETE FROM thoughts WHERE id = ?").bind(&id).execute(&state.pool).await {
        Ok(_) => Json(json!({ "message": "success" })).into_response(),
        Err(e) => crate::error::internal_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

/// `GET /api/thoughts/rss` —— 公開 RSS feed（碎念，最新 30 筆）。移植 `routes/thoughts.js`。
#[utoipa::path(get, path = "/api/thoughts/rss", tag = "thoughts",
    responses((status = 200, description = "動態紀錄 RSS feed（XML）")))]
pub async fn thoughts_rss(State(state): State<AppState>) -> Response {
    use crate::util::{escape_html, js_date_to_utc_string, js_interp, js_substring_prefix, js_truthy};
    type Row = (i64, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>);
    let rows = sqlx::query_as::<_, Row>(
        "SELECT id, content, ref_type, ref_url, ref_json, created_at FROM thoughts WHERE status='published' \
         ORDER BY created_at DESC, id DESC LIMIT 30",
    )
    .fetch_all(&state.pool)
    .await;
    // Express：res.status(500).send('error')（text/html）
    let Ok(rows) = rows else {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            [(axum::http::header::CONTENT_TYPE, "text/html; charset=utf-8")],
            "error",
        )
            .into_response();
    };
    let site_url = crate::identity::site_url();
    let mut items = String::new();
    for (id, content, ref_type, ref_url, ref_json, created_at) in &rows {
        let link = format!("{site_url}/thinking/{id}");
        // ref = safeParse(ref_json)：解析成功且 truthy 才算「有 ref」
        let ref_val: Option<Value> = ref_json.as_deref().and_then(|s| serde_json::from_str(s).ok());
        // desc = content || ''
        let content_str = content.clone().unwrap_or_default();
        let mut desc = content_str.clone();
        if js_truthy(ref_val.as_ref()) {
            // ref.title || ''
            let title = ref_val.as_ref().and_then(|v| v.get("title"));
            let t = match title {
                Some(v) if js_truthy(Some(v)) => js_interp(v),
                _ => String::new(),
            };
            match ref_type.as_deref() {
                Some("link") => {
                    // r.ref_url || ''
                    let u = ref_url.as_deref().filter(|s| !s.is_empty()).unwrap_or("");
                    let _ = write!(desc, "\n\n🔗 {t} {u}");
                }
                Some("media") => {
                    let kind = ref_val.as_ref().and_then(|v| v.get("kind")).and_then(Value::as_str);
                    let icon = match kind {
                        Some("book") => "📖",
                        Some("track") => "🎧",
                        _ => "🎬",
                    };
                    let _ = write!(desc, "\n\n{icon} {t}");
                }
                _ => {}
            }
        }
        // title = esc((content||'').slice(0,60))；只附了作品、沒寫字的那種，標題用作品名
        let desc = desc.trim_start().to_string();
        let title_src = if content_str.trim().is_empty() {
            ref_val
                .as_ref()
                .and_then(|v| v.get("title"))
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string()
        } else {
            content_str
        };
        let title_esc = escape_html(&js_substring_prefix(&title_src, 60));
        let pub_date = js_date_to_utc_string(created_at.as_deref());
        let _ = write!(
            items,
            "<item><title>{title_esc}</title><link>{link}</link><guid>{link}</guid><pubDate>{pub_date}</pubDate><description>{}</description></item>",
            escape_html(&desc)
        );
    }
    let config = crate::handlers::site_config::current();
    let lang = crate::handlers::site_config::default_locale();
    let name = config
        .as_ref()
        .and_then(|s| s.page_titles.get("moments")?.get(&lang))
        .map_or("動態紀錄", String::as_str);
    let description = config
        .as_ref()
        .and_then(|s| s.page_descriptions.get("moments")?.get(&lang))
        .map_or("按時間記錄觀察、進展與相關內容", String::as_str);
    let xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rss version=\"2.0\"><channel><title>{} · {}</title><link>{site_url}/thinking</link><description>{}</description><generator>{}</generator>{items}</channel></rss>",
        escape_html(name),
        escape_html(&crate::identity::site_name()),
        escape_html(description),
        crate::identity::SOFTWARE,
    );
    ([(axum::http::header::CONTENT_TYPE, "application/rss+xml; charset=utf-8")], xml).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{method as m, path as p};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    // 這一塊全是「解析別人給的東西」：JS 語意的數字解析、HTML entity、og meta、
    // TMDb 回應塑形。解錯了不會有錯誤訊息——碎念的連結卡就是少一張圖、少一行說明，
    // 或是整張卡的標題變空白。

    #[test]
    fn js_parse_int_照抄_parseint_的前綴語意() {
        assert_eq!(js_parse_int("30", 0), 30);
        assert_eq!(js_parse_int("  42  ", 0), 42, "前導空白要跳過");
        assert_eq!(js_parse_int("12abc", 0), 12, "取到第一個非數字為止");
        assert_eq!(js_parse_int("-5", 0), -5);
        assert_eq!(js_parse_int("+7", 0), 7);
        // 解不出數字時用預設值——回 0 的話 limit 會變成「一則都不給」
        assert_eq!(js_parse_int("abc", 30), 30);
        assert_eq!(js_parse_int("", 30), 30);
        assert_eq!(js_parse_int("   ", 30), 30);
        assert_eq!(js_parse_int("+", 30), 30, "只有符號不算數字");
        assert_eq!(js_parse_int("-", 30), 30);
        assert_eq!(js_parse_int("3.9", 0), 3, "小數點之後不吃（parseInt 不是 parseFloat）");
    }

    #[test]
    fn dec_把_html_entity_還原_兩種單引號都要() {
        assert_eq!(dec(Some("a &amp; b".into())).unwrap(), "a & b");
        assert_eq!(dec(Some("&lt;b&gt;".into())).unwrap(), "<b>");
        assert_eq!(dec(Some("&quot;引用&quot;".into())).unwrap(), "\"引用\"");
        // 兩種寫法都要處理：不同網站產的 HTML 各用一種
        assert_eq!(dec(Some("it&#039;s".into())).unwrap(), "it's");
        assert_eq!(dec(Some("it&#39;s".into())).unwrap(), "it's");
        assert_eq!(dec(None), None);
        // 沒有 entity 的原樣返回
        assert_eq!(dec(Some("純文字".into())).unwrap(), "純文字");
    }

    #[test]
    fn og_兩種屬性順序都抓得到() {
        // 實務上兩種寫法都很常見（Next.js 產一種、WordPress 產另一種），
        // 只支援一種的話有一半的網站會抓不到卡片。
        let a = r#"<meta property="og:title" content="標題 A">"#;
        assert_eq!(og(a, "og:title").as_deref(), Some("標題 A"), "property 在 content 之前");
        let b = r#"<meta content="標題 B" property="og:title">"#;
        assert_eq!(og(b, "og:title").as_deref(), Some("標題 B"), "content 在 property 之前");
        // name= 而不是 property=（description 常這樣寫）
        let c = r#"<meta name="description" content="說明">"#;
        assert_eq!(og(c, "description").as_deref(), Some("說明"));
        // 大小寫不敏感
        let d = r#"<META PROPERTY="OG:TITLE" CONTENT="大寫">"#;
        assert_eq!(og(d, "og:title").as_deref(), Some("大寫"));
        // 單引號
        let e = r"<meta property='og:image' content='https://x/i.png'>";
        assert_eq!(og(e, "og:image").as_deref(), Some("https://x/i.png"));
        // 找不到就是 None（不要回空字串，呼叫端靠 None 決定要不要 fallback）
        assert_eq!(og("<html></html>", "og:title"), None);
    }

    #[test]
    fn react_ok_只收四種值() {
        for ok in [Some("like"), Some("dislike"), Some(""), None] {
            assert!(react_ok(ok), "{ok:?} 應該放行");
        }
        for bad in ["love", "LIKE", "1", "null"] {
            assert!(!react_ok(Some(bad)), "{bad} 應該被擋");
        }
    }

    #[tokio::test]
    async fn unfurl_url_優先用_og_沒有才退到_title() {
        let server = MockServer::start().await;
        Mock::given(m("GET"))
            .and(p("/full"))
            .respond_with(ResponseTemplate::new(200).set_body_string(
                r#"<html><head><title>頁面標題</title>
                <meta property="og:title" content="OG 標題">
                <meta property="og:description" content="OG 說明">
                <meta property="og:image" content="https://x/i.png">
                <meta property="og:site_name" content="某站">
                </head></html>"#,
            ))
            .mount(&server)
            .await;
        Mock::given(m("GET"))
            .and(p("/bare"))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_string("<html><head><title>  只有 title  </title></head></html>"),
            )
            .mount(&server)
            .await;

        let http = reqwest::Client::new();
        let v = unfurl_url(&http, &format!("{}/full", server.uri())).await.expect("抓得到");
        assert_eq!(v["title"], "OG 標題");
        assert_eq!(v["desc"], "OG 說明");
        assert_eq!(v["image"], "https://x/i.png");
        assert_eq!(v["site"], "某站");

        // 沒有 og:title → 退回 <title>，而且要 trim
        let v = unfurl_url(&http, &format!("{}/bare", server.uri())).await.expect("抓得到");
        assert_eq!(v["title"], "只有 title");
        assert!(v["desc"].is_null());
        // 沒有 og:site_name → 用 host（並去掉 www.）
        assert_eq!(v["site"], "127.0.0.1", "退回 host");
    }

    #[tokio::test]
    async fn unfurl_url_對非_http_與非_2xx_回_none() {
        let server = MockServer::start().await;
        Mock::given(m("GET")).and(p("/gone")).respond_with(ResponseTemplate::new(404)).mount(&server).await;
        let http = reqwest::Client::new();

        // 非 http(s) 一律拒絕——不然這支會變成任意 scheme 的讀取器
        for bad in ["file:///etc/passwd", "ftp://example.com/x", "javascript:alert(1)", "不是網址"] {
            assert!(unfurl_url(&http, bad).await.is_none(), "{bad} 應該回 None");
        }
        // 非 2xx 也不該生出一張空卡片
        assert!(unfurl_url(&http, &format!("{}/gone", server.uri())).await.is_none());
    }

    /// TMDb enrich：碎念引用影劇時的卡片內容。
    /// 這裡每一個 fallback 都是「使用者已經填了就別覆蓋」的規則。
    #[tokio::test]
    async fn enrich_media_ref_補完卡片但不覆蓋使用者已填的欄位() {
        let server = MockServer::start().await;
        // SAFETY: 測試專用 env；nextest 一測試一行程。
        unsafe {
            std::env::set_var("TMDB_BASE_URL", server.uri());
            std::env::set_var("TMDB_API_TOKEN", "t");
        }
        Mock::given(m("GET"))
            .and(p("/3/tv/1396"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "name": "絕命毒師",
                "overview": "高中化學老師的故事",
                "vote_average": 8.879,
                "genres": [{ "name": "劇情" }, { "name": "犯罪" }],
                "first_air_date": "2008-01-20",
                "poster_path": "/bb.jpg",
            })))
            .mount(&server)
            .await;

        let http = reqwest::Client::new();
        let mut input = Map::new();
        input.insert("tmdbId".into(), json!(1396));
        input.insert("mediaType".into(), json!("tv"));
        let out = enrich_media_ref(&http, &input).await;

        assert_eq!(out["source"], "www.themoviedb.org");
        assert_eq!(out["url"], "https://www.themoviedb.org/tv/1396");
        assert_eq!(out["title"], "絕命毒師", "tv 沒有 title 欄位，要退到 name");
        assert_eq!(out["overview"], "高中化學老師的故事");
        assert_eq!(out["rating"], "8.9", "評分固定一位小數");
        assert_eq!(out["genres"], "劇情, 犯罪", "類型用逗號串起來");
        assert_eq!(out["year"], "2008", "tv 走 first_air_date 的前四碼");
        assert_eq!(out["poster"], "https://image.tmdb.org/t/p/w500/bb.jpg");

        // 使用者自己填過的 title / poster / year 不該被 TMDb 蓋掉
        let mut input = Map::new();
        input.insert("tmdbId".into(), json!(1396));
        input.insert("mediaType".into(), json!("tv"));
        input.insert("title".into(), json!("我自己取的標題"));
        input.insert("poster".into(), json!("https://my/own.jpg"));
        let out = enrich_media_ref(&http, &input).await;
        assert_eq!(out["title"], "我自己取的標題");
        assert_eq!(out["poster"], "https://my/own.jpg");

        // SAFETY: 見上。
        unsafe {
            std::env::remove_var("TMDB_BASE_URL");
            std::env::remove_var("TMDB_API_TOKEN");
        }
    }

    #[tokio::test]
    async fn enrich_media_ref_沒有_tmdbid_時_url_是_null_也不打外部() {
        let server = MockServer::start().await;
        // SAFETY: 見上。
        unsafe {
            std::env::set_var("TMDB_BASE_URL", server.uri());
            std::env::set_var("TMDB_API_TOKEN", "t");
        }
        let http = reqwest::Client::new();
        let mut input = Map::new();
        input.insert("mediaType".into(), json!("movie"));
        let out = enrich_media_ref(&http, &input).await;
        assert_eq!(out["source"], "www.themoviedb.org");
        assert!(out["url"].is_null(), "沒有 id 就組不出網址，不該生一個 /movie/undefined 出來");
        assert!(server.received_requests().await.unwrap().is_empty(), "沒有 id 就不該打 TMDb");

        // 評分是 0 時當成沒有（TMDb 對沒人評分的作品回 0）
        Mock::given(m("GET"))
            .and(p("/3/movie/1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "title": "沒人評分的電影", "vote_average": 0.0, "genres": [],
            })))
            .mount(&server)
            .await;
        let mut input = Map::new();
        input.insert("tmdbId".into(), json!(1));
        input.insert("mediaType".into(), json!("movie"));
        let out = enrich_media_ref(&http, &input).await;
        assert!(out["rating"].is_null(), "0 分要當成沒有評分，不是顯示 0.0");
        assert!(out["genres"].is_null(), "空的類型陣列不該變成空字串");
        assert!(out["year"].is_null(), "沒有日期就是 null");

        // SAFETY: 見上。
        unsafe {
            std::env::remove_var("TMDB_BASE_URL");
            std::env::remove_var("TMDB_API_TOKEN");
        }
    }
}
