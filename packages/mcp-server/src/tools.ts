// MCP 工具定義：每個工具 = 一段對 admin REST 端點的封裝。
// inputSchema 用原始 JSON Schema（不綁 zod，避免 SDK 內建 zod 與 repo zod 版本摩擦）。
import { readFile } from 'node:fs/promises';

import type { ApiClient } from './api.js';
import {notebookTools} from './projectNotes.js';
import { placeTools, tagFilters } from './places.js';
import { mediaField, attachedMedia, thoughtImageField, thoughtImages } from './attachedMedia.js';
import type { ManuscriptImageRef } from '@everme/api-types';
import { documentImportTool } from './import-document.js';
import { BLOCKS, renderBlocksForGuide } from './blocks.js';
import {
  applyEdits,
  checkExcerptLinks,
  CONTENT_FIELDS,
  type Edit,
  effective,
  fetchPost,
  LIST_DEFAULT_FIELDS,
  LOCALES,
  outline,
  type Post,
  postForLocale,
  project,
  readFields,
  sourceOf,
  validateFields,
} from './posts.js';
import { validateContent } from './validate.js';

import type { Tool } from './toolSpec.js';
import { skillTools } from './skills.js';
export type { Tool } from './toolSpec.js';

const EMPTY = { type: 'object' as const, properties: {}, additionalProperties: false };

/** 從 args 挑出有值的鍵組成 body（省略 undefined/null，''/false/0 保留）。 */
function pick(args: Record<string, unknown>, keys: string[], nullable: readonly string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (args[k] !== undefined && (args[k] !== null || nullable.includes(k))) out[k] = args[k];
  }
  return out;
}

/**
 * 從 args 取出要插進網址的 id。
 *
 * 原本直接寫 `${idOf(a)}`：args 的型別是 unknown，漏傳 id 時會安靜地打到 `/api/admin/posts/undefined`，
 * 後端回的 404 讀起來像「文章不存在」而不是「呼叫少了參數」。
 */
function idOf(args: Record<string, unknown>): string {
  const { id } = args;
  if (typeof id === 'number' || (typeof id === 'string' && id !== '')) return encodeURIComponent(String(id));
  throw new Error('缺少 id（必須是數字或非空字串）');
}

// i18n 譯文欄（5 語 × 3 欄）。原稿存在 title/content/excerpt（哪一語看 source_language），這裡是譯文欄。
const I18N_FIELDS = [
  'title_en',
  'content_en',
  'excerpt_en',
  'title_ja',
  'content_ja',
  'excerpt_ja',
  'title_ko',
  'content_ko',
  'excerpt_ko',
  'title_zh_cn',
  'content_zh_cn',
  'excerpt_zh_cn',
  'title_zh_tw',
  'content_zh_tw',
  'excerpt_zh_tw',
] as const;

const POST_WRITE_FIELDS = [
  'confirmed_resources',
  'title',
  'content',
  'excerpt',
  'category',
  'status',
  'publish_at',
  'article_date',
  'format',
  'layout_type',
  'tags',
  'series_name',
  'series_order',
  'allow_comments',
  'send_newsletter',
  'content_origin',
  'source_language',
  'slug',
  'excerpt_links',
  ...I18N_FIELDS,
] as const;

const contentOriginProp = {
  type: ['object', 'null'],
  description: '原文撰写平台。url 为选填的 HTTP(S) 原文地址，show_url 控制访客是否可见链接。传 null 清除来源。',
  properties: {
    platform: { type: 'string', enum: ['site', 'x', 'feishu', 'douyin', 'xiaohongshu', 'other'] },
    url: { type: ['string', 'null'] },
    show_url: { type: 'boolean' },
  },
  required: ['platform'],
  additionalProperties: false,
};
const resourceVersion = {
  type:'object', properties:{key:{type:'string'},revision:{type:'integer',minimum:1}},
  required:['key','revision'], additionalProperties:false,
};
const confirmedResources = {
  type:'array',items:resourceVersion,
  description:'列出站長已確認一起公開的依賴及其版本。收到 409 時先回報清單，不能自動重試。',
};
const postWriteProps = {
  confirmed_resources:confirmedResources,
  content_origin: contentOriginProp,
  title: { type: 'string', description: '標題' },
  content: { type: 'string', description: '內文（Markdown）' },
  excerpt: { type: 'string', description: '摘要；省略=NULL' },
  excerpt_links: {
    type: 'object',
    description:
      '摘要裡連到章節的句子，依語系分開：{"zh-TW": [{"text": "正確率只有 38%", "to": "05.4"}], "en": [...]}。' +
      'text 要逐字出現在該語系的摘要裡（找不到的不會顯示）；to 是章節編號：第幾個 ## 寫兩位數（05），' +
      '它底下第幾個 ### 再接 .N（05.4）。更新時只換有帶到的語系，帶 [] 刪掉那個語系、整個帶 null 全清。' +
      '簡體那組由 generate_post_zh_cn 從繁體自動轉出來，不必手填。',
    additionalProperties: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, to: { type: 'string', pattern: '^\\d{2}(\\.\\d{1,2})?$' } },
        required: ['text', 'to'],
      },
    },
  },
  category: { type: ['string', 'null'], description: '已維護的主分類，null 清除' },
  status: {
    type: 'string',
    enum: ['draft', 'published', 'scheduled'],
    description: '狀態；建立時預設 draft。scheduled 要一起給 publish_at',
  },
  article_date: {
    type: 'string',
    pattern: '^\\d{4}-\\d{2}-\\d{2}$',
    description: '文章展示与归档的日历日期 YYYY-MM-DD。补录旧文时使用，普通编辑省略；定时发布使用 publish_at。',
  },
  publish_at: {
    type: 'string',
    description:
      'status=scheduled 時的發佈時間，要在未來。帶時區的 ISO 8601（如 2026-10-28T09:00:00+08:00）；不帶時區的當成 UTC',
  },
  format: {
    type: 'string',
    enum: ['markdown', 'mdx'],
    description:
      "內容格式。用到自訂 block（<Note>/<Annot>/<Spoiler>/<BarChart>）與字面資料 → 'mdx'；純文字/markdown → 'markdown'（預設）。用 mdx 前務必先讀 koimsurai_authoring_guide（有 <、{ 的跳脫規則）。",
  },
  slug: {
    type: 'string',
    description:
      "網址用的**英文** slug（例 'blog-post-rendering-strategy'）。省略時後端會自動從 title_en（沒有就 title）產生。" +
      '文章網址是 /blog/<slug>，所以請給精簡好讀的英文短語（3~8 個詞、全小寫、連字號分隔）。' +
      '⚠ 之後改 slug 沒關係——舊網址會自動 301 到新的，不會斷。',
  },
  layout_type: { type: 'string', description: "版面型別，預設 'record'" },
  tags: { type: 'array', items: { type: 'string' }, description: '標籤名陣列（不存在的會自動建立）' },
  series_name: { type: 'string', description: '系列名（可選）' },
  series_order: { type: 'number', description: '系列內排序（可選）' },
  allow_comments: { type: 'boolean', description: '是否開放留言，預設 true' },
  send_newsletter: {
    type: 'boolean',
    description: '⚠️ 若同時 status=published，會寄電子報給所有訂閱者——請先確認再設 true',
  },
  source_language: {
    type: 'string',
    enum: ['zh-TW', 'zh-CN', 'en', 'ja', 'ko'],
    description:
      '來源語言（title/content 用哪一語寫的），預設是站台的預設語系。其餘語言放 *_en/*_ja/*_ko/*_zh_cn/*_zh_tw 欄。',
  },
  ...i18nProps(),
  files: {
    type: 'object',
    description:
      '從 MCP server 本機的檔案讀欄位內容，免得長文整份塞進參數：{"content": "/path/post.mdx", "content_en": "/path/en.mdx"}。' +
      '只收文字欄位（title／content／excerpt 與各語系版本），同一欄不能同時用 files 又直接帶。',
    additionalProperties: { type: 'string' },
  },
  validate: {
    type: 'boolean',
    description:
      '預設 true：寫入前先在伺服器端驗每一個要寫進去的內文欄位（等同 validate_mdx），有錯就整筆拒絕、不寫入。' +
      '沒帶 format 時用文章現有的 format（建立時是 markdown）。不必再先另外呼叫 validate_mdx。',
  },
};

