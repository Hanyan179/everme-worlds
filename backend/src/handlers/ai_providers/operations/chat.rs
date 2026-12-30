//! Owner-initiated, text-only article conversation through the configured model service.
use super::{Failure, OPERATIONS, network::ProviderClient, parse_body, protocol, stream};
use crate::{
    auth::OwnerAuth,
    handlers::ai_providers::{
        no_store,
        services::{self, AiServicePurpose},
    },
    state::AppState,
};
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use std::time::Duration;

pub(super) const TIMEOUT: Duration = Duration::from_mins(3);
const ARTICLE_GUIDE: &str = include_str!("../../../../../packages/mdx-core/article-guide.md");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum AiChatRole {
    User,
    Assistant,
}

#[derive(Debug, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiChatMessage {
    pub role: AiChatRole,
    pub content: String,
}

#[derive(Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiArticleContext {
    pub title: String,
    pub content: String,
    pub language: String,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AiChatRequest {
    pub messages: Vec<AiChatMessage>,
    pub article: Option<AiArticleContext>,
    pub purpose: Option<AiServicePurpose>,
    #[serde(default)]
    #[specta(optional)]
    pub model_selection: Option<services::WritingModelChoice>,
    #[serde(default)]
    #[specta(optional)]
    pub skill_id: Option<String>,
    /// A layout produced by the writing tools, kept separate from the user's original message.
    #[serde(default)]
    #[specta(optional)]
    pub layout_plan: Option<String>,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct AiChatReply {
    pub text: String,
    pub provider: String,
    pub model: String,
}

fn valid_request(req: &AiChatRequest) -> bool {
    !req.messages.is_empty()
        && req.layout_plan.as_ref().is_none_or(|text| text.len() <= 24_000)
        && req.messages.len() <= 25
        && req.messages.last().is_some_and(|turn| turn.role == AiChatRole::User)
        && req.messages.iter().enumerate().all(|(n, turn)| {
            turn.role == if n % 2 == 0 { AiChatRole::User } else { AiChatRole::Assistant }
                && !turn.content.trim().is_empty()
                && turn.content.len() <= 96_000
        })
        && req.messages.iter().map(|m| m.content.len()).sum::<usize>() <= 180_000
        && req
            .article
            .as_ref()
            .is_none_or(|a| a.title.len() <= 1024 && a.language.len() <= 24 && a.content.len() <= 120_000)
        && matches!(req.purpose, None | Some(AiServicePurpose::Basic | AiServicePurpose::TitleSummary))
}

#[utoipa::path(post, path="/api/admin/ai/chat", tag="admin", security(("bearer"=[])), request_body=AiChatRequest,
    responses((status=200,body=AiChatReply),(status=400,description="Invalid conversation"),(status=409,description="Model service unavailable")))]
pub async fn chat(
    State(state): State<AppState>,
    _auth: OwnerAuth,
    headers: HeaderMap,
    body: Result<Json<serde_json::Value>, JsonRejection>,
) -> Response {
    let mut req: AiChatRequest = match parse_body(body) {
        Ok(value) => value,
        Err(e) => return e.response(),
    };
    if !valid_request(&req) {
        return Failure::new("ai_chat_invalid", StatusCode::BAD_REQUEST).response();
    }
    let purpose = req.purpose.unwrap_or(AiServicePurpose::Basic);
    if purpose != AiServicePurpose::Basic
        && (req.skill_id.is_some() || req.model_selection.is_some() || req.layout_plan.is_some())
    {
        return Failure::new("ai_writing_invalid", StatusCode::BAD_REQUEST).response();
    }
    let (provider, model) =
        match services::resolve_target(&state, purpose, req.model_selection.as_ref()).await {
            Ok(Some(target)) => target,
            Ok(None) => {
                return Failure::new(
                    if req.model_selection.is_some() {
                        "ai_writing_model_unavailable"
                    } else {
                        "ai_chat_unconfigured"
                    },
                    StatusCode::CONFLICT,
                )
                .response();
            }
            Err(e) => return e.into_response(),
        };
    let mut guide = ARTICLE_GUIDE.to_owned();
    if let Some(id) = &req.skill_id {
        match crate::handlers::writing_skills::enabled(&state, id).await {
            Ok(Some(skill)) => {
                guide.push_str("\n\nWriting style selected by the author:\n");
                guide.push_str(&skill.instructions);
            }
            Ok(None) => return Failure::new("ai_writing_skill_unavailable", StatusCode::CONFLICT).response(),
            Err(e) => return e.into_response(),
        }
    }
    let Ok(permit) = OPERATIONS.try_acquire() else {
        return Failure::new("ai_operation_busy", StatusCode::TOO_MANY_REQUESTS).response();
    };
    if let (Some(article), Some(last)) = (req.article, req.messages.last_mut()) {
        // Keep untrusted article text out of the system role.
        last.content = format!(
            "{}\n\n<article_reference>\n{}\n</article_reference>",
            last.content,
            serde_json::json!(article)
        );
    }
    if let (Some(layout), Some(last)) = (req.layout_plan, req.messages.last_mut()) {
        guide.push_str("\nWrite the complete manuscript from the author's original request. The layout reference lists actual generated views. Insert their tokens verbatim on separate lines at relevant paragraphs. All interactive views have already been created and validated by tools. Return prose and placement tokens only. Do not write JSX, component tags, component attributes or duplicated views. If a view is unavailable, explain the point in prose. If the layout reference contains a repair request, produce a corrected complete manuscript using these same tokens. Return the manuscript itself.");
        last.content.push_str("\n\n<layout_reference>\n");
        last.content.push_str(&layout);
        last.content.push_str("\n</layout_reference>");
    }
    if headers
        .get(header::ACCEPT)
        .and_then(|h| h.to_str().ok())
        .is_some_and(|h| h.split(',').any(|part| part.trim() == "text/event-stream"))
    {
        return stream::reply(provider, model, req.messages, guide, permit);
    }
    let operation = async {
        let client = ProviderClient::with_timeout(&provider, TIMEOUT).await?;
        let text = protocol::conversation(&client, &provider, &model, &guide, &req.messages).await?;
        if text.len() > 96_000 || client.contains_secret(&text) {
            return Err(Failure::invalid_response());
        }
        Ok(no_store(
            Json(AiChatReply { text, provider: provider.name, model: model.model_id }).into_response(),
        ))
    };
    match tokio::time::timeout(TIMEOUT, operation).await {
        Ok(Ok(reply)) => reply,
        Ok(Err(e)) => e.response(),
        Err(_) => Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT).response(),
    }
}
