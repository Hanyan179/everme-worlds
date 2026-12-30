//! Rust struct → TypeScript 型別（packages/api-types）。
//! 用法：`cargo run --bin export_types`（backend/ 下）。
//! P4 起手：先收已 typed 的端點 struct；動態 JSON 端點待 typed 化後逐步 register。

// 這支是 codegen CLI 不是 server：它的輸出對象是跑指令的人，不是結構化 log，
// 所以 println! 就是對的做法。全 workspace 的 print_stdout = deny 在這裡放行。
#![allow(clippy::print_stdout, reason = "codegen CLI，輸出對象是終端機不是 log")]

use everme_backend::handlers::admin::{
    AdminCategoryRow, AdminCommentRow, AdminCommentsResponse, AdminPostDetailResponse, AdminPostFull,
    AdminPostsResponse, AdminTagRow, AdminUserRow, AdminUsersResponse, BlacklistResponse, BlacklistRow,
    CategoryCreated, CategoryDeleted, CategoryUpdated, CommentCounts, CreatedResponse, ErrorResponse,
    KeywordFilterRow, KeywordFiltersResponse, MessageResponse, TagCreated, TagUpdated,
};
use everme_backend::handlers::ai_providers::operations::chat::{
    AiArticleContext, AiChatMessage, AiChatReply, AiChatRequest, AiChatRole,
};
use everme_backend::handlers::ai_providers::operations::{
    AiCheckMode, AiCheckStatus, AiDiscoveredModel, AiProviderCheckRequest, AiProviderCheckResponse,
    AiProviderModelsRequest, AiProviderModelsResponse,
};
use everme_backend::handlers::ai_providers::services::{
    AiServiceBinding, AiServicePurpose, AiServiceView, AiServicesConfig, AiServicesUpdate,
};
use everme_backend::handlers::ai_providers::{
    AiCredentialMode, AiCredentialUpdate, AiCredentialView, AiKeyAction, AiModel, AiModelCapability,
    AiProtocol, AiProviderUpdate, AiProviderView, AiProvidersConfig, AiProvidersUpdate,
};
use everme_backend::handlers::analytics::{AnalyticsPoint, AnalyticsResponse, AnalyticsRow, AnalyticsTotals};
use everme_backend::handlers::auth::{AuthProvidersResponse, OAuthProviderInfo};
use everme_backend::handlers::books::{BookDetailResponse, BookRow, BooksListResponse};
use everme_backend::handlers::branding::{BrandingConfig, BrandingUpdate, PublicBranding};
use everme_backend::handlers::categories::{CategoriesResponse, CategoryRow};
use everme_backend::handlers::collection::{
    AdminCollectionResponse, AdminTrackItem, AdminWatchItem, HiddenItem,
};
use everme_backend::handlers::friend_links::{
    AdminFriendRow, AdminFriendsResponse, FriendCheck, FriendCounts,
};
use everme_backend::handlers::friends::{FriendPost, FriendStar};
use everme_backend::handlers::gallery::{
    ExifValue, GalleryPhoto, GalleryPhotosResponse, PhotoExif, PhotoGps, PhotoUrls, PhotosManifest,
};
use everme_backend::handlers::ground::Ground;
use everme_backend::handlers::home::{
    DigestComment, DigestPost, DigestResponse, DigestThought, DigestTimeline,
};
use everme_backend::handlers::init::InitStatus;
use everme_backend::handlers::link_preview::LinkPreviewResponse;
use everme_backend::handlers::newsletter::{SubscriberByToken, SubscriberRow, SubscribersResponse};
use everme_backend::handlers::page_content::{
    AboutContent, LogContent, QaContent, SetupContent, WorksContent,
};
use everme_backend::handlers::photo_meta::{AdminPhoto, AdminPhotosResponse};
use everme_backend::handlers::polls::{PollOptionRow, PollResponse};
use everme_backend::handlers::posts::{
    CommentRow, CommentsResponse, Pagination, PostDetailResponse, PostListItem, PostsListResponse,
    ReactionRow, ReactionsResponse,
};
use everme_backend::handlers::quote::{DailyQuote, DailyQuoteResponse};
use everme_backend::handlers::reaction_log::{ReactionLogEvent, ReactionLogResponse};
use everme_backend::handlers::series::{SeriesDetailResponse, SeriesListResponse, SeriesPostRow, SeriesRow};
use everme_backend::handlers::site::CountResponse;
use everme_backend::handlers::site_config::SiteConfig;
use everme_backend::handlers::spotify::{
    AudioFeature, AudioFeaturesResponse, NowPlayingResponse, RecentPlayItem, RecentlyPlayedResponse,
    SpotifyAlbum, SpotifyArtist, SpotifyExternalUrls, SpotifyImage, SpotifyTrack, TopGenre,
    TopGenresResponse, TopTracksResponse,
};
use everme_backend::handlers::stats::StatsResponse;
use everme_backend::handlers::tags::{TagRow, TagsResponse};
use everme_backend::handlers::telemetry::Telemetry;
use everme_backend::handlers::thirdparty::{
    GithubCommit, GithubCommitAuthor, GithubContributionDay, GithubContributionsResponse, GithubEvent,
    GithubEventPayload, GithubEventRepo, GithubEventsResponse, GithubRepo, GithubReposResponse,
    GithubUserResponse, SteamCustomization, SteamFeaturedBadge, SteamGame, SteamGamesResponse, SteamPlayer,
    SteamPlayerResponse, SteamProfile, SteamProfileResponse, WakatimeActualCodingTime, WakatimeGrandTotal,
    WakatimeStat, WakatimeStatsResponse, WakatimeTodayResponse, WorkLanguage, WorkRepo, WorksResponse,
};
use everme_backend::handlers::thoughts::management::{
    AdminThoughtPage, PublishThoughtBatch, ThoughtPublishResult,
};
use everme_backend::handlers::thoughts::{
    ThoughtDetailResponse, ThoughtOut, ThoughtReactResponse, ThoughtRef, ThoughtRefScalar,
    ThoughtsListResponse,
};
use everme_backend::handlers::vitals::MetricStat;
use everme_backend::handlers::watch::{
    AnimeHistoryResponse, AnimeRow, FilmRow, FilmsResponse, NowWatching, TmdbSearchResponse,
    TmdbSearchResult, TvResponse, TvRow, WatchFavoriteRow, WatchFavoritesResponse, WatchNowResponse,
    WatchStatsResponse,
};
use specta_typescript::Typescript;