/** 可以用 files／edits 給的文字欄位 */
const TEXT_FIELDS: ReadonlySet<string> = new Set(['title', 'content', 'excerpt', ...I18N_FIELDS]);

/**
 * create_post / update_post 共用：組 body（直接帶的＋files 讀的＋edits 改的）→ 先驗 → 寫入 →
 * 讀回來只回摘要（id、slug、改了哪些欄、驗證結果、摘要連結有沒有對上），不回整篇內文。
 */
async function writePost(api: ApiClient, a: Record<string, unknown>, id?: string): Promise<Post> {
  const body = pick(a, [...POST_WRITE_FIELDS], ['category', 'content_origin']);
  const merge = (extra: Post, from: string) => {
    for (const [k, v] of Object.entries(extra)) {
      if (k in body) throw new Error(`${k} 同時直接帶了又從 ${from} 給，只能擇一`);
      body[k] = v;
    }
  };
  if (a.files && typeof a.files === 'object') merge(await readFields(a.files as Post, TEXT_FIELDS), 'files');

  let before: Post | undefined;
  const edits = Array.isArray(a.edits) ? (a.edits as Edit[]) : [];
  if (edits.length) {
    if (!id) throw new Error('edits 只能用在 update_post');
    for (const e of edits) {
      if (e.field && !TEXT_FIELDS.has(e.field)) throw new Error(`edits 不能改 ${e.field}（只收文字欄位）`);
    }
    before = await fetchPost(api, id);
    merge(applyEdits(before, edits), 'edits');
  }

  if (id) {
    before ??= await fetchPost(api, id);
    if (typeof a.expected_revision === 'number' || typeof before.content_revision === 'number') {
      body.expected_revision = a.expected_revision ?? before.content_revision;
    }
  }
  const touchesContent = CONTENT_FIELDS.some((f) => typeof body[f] === 'string');
  let validation: Post | undefined;
  if (a.validate !== false && touchesContent) {
    let format = typeof body.format === 'string' ? body.format : undefined;
    if (!format && id) {
      before ??= await fetchPost(api, id);
      format = typeof before.format === 'string' ? before.format : undefined;
    }
    validation = await validateFields(body, format ?? 'markdown');
  }

  const res = id
    ? await api.request<{ data?: Post }>('PUT', `/api/admin/posts/${id}`, { body })
    : await api.request<{ data?: Post }>('POST', '/api/admin/posts', { body });
  const postId = id ?? String(res.data?.id);
  const after = await fetchPost(api, postId);

  const result: Post = {
    id: after.id,
    slug: after.slug,
    status: after.status,
    ...(after.working_copy ? {working_copy:true}:{}),
    format: after.format,
    content_revision: after.content_revision,
    updated: Object.keys(body).filter((key) => key !== 'expected_revision'),
  };
  if (after.publish_at) result.publish_at = after.publish_at;
  // 只在有帶 tags 時回報：沒帶時後端的回應寫 `tags: []`，看起來像標籤被清掉了
  if ('tags' in body) result.tags = after.tags;
  if (validation) result.validation = validation;
  const touchesLinks = Object.keys(body).some((k) => /^(content|excerpt)/.test(k));
  if (touchesLinks && Object.keys(after.excerpt_links ?? {}).length) {
    result.excerpt_links = checkExcerptLinks(after);
  }
  if (res.data?.newsletter !== undefined) result.newsletter = res.data.newsletter;
  return result;
}

/** 5 語 × 3 欄的 i18n 屬性。原稿存 title/content/excerpt；這裡放各譯文語言。 */
function i18nProps(): Record<string, { type: 'string'; description: string }> {
  const langLabel: Record<string, string> = {
    en: '英文',
    ja: '日文',
    ko: '韓文',
    zh_cn: '簡體中文',
    zh_tw: '繁體中文',
  };
  const fieldLabel: Record<string, string> = { title: '標題', content: '內文', excerpt: '摘要' };
  const out: Record<string, { type: 'string'; description: string }> = {};
  for (const lang of ['en', 'ja', 'ko', 'zh_cn', 'zh_tw'] as const) {
    for (const field of ['title', 'content', 'excerpt'] as const) {
      const zhcnNote =
        lang === 'zh_cn'
          ? '；簡體通常改用 generate_post_zh_cn 自動轉，不必手填'
          : lang === 'zh_tw'
            ? '；原稿不是繁中時才用'
            : '';
      out[`${field}_${lang}`] = {
        type: 'string',
        description: `${langLabel[lang]}${fieldLabel[field]}（譯文，可選）${zhcnNote}`,
      };
    }
  }
  return out;
}

