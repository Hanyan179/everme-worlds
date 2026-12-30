use axum::{
    Json,
    extract::{Query, State},
};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{error::AppError, state::AppState};

/// `GET /api/categories` 單列。欄位順序對齊 Express SELECT。
#[derive(Debug, Serialize, FromRow, utoipa::ToSchema, specta::Type)]
pub struct CategoryRow {
    #[specta(type = specta_typescript::Number)]
    pub id: i64,
    pub name: String,
    pub slug: String,
    #[specta(type = Option<specta_typescript::Number>)]
    pub parent_id: Option<i64>,
    pub description: Option<String>,
    pub short_description: Option<String>,
    pub updated_at: Option<String>,
    #[specta(type = specta_typescript::Number)]
    pub post_count: i64,
    #[specta(type = specta_typescript::Number)]
    pub thought_count: i64,
    /// 顯示用譯名（name 仍是資料鍵）。沒填就由前端 fallback 回 name。
    pub name_en: Option<String>,
    pub name_ja: Option<String>,
    pub name_ko: Option<String>,
    pub name_zh_cn: Option<String>,
    /// 描述的譯文（tooltip 用）。
    pub description_en: Option<String>,
    pub description_ja: Option<String>,
    pub description_ko: Option<String>,
    pub description_zh_cn: Option<String>,
    pub short_description_en: Option<String>,
    pub short_description_ja: Option<String>,
    pub short_description_ko: Option<String>,
    pub short_description_zh_cn: Option<String>,
    /// 繁中譯文：原名不是繁中的站才用得到（原名是站台預設語系的名稱）
    pub name_zh_tw: Option<String>,
    pub description_zh_tw: Option<String>,
    pub short_description_zh_tw: Option<String>,
}

#[derive(Debug, Serialize, utoipa::ToSchema, specta::Type)]
pub struct CategoriesResponse {
    pub message: &'static str,
    pub categories: Vec<CategoryRow>,
}

#[derive(Debug, Deserialize, utoipa::IntoParams)]
pub struct CategoriesQuery {
    /// 只計入有該語系內容的文章（同 `/api/posts?lang=`）。省略＝計入全部。
    pub lang: Option<String>,
}

#[allow(clippy::option_option, reason = "serde calls this only for a present field, including explicit null")]
pub(super) fn optional_change<'de, T: Deserialize<'de>, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Option<T>>, D::Error> {
    Option::<T>::deserialize(deserializer).map(Some)
}

/// Counts and category filters share the same branch, including the selected node.
pub(super) fn select_with_counts(post_scope: &str, thought_scope: &str) -> String {
    format!(
        "SELECT c.*, (SELECT COUNT(*) FROM category_branch b
                      JOIN categories d ON d.id=b.category_id JOIN posts p ON p.category=d.name
                      WHERE b.ancestor_id=c.id AND {post_scope}) AS post_count,
                     (SELECT COUNT(*) FROM category_branch b JOIN thoughts t ON t.category_id=b.category_id
                      WHERE b.ancestor_id=c.id AND {thought_scope}) AS thought_count FROM categories c"
    )
}

#[utoipa::path(get, path = "/api/categories", tag = "categories",
    params(CategoriesQuery),
    responses((status = 200, body = CategoriesResponse)))]
pub async fn list_categories(
    State(state): State<AppState>,
    Query(q): Query<CategoriesQuery>,
) -> Result<Json<CategoriesResponse>, AppError> {
    let mut scope = String::from("p.status = 'published'");
    if let Some(loc) = crate::handlers::posts::parse_locale(q.lang.as_deref()) {
        scope.push_str(" AND ");
        scope.push_str(&crate::handlers::posts::locale_available_sql(loc, "p"));
    }
    // Keep a zero count for missing translations of public content, but keep private-only branches off public APIs.
    let sql = format!(
        "{} WHERE thought_count > 0 OR EXISTS (SELECT 1 FROM category_branch b JOIN categories d ON d.id=b.category_id
             JOIN posts p ON p.category=d.name WHERE b.ancestor_id=c.id AND p.status='published')
         ORDER BY post_count DESC, c.name",
        select_with_counts(&scope, "t.status='published'")
    );
    let categories =
        sqlx::query_as::<_, CategoryRow>(sqlx::AssertSqlSafe(sql.as_str())).fetch_all(&state.pool).await?;

    Ok(Json(CategoriesResponse { message: "success", categories }))
}