fn main() {
    let types = specta::Types::default()
        // spotify（第三方回應重新塑形成自己的形狀，前端不再手寫）
        .register::<SpotifyExternalUrls>()
        .register::<SpotifyImage>()
        .register::<SpotifyArtist>()
        .register::<SpotifyAlbum>()
        .register::<SpotifyTrack>()
        .register::<NowPlayingResponse>()
        .register::<RecentPlayItem>()
        .register::<RecentlyPlayedResponse>()
        .register::<TopTracksResponse>()
        .register::<TopGenre>()
        .register::<TopGenresResponse>()
        .register::<AudioFeature>()
        .register::<AudioFeaturesResponse>()
        .register::<OAuthProviderInfo>()
        .register::<AuthProvidersResponse>()
        // 公開的分類 / 標籤 / vitals / 連結預覽：struct 本來就有，只是沒 register
        .register::<LinkPreviewResponse>()
        .register::<CategoryRow>()
        .register::<CategoriesResponse>()
        .register::<TagRow>()
        .register::<TagsResponse>()
        .register::<MetricStat>()
        // 每日名言（原本 json! 手捏 + 快取存 Value）
        .register::<DailyQuote>()
        .register::<DailyQuoteResponse>()
        // gallery manifest：檔案是我們自己寫的，所以型別放在寫的那一端
        .register::<ExifValue>()
        .register::<PhotoUrls>()
        .register::<PhotoExif>()
        .register::<PhotoGps>()
        .register::<GalleryPhoto>()
        .register::<PhotosManifest>()
        .register::<GalleryPhotosResponse>()
        .register::<AdminPhoto>()
        .register::<AdminPhotosResponse>()
        .register::<AdminWatchItem>()
        .register::<AdminTrackItem>()
        .register::<HiddenItem>()
        .register::<AdminCollectionResponse>()
        .register::<AdminTagRow>()
        .register::<AdminCategoryRow>()
        .register::<AdminUserRow>()
        .register::<AdminUsersResponse>()
        // posts（公開）
        .register::<PostListItem>()
        .register::<Pagination>()
        .register::<PostsListResponse>()
        .register::<PostDetailResponse>()
        .register::<CommentRow>()
        .register::<CommentsResponse>()
        .register::<ReactionRow>()
        .register::<ReactionsResponse>()
        .register::<PollOptionRow>()
        .register::<PollResponse>()
        .register::<CountResponse>()
        .register::<SiteConfig>()
        .register::<BrandingConfig>()
        .register::<PublicBranding>()
        .register::<BrandingUpdate>()
        .register::<AiArticleContext>()
        .register::<AiChatMessage>()
        .register::<AiChatRole>()
        .register::<everme_backend::handlers::ai_providers::operations::translate::TranslationRequest>()
        .register::<everme_backend::handlers::ai_providers::operations::translate::TranslatedDraft>()
        .register::<everme_backend::handlers::dashboard::AdminStats>()
        .register::<everme_backend::handlers::dashboard::AdminDocumentRow>()
        .register::<everme_backend::handlers::dashboard::TranslationGaps>()
        .register::<everme_backend::handlers::dashboard::PendingComment>()
        .register::<everme_backend::handlers::dashboard::PendingFriend>()
        .register::<everme_backend::handlers::reports::ActivityEntry>()
        .register::<everme_backend::handlers::reports::ActivityPage>()
        .register::<everme_backend::handlers::reports::DayCounts>()
        .register::<everme_backend::handlers::reports::DocumentReach>()
        .register::<everme_backend::handlers::reports::ContentReport>()
        .register::<everme_backend::handlers::dashboard::AdminOverview>()
        .register::<everme_backend::handlers::dashboard::DocumentIndexCounts>()
        .register::<everme_backend::handlers::dashboard::DocumentIndexPage>()
        .register::<everme_backend::handlers::daily_reviews::DailyDevice>()
        .register::<everme_backend::handlers::daily_reviews::DailyCoverage>()
        .register::<everme_backend::handlers::daily_reviews::DailyNote>()
        .register::<everme_backend::handlers::daily_reviews::DailyContent>()
        .register::<everme_backend::handlers::daily_reviews::DailySubmission>()
        .register::<everme_backend::handlers::daily_reviews::DailyCorrection>()
        .register::<everme_backend::handlers::daily_reviews::DailyOrigin>()
        .register::<everme_backend::handlers::daily_reviews::DailyStamp>()
        .register::<everme_backend::handlers::daily_reviews::DailyLegacy>()
        .register::<everme_backend::handlers::daily_reviews::DailyIndex>()
        .register::<everme_backend::handlers::daily_reviews::DailyReview>()
        .register::<everme_backend::handlers::daily_reviews::DailyAction>()
        .register::<everme_backend::handlers::daily_reviews::DailyPreview>()
        .register::<everme_backend::handlers::task_inbox::PairTaskSource>()
        .register::<everme_backend::handlers::task_inbox::TaskSource>()
        .register::<everme_backend::handlers::task_inbox::UpdateTaskSource>()
        .register::<everme_backend::handlers::task_inbox::TaskOutcome>()
        .register::<everme_backend::handlers::task_inbox::TaskResult>()
        .register::<everme_backend::handlers::task_inbox::TaskReceipt>()
        .register::<everme_backend::handlers::task_inbox::TaskMessage>()
        .register::<everme_backend::handlers::task_inbox::TaskInbox>()
        .register::<everme_backend::handlers::task_inbox::TaskReadState>()
        .register::<everme_backend::handlers::skills::SkillTopic>()
        .register::<everme_backend::handlers::skills::SkillAudience>()
        .register::<everme_backend::handlers::skills::SkillProfile>()
        .register::<everme_backend::handlers::skills::SkillText>()
        .register::<everme_backend::handlers::skills::SkillWrite>()
        .register::<everme_backend::handlers::skills::SkillSummary>()
        .register::<everme_backend::handlers::skills::SkillCatalog>()
        .register::<everme_backend::handlers::skills::SkillFile>()
        .register::<everme_backend::handlers::skills::SkillDetail>()
        .register::<everme_backend::handlers::writing_skills::WritingSkill>()
        .register::<everme_backend::handlers::writing_skills::WritingSkills>()
        .register::<everme_backend::handlers::writing_skills::WritingSkillsUpdate>()
        .register::<everme_backend::handlers::ai_providers::operations::service_check::AiServiceCheckRequest>()
        .register::<everme_backend::handlers::ai_providers::operations::service_check::AiServiceCheckResponse>()
        .register::<everme_backend::handlers::ai_providers::services::WritingModelChoice>()
        .register::<everme_backend::handlers::ai_providers::operations::writing::AiWritingTarget>()
        .register::<everme_backend::handlers::ai_providers::operations::writing::AiWritingStep>()
        .register::<everme_backend::handlers::ai_providers::operations::writing::AiIllustrationRequest>()
        .register::<everme_backend::handlers::manuscript_images::ManuscriptImageRef>()
        .register::<AiChatRequest>()
        .register::<AiChatReply>()
        .register::<AiServicePurpose>()
        .register::<AiServiceBinding>()
        .register::<AiServiceView>()
        .register::<AiServicesConfig>()
        .register::<AiServicesUpdate>()
        .register::<AiModelCapability>()
        .register::<AiProvidersConfig>()
        .register::<AiProvidersUpdate>()
        .register::<AiProviderModelsRequest>()
        .register::<AiProviderModelsResponse>()
        .register::<AiDiscoveredModel>()
        .register::<AiProviderCheckRequest>()
        .register::<AiProviderCheckResponse>()
        .register::<AiCheckMode>()
        .register::<AiCheckStatus>()
        .register::<AiProviderView>()
        .register::<AiProviderUpdate>()
        .register::<AiCredentialView>()
        .register::<AiCredentialUpdate>()
        .register::<AiModel>()
        .register::<AiProtocol>()
        .register::<AiCredentialMode>()
        .register::<AiKeyAction>()
        .register::<Ground>()
        .register::<InitStatus>()
        .register::<AboutContent>()
        .register::<LogContent>()
        .register::<WorksContent>()
        .register::<everme_backend::handlers::profile_pages::Profile>()
        .register::<everme_backend::handlers::worlds::study::StudyJourney>()
        .register::<everme_backend::handlers::worlds::source::SceneSource>()
        .register::<everme_backend::handlers::worlds::WorldConfig>()
        .register::<everme_backend::handlers::worlds::PublicWorld>()
        .register::<everme_backend::handlers::worlds::AdminWorld>()
        .register::<everme_backend::handlers::worlds::WorldContentOptions>()
        .register::<everme_backend::handlers::worlds::links::AdminWorldLinks>()
        .register::<everme_backend::handlers::worlds::links::PersonalAtlas>()
        .register::<everme_backend::handlers::worlds::links::WorldLinkEditor>()
        .register::<everme_backend::handlers::resources::studio::SceneLook>()
        .register::<everme_backend::handlers::resources::studio::SceneFilterUse>()
        .register::<everme_backend::handlers::resources::studio::SceneRule>()
        .register::<everme_backend::handlers::resources::studio::SceneSpec>()
        .register::<everme_backend::handlers::resources::studio::SceneSummary>()
        .register::<everme_backend::handlers::resources::studio::SceneIndex>()
        .register::<everme_backend::handlers::resources::studio::films::FilmShot>()
        .register::<everme_backend::handlers::resources::studio::films::FilmPlan>()
        .register::<everme_backend::handlers::resources::studio::films::FilmSource>()
        .register::<everme_backend::handlers::resources::studio::films::FilmScene>()
        .register::<everme_backend::handlers::resources::studio::films::FilmReview>()
        .register::<everme_backend::handlers::resources::studio::films::FilmBoard>()
        .register::<everme_backend::handlers::resources::studio::films::cuts::FilmCut>()
        .register::<everme_backend::handlers::resources::studio::SceneCard>()
        .register::<everme_backend::handlers::resources::studio::SceneDetail>()
        .register::<everme_backend::handlers::resources::studio::SceneSave>()
        .register::<everme_backend::handlers::resources::uploads::UploadSource>()
        .register::<everme_backend::handlers::resources::uploads::UploadBookmark>()
        .register::<everme_backend::handlers::resources::uploads::UploadKind>()
        .register::<everme_backend::handlers::resources::uploads::UploadInput>()
        .register::<everme_backend::handlers::resources::uploads::UploadSubmission>()
        .register::<everme_backend::handlers::resources::uploads::UploadReceipt>()
        .register::<everme_backend::handlers::resources::uploads::UploadState>()
        .register::<everme_backend::handlers::resources::uploads::UploadAction>()
        .register::<everme_backend::handlers::resources::uploads::UploadResult>()
        .register::<everme_backend::handlers::resources::uploads::UploadHistory>()
        .register::<everme_backend::handlers::resources::uploads::UploadScene>()
        .register::<everme_backend::handlers::resources::inventory::ResourceInventory>()
        .register::<everme_backend::handlers::resources::inventory::ResourceCounts>()
        .register::<everme_backend::handlers::resources::inventory::CategoryCount>()
        .register::<everme_backend::handlers::resources::inventory::TagCount>()
        .register::<everme_backend::handlers::resources::write::Organization>()
        .register::<everme_backend::handlers::resources::write::OrganizationChange>()
        .register::<everme_backend::handlers::resources::write::OrganizationReport>()
        .register::<everme_backend::handlers::resources::ResourcePage>()
        .register::<everme_backend::handlers::resources::ResourceDetail>()
        .register::<everme_backend::handlers::resources::recordings::RecordingInput>()
        .register::<everme_backend::handlers::resources::recordings::analysis::AnalyzeRecording>()
        .register::<everme_backend::handlers::resources::recordings::voice::VoiceProfile>()
        .register::<everme_backend::handlers::resources::recordings::voice::EnrollVoice>()
        .register::<everme_backend::handlers::resources::recordings::voice::ForgetVoice>()
        .register::<everme_backend::handlers::resources::recordings::speech::SpeechSubmission>()
        .register::<everme_backend::handlers::resources::recordings::RecordingCapabilities>()
        .register::<everme_backend::handlers::resources::recordings::RecordingSubmission>()
        .register::<everme_backend::handlers::resources::recordings::RecordingReceipt>()
        .register::<everme_backend::handlers::resources::recordings::RecordingEdit>()
        .register::<everme_backend::handlers::resources::Batch>()
        .register::<everme_backend::handlers::resources::Save>()
        .register::<everme_backend::handlers::profile_pages::Library>()
        .register::<everme_backend::handlers::profile_pages::Perspectives>()
        .register::<everme_backend::handlers::profile_pages::PerspectiveCandidate>()
        .register::<everme_backend::handlers::content_options::ContentOptions>()
        .register::<everme_backend::handlers::document_photos::DocumentPhotoPage>()
        .register::<everme_backend::handlers::projects::PublicProduct>()
        .register::<everme_backend::handlers::projects::ProjectRegister>()
        .register::<everme_backend::handlers::projects::ProjectNotebook>()
        .register::<everme_backend::handlers::projects::EditProjectFacts>()
        .register::<QaContent>()
        .register::<SetupContent>()
        .register::<Telemetry>()
        .register::<FriendPost>()
        .register::<FriendStar>()
        .register::<FriendCheck>()
        .register::<AdminFriendRow>()
        .register::<FriendCounts>()
        .register::<AdminFriendsResponse>()
        // 流量（Plausible 代理）
        .register::<AnalyticsTotals>()
        .register::<AnalyticsPoint>()
        .register::<AnalyticsRow>()
        .register::<AnalyticsResponse>()
        // 愛心與反應的紀錄
        .register::<ReactionLogEvent>()
        .register::<ReactionLogResponse>()
        // posts（admin）
        .register::<AdminPostFull>()
        .register::<AdminPostsResponse>()
        .register::<AdminPostDetailResponse>()
        // comments / blacklist / keyword-filters（admin）
        .register::<AdminCommentRow>()
        .register::<CommentCounts>()
        .register::<AdminCommentsResponse>()
        .register::<BlacklistRow>()
        .register::<BlacklistResponse>()
        .register::<KeywordFilterRow>()
        .register::<KeywordFiltersResponse>()
        // admin CRUD 的寫入回應（typed 之後 OpenAPI 才有 response schema，
        // Schemathesis 的 stateful 階段才推得出 create→update→delete 的串接）
        .register::<MessageResponse>()
        .register::<ErrorResponse>()
        .register::<CreatedResponse>()
        .register::<TagCreated>()
        .register::<TagUpdated>()
        .register::<CategoryCreated>()
        .register::<CategoryUpdated>()
        .register::<CategoryDeleted>()
        // books
        .register::<BookRow>()
        .register::<BooksListResponse>()
        .register::<BookDetailResponse>()
        // newsletter
        .register::<SubscriberRow>()
        .register::<SubscribersResponse>()
        .register::<SubscriberByToken>()
        // watch（anime/films/tv/stats）
        .register::<AnimeRow>()
        .register::<AnimeHistoryResponse>()
        .register::<FilmRow>()
        .register::<FilmsResponse>()
        .register::<TvRow>()
        .register::<TvResponse>()
        .register::<WatchStatsResponse>()
        // watch/now：原本是 in-memory 的 serde_json::Value，改成 struct 後才生得出型別
        .register::<NowWatching>()
        .register::<WatchNowResponse>()
        // watch/favorites：DB 列 + TMDb 在地化，原本是 json! 手捏
        .register::<WatchFavoriteRow>()
        .register::<WatchFavoritesResponse>()
        // watch/tmdb-search：TMDb 回應重新塑形（不是原樣轉發）
        .register::<TmdbSearchResult>()
        .register::<TmdbSearchResponse>()
        // thoughts（碎念；ref 原本是自由格式的 serde_json::Value）
        .register::<ThoughtRefScalar>()
        .register::<ThoughtRef>()
        .register::<ThoughtOut>()
        .register::<ThoughtsListResponse>()
        .register::<everme_backend::handlers::thoughts::feed::ThoughtFeed>()
        .register::<AdminThoughtPage>()
        .register::<PublishThoughtBatch>()
        .register::<ThoughtPublishResult>()
        .register::<ThoughtDetailResponse>()
        .register::<ThoughtReactResponse>()
        // 活動儀表板的第三方代理（github / steam / wakatime）：原本原樣轉發上游 JSON，
        // 型別只存在前端手寫的 Activity.tsx；改成回我們自己塑形過的欄位
        .register::<GithubUserResponse>()
        .register::<WorkLanguage>()
        .register::<WorkRepo>()
        .register::<WorksResponse>()
        .register::<GithubCommitAuthor>()
        .register::<GithubCommit>()
        .register::<GithubEventRepo>()
        .register::<GithubEventPayload>()
        .register::<GithubEvent>()
        .register::<GithubEventsResponse>()
        // repos / contributions：原本瀏覽器直接打第三方，沒有型別來源可言
        .register::<GithubRepo>()
        .register::<GithubReposResponse>()
        .register::<GithubContributionDay>()
        .register::<GithubContributionsResponse>()
        .register::<SteamPlayer>()
        .register::<SteamPlayerResponse>()
        .register::<SteamGame>()
        .register::<SteamGamesResponse>()
        .register::<SteamFeaturedBadge>()
        .register::<SteamCustomization>()
        .register::<SteamProfile>()
        .register::<SteamProfileResponse>()
        .register::<WakatimeGrandTotal>()
        .register::<WakatimeActualCodingTime>()
        .register::<WakatimeTodayResponse>()
        .register::<WakatimeStat>()
        .register::<WakatimeStatsResponse>()
        // home digest（首頁動態帶）
        .register::<DigestPost>()
        .register::<DigestThought>()
        .register::<DigestComment>()
        .register::<DigestTimeline>()
        .register::<DigestResponse>()
        // site stats（Footer / mega-menu）
        .register::<StatsResponse>()
        // series（系列文導覽）
        .register::<SeriesRow>()
        .register::<SeriesListResponse>()
        .register::<SeriesPostRow>()
        .register::<SeriesDetailResponse>();
    let output = "../packages/api-types/index.ts";
    Typescript::default()
        .header("// 由 backend `cargo run --bin export_types` 產生 — 勿手改\n")
        // Conditional response fields (for example optional thought images) have directional Serde shapes.
        .export_to(output, &types, specta_serde::PhasesFormat)
        .expect("export types");
    let generated = std::fs::read_to_string(output).expect("read generated types");
    let normalized = generated.lines().map(str::trim_end).collect::<Vec<_>>().join("\n") + "\n";
    std::fs::write(output, normalized).expect("normalize generated types");
    println!("exported → packages/api-types/index.ts");
}