// 完整撰寫指南——寫一篇文章前先讀。目標：Agent 一次產出結構完整、格式正確、可直接發布的文章。
const AUTHORING_GUIDE = `# Everme 文章撰寫指南（給 AI）

寫「一篇完整文章」前先讀這份。目標：一次到位——結構完整、格式正確、站長只要審不用大改。

## 1. 動手前
- 先 koimsurai_list_categories 看現有分類，用既有的（或明確跟站長確認要新分類）。
- 預設 status='draft'。站長明確指定文章與發布目標後，可代為 set_post_status。寄送訂閱信需要另行指定。
- 不確定該用哪個 block／忘記語法 → \`koimsurai_list_blocks\`（結構化目錄，比翻這份指南快）。
- **內文一定要驗過**：MDX 編譯失敗在前台是**靜默退回 markdown**（讀者會看到裸露的標籤原始碼）。create/update 預設會在寫入前驗（\`validate\`），有錯就拒絕；寫作途中想先看結果或章節大綱就跑 \`koimsurai_validate_mdx\`。千萬別帶 \`validate: false\` 繞過。
- **長文別整份來回送**：整篇用 \`files: {"content": "/path/post.mdx"}\` 從本機檔案讀；只改幾句用 update_post 的 \`edits\`。

## 2. 文章欄位（create_post 參數）
- **title**：想要副標就用全形冒號分隔「主標：副標」，前端自動把冒號後段渲染成副標。
  例：關掉翻譯器，程式卻關不掉：一個躺了兩年的 thread_local 死鎖
- **excerpt**：會渲染成文章開頭的「00 摘要」框 → 寫 2~4 句**真正的重點摘要**，不是複製第一段。
- **excerpt_links**：摘要裡幾句關鍵的話連到它所在的章節（讀者滑過時右邊目錄那一章會亮、點了跳過去）。
  一篇挑 4~9 句就好，每個語系各一組；格式見 create_post 的參數說明。章節編號照抄 validate_mdx（或 get_post 帶 outline）回的大綱，
  寫入後回傳的 excerpt_links 會列出哪幾條沒對上。
- **category**：依正文表達選用本站已有的一個大類，可留空。先讀 koimsurai_list_categories。
- **tags**：先查現有標籤，用少量具體的專案、技術或議題；沒有合適標籤可留空。
- **format**：用到下面「註冊元件或資料圖表」→ 'mdx'；純文字 → 'markdown'（預設）。
- **status**：預設 draft。

## 3. 內文格式（純 markdown，兩種 format 都能用）
- 標題 \`##\` \`###\`（自動生 TOC 錨點，hover 出 #）
- 程式碼 \`\`\`語言 …\`\`\`（自動高亮 + emoji 語言標頭 + 行號 + 複製鈕；超過 15 行自動「展開程式碼」收合）
- Mermaid 圖 \`\`\`mermaid …\`\`\`
- **GitHub 彩色提示框**（善用，別通篇純引用 \`>\`）：
  \`> [!NOTE]\` 藍｜\`> [!TIP]\` 綠｜\`> [!IMPORTANT]\` 紫｜\`> [!WARNING]\` 琥珀｜\`> [!CAUTION]\` 紅
  ⚠ **不支援自訂標題**（標題固定顯示型別名）。\`[!NOTE]\` 要**單獨一行**，內容寫在下一行起——
  在同一行接字（\`> [!NOTE] 我還沒開 CSP\`）那串字會被併進內文，讀起來會怪。正確：
  \`> [!NOTE]\` 換行 \`> 其實我到現在還沒開 CSP——這個 eval 目前是可控的…\`
- 表格 / 清單 / 粗體 / 行內連結（行內連結自動有 hover 預覽卡）
- 圖片：先呼叫 \`koimsurai_upload_image\`（path / url / base64 三擇一）拿到 \`/uploads/…\` url，再用 \`![說明](url)\` 引用。別直接貼外部熱連結。

## 4. MDX 自訂 block（**只在 format='mdx'**）

完整結構化目錄（含 props / 何時用）可隨時呼叫 \`koimsurai_list_blocks\` 取得。

${renderBlocksForGuide()}

**圖表怎麼挑**：精確的技術圖（流程／時序／狀態／ER／架構）一律用 \`\`\`mermaid 圍籬——有工具列（切配色、縮放平移、全螢幕、下載 SVG/PNG）。只有「概念草圖／比喻」且節點少、或想要手繪風時才用 <Sketch>。

⚠️ mermaid 支援的圖表是 flowchart / sequenceDiagram / stateDiagram / classDiagram / erDiagram / xychart 六類。gantt、pie、mindmap、timeline、journey、gitGraph **不會渲染**。方向寫在語法裡（\`flowchart LR\`），沒有讀者端切換。
⚠️ 長的中文／日文標籤自己用 \`<br/>\` 斷在詞與詞之間（mermaid 圍籬與 <Sketch> 都一樣）：排版會在任意兩個字之間換行，不加的話可能從詞中間切開（「メインス｜レッド」）或最後一個字落單（「作らな｜い」）。
mermaid 可用 frontmatter 預設外觀，例如手繪風：\`\`\`mermaid 後接 \`---\` / \`config:\` / \`  look: handDrawn\` / \`  theme: dark\` / \`---\`。

## 5. ⚠️ MDX 的坑（format='mdx' 一定遵守，寫錯會編譯失敗）
在**一般段落文字**裡，\`<\` 和 \`{\` 會被當成 JSX/表達式 → 編譯失敗（會退回醜醜的純文字）。
- 要寫字面的角括號/大括號/泛型/JSON/指令 → **一律包反引號變 inline code**：
  ✅ \`Vec<String>\`、\`{ "key": 1 }\`、\`a < b\`、\`npm run <script>\`
  ❌ 正文直接寫 Vec<String> 或 { "key": 1 }
- 程式碼區塊 \`\`\` 裡的一切都安全，不用跳脫。
- 不需要自訂元件 → 直接 format='markdown'，完全沒這個坑。

### ⚠️ CJK 的粗體／斜體會靜默失效（markdown 與 mdx 都會）
CommonMark 判斷 \`**\` 能不能當「起始」標記，看的是前後字元：**後面接標點時，前面必須是空白或標點**。
CJK 的 \`『』《》「」（）\` 全都算標點，所以夾在中日韓文字裡很容易踩到——**不會報錯，只會把星號原樣印出來**，
\`validate_mdx\` 也驗不出來（語法本身合法）。實測（用本專案的 @mdx-js/mdx）：

  ❌ \`の**『老人と海』**です\`            ← \`**\` 前是「の」後是「『」→ 不成立，星號外露
  ❌ \`**《老人と海》(노인과 바다)**가\`   ← 收尾 \`**\` 前是「)」後是韓文助詞 → 整個粗體失效
  ✅ \`**ヨルシカ**の『老人と海』です\`     ← 讓 \`**\` 貼著文字，標點留在外面
  ✅ \`… **《老人と海》(노인과 바다)**, 바로 …\`  ← 收尾 \`**\` 後面接標點

安全寫法：**粗體的頭尾都貼著「文字」而不是標點**，或讓緊鄰的外側是空白／標點。
日文的作品名用 \`『』\`、中文用 \`《》\` 本來就有強調效果，不必再加粗體——這是最省事的解法。
翻譯多語系時要**逐語系重看這一條**：同一句中文版正常、日文／韓文版可能就壞了（助詞位置不同）。

## 6. 多語系（i18n）——站台支援 5 語（zh-TW 來源／zh-CN／en／ja／ko）
- **來源**：title/content/excerpt 即來源語言（預設 zh-TW；非繁中寫的用 source_language 指定）。
- **簡體 zh-CN**：別手翻。建立/更新繁體後呼叫 \`koimsurai_generate_post_zh_cn\`（OpenCC 自動繁→簡）即可。
- **英/日/韓 en/ja/ko**：要出多語就翻好填進對應欄位（create_post / update_post 都能帶）——
  \`title_en\`/\`content_en\`/\`excerpt_en\`、\`title_ja\`/\`content_ja\`/\`excerpt_ja\`、\`title_ko\`/\`content_ko\`/\`excerpt_ko\`。
  - content_* 與來源共用同一 format（全篇一種）；自訂 block／程式碼區塊照用，第 5 點的 MDX 跳脫規則一樣要守。
  - 某語譯文留空 → 前端該語自動 fallback 回來源，不會壞頁。可先發繁體、之後再 update_post 補譯文。
- 只想單發繁體 → 這段整段略過。

## 7. 一次寫好的檢查清單
1) 分類存在　2) title 決定要不要副標（冒號）　3) excerpt 是真的重點摘要
4) 內文穿插彩色 alert / 程式碼 / 圖表，別通篇純引用　5) format='mdx' 的話正文 \`<\`/\`{\` 都跳脫了
6) 優先重用標籤　7) status='draft' 交站長審　8) 要多語？zh-CN 用 generate 工具、en/ja/ko 填譯文欄
9) **寫入時沒被驗證擋下**（多語系的每個 content_* 都會一起驗），回傳的 excerpt_links 每個語系都「全部對上」`;

// mime ↔ 副檔名（後端用「原始檔名的副檔名」決定存檔 ext、用 mimetype 判斷：image/ 算 thumbhash，
// video/ 把旋轉 metadata 烘進畫素）。影片的 mimetype 一定要對，不然手機直拍的片會躺著播。
const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};
const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
function extOf(name: string): string {
  return /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
}

