// @vitest-environment jsdom
//
// 全元件的掛載煙霧測試：把每個元件用預設 props 掛起來，斷言它不會炸。
//
// 這支存在的理由是**數量**：`src/components` 佔前端覆蓋率分母的 79%（5477/6923 行），
// 一支一支手寫測試追不上。這裡用一支參數化測試涵蓋全部，成本是一個檔。
//
// ⚠ 它抓得到什麼、抓不到什麼，講清楚免得誤會它的價值：
//   ✅ import 期就炸（循環相依、頂層取 window / document）
//   ✅ 掛載期就炸（缺 provider、預設 props 沒防呆、effect 裡取用不存在的東西）
//   ❌ 任何**行為**錯誤——那要斷言輸出，不是這支的工作
//
//   對 e2e 走得到的元件，它的邊際價值不高（e2e 本來就在渲染它們）。
//   真正的收穫在 **e2e 碰不到的那批**：後台子面板、錯誤狀態、
//   以及量覆蓋率時發現「從頭到尾沒被載入過」的那些檔案。

import type React from 'react';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { renderWithProviders } from '@/test-utils/renderWithProviders';

// jsdom has no layout engine. Real scrolling and row visibility are checked in the browser.
const scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
// jsdom does not provide modal dialog methods. Real focus, dismissal and
// return-to-scene behaviour are exercised in Chromium.
const missingDialogMethods = (['showModal', 'close'] as const).filter(
  (method) => typeof HTMLDialogElement.prototype[method] !== 'function',
);
beforeAll(() => {
  for (const method of missingDialogMethods) Object.defineProperty(HTMLDialogElement.prototype, method, { configurable: true, value: vi.fn() });
  if (!scrollDescriptor) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
});
afterAll(() => {
  for (const method of missingDialogMethods) Reflect.deleteProperty(HTMLDialogElement.prototype, method);
  if (!scrollDescriptor) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

/**
 * 需要必填 props 才掛得起來的元件。
 *
 * ⚠ 這份清單是**刻意手寫**的，而且刻意讓「新增元件時測試會紅」——紅了就是在問
 * 「這個元件沒有 props 掛不起來，是設計如此還是防呆漏了？」，那個判斷值得被逼著做一次。
 * props 給最小可渲染的一組就好，這支測的是「掛得起來」，不是行為。
 */
const filmPlan = {
  id: 'a'.repeat(32), title: 'A private cut', revision: 1, channel: 'douyin', goal: 'build', stage: 'draft',
  shots: [{ place: 'orbit', look: '', scene_id: '', scene_revision: 0, key: '', revision: 0, seconds: 4, line: '', direction: '' }],
};
const PROPS: Record<string, Record<string, unknown>> = {
  'admin/MetadataReview.tsx': {
    suggestion: { title: '日光', summary: '窗前的一天。', tags: ['阅读'] },
    keepTitle: true,
    onApply: vi.fn(),
    onClose: vi.fn(),
  },
  'admin/RecordingAnalysis.tsx': { item: { id: 1, revision: 0 }, recording: { analysis: null } },
  'admin/AdminLoadError.tsx': {title:'Resources',retry:vi.fn(),busy:false},
  'admin/PlacementPreview.tsx': {
    place: 'prairie', edition: 'private', order: [], skipped: 0, dirty: false, onHighlight: vi.fn(),
  },
  'admin/PlacementReview.tsx': {
    mine: { config: { revision: 0, items: [], title: '', summary: '' }, resolved: [], basis: [] },
    saved: { config: { revision: 1, items: [], title: '', summary: '' }, resolved: [] },
    preview: false, accept: vi.fn(),
  },
  'admin/SceneAppend.tsx': { rows: [{ key: 'document:1', revision: 1 }], onClose: vi.fn() },
  'admin/FilmEditor.tsx': {
    initial: filmPlan, scenes: [], onCancel: vi.fn(), onSaved: vi.fn(), refresh: vi.fn(), refreshing: false,
  },
  'admin/FilmScreening.tsx': {
    review: { plan: filmPlan, changed: [], missing: [], applied: false, private_count: 0 },
    scenes: [], onEdit: vi.fn(), refresh: vi.fn(),
  },
  'admin/SceneOrder.tsx': {
    id: 'valleyprivate', edition: 'private', rows: [], total: 0, revision: 0, dirty: false, preview: false,
    reorder: vi.fn(), remove: vi.fn(), children: () => null,
  },
  'admin/ThoughtAttachment.tsx': {apply:vi.fn(),close:vi.fn()},
  'admin/ContentPicker.tsx': { scope: 'perspectives', excluded: [], max: 100, onAdd: vi.fn() },
  'admin/ProductDocumentsFields.tsx': { name: 'Sample', summary: '', value: {introduction:null,related:[]}, onChange: vi.fn() },
  'admin/SectionPreviewFrame.tsx': { value: { section: 'library', items: [] } },
  'admin/AiProviderIcon.tsx': { presetId: 'openai', label: 'OpenAI' },
  'admin/AdminSidebar.tsx': { mobileOpen: false, collapsed: false, onToggle: vi.fn(), onNavigate: vi.fn() },
  'blog/ArticleGuide.tsx': { body: { current: null } },
  'blog/OrbitToc.tsx': { postId: 1, headings: [], contentRef: { current: null } },
  'admin/site/OrbitPreview.tsx': {
    step: 'pages',
    draft: {
      default_locale: 'zh-TW',
      locales: ['zh-TW', 'en'],
      name: '站',
      author: '',
      description: '',
      email: '',
      github: '',
      disabled_pages: ['works'],
      expected_revision: 0,
      page_titles: {},
      page_descriptions: {},
    },
    hot: 'moments',
    owner: { name: '站長' },
    url: 'https://example.com',
  },
  'admin/init/OAuthGuide.tsx': { provider: 'github', url: 'https://example.com' },
  'admin/site/DescriptionFields.tsx': {
    draft: {
      default_locale: 'zh-TW',
      locales: ['zh-TW', 'en'],
      name: '站',
      author: '',
      description: '',
      email: '',
      github: '',
      disabled_pages: ['works'],
      expected_revision: 0,
      page_titles: {},
      page_descriptions: { notes: { en: 'Notes' } },
    },
    patch: vi.fn(),
    locales: ['zh-TW', 'en'],
    disabled: ['works'],
  },
  'layout/NavMenus.tsx': {
    open: 'about',
    was: null,
    dir: 1,
    armed: false,
    more: null,
    label: (it: { key: string }) => it.key,
  },
  'blog/ArticleSummary.tsx': {
    excerpt: '先架起來，正確率只有 38%。',
    links: [{ text: '正確率只有 38%', to: '01' }],
    headings: [{ id: 'one', text: '一', level: 2 }],
    pingRef: { current: null },
  },
  'blog/MomentPost.tsx': {
    th: { id: 1, content: '測試碎念', created_at: '2026-01-01 00:00:00', likes: 0, dislikes: 0 },
  },
  'worlds/SceneMoment.tsx': { entry: { loading: true, retry: vi.fn() } },
  'worlds/SceneDocument.tsx': { id: 1 },
  'worlds/PublicReading.tsx': {
    cards: [{ reference: { kind: 'thought', id: 1 }, title: 'Morning', summary: 'First light', url: '/thinking/1' }],
    cursor: 0,
    name: 'Field notes',
    entry: { loading: false, item: { id: 1, content: 'First light', status: 'published', images: [] }, retry: vi.fn() },
    positions: new Map(),
    close: vi.fn(),
    read: vi.fn(),
    source: null,
  },
  'blog/ArticleComments.tsx': { postId: 1 },
  'blog/CommentForm.tsx': {
    base: 'posts',
    postId: 1,
    replyTo: null,
    onCancelReply: vi.fn(),
    textRef: { current: null },
  },
  'blog/SignalLog.tsx': { comments: [], liked: [], onLike: vi.fn(), onReply: vi.fn() },
  'blog/ReactionSky.tsx': { counts: { '❤️': 2 }, mine: new Set<string>(), toggle: vi.fn() },
  'gallery/GalleryThumbnail.tsx': {
    photos: [],
    activeIndex: 0,
    onThumbnailClick: vi.fn(),
    thumbsSwiper: null,
    onSwiper: vi.fn(),
  },
  'media/FavoritesEditor.tsx': { favorites: [], onClose: vi.fn(), onChanged: vi.fn() },
  // 此站點問答的答案：四種寫法各來一次（分段、程式碼、站內連結、單獨一段的網址＝文章卡）
  'about/QaAnswer.tsx': { text: '前端採用 `React 19`，詳見[留言](/messages)。\n\nhttps://example.com/blog/1' },
  // 書櫃頁的子元件，書單由 Bookshelf 傳進來；給一本書讓它真的畫出一顆星
  'media/BookConstellation.tsx': {
    books: [{ id: 1, title: '測試書', reading_status: 'read', rating: 4, personal_notes: '筆記' }],
    isDimmed: () => false,
    selectedId: null,
    onSelect: vi.fn(),
    coverSrc: (url?: string | null) => url ?? '',
  },
};

/**
 * 掛載時允許出現的 console.error —— **每一條都要寫清楚為什麼**。
 *
 * ⚠ 這裡只放「測試環境造成的」，不放「元件本來就會噴的」。後者該去修元件。
 */
const ALLOWED_ERRORS: { re: RegExp; why: string }[] = [
  {
    re: /Failed to parse URL from \//,
    why: 'jsdom 的 fetch 不吃相對網址（瀏覽器吃）。元件用 `/api/...` 是對的，是環境的限制。',
  },
  {
    re: /getSupportedExtensions|WebGL|getContext/i,
    why: 'jsdom 沒有 WebGL。元件自己有降級路徑（html.no-gpu），那條由 e2e 驗。',
  },
];

/**
 * ⚠ glob 的字串必須是**字面值**，vite 靠靜態分析它才展得開——
 * 不能抽成變數，也不能用樣板字串拼。
 */
const MODULES = import.meta.glob('/src/components/**/*.tsx', { eager: false });

/** shadcn、animate-ui 與原封複製的 liquid-glass（不改寫上游元件，由各自適配層測），還有測試自己。 */
const EXCLUDE = /\/(ui|animate-ui|liquid-glass)\/|\.test\.tsx$/;

const entries = Object.entries(MODULES)
  .filter(([path]) => !EXCLUDE.test(path))
  .sort(([a], [b]) => a.localeCompare(b));

afterEach(cleanup);

describe('全元件掛載煙霧測試', () => {
  it('找得到元件檔（glob 沒展開的話這支等於沒跑）', () => {
    expect(entries.length).toBeGreaterThan(50);
  });

  for (const [path, load] of entries) {
    const name = path.replace('/src/components/', '');
    it(`${name} 掛得起來`, async () => {
      // ⚠ 一定要攔 console.error。元件在掛載時丟出的錯會被 RouterProvider 的
      //   預設 error boundary 接住 —— render 不會 throw，測試會**假綠**。
      //   React 在接住時一定會印 "The above error occurred in <X>"，攔它才抓得到。
      //   （這支測試第一版就是這樣：三個元件其實掛載即炸，而它回報全過。）
      const seen: string[] = [];
      const original = console.error;
      console.error = (...args: unknown[]) => {
        seen.push(args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : String(a))).join(' '));
      };
      try {
        const mod = (await load()) as { default?: unknown };
        const Comp = mod.default as React.ComponentType<Record<string, unknown>> | undefined;
        // 沒有 default export 的（純型別檔、具名匯出集合）只驗 import 不炸
        if (typeof Comp !== 'function') return;
        await renderWithProviders(<Comp {...(PROPS[name] ?? {})} />);
      } finally {
        console.error = original;
      }

      const unexpected = seen.filter((m) => !ALLOWED_ERRORS.some(({ re }) => re.test(m)));
      expect(unexpected, `${name} 掛載時噴了非預期的錯誤`).toEqual([]);
    });
  }
});