/** 從 path / url / data(base64) 三擇一解析出圖片 bytes + 檔名 + mimetype。 */
async function resolveImage(a: {
  path?: string;
  url?: string;
  data?: string;
  filename?: string;
}): Promise<{ bytes: Uint8Array; filename: string; mime: string }> {
  let bytes: Uint8Array;
  let name = a.filename;
  let mime: string | undefined;

  if (a.path) {
    const { readFile } = await import('node:fs/promises');
    const { basename } = await import('node:path');
    bytes = new Uint8Array(await readFile(a.path));
    name ??= basename(a.path);
  } else if (a.url) {
    const res = await fetch(a.url);
    if (!res.ok) throw new Error(`下載圖片失敗 (${res.status})：${a.url}`);
    bytes = new Uint8Array(await res.arrayBuffer());
    // `?? ''` 再 `||`：空字串（沒有 content-type、網址以 / 結尾）也當成沒有。
    mime = (res.headers.get('content-type')?.split(';')[0]?.trim() ?? '') || undefined;
    name ??= (new URL(a.url).pathname.split('/').pop() ?? '') || 'image';
  } else if (a.data) {
    const m = /^data:([^;]+);base64,(.*)$/s.exec(a.data.trim());
    mime = m ? m[1] : mime;
    bytes = new Uint8Array(Buffer.from(m ? m[2] : a.data.trim(), 'base64'));
    name ??= 'image';
  } else {
    throw new Error('請提供 path、url 或 data（base64）其中之一');
  }

  // 確保檔名有副檔名（後端靠它決定存檔 ext）；沒有就用 mimetype 推。
  if (!extOf(name)) {
    const ext = (mime ? MIME_EXT[mime.toLowerCase()] : undefined) ?? 'png';
    name = `${name}.${ext}`;
  }
  // mimetype 沒拿到就用副檔名推（後端只看 starts_with('image/') 決定 thumbhash）。
  mime ??= EXT_MIME[extOf(name)] || 'application/octet-stream';
  return { bytes, filename: name, mime };
}

export function makeTools(api: ApiClient): Tool[] {
  return [
    ...skillTools(api),
    documentImportTool(api),
    ...placeTools(api),
    ...notebookTools(api),
    {
      name:'everme_list_resources',
      description:'從同一個私人資源庫搜尋文件、動態、收藏與獨立圖片，取得標識、版本、可見範圍及引用數。',
      inputSchema:{type:'object',properties:{q:{type:'string'},kind:{type:'string',enum:['document','thought','resource','image']},status:{type:'string',enum:['published','draft','scheduled','modified','trashed']},category:{type:'integer'},tag:{type:'string'},...tagFilters,page:{type:'integer',minimum:1}},additionalProperties:false},
      handler:a=>api.request('GET','/api/admin/resources',{query:a}),
    },
    {
      name:'everme_get_resource',
      description:'讀取一項私人資源與使用位置。文件正文由 koimsurai_get_post 讀取。',
      inputSchema:{type:'object',properties:{key:{type:'string'}},required:['key'],additionalProperties:false},
      handler:a=>api.request('GET','/api/admin/resources/'+encodeURIComponent(String(a.key))),
    },
    {
      name:'everme_change_resources',
      description:'依版本整批更新資源。分類或標籤沿用現有名稱。公開、撤回、回收前須有站長的明確指令。還原回私人狀態。',
      inputSchema:{type:'object',properties:{action:{type:'string',enum:['category','add_tags','remove_tags','trash','restore','publish','withdraw']},items:{type:'array',items:resourceVersion,minItems:1,maxItems:200},category:{type:['string','null']},tags:{type:'array',items:{type:'string'}},confirmed_resources:confirmedResources},required:['items','action'],additionalProperties:false},
      handler:a=>api.request('POST','/api/admin/resources/batch',{body:a}),
    },
    // ── 撰寫指南 ────────────────────────────────────────────────
    {
      name: 'koimsurai_authoring_guide',
      description:
        '取得 Everme 文章撰寫指南（欄位慣例、可用 block、彩色 alert、MDX 語法坑、檢查清單）。' +
        '寫「一篇完整文章」前先呼叫這個，尤其要用 format=mdx / 圖表 / 自訂 block 時。',
      inputSchema: EMPTY,
      handler: async () =>
        (await readFile(new URL(import.meta.resolve('@everme/mdx-core/article-guide.md')), 'utf8')) +
        '\n\n' +
        AUTHORING_GUIDE,
    },

    // ── 圖片上傳 ────────────────────────────────────────────────
    {
      name: 'koimsurai_upload_image',
      description:
        '动态配图请使用 target=thought 和本地 path 或 data，返回私有 image 引用。未指定 target 时按原来的文章上传流程处理。' +
        '上傳圖片或影片（mp4／webm／mov，上限 50MB）到後台（storage/uploads），回傳可直接放進文章的相對 URL 與引用語法。' +
        '來源三擇一：path（MCP server 本機檔案路徑，影片建議用這個）/ url（遠端檔案，下載後轉存）/ data（base64，可含 data: 前綴）。' +
        '圖片的 url 形如 /uploads/YYYY/MM/xxx.png#th=…&w=…&h=…（片段是模糊佔位與尺寸，原樣保留），文章裡用 ![alt](url)；' +
        '影片回的 markdown 是 <Video src="…" />（format 要是 mdx）。',
      inputSchema: {
        type: 'object',
        properties: {
          target: { type: 'string', enum: ['upload', 'thought'], description: 'thought 为未发布的动态配图，可用本地 PNG、JPEG、WebP 或 GIF，最多 8 MiB。' },
          path: { type: 'string', description: '本機圖片檔案路徑（三擇一）' },
          url: { type: 'string', description: '遠端圖片 URL，會下載後上傳（三擇一）' },
          data: { type: 'string', description: '圖片 base64，可含 data:image/…;base64, 前綴（三擇一）' },
          filename: {
            type: 'string',
            description: '檔名（決定副檔名）。path/url 可省略自動推斷；data 建議提供以帶正確副檔名',
          },
          alt: { type: 'string', description: '圖片替代文字（回傳的 ![alt](url)）；影片則當成 <Video> 的 caption' },
        },
        additionalProperties: false,
      },
      handler: async (a) => {
        if (a.target !== undefined && a.target !== 'upload' && a.target !== 'thought') throw Error('Unknown image target.');
        if (a.target === 'thought' && (a.url !== undefined || !!a.path === !!a.data))
          throw Error('Provide one local path or base64 data for the private image.');
        const { bytes, filename, mime } = await resolveImage(a);
        if (a.target === 'thought') {
          const alt = typeof a.alt === 'string' ? a.alt.trim() : '';
          if (Array.from(alt).length > 1000 || /\p{Cc}/u.test(alt)) throw Error('Invalid image description.');
          if (!bytes.byteLength || bytes.byteLength > 8 * 1024 * 1024) throw Error('Choose a file up to 8 MiB.');
          const body = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' });
          const { url } = await api.request<ManuscriptImageRef>('POST', '/api/admin/manuscript-images', { body });
          return { image: { url, alt } };
        }
        const result = await api.uploadFile<{
          url: string;
          filename: string;
          thumbhash?: string | null;
        }>('/api/admin/upload', bytes, filename, mime);
        const alt = typeof a.alt === 'string' ? a.alt : '';
        const isVideo = mime.startsWith('video/');
        return {
          url: result.url,
          filename: result.filename,
          thumbhash: result.thumbhash ?? null,
          markdown: isVideo
            ? `<Video src="${result.url}"${alt ? ` caption="${alt.replaceAll('"', '”')}"` : ''} />`
            : `![${alt}](${result.url})`,
        };
      },
    },

    // ── 文章 CRUD ──────────────────────────────────────────────
    {
      name: 'koimsurai_list_posts',
      description:
        '列出後台文章（含草稿）。可依狀態/關鍵字過濾、分頁。' +
        `預設每篇只回 ${LIST_DEFAULT_FIELDS.join('、')}（不含內文）；要別的欄位用 fields 指定，["*"] 是全部。`,
      inputSchema: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['published', 'draft', 'scheduled', 'trashed'],
            description: '省略=全部（不含回收桶）',
          },
          search: { type: 'string', description: '標題/內文關鍵字' },
          project: { type: 'string', description: '按已经归属的项目 ID 筛选文档。' },
          reference: { type: 'string', description: '按已登记的来源路径精确查找文档。' },
          page: { type: 'number', description: '頁碼，預設 1' },
          limit: { type: 'number', description: '每頁筆數，預設 10' },
          fields: {
            type: 'array',
            items: { type: 'string' },
            description:
              '每篇要回哪些欄位（例 ["id","title","excerpt","excerpt_links"]）；["*"] 回整列（含五個語系的全文，很大）',
          },
        },
        additionalProperties: false,
      },
      handler: async (a) => {
        const res = await api.request<{ posts: Post[]; total: number; totalPages: number; currentPage: number }>(
          'GET',
          '/api/admin/posts',
          {
            query: {
              status: a.status,
              search: a.search,
              project: a.project,
              reference: a.reference,
              page: a.page,
              limit: a.limit,
            },
          },
        );
        const fields = Array.isArray(a.fields) ? (a.fields as string[]) : [...LIST_DEFAULT_FIELDS];
        const posts = fields.includes('*') ? res.posts : res.posts.map((p) => project(p, fields));
        return { total: res.total, totalPages: res.totalPages, currentPage: res.currentPage, posts };
      },
    },
    {
      name: 'koimsurai_get_post',
      description:
        '讀單篇文章。不帶參數回整列（五個語系的全部欄位，長文會很大）；' +
        '帶 locale 只回那個語系的 title／excerpt／content／excerpt_links 加上共用的中繼資料；' +
        '帶 fields 只回指定欄位（例 ["excerpt_links","status"]）。outline: true 另外附上該語系的章節編號大綱。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'number', description: '文章 id' },
          locale: { type: 'string', enum: [...LOCALES], description: '只看這個語系' },
          fields: { type: 'array', items: { type: 'string' }, description: '只回這些欄位（跟 locale 擇一）' },
          outline: {
            type: 'boolean',
            description: '附上章節大綱（num 對標題，excerpt_links 的 to 就是 num）；語系看 locale，沒帶用來源語言',
          },
        },
        required: ['id'],
        additionalProperties: false,
      },
      handler: async (a) => {
        const post = await fetchPost(api, idOf(a));
        const locale = typeof a.locale === 'string' ? a.locale : undefined;
        let out: Post;
        if (locale) out = postForLocale(post, locale);
        else if (Array.isArray(a.fields)) out = project(post, a.fields as string[]);
        else out = post;
        if (a.outline === true) {
          out = { ...out, outline: outline(effective(post, 'content', locale ?? sourceOf(post))) };
        }
        return out;
      },
    },
    {
      name: 'koimsurai_list_blocks',
      description:
        '列出所有可用的 MDX 自訂 block（結構化目錄：名稱／何時用／props／範例／坑）。' +
        '寫 format=mdx 的文章、不確定該用哪個 block 或忘記語法時查這個，比翻整份指南快。',
      inputSchema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['prose', 'code', 'data', 'media', 'layout', 'interactive'],
            description:
              '只列某一類（省略=全部）。prose 文字表達｜code 程式碼｜data 數據視覺化｜media 圖與影片｜layout 結構編排｜interactive 讀者互動',
          },
        },
        additionalProperties: false,
      },
      handler: (a) => {
        const cat = typeof a.category === 'string' ? a.category : undefined;
        const list = cat ? BLOCKS.filter((b) => b.category === cat) : BLOCKS;
        return Promise.resolve({ count: list.length, blocks: list });
      },
    },
    {
      name: 'koimsurai_validate_mdx',
      description:
        '⭐ 驗證文章內容（**建議 create_post / update_post 前一定先跑**）。' +
        '會真的跑一次 MDX 編譯 + 檢查未知 block、alert 語法、手打編號、裸網址清單、外部熱連結。' +
        '重要：MDX 編譯失敗在前台是**靜默退回 markdown**（讀者看到裸露的標籤原始碼），而 create/update 仍回 success ' +
        '——不先驗就不會有人知道寫壞了。回 { ok, summary, errors, warnings, hints, outline }，errors 非空就別送出。' +
        'outline 是章節編號對標題（excerpt_links 的 to 就是這裡的 num）。' +
        '只是要寫入的話不必先跑這個：create_post／update_post 預設會在伺服器端先驗。',
      inputSchema: {
        type: 'object',
        properties: {
          content: { type: 'string', description: '要驗的文章內文（也可拿來驗某個語系的譯文）；跟 path 擇一' },
          path: { type: 'string', description: 'MCP server 本機的檔案路徑，讀進來當 content 驗' },
          format: { type: 'string', enum: ['markdown', 'mdx'], description: "內容格式，預設 'mdx'" },
        },
        additionalProperties: false,
      },
      handler: async (a) => {
        const content =
          typeof a.path === 'string' ? await readFile(a.path, 'utf8') : typeof a.content === 'string' ? a.content : '';
        if (!content) throw new Error('請提供 content 或 path');
        const result = await validateContent(content, typeof a.format === 'string' ? a.format : 'mdx');
        return { ...result, outline: outline(content) };
      },
    },
    {
      name: 'koimsurai_create_post',
      description:
        '建立文章。title/content 必填，其餘可選。預設 status=draft（不會直接公開）。' +
        '⭐ 寫「完整文章」前先呼叫 koimsurai_authoring_guide（副標/摘要/彩色 alert/自訂 block/MDX 坑/檢查清單）。' +
        '寫入前預設會在伺服器端驗過每個內文欄位（validate），有錯就拒絕；長文可用 files 從本機檔案讀。' +
        '回傳只有 id、slug、改了哪些欄、驗證結果與摘要連結檢查，不回內文。' +
        'title 用「主標：副標」冒號分隔會自動出副標；excerpt 會變成開頭的「00 摘要」框，excerpt_links 讓其中幾句連到章節。' +
        "用到 <Note>/<Annot>/<Spoiler>/<BarChart> 或註冊元件 → format='mdx'。" +
        '多語系：zh-CN 用 generate_post_zh_cn 自動轉；en/ja/ko 填 title_en/content_en…等譯文欄（見指南第 6 點）。' +
        '注意 send_newsletter=true 且 published 會寄電子報。',
      inputSchema: {
        type: 'object',
        properties: postWriteProps,
        required: ['title', 'content'],
        additionalProperties: false,
      },
      handler: (a) => writePost(api, a),
    },
    {
      name: 'koimsurai_update_post',
      description:
        '更新文章。只送想改的欄位（其餘不動）。id 必填。' +
        '改一小段用 edits（[{old, new}]，預設改 content，也可指定 field 如 content_en），不必重送整篇；' +
        '整篇換掉的長文可用 files 從本機檔案讀。寫入前預設會驗過內文（validate），有錯就拒絕、不寫入。' +
        '回傳只有 id、slug、改了哪些欄、驗證結果；動到內文或摘要時另外回報 excerpt_links 有沒有對上。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'number', description: '文章 id' },
          ...postWriteProps,
          expected_revision: {
            type: 'integer',
            minimum: 1,
            description: '填写读取稿件时的 content_revision；版本冲突时先重新读取。',
          },
          edits: {
            type: 'array',
            description:
              '局部修改，照順序套用到現有內容上。每個 old 必須在當下的文字裡剛好出現一次（不唯一就多帶點前後文），' +
              '否則整筆拒絕。同一欄不能同時用 edits 又直接帶整份。',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string', description: "要改的欄位，預設 'content'（也可 content_en、excerpt_ja…）" },
                old: { type: 'string' },
                new: { type: 'string' },
              },
              required: ['old', 'new'],
              additionalProperties: false,
            },
          },
        },
        required: ['id'],
        additionalProperties: false,
      },
      handler: (a) => writePost(api, a, idOf(a)),
    },
    {
      name: 'koimsurai_set_post_status',
      description: '發布最新儲存的版本或撤回文章。有未發布修改時，必須提供讀取時的 expected_revision。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          status: { type: 'string', enum: ['draft', 'published'] },
          expected_revision:{type:'integer',minimum:1},
          confirmed_resources:confirmedResources,
        },
        required: ['id', 'status'],
        additionalProperties: false,
      },
      handler: (a) => api.request('PATCH', `/api/posts/${idOf(a)}/status`, { body: pick(a,['status','expected_revision','confirmed_resources']) }),
    },
    {
      name: 'koimsurai_delete_post',
      description:
        '把文章丟進回收桶（讀者看不到，30 天後自動刪掉，期間可用 koimsurai_restore_post 還原）。' +
        '⚠️ permanent=true 才永久刪除（連同 post_tags，不可復原），而且只對已經在回收桶裡的文章有效——請先確認。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          permanent: { type: 'boolean', description: 'true：從回收桶永久刪除' },
        },
        required: ['id'],
        additionalProperties: false,
      },
      handler: (a) =>
        api.request('DELETE', `/api/admin/posts/${idOf(a)}`, {
          query: { permanent: a.permanent === true ? 'true' : undefined },
        }),
    },
    {
      name: 'koimsurai_restore_post',
      description: '從回收桶還原文章，回到丟之前的狀態（原本是排程的會回到草稿）。',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'number' } },
        required: ['id'],
        additionalProperties: false,
      },
      handler: (a) => api.request('POST', `/api/admin/posts/${idOf(a)}/restore`),
    },
    {
      name: 'koimsurai_generate_post_zh_cn',
      description: '由繁體來源自動生成該篇的簡體（zh-CN）欄位（opencc Tw2s）。id 必填。',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'number' } },
        required: ['id'],
        additionalProperties: false,
      },
      handler: (a) => api.request('POST', `/api/admin/posts/${idOf(a)}/generate-zh-cn`),
    },

    // ── 統計與健康 ─────────────────────────────────────────────
    {
      name: 'koimsurai_site_stats',
      description: '後台總覽：文章數/已發布/草稿/本月新文/留言數/本週留言/瀏覽數。',
      inputSchema: EMPTY,
      handler: () => api.request('GET', '/api/admin/stats'),
    },
    {
      name: 'koimsurai_vitals_stats',
      description: '前端 Core Web Vitals 聚合（LCP/CLS/INP/FCP/TTFB 的 count/p75/rating 分佈）。',
      inputSchema: {
        type: 'object',
        properties: { days: { type: 'number', description: '回看天數，預設 7' } },
        additionalProperties: false,
      },
      handler: (a) => api.request('GET', '/api/vitals/stats', { query: { days: a.days }, auth: false }),
    },
    {
      name: 'koimsurai_health',
      description: '後端健康檢查（回 OK）。用來確認服務在跑。',
      inputSchema: EMPTY,
      handler: () => api.request('GET', '/api/health', { auth: false }),
    },

    // ── 站台設定 ───────────────────────────────────────────────
    // 跟後台「站點設定」改的是同一份（資料庫）。金鑰不在這裡，在伺服器的環境變數。
    {
      name: 'koimsurai_get_site_config',
      description:
        '讀站台設定：網址（唯讀，部署時的 SITE_URL）、站名、作者、一句話介紹、關掉的頁面（disabled_pages）、' +
        '聯絡方式、語系、欄目名稱（page_titles）、簡介（page_descriptions）與 revision。',
      inputSchema: EMPTY,
      handler: () => api.request('GET', '/api/site/config', { auth: false }),
    },
    {
      name: 'koimsurai_update_site_config',
      description:
        '改站台設定，只改有帶的欄位，回傳改完的整份。改完前台的快取會立刻清掉。' +
        '\ndisabled_pages 是整份換掉不是增減：要多關一頁，先 koimsurai_get_site_config 拿現在的清單再加上去。' +
        '\n可停用欄目：moments（隨筆）、works（作品）、collection（收藏）、setup（設備清單）、log（網站歷程）、' +
        'messages（留言板）、photos（相簿）、friends（友情連結）、colophon（關於本站）。' +
        '停用後隱藏入口並關閉頁面，文章與個人介紹常開。請帶入讀取時的 expected_revision。',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '站名（RSS 標題、信件、分享圖上的字），最多 60 字' },
          author: { type: 'string', description: '作者名；給空字串＝跟站名一樣' },
          description: { type: 'string', description: '一句話介紹（RSS 的描述），最多 300 字' },
          disabled_pages: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['moments', 'works', 'collection', 'setup', 'log', 'messages', 'photos', 'friends', 'colophon'],
            },
            description: '要關掉的頁面（整份換掉）。給空陣列＝全部打開',
          },
          email: { type: 'string', description: '聯絡信箱（關於選單、朋友頁、留言頁）；給空字串＝不顯示' },
          github: { type: 'string', description: 'GitHub 帳號名（不是網址）；給空字串＝不顯示' },
          default_locale: {
            type: 'string',
            enum: ['zh-TW', 'zh-CN', 'en', 'ja', 'ko'],
            description:
              '預設語系：不帶前綴的網址、沒翻譯時退回的語言。⚠ 改了全站網址整批換（原本不帶前綴的會多一個前綴），' +
              '搜尋引擎要重新收錄；開站之後非必要不要改，改之前先跟站長確認',
          },
          locales: {
            type: 'array',
            items: { type: 'string', enum: ['zh-TW', 'zh-CN', 'en', 'ja', 'ko'] },
            description: '有開的語系（整份換掉）；預設語系一定算在裡面。只開一個時語系選單不出現，沒開的語系網址是 404',
          },
          theme: {
            type: 'string',
            enum: ['saturn', 'neptune', 'blackhole', 'betelgeuse'],
            description: '公開網站主題預設，沿用既有主題代號；由前台決定具體呈現',
          },
          expected_revision: {
            type: 'integer',
            minimum: 0,
            description: '最近讀取的 revision；更新 page_titles 時必填，版本不符回傳 409',
          },
          page_titles: {
            type: 'object',
            description:
              '欄目名稱，格式為 { 欄目代號: { 語系: 名稱 } }，每個名稱最多 60 字。整份替換，請先讀取再修改。aboutLead 只接受簡介。',
            additionalProperties: { type: 'object', additionalProperties: { type: 'string' } },
          },
          page_descriptions: {
            type: 'object',
            description:
              '站長自己寫的介紹文字（整份換掉）：{ 地方: { 語系: 字 } }。地方是 home、notes、moments、works、collection、' +
              'about、setup、log、messages、photos、friends、colophon（各頁在搜尋結果裡的描述）與 aboutLead（「關於」選單開頭那一句）。' +
              '沒寫的用內建的通用句子；要改一頁，先 koimsurai_get_site_config 拿現在的整份再改。每段最多 300 字',
            additionalProperties: {
              type: 'object',
              additionalProperties: { type: 'string' },
            },
          },
          launch_pad: {
            type: 'object',
            description:
              '公開地理視圖的參考座標。' +
              '緯度 -70～70、經度 -180～180，存到小數點後一位。填大概的城市就好，不要填住家。未設定時使用系統參考點',
            properties: {
              lat: { type: 'number', minimum: -70, maximum: 70 },
              lon: { type: 'number', minimum: -180, maximum: 180 },
            },
            required: ['lat', 'lon'],
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
      handler: (a) =>
        api.request('PUT', '/api/admin/site/config', {
          body: pick(a, [
            'name',
            'author',
            'description',
            'disabled_pages',
            'expected_revision',
            'page_titles',
            'page_descriptions',
            'launch_pad',
            'email',
            'github',
            'default_locale',
            'locales',
            'theme',
          ]),
        }),
    },

    {
      name: 'everme_get_project_register',
      description: '读取产品及版本。showcase 管理类型、公开简介、链接、展示状态与文档关联（documents.introduction 和 documents.related 存统一文档 ID）。',
      inputSchema: EMPTY,
      handler: () => api.request('GET', '/api/admin/projects'),
    },
    {
      name: 'everme_update_project_register',
      description:
        '以读取的 revision 提交完整产品列表。每项提交 id、name 和 showcase 即可，省略的旧工作记录会保留。文档内容由原文档维护，产品页仅读取已发布文档。旧版本返回 409。',
      inputSchema: {
        type: 'object',
        properties: {
          revision: { type: 'integer', minimum: 0 },
          projects: { type: 'array', items: { type: 'object' } },
        },
        required: ['revision', 'projects'],
        additionalProperties: false,
      },
      handler: (a) => api.request('PUT', '/api/admin/projects', { body: pick(a, ['revision', 'projects']) }),
    },

    // ── 頁面內容（關於、作品…）─────────────────────────────────
    {
      name: 'koimsurai_get_page_content',
      description:
        '个人站栏目数据。profile 是关于我和纪事（chapters、skills、quote），library 是阅读资源，perspectives 是仅后台可见的选编引用。先读取含 revision 的完整记录再保存。产品使用 everme_get_project_register。about、works、log、qa、setup 为历史接口。',
      inputSchema: {
        type: 'object',
        properties: { page: { type: 'string', enum: ['profile', 'library', 'perspectives', 'about', 'works', 'log', 'qa', 'setup'], description: '哪一頁' } },
        required: ['page'],
        additionalProperties: false,
      },
      handler: (a) => {
        const page=String(a.page);
        return page==='library' || page==='perspectives' ? api.request('GET',`/api/admin/pages/${page}`)
          : api.request('GET',`/api/pages/${page}`,{auth:false});
      },
    },
    {
      name: 'koimsurai_update_page_content',
      description:
        '整份覆蓋某一頁的內容（不是合併：沒帶的區塊會被清空），回傳存好的那份。改完前台的快取會立刻清掉。' +
        '\n格式跟 koimsurai_get_page_content 讀到的一樣。about 的 chapters 年份寫 NOW 會顯示成「現在」，' +
        '第一筆 NOW 作為當前階段單獨顯示。',
      inputSchema: {
        type: 'object',
        properties: {
          page: { type: 'string', enum: ['profile', 'library', 'perspectives', 'about', 'works', 'log', 'qa', 'setup'], description: '哪一頁' },
          content: { type: 'object', description: '那一頁的整份內容' },
        },
        required: ['page', 'content'],
        additionalProperties: false,
      },
      handler: (a) => api.request('PUT', `/api/admin/pages/${String(a.page)}`, { body: a.content }),
    },

    // ── 分類 ──────────────────────────────────────────────────
    {
      name: 'koimsurai_list_categories',
      description: '列出文檔與動態共用的分類樹。parent_id 為上層，post_count 與 thought_count 各含後代。',
      inputSchema: EMPTY,
      handler: () => api.request('GET', '/api/admin/categories'),
    },
    {
      name: 'koimsurai_create_category',
      description: '依站長要求建立大類或子分類。先查現有分類，專案名與技術名使用標籤。',
      inputSchema: {
        type: 'object',
        properties: {
          parent_id: { type: ['integer', 'null'], description: '父分類 ID，null 為頂層' },
          name: { type: 'string', description: '分類名（同時是資料鍵：文章的 category 存的就是它）' },
          description: { type: 'string' },
          slug: { type: 'string' },
          short_description: { type: 'string' },
          name_en: { type: 'string', description: '英文顯示名（可選；不影響資料鍵）' },
          name_ja: { type: 'string', description: '日文顯示名（可選）' },
          name_ko: { type: 'string', description: '韓文顯示名（可選）' },
          name_zh_cn: { type: 'string', description: '簡中顯示名（可選）' },
          short_description_en: { type: 'string', description: '英文簡述（可選；分類 tooltip 用）' },
          short_description_ja: { type: 'string', description: '日文簡述（可選；分類 tooltip 用）' },
          short_description_ko: { type: 'string', description: '韓文簡述（可選；分類 tooltip 用）' },
          short_description_zh_cn: { type: 'string', description: '簡中簡述（可選；分類 tooltip 用）' },
          description_en: { type: 'string', description: '英文描述（可選）' },
          description_ja: { type: 'string', description: '日文描述（可選）' },
          description_ko: { type: 'string', description: '韓文描述（可選）' },
          description_zh_cn: { type: 'string', description: '簡中描述（可選）' },
          name_zh_tw: { type: 'string', description: '繁中顯示名（可選；原名不是繁中的站才用）' },
          short_description_zh_tw: { type: 'string', description: '繁中簡述（可選）' },
          description_zh_tw: { type: 'string', description: '繁中描述（可選）' },
        },
        required: ['name'],
        additionalProperties: false,
      },
      handler: (a) =>
        api.request('POST', '/api/admin/categories', {
          body: pick(a, [
            'name',
            'parent_id',
            'description',
            'slug',
            'short_description',
            'name_en',
            'name_ja',
            'name_ko',
            'name_zh_cn',
            'short_description_en',
            'short_description_ja',
            'short_description_ko',
            'short_description_zh_cn',
            'description_en',
            'description_ja',
            'description_ko',
            'description_zh_cn',
            'name_zh_tw',
            'short_description_zh_tw',
            'description_zh_tw',
          ], ['parent_id']),
        }),
    },
    {
      name: 'koimsurai_update_category',
      description: '更新指定欄位。parent_id 省略時保留，null 移至根層。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          parent_id: { type: ['integer', 'null'], description: '父分類 ID，null 為頂層' },
          name: { type: 'string' },
          description: { type: 'string' },
          slug: { type: 'string' },
          short_description: { type: 'string' },
          name_en: { type: 'string', description: '英文顯示名（可選；不影響資料鍵）' },
          name_ja: { type: 'string', description: '日文顯示名（可選）' },
          name_ko: { type: 'string', description: '韓文顯示名（可選）' },
          name_zh_cn: { type: 'string', description: '簡中顯示名（可選）' },
          short_description_en: { type: 'string', description: '英文簡述（可選；分類 tooltip 用）' },
          short_description_ja: { type: 'string', description: '日文簡述（可選；分類 tooltip 用）' },
          short_description_ko: { type: 'string', description: '韓文簡述（可選；分類 tooltip 用）' },
          short_description_zh_cn: { type: 'string', description: '簡中簡述（可選；分類 tooltip 用）' },
          description_en: { type: 'string', description: '英文描述（可選）' },
          description_ja: { type: 'string', description: '日文描述（可選）' },
          description_ko: { type: 'string', description: '韓文描述（可選）' },
          description_zh_cn: { type: 'string', description: '簡中描述（可選）' },
          name_zh_tw: { type: 'string', description: '繁中顯示名（可選；原名不是繁中的站才用）' },
          short_description_zh_tw: { type: 'string', description: '繁中簡述（可選）' },
          description_zh_tw: { type: 'string', description: '繁中描述（可選）' },
        },
        required: ['id'],
        additionalProperties: false,
      },
      handler: async (a) => {
        const rows = await api.request<Record<string, unknown>[]>('GET', '/api/admin/categories');
        const current = rows.find((row) => String(row.id) === idOf(a));
        if (!current) throw new Error('Category not found');
        return api.request('PUT', `/api/admin/categories/${idOf(a)}`, {
          body: pick({ ...current, ...a, parent_id: a.parent_id }, [
            'name',
            'parent_id',
            'description',
            'slug',
            'short_description',
            'name_en',
            'name_ja',
            'name_ko',
            'name_zh_cn',
            'short_description_en',
            'short_description_ja',
            'short_description_ko',
            'short_description_zh_cn',
            'description_en',
            'description_ja',
            'description_ko',
            'description_zh_cn',
            'name_zh_tw',
            'short_description_zh_tw',
            'description_zh_tw',
          ], ['parent_id']),
        });
      },
    },
    {
      name: 'koimsurai_delete_category',
      description: '刪除葉分類並解除文檔與動態的主分類。先移走子分類。',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'number' } },
        required: ['id'],
        additionalProperties: false,
      },
      handler: (a) => api.request('DELETE', `/api/admin/categories/${idOf(a)}`),
    },

    // ── 標籤 ──────────────────────────────────────────────────
    {
      name: 'koimsurai_list_tags',
      description: '列出所有標籤（含使用篇數 post_count）。',
      inputSchema: EMPTY,
      handler: () => api.request('GET', '/api/admin/tags'),
    },
    {
      name: 'koimsurai_create_tag',
      description: '建立標籤。name 必填。',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '標籤名（同時是資料鍵：文章的標籤關聯與前台篩選都比對它）' },
          name_en: { type: 'string', description: '英文顯示名（可選；不影響資料鍵）' },
          name_ja: { type: 'string', description: '日文顯示名（可選）' },
          name_ko: { type: 'string', description: '韓文顯示名（可選）' },
          name_zh_cn: { type: 'string', description: '簡中顯示名（可選）' },
          short_description_en: { type: 'string', description: '英文簡述（可選；分類 tooltip 用）' },
          short_description_ja: { type: 'string', description: '日文簡述（可選；分類 tooltip 用）' },
          short_description_ko: { type: 'string', description: '韓文簡述（可選；分類 tooltip 用）' },
          short_description_zh_cn: { type: 'string', description: '簡中簡述（可選；分類 tooltip 用）' },
          description_en: { type: 'string', description: '英文描述（可選）' },
          description_ja: { type: 'string', description: '日文描述（可選）' },
          description_ko: { type: 'string', description: '韓文描述（可選）' },
          description_zh_cn: { type: 'string', description: '簡中描述（可選）' },
          name_zh_tw: { type: 'string', description: '繁中顯示名（可選；原名不是繁中的站才用）' },
          short_description_zh_tw: { type: 'string', description: '繁中簡述（可選）' },
          description_zh_tw: { type: 'string', description: '繁中描述（可選）' },
        },
        required: ['name'],
        additionalProperties: false,
      },
      handler: (a) =>
        api.request('POST', '/api/admin/tags', {
          body: pick(a, ['name', 'name_en', 'name_ja', 'name_ko', 'name_zh_cn', 'name_zh_tw']),
        }),
    },
    {
      name: 'koimsurai_update_tag',
      description: '重新命名標籤 / 補多語系顯示名。id + name 必填。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          name: { type: 'string', description: '標籤名（同時是資料鍵）' },
          name_en: { type: 'string', description: '英文顯示名（可選；不影響資料鍵）' },
          name_ja: { type: 'string', description: '日文顯示名（可選）' },
          name_ko: { type: 'string', description: '韓文顯示名（可選）' },
          name_zh_cn: { type: 'string', description: '簡中顯示名（可選）' },
          name_zh_tw: { type: 'string', description: '繁中顯示名（可選；原名不是繁中的站才用）' },
        },
        required: ['id', 'name'],
        additionalProperties: false,
      },
      handler: (a) =>
        api.request('PUT', `/api/admin/tags/${idOf(a)}`, {
          body: pick(a, ['name', 'name_en', 'name_ja', 'name_ko', 'name_zh_cn', 'name_zh_tw']),
        }),
    },
    {
      name: 'koimsurai_delete_tag',
      description: '⚠️ 刪除標籤（連同 post_tags 關聯）。',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'number' } },
        required: ['id'],
        additionalProperties: false,
      },
      handler: (a) => api.request('DELETE', `/api/admin/tags/${idOf(a)}`),
    },

    // ── 碎念 thoughts ─────────────────────────────────────────
    {
      name: 'koimsurai_create_thought',
      description:
        '發一則動態紀錄（短想法 feed）。content 必填；refUrl 給連結會自動抓 OG 卡片。verb 是前台「Koimsurai 看了／讀了…」的動詞（存 key，五個語系各自翻）。',
      inputSchema: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['draft','published'], description: '新內容預設為私人草稿；只有站長指定公開才傳 published。' },
          content: { type: 'string' },
          category: { type: ['string', 'null'], description: '已維護的主分類；null 清除' },
          tags: { type: 'array', items: { type: 'string' }, description: '共用標籤庫的名稱，優先重用' },
          content_origin: contentOriginProp,
          media: mediaField,
          images: thoughtImageField,
          refUrl: { type: 'string', description: '附帶連結（可選，會 unfurl）' },
          verb: {
            type: 'string',
            enum: ['watched', 'read', 'listened', 'played', 'shared'],
            description: '動詞（可選）；分享連結用 shared',
          },
        },
        required: ['content'],
        additionalProperties: false,
      },
      handler: (a) => api.request('POST', '/api/admin/thoughts', { body: {
        ...pick(a, ['content', 'status', 'content_origin', 'refUrl', 'verb', 'category', 'tags'], ['category', 'content_origin']),
        ...attachedMedia(a,false),
        ...thoughtImages(a, false),
      } }),
    },
    {
      name: 'koimsurai_update_thought',
      description: '更新動態紀錄。id 必填；clearRef=true 可清掉原本的連結卡片；verb 給空字串是拿掉動詞。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          expected_revision:{type:'integer',minimum:1},
          confirmed_resources:confirmedResources,
          status: { type: 'string', enum: ['draft','published'], description: '新內容預設為私人草稿；只有站長指定公開才傳 published。' },
          content: { type: 'string' },
          category: { type: ['string', 'null'], description: '已維護的主分類；null 清除' },
          tags: { type: 'array', items: { type: 'string' }, description: '共用標籤庫的名稱，優先重用' },
          content_origin: contentOriginProp,
          media: mediaField,
          images: thoughtImageField,
          refUrl: { type: 'string' },
          clearRef: { type: 'boolean' },
          verb: { type: 'string', enum: ['', 'watched', 'read', 'listened', 'played', 'shared'] },
        },
        required: ['id'],
        additionalProperties: false,
      },
      handler: (a) =>
        api.request('PUT', `/api/admin/thoughts/${idOf(a)}`, {
          body: {
            ...pick(a, ['content', 'status','expected_revision','confirmed_resources','content_origin', 'refUrl', 'clearRef', 'verb', 'category', 'tags'], ['category', 'content_origin']),
            ...attachedMedia(a,true),
            ...thoughtImages(a, true),
            ...(a.status===undefined?{save_working_copy:true}:{}),
          },
        }),
    },
    {
      name: 'koimsurai_delete_thought',
      description: '⚠️ 刪除動態紀錄。',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'number' } },
        required: ['id'],
        additionalProperties: false,
      },
      handler: (a) => api.request('DELETE', `/api/admin/thoughts/${idOf(a)}`),
    },

    // ── gallery ───────────────────────────────────────────────
    {
      name: 'koimsurai_gallery_sync',
      description:
        '觸發 NAS 相簿同步：掃來源 → 產 webp（1920/400）+ EXIF + thumbhash → 寫 manifest。' +
        '耗時（視新增照片數），同時只跑一個。',
      inputSchema: EMPTY,
      handler: () => api.request('POST', '/api/admin/gallery/sync'),
    },
  ];
}
