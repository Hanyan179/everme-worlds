'use client';

import { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  invalidateTaxonomyCounts,
  adminCategoriesQueryOptions,
  adminTagsQueryOptions,
  adminPostDetailQueryOptions,
} from '@/data/adminData';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import ContentOriginFields from './ContentOriginFields';
import MetadataReview from './MetadataReview';
import { metadataSuggestion, type MetadataSuggestion } from './metadataSuggestion';
import { WritingMenu } from './WritingMenu';
import { useWritingPanes } from './useWritingPanes';
import { ResizeHandle } from '@astryxdesign/core/Resizable';
import { AdminInput, AdminButton, AdminSwitch, AdminTextarea } from './AdminGlass';
import { useAutoSave } from './useAutoSave';
import { draftKey } from '@/lib/adminDraftStorage';
import { manuscriptSnapshot } from './manuscriptSnapshot';
import { conversationKey, forgetConversation } from '@/data/writingConversation';
import { uploadManuscriptImage } from '@/data/manuscriptImages';
const VisualManuscript = lazy(() => import('./VisualManuscript'));
import { siteOrigin } from '@/components/common/contentOrigins';
import { postSchema, type PostFormInput } from '@/schemas/post';
import { MonacoEditor } from '@/components/monaco-editor';
import { PostPreview } from './PostPreview';
import ExcerptLinksEditor from './ExcerptLinksEditor';
import type { ExcerptLink } from '@everme/api-types';
import { publishPostPreview, type PostPreviewSnapshot, type PreviewText } from '@/store/postPreview';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import {
  FileText,
  SlidersHorizontal,
  PanelRight,
  Ellipsis,
  Code2,
  PenLine,
  Eye,
  ExternalLink,
  Clock,
  Folder,
  ImageIcon,
  Sparkles,
  LayoutTemplate,
  Languages,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { toast } from './adminToast';
import { useNavigate, useParams } from '@tanstack/react-router';
import { apiErrorText } from '@/lib/apiError';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { defaultLocale, SUPPORTED_LOCALES } from '@/lib/locales';
// 改名：這個檔已經有一個叫 format 的狀態（文章是 md 還是 mdx）
import { format as formatDate } from 'date-fns';
import ArticleChat, { type ArticleConversation } from './ArticleChat';
import { fieldNameFor, LOCALE_TABS } from '@/data/manuscriptLocales';
import { useManuscriptTranslations } from './useManuscriptTranslations';
import { publicationRequest, resourceError } from '@/data/resources';
import { useAuth } from '@/contexts/auth';
import { sendArticleChat } from '@/data/articleChat';
import AdminLoading from './AdminLoading';
import { AdminDateField, AdminTimeField, AdminSelect } from './AdminFields';
import { formatWhen, localInputToIso, statusLabel, toLocalInput } from './adminFormat';
import { articleCalendarDay } from '@/lib/serverDate';
import { useConfirm } from '@/hooks/useConfirm';
import { at, useAdminT } from '@/i18n/admin-i18n';
import './AdminPage.css';
import './PostEditor.css';

import { categoryOptions } from '@/lib/categoryTree';
import { ContentTagPicker, type TagOption } from './ContentTagPicker';

// ─── i18n 編輯常數 ──────────────────────────────
// label 是各語言自己的寫法，不跟著後台語言翻（語言切換慣例：認得自己的語言最直覺）

/**
 * API 回來的值 → 表單要的字串。
 *
 * `postSchema` 把這些欄位宣告成 `z.string().optional()`，而 zod 的 optional
 * **只接受 undefined**：DB 的 NULL（category、series_name…）與數字（series_order）
 * 都會讓整份表單驗不過。用 `?? ''` 只擋得掉 null／undefined，擋不掉數字。
 */
function asText(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  return typeof v === 'string' ? v : String(v);
}

/**
 * 驗證沒過時要說**哪一欄**沒過。
 *
 * 原本四個送出點都寫死「請先填寫標題與內容」，於是任何一個欄位驗不過都顯示同一句話。
 * 那不只是不精確——它會主動把人帶往錯的方向：實際發生過的是 `category` 為 null
 * 讓整篇存不起來，而畫面告訴站長去檢查標題與內容（那兩欄好好的）。
 * 帶上欄位名之後，同樣的情況會顯示「category：Invalid input」，至少查得下去。
 */
function firstErrorText(errors: Record<string, unknown>): string {
  for (const [field, err] of Object.entries(errors)) {
    const message = (err as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string' && message) return at('editor.fieldError', { field, message });
  }
  return at('editor.invalidForm');
}

// 依 activeLocale + sourceLanguage 取得表單 field 名稱

export default function PostEditor({ initialStyle }: { initialStyle?: string } = {}) {
  const queryClient = useQueryClient();
  const { isOwner, user } = useAuth();
  const [aiBusy, setAiBusy] = useState(false);
  const aiRunningRef = useRef(false);
  const trackWriting = useCallback((value: boolean) => {
    aiRunningRef.current = value;
    setAiBusy(value);
  }, []);
  const newConversationRef = useRef<ArticleConversation | null>(null);
  const captureConversation = useCallback((value: ArticleConversation) => {
    newConversationRef.current = value;
  }, []);
  const [documentTab, setDocumentTab] = useState<'document' | 'properties'>('document');
  const useStyle = isOwner && !!initialStyle;
  const [mobilePane, setMobilePane] = useState<'chat' | 'document'>(useStyle ? 'chat' : 'document');
  const panes = useWritingPanes(useStyle);
  // strict: false —— 這個元件同時服務 /admin/posts/create（沒有 id）與
  // /admin/posts/edit/$id（有 id）。綁死單一路由的 Route.useParams() 在 create 那條會炸。
  const { id } = useParams({ strict: false });
  // 叫 tr 不叫 t：這個元件裡 t 已經是很多 callback 的參數名（語系分頁、計時器、標籤）
  const { t: tr } = useAdminT();
  const navigate = useNavigate();
  const [isPublishing, setIsPublishing] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [imagePending, setImagePending] = useState(false);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [suggestion, setSuggestion] = useState<{
    title: string; content: string; summary: string; locale: string; source: string; post?: string;
    fields: MetadataSuggestion;
  } | null>(null);
  const [isGeneratingZhCN, setIsGeneratingZhCN] = useState(false);
  const [editorView, setEditorView] = useState<'visual' | 'source' | 'preview'>('visual');
  // 分類/標籤/文章明細改由 TanStack Query 讀（生成型別）；儲存等 mutation 各自處理。
  const { data: categories = [] } = useQuery(adminCategoriesQueryOptions);
  const { data: tagsData = [] } = useQuery(adminTagsQueryOptions);
  const tags = useMemo<TagOption[]>(
    () => tagsData.map((tag) => ({ label: tag.name, value: tag.id.toString() })),
    [tagsData],
  );
  const { data: postData, isPending: postPending } = useQuery({
    ...adminPostDetailQueryOptions(id ?? ''),
    enabled: !!id,
  });
  const isLoading = !!id && postPending; // 編輯模式載入文章時的骨架 gate
  const [activeLocale, setActiveLocale] = useState<string>(defaultLocale);
  const [zenMode, setZenMode] = useState(false);
  // 推送電子報、覆蓋簡中之前問一句（後台樣式的對話框，不是瀏覽器的 confirm）
  const { confirm, confirmDialog } = useConfirm();
  // 載入既有文章時，form.reset 在 Select mount 之後才跑 → Radix Select 的觸發器不會反映
  // 「事後才填進來的受控值」，看起來像被 reset（值其實有）。用這個旗標當 key 讓 Select 在
  // reset 完成後重新 mount 一次，用正確的值初始化 → 顯示正常。新文章保持 false（預設值本就正確）。
  const [hydrated, setHydrated] = useState(false);
  /** 摘要裡連到章節的句子（語系 → 句子）。不在表單裡：zod schema 管的是字串欄位，這個是結構 */
  const [excerptLinks, setExcerptLinks] = useState<Record<string, ExcerptLink[]>>({});
  const [autosaveStatus, setAutosaveStatus] = useState(''); // '', 'saved', 'restoring'
  const submitLockRef = useRef(false);
  const articleVersionRef = useRef<{ id: string; revision: number } | null>(null);
  const [createKey] = useState(() => crypto.randomUUID());
  const createdIdRef = useRef<string | null>(null);
  // 狀態字（'saved'/'restoring'）1.8s 後自己消失。用 ref 追蹤才能在 unmount 時清掉，
  // 也避免連續存檔時多個計時器互相搶著把狀態清空。
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // useCallback：只碰 ref 與 setState（兩者本身穩定），空依賴即恆等，
  // 才能誠實地列進下面 effect 的依賴陣列而不會每次 render 重跑 effect。
  const flashStatus = useCallback((s: string) => {
    setAutosaveStatus(s);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      setAutosaveStatus('');
    }, 1800);
  }, []);
  const autosaveKey = draftKey(String(user?.id), 'post-' + (id ?? 'new'));

  const form = useForm({
    resolver: zodResolver(postSchema),
    defaultValues: {
      component_versions: {},
      title: '',
      content: '',
      slug: '',
      summary: '',
      content_origin: siteOrigin,
      category: '',
      tags: [],
      cover: '',
      status: 'draft',
      publish_at: '',
      article_date: '',
      format: 'markdown' as const,
      layout_type: 'record',
      allow_comments: true,
      send_newsletter: false,
      // i18n
      source_language: defaultLocale() as PostFormInput['source_language'],
      title_en: '',
      content_en: '',
      summary_en: '',
      title_zh_cn: '',
      content_zh_cn: '',
      summary_zh_cn: '',
      title_zh_tw: '',
      content_zh_tw: '',
      summary_zh_tw: '',
      title_ja: '',
      content_ja: '',
      summary_ja: '',
      title_ko: '',
      content_ko: '',
      summary_ko: '',
      // 系列文
      series_name: '',
      series_order: '',
    },
  });

  const [initialSnapshot] = useState(() => manuscriptSnapshot(form.getValues(), {}));
  const savedSnapshotRef = useRef(initialSnapshot);
  const currentSnapshot = () => manuscriptSnapshot(form.getValues(), excerptLinks);
  const sourceLanguage = form.watch('source_language') ?? defaultLocale();
  const componentVersions = form.watch('component_versions');
  const sessionKey = user ? conversationKey(user.id, String(id ?? 'new'), sourceLanguage) : undefined;
  // The first save changes the route and mounts another editor. Hand this conversation to that editor once.
  const initialConversation = id
    ? queryClient.getQueryData<ArticleConversation>(['first-save-chat', user?.id, id, sourceLanguage])
    : undefined;
  useEffect(() => {
    if (initialConversation && isOwner && !isLoading) {
      queryClient.removeQueries({ queryKey: ['first-save-chat', user?.id, id, sourceLanguage], exact: true });
    }
  }, [initialConversation, isOwner, isLoading, queryClient, user?.id, id, sourceLanguage]);
  const publishAt = form.watch('publish_at') ?? '';
  const currentStatus = form.watch('status') ?? 'draft';

  const titleName = fieldNameFor('title', activeLocale, sourceLanguage);
  const contentName = fieldNameFor('content', activeLocale, sourceLanguage);
  const summaryName = fieldNameFor('summary', activeLocale, sourceLanguage);

  // 直接訂閱當前 locale 對應的欄位值，避免 <FormField name={dynamic}> 在切換時
  // 共用 controller/Monaco model 造成「第二次切回顯示舊內容」的 bug。
  const titleValue = form.watch(titleName) ?? '';
  const contentValueRaw = form.watch(contentName);
  const contentValue = typeof contentValueRaw === 'string' ? contentValueRaw : '';
  const summaryValue = form.watch(summaryName) ?? '';
  const format = form.watch('format') ?? 'markdown';
  const translation = useManuscriptTranslations(id ?? 'new', activeLocale, form.getValues, (key, value) =>
    form.setValue(key, value, { shouldDirty: true }),
  );
  const sourceTitle = form.watch('title');
  const sourceBody = form.watch('content');

  // 若 sourceLanguage 切到目前 activeLocale 不合法時（例如原本 source=zh-TW, activeLocale=en，之後改 source=en
  // 則 en 的編輯欄位切到 base 欄位），這裡確保 activeLocale 仍然指向有效 tab
  useEffect(() => {
    // 修正失效的 tab 選擇：LOCALE_TABS 由 sourceLanguage 推導，改動時舊的 activeLocale
    // 可能已不在清單裡。這是「校正外部變動造成的無效選擇」，不是可推導的衍生值。
    // eslint-disable-next-line @eslint-react/set-state-in-effect
    if (!LOCALE_TABS.some((t) => t.code === activeLocale)) setActiveLocale(sourceLanguage);
  }, [activeLocale, sourceLanguage]);

  // Incomplete documents cannot be sent to the post API. Keep a per-tab
  // recovery copy, including excerpt links and the exact base revision.
  useEffect(() => () => clearTimeout(statusTimerRef.current ?? undefined), []);

  // ── 在前台預覽（admin/DraftPreview，/preview/post）──
  // 按下去才開始同步：開一個分頁，用讀者看到的文章頁畫正在編的內容（還沒存的也算），之後這裡一改那邊跟著更新
  const previewOpenRef = useRef(false);
  /** 編輯框（分頁列＋Monaco／預覽）：進 Zen 時捲到視窗頂端 */
  const frameRef = useRef<HTMLDivElement>(null);
  const buildPreviewSnapshot = useCallback((): PostPreviewSnapshot => {
    const v = form.getValues();
    const source = v.source_language ?? defaultLocale();
    const texts: Record<string, PreviewText> = {};
    for (const t of LOCALE_TABS) {
      const pick = (base: 'title' | 'content' | 'summary') => {
        const value = v[fieldNameFor(base, t.code, source)];
        return typeof value === 'string' ? value : '';
      };
      texts[t.code] = { title: pick('title'), content: pick('content'), excerpt: pick('summary') };
    }
    // 表單裡沒填是空字串，文章頁那邊的「沒有」是 null
    const orNull = (s: string | undefined) => (s?.trim() ? s : null);
    return {
      id: postData?.id ?? null,
      slug: orNull(v.slug),
      format,
      content_origin: v.content_origin,
      category: orNull(v.category),
      tags: (v.tags ?? []).map((tag) => (typeof tag === 'string' ? tag : tag.label)),
      series_name: orNull(v.series_name),
      series_order: v.series_order ? Number(v.series_order) : null,
      layout_type: v.layout_type ?? 'record',
      allow_comments: v.allow_comments ?? true,
      status: v.status ?? 'draft',
      source_language: source,
      created_at:
        v.article_date && v.article_date !== articleCalendarDay(postData?.created_at)
          ? v.article_date + ' 00:00:00'
          : (postData?.created_at ?? null),
      updated_at: postData?.updated_at ?? null,
      view_count: postData?.view_count ?? 0,
      author: postData?.author ?? null,
      texts,
      excerpt_links: excerptLinks,
    };
  }, [form, postData, format, excerptLinks]);
  const openPreview = () => {
    previewOpenRef.current = true;
    publishPostPreview(buildPreviewSnapshot());
    // 同一個名字：再按一次是切回那個分頁，不會一直開新的
    window.open('/preview/post', 'koimsurai-draft-preview');
  };
  useEffect(() => {
    let timer = 0;
    const push = () => {
      if (!previewOpenRef.current) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => publishPostPreview(buildPreviewSnapshot()), 300);
    };
    const sub = form.watch(push);
    // 表單以外的變動（摘要連結、文章載入完）也要送一次
    push();
    return () => {
      sub.unsubscribe();
      window.clearTimeout(timer);
    };
  }, [form, buildPreviewSnapshot]);

  // ── Zen 模式：F11 / Esc 切換 ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        document.getElementById('save-draft-btn')?.click();
        return;
      }
      if (e.key === 'F11') {
        e.preventDefault();
        setZenMode((z) => !z);
      } else if (e.key === 'Escape' && zenMode) setZenMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zenMode]);

  const fullHeight = zenMode ? 'calc(100dvh - 10rem)' : 'max(300px, calc(100dvh - 18rem))';
  // Monaco observes its own container. A synthetic window resize also closes open language menus.
  useEffect(() => {
    document.body.classList.toggle('zen-mode-active', zenMode);
    const frame = zenMode ? requestAnimationFrame(() => frameRef.current?.scrollIntoView({ block: 'start' })) : 0;
    return () => {
      cancelAnimationFrame(frame);
      document.body.classList.remove('zen-mode-active');
    };
  }, [zenMode]);

  // 編輯模式：query 取回文章後填入 RHF 表單（excerpt* → summary*、tags 格式化、各 locale 同步）。
  useEffect(() => {
    if (!postData || articleVersionRef.current?.id === String(postData.id)) return;
    articleVersionRef.current = { id: String(postData.id), revision: postData.content_revision };
    const formattedData = {
      ...postData,
      component_versions: postData.component_versions ?? {},
      format: postData.format === 'mdx' ? ('mdx' as const) : ('markdown' as const),
      tags: formatTags(postData.tags),
      summary: asText(postData.excerpt),
      // ⚠️ 每一個「schema 宣告成 optional string」的欄位都要過 asText，一個都不能漏。
      //
      // 漏掉的後果不是「少了預設值」而是**整篇文章存不起來**，而且症狀完全指不到這裡：
      // zod 的 `.optional()` 只接受 undefined，不接受 null 也不接受 number。
      // DB 裡 category 是 NULL（沒選分類就是這樣）、series_order 是數字，
      // 兩者都會讓 reset 進來的表單永遠驗不過——站長按儲存只會看到一句錯誤訊息，
      // 而標題與內容明明都填了。是寫 e2e 時撞到的，兩個欄位是分兩次才找齊的
      // （第一次修完 category 又冒出 series_order），所以這裡改成統一走同一個函式。
      content_origin: postData.content_origin ?? null,
      category: asText(postData.category),
      slug: asText(postData.slug),
      source_language: postData.source_language ?? defaultLocale(),
      title_en: asText(postData.title_en),
      content_en: asText(postData.content_en),
      summary_en: asText(postData.excerpt_en),
      title_zh_cn: asText(postData.title_zh_cn),
      content_zh_cn: asText(postData.content_zh_cn),
      summary_zh_cn: asText(postData.excerpt_zh_cn),
      title_zh_tw: asText(postData.title_zh_tw),
      content_zh_tw: asText(postData.content_zh_tw),
      summary_zh_tw: asText(postData.excerpt_zh_tw),
      title_ja: asText(postData.title_ja),
      content_ja: asText(postData.content_ja),
      summary_ja: asText(postData.excerpt_ja),
      title_ko: asText(postData.title_ko),
      content_ko: asText(postData.content_ko),
      summary_ko: asText(postData.excerpt_ko),
      allow_comments: postData.allow_comments,
      series_name: asText(postData.series_name),
      series_order: asText(postData.series_order),
      // 排程中的文章：時間換回本地時間給 datetime-local；排程時勾的電子報也要照實顯示
      publish_at: toLocalInput(postData.publish_at),
      article_date: articleCalendarDay(postData.created_at),
      send_newsletter: postData.status === 'scheduled' && postData.newsletter_pending,
    };
    form.reset(formattedData as PostFormInput);
    savedSnapshotRef.current = manuscriptSnapshot(form.getValues(), postData.excerpt_links);
    // 載入既有文章 → 把編輯器狀態同步成該篇的值。資料是非同步來的，render 期沒有。
    // eslint-disable-next-line @eslint-react/set-state-in-effect
    setActiveLocale(postData.source_language ?? defaultLocale());
    // eslint-disable-next-line @eslint-react/set-state-in-effect
    setExcerptLinks(postData.excerpt_links);
    // reset 完成 → 讓下方 Select 依 key 重新 mount、以正確值初始化（此 set-state 是刻意的）
    // eslint-disable-next-line @eslint-react/set-state-in-effect
    setHydrated(true);
    // 只跟著 postData 跑：form 是 react-hook-form 的實例，進依賴會讓每次 render 都重灌表單。
    // （原本的 react-hooks/ 命名空間在換 oxlint 後已失效。）
    // eslint-disable-next-line @eslint-react/exhaustive-deps
  }, [postData]);
  const recoveryActiveRef = useRef(false);
  const restoredRef = useRef('');
  useEffect(() => {
    if (!user || restoredRef.current === autosaveKey || (id && !postData)) return;
    restoredRef.current = autosaveKey;
    try {
      const raw = sessionStorage.getItem(autosaveKey);
      if (!raw) return;
      const recovered = JSON.parse(raw) as {
        id?: string;
        revision: number | null;
        values: PostFormInput;
        links?: Record<string, ExcerptLink[]>;
      } | null;
      // A broken recovery entry must never reset a loaded server draft.
      if (!recovered?.values || typeof recovered.values !== 'object' ||
          typeof recovered.values.title !== 'string' || typeof recovered.values.content !== 'string') return;
      if (
        !id &&
        typeof recovered.id === 'string' &&
        /^[1-9]\d*$/.test(recovered.id) &&
        Number.isInteger(recovered.revision)
      ) {
        const dest = draftKey(String(user.id), 'post-' + recovered.id);
        if (!sessionStorage.getItem(dest)) {
          sessionStorage.setItem(dest, raw);
          sessionStorage.removeItem(autosaveKey);
        }
        void navigate({ to: '/admin/posts/edit/$id', params: { id: recovered.id }, replace: true });
        return;
      }
      if (recovered.revision !== (articleVersionRef.current?.revision ?? null)) {
        toast.error(tr('chat.conflict'));
        return;
      }
      recoveryActiveRef.current = true;
      form.reset(recovered.values);
      setExcerptLinks(recovered.links ?? {});
      flashStatus('restoring');
    } catch {
      /* Unavailable browser storage must not block a server draft. */
    }
  }, [user, id, postData, form, autosaveKey, flashStatus, tr, navigate]);

  /**
   * 格式化標籤數據
   * 支援多種輸入格式：
   * 1. 字串陣列: ["React", "TypeScript"]
   * 2. 物件陣列: [{label: "React", value: "1"}]
   * 3. 混合格式
   */
  const formatTags = (tags: unknown): TagOption[] => {
    if (!Array.isArray(tags)) {
      return [];
    }

    return (tags as unknown[]).map((tag, index) => {
      // 如果是字串，轉換為物件格式
      if (typeof tag === 'string') {
        return {
          label: tag,
          value: tag.toLowerCase().replace(/\s+/g, '-'),
        };
      }
      // 如果已經是物件，確保有 label 和 value
      if (tag && typeof tag === 'object') {
        const t = tag as { label?: string; name?: string; value?: string; id?: number | string };
        return {
          label: t.label ?? t.name ?? `Tag ${index + 1}`,
          value: t.value ?? t.id?.toString() ?? `tag-${index}`,
        };
      }
      // 預設值
      return {
        label: `Tag ${index + 1}`,
        value: `tag-${index}`,
      };
    });
  };

  /**
   * 從標題生成 slug
   */
  const handleSendNewsletter = async () => {
    const ok = await confirm({
      title: tr('editor.newsletter.confirmTitle'),
      description: tr('editor.newsletter.confirmBody'),
      confirmLabel: tr('editor.newsletter.confirmLabel'),
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/admin/posts/${id}/send-newsletter`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = (await res.json()) as { error?: string; sent?: number; failed?: number };
      if (!res.ok) {
        toast.error(data.error ?? tr('editor.newsletter.failed'));
        return;
      }
      toast.success(tr('editor.newsletter.sent', { sent: data.sent, failed: data.failed }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('editor.newsletter.failed'));
    }
  };

  // 將表單 data 轉成送往 API 的 payload（包含 i18n 欄位，並把 summary* 對應到 excerpt*）
  const buildPayload = (data: PostFormInput, overrides: Record<string, unknown> = {}) => {
    const tagsArray = Array.isArray(data.tags)
      ? data.tags.map((tag) => (typeof tag === 'string' ? tag : tag.label))
      : [];
    const { article_date, summary, summary_en, summary_zh_cn, summary_zh_tw, summary_ja, summary_ko, ...rest } = data;
    return {
      ...rest,
      ...(article_date &&
      (overrides.status ?? data.status) !== 'scheduled' &&
      article_date !== articleCalendarDay(postData?.created_at)
        ? { article_date }
        : {}),
      ...((id ?? createdIdRef.current) && articleVersionRef.current?.id === (id ?? createdIdRef.current)
        ? { expected_revision: articleVersionRef.current.revision }
        : {}),
      excerpt: summary,
      excerpt_en: summary_en,
      excerpt_zh_cn: summary_zh_cn,
      excerpt_zh_tw: summary_zh_tw,
      excerpt_ja: summary_ja,
      excerpt_ko: summary_ko,
      tags: tagsArray,
      // 每個語系都送（沒有的送空陣列）：後端是「有帶到的語系整組換掉、空的刪掉」，
      // 只送有連的語系的話，取消掉最後一句連結的那個語系會留在資料庫裡
      excerpt_links: Object.fromEntries(LOCALE_TABS.map((t) => [t.code, excerptLinks[t.code] ?? []])),
      // 表單裡的是本地時間字串，不能原樣送；排程時由 onPublish 換成帶時區的 ISO 放進 overrides
      publish_at: null,
      ...overrides,
    };
  };

  const onSaveDraft = async (data: PostFormInput, automatic = false) => {
    if (aiRunningRef.current) return;
    if (submitLockRef.current) {
      toast.info(tr('editor.busySaving'));
      return;
    }
    submitLockRef.current = true;
    const submittedSnapshot = currentSnapshot();
    setIsSavingDraft(true);
    try {
      const targetId = id ?? createdIdRef.current;
      if (targetId && !articleVersionRef.current) throw new Error(tr('chat.conflict'));
      const url = targetId ? `/api/admin/posts/${targetId}` : '/api/admin/posts';
      const method = targetId ? 'PUT' : 'POST';
      const payload = { ...buildPayload(data, { status: 'draft' }), save_working_copy: true };

      const response = await fetch(url, {
        method,
        headers: { ...jsonAuthHeaders(), ...(!targetId ? { 'Idempotency-Key': createKey } : {}) },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        void invalidateTaxonomyCounts(queryClient);
        void queryClient.invalidateQueries({ queryKey: ['admin', 'posts'] });
        void queryClient.invalidateQueries({ queryKey: ['posts'] });
        if (!automatic)
          toast.success(postData?.status === 'published' ? tr('resources.pending') : tr('editor.draftSaved'));
        try {
          sessionStorage.removeItem(autosaveKey);
        } catch {
          /* ignore */
        }
        const result = (await response.json()) as {
          data?: { id?: string | number; content_revision?: number };
          id?: string | number;
        };
        // 後端 create 回 { data: { id } }；沒抓到就會每次都 POST → 重複建立草稿
        const newId = targetId ?? result.data?.id ?? result.id;
        if (!newId) throw new Error(tr('editor.saveFailed'));
        if (!id) createdIdRef.current = String(newId);
        if (!automatic && !id && newId && sessionKey) forgetConversation(sessionKey);
        if (!automatic && !id && newId && newConversationRef.current) {
          queryClient.setQueryData(
            ['first-save-chat', user?.id, String(newId), sourceLanguage],
            newConversationRef.current,
          );
        }
        if (typeof result.data?.content_revision === 'number') {
          articleVersionRef.current = { id: String(newId), revision: result.data.content_revision };
        } else {
          const stored = await queryClient.fetchQuery({ ...adminPostDetailQueryOptions(String(newId)), staleTime: 0 });
          if (
            stored.title !== data.title ||
            stored.content !== data.content ||
            typeof stored.content_revision !== 'number'
          ) {
            toast.error(tr('chat.conflict'));
            return false;
          }
          articleVersionRef.current = { id: String(newId), revision: stored.content_revision };
        }
        savedSnapshotRef.current = submittedSnapshot;
        if (!automatic && !id) void navigate({ to: '/admin/posts/edit/$id', params: { id: String(newId) } });
        return true;
      } else {
        toast.error(tr(response.status === 409 ? 'chat.conflict' : 'editor.saveFailed'));
      }
    } catch (error) {
      console.error('儲存失敗:', error); // i18n-ignore：開發者看的 console，不是介面
      toast.error(tr('editor.saveFailed'));
    } finally {
      setIsSavingDraft(false);
      submitLockRef.current = false;
    }
  };

  const onPublish = async (data: PostFormInput) => {
    if (aiRunningRef.current) return;
    if (submitLockRef.current) {
      toast.info(tr('editor.busyProcessing'));
      return;
    }
    // 填了排程時間就是排程發佈；時間已經過了就停下來問人，不擅自當成「立刻發」
    const scheduleAt = localInputToIso(data.publish_at ?? '');
    if (scheduleAt && new Date(scheduleAt).getTime() <= Date.now()) {
      toast.error(tr('editor.schedulePast'));
      return;
    }
    submitLockRef.current = true;
    const submittedSnapshot = currentSnapshot();
    setIsPublishing(true);
    try {
      const targetId = id ?? createdIdRef.current;
      if (targetId && !articleVersionRef.current) throw new Error(tr('chat.conflict'));
      const url = targetId ? `/api/admin/posts/${targetId}` : '/api/admin/posts';
      const method = targetId ? 'PUT' : 'POST';
      const ready = isOwner ? await translation.forPublication(data) : data;
      if (!ready) return;
      const payload = buildPayload(
        ready,
        scheduleAt ? { status: 'scheduled', publish_at: scheduleAt } : { status: 'published' },
      );

      const response = await publicationRequest(url, method, payload, confirm);
      if (!response) return;
      if (response.ok) {
        void invalidateTaxonomyCounts(queryClient);
        void queryClient.invalidateQueries({ queryKey: ['admin', 'posts'] });
        void queryClient.invalidateQueries({ queryKey: ['posts'] });
        toast.success(
          scheduleAt
            ? tr('editor.scheduledToast', { when: formatWhen(new Date(scheduleAt), 'MM.dd HH:mm') })
            : tr('editor.publishedToast'),
        );
        // 若有勾「發佈時推送 Newsletter」，後端會在 data.newsletter 回寄送結果
        try {
          const body = (await response.json()) as {
            data?: { id?: string | number; newsletter?: { sent?: number; failed?: number; error?: string } };
          };
          const publishedId = targetId ?? body.data?.id;
          if (!id && publishedId && sessionKey) forgetConversation(sessionKey);
          if (publishedId) translation.published(String(publishedId));
          const nl = body.data?.newsletter;
          if (nl?.error) toast.error(tr('editor.newsletter.publishFailed', { error: nl.error }));
          else if (nl)
            toast.success(tr('editor.newsletter.publishSent', { sent: nl.sent ?? 0, failed: nl.failed ?? 0 }));
        } catch {
          /* 回應非 JSON 不影響發佈成功 */
        }
        try {
          sessionStorage.removeItem(autosaveKey);
        } catch {
          /* ignore */
        }
        savedSnapshotRef.current = submittedSnapshot;
        void navigate(isOwner ? { to: '/admin/resources', search: {} } : { to: '/admin/posts' });
      } else {
        // 排程時間不對之類的 400 會帶理由，照實顯示
        toast.error(
          response.status === 409
            ? await resourceError(response)
            : apiErrorText(await response.json().catch(() => ({})), at, 'errors', tr('editor.publishFailed')),
        );
      }
    } catch (error) {
      console.error('發佈失敗:', error); // i18n-ignore：開發者看的 console，不是介面
      toast.error(tr('editor.publishFailed'));
    } finally {
      setIsPublishing(false);
      submitLockRef.current = false;
    }
  };

  // ── OpenCC：由繁中（原稿或繁中譯文）自動產生简体中文（純字詞轉換，不丟 LLM） ──
  const handleGenerateZhCN = async () => {
    if (!id) {
      toast.error(tr('editor.zhCn.needId'));
      return;
    }
    if (sourceLanguage !== 'zh-TW' && !postData?.title_zh_tw) {
      toast.error(tr('editor.zhCn.needSource'));
      return;
    }
    const existing = form.getValues('title_zh_cn') ?? form.getValues('content_zh_cn');
    if (
      existing &&
      !(await confirm({
        title: tr('editor.zhCn.overwriteTitle'),
        description: tr('editor.zhCn.overwriteBody'),
        confirmLabel: tr('editor.zhCn.overwriteLabel'),
        danger: true,
      }))
    )
      return;

    setIsGeneratingZhCN(true);
    try {
      // 先把最新的 zh-TW 原文存一次，讓 OpenCC 以最新內容轉換
      const saved = await fetch(`/api/admin/posts/${id}`, {
        method: 'PUT',
        headers: jsonAuthHeaders(),
        body: JSON.stringify(buildPayload(form.getValues())),
      });

      if (!saved.ok) throw new Error(tr(saved.status === 409 ? 'chat.conflict' : 'editor.saveFailed'));
      const savedBody = (await saved.json()) as { data: { content_revision: number } };
      articleVersionRef.current = { id, revision: savedBody.data.content_revision };
      const res = await fetch(`/api/admin/posts/${id}/generate-zh-cn`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) {
        const fallback = tr('editor.apiError', { status: res.status });
        throw new Error(apiErrorText(await res.json().catch(() => ({})), at, 'errors', fallback));
      }
      const data = (await res.json()) as {
        content_revision: number;
        title_zh_cn?: string;
        content_zh_cn?: string;
        excerpt_zh_cn?: string;
        excerpt_links_zh_cn?: ExcerptLink[];
      };
      articleVersionRef.current = { id, revision: data.content_revision };
      form.setValue('title_zh_cn', data.title_zh_cn ?? '');
      form.setValue('content_zh_cn', data.content_zh_cn ?? '');
      form.setValue('summary_zh_cn', data.excerpt_zh_cn ?? '');
      // 後端把繁體的摘要連結也轉好存進去了；手上這份是轉之前的，不換掉的話下次存檔會蓋回去
      setExcerptLinks((prev) => ({ ...prev, 'zh-CN': data.excerpt_links_zh_cn ?? [] }));
      toast.success(tr('editor.zhCn.done'));
      setActiveLocale('zh-CN');
    } catch (e) {
      console.error('OpenCC 生成失敗:', e); // i18n-ignore：開發者看的 console，不是介面
      toast.error(tr('editor.zhCn.failed', { message: e instanceof Error ? e.message : String(e) }));
    } finally {
      setIsGeneratingZhCN(false);
    }
  };

  const acceptSuggestion = (fields: Partial<MetadataSuggestion>) => {
    if (!suggestion) return;
    setSuggestion(null);
    if (suggestion.post !== id || suggestion.locale !== activeLocale || suggestion.source !== sourceLanguage ||
      (form.getValues(titleName) ?? '') !== suggestion.title || form.getValues(contentName) !== suggestion.content ||
      (form.getValues(summaryName) ?? '') !== suggestion.summary ||
      (fields.tags && form.getValues('tags')?.length)) {
      toast.error(tr('chat.stale'));
      return;
    }
    if (fields.title) form.setValue(titleName, fields.title, {shouldDirty: true});
    if (fields.summary) form.setValue(summaryName, fields.summary, {shouldDirty: true});
    if (fields.tags?.length) form.setValue('tags', formatTags(fields.tags), {shouldDirty: true});
    toast.success(tr('editor.summary.done', {locale: activeLocale}));
  };

  const handleGenerateSummary = async () => {
    const title = form.getValues(titleName) ?? '';
    const content = form.getValues(contentName);
    const summary = form.getValues(summaryName) ?? '';
    if (!content || content.trim().length < 50) {
      toast.error(tr('editor.summary.tooShort'));
      return;
    }

    setIsGeneratingSummary(true);
    try {
      const reply = await sendArticleChat({
        purpose: 'title_summary',
        article: { title, content, language: activeLocale },
        messages: [
          {
            role: 'user',
            content: `用 ${activeLocale} 建议文档标题、摘要和标签。只返回 JSON，格式 {"title":"…","summary":"…","tags":["…"]}。只使用原文事实，标题不超过 80 字，标签至多 5 个。`, // i18n-ignore: model instruction
          },
        ],
      });
      if ((form.getValues(titleName) ?? '') !== title || form.getValues(contentName) !== content ||
          (form.getValues(summaryName) ?? '') !== summary) {
        toast.error(tr('chat.stale'));
        return;
      }
      const fields = metadataSuggestion(reply.text);
      if (!fields) {
        toast.error(tr('editor.summary.badFormat'));
        return;
      }
      if (form.getValues('tags')?.length) fields.tags = [];
      setSuggestion({title,content,summary,locale:activeLocale,source:sourceLanguage,post:id,fields});
    } catch (err) {
      toast.error(tr('editor.summary.failed', { message: err instanceof Error ? err.message : '' }));
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  const liveSnapshot = manuscriptSnapshot(form.watch(), excerptLinks);
  const pendingPost =
    (isSavingDraft || liveSnapshot !== savedSnapshotRef.current) && (!id || !!articleVersionRef.current);
  useEffect(() => {
    if (
      !pendingPost &&
      recoveryActiveRef.current &&
      manuscriptSnapshot(form.getValues(), excerptLinks) === savedSnapshotRef.current
    ) {
      try {
        sessionStorage.removeItem(autosaveKey);
        recoveryActiveRef.current = false;
      } catch {
        /* A disabled storage area is not writable. */
      }
    }
  }, [pendingPost, autosaveKey, form, excerptLinks]);
  const postAuto = useAutoSave(
    pendingPost && !isPublishing ? liveSnapshot : null,
    async () => {
      if (currentSnapshot() === savedSnapshotRef.current) return true;
      const values = form.getValues();
      if (
        imagePending ||
        aiRunningRef.current ||
        currentStatus === 'scheduled' ||
        publishAt ||
        !postSchema.safeParse(values).success
      ) {
        try {
          sessionStorage.setItem(
            autosaveKey,
            JSON.stringify({
              values,
              id: articleVersionRef.current?.id,
              links: excerptLinks,
              revision: articleVersionRef.current?.revision ?? null,
            }),
          );
          recoveryActiveRef.current = true;
          flashStatus('session');
          return true;
        } catch {
          toast.error(tr('common.autoFailed'));
          return false;
        }
      }
      const saved = await onSaveDraft(values, true);
      if (saved) flashStatus('saved');
      return saved === true;
    },
    { delay: 1400, hold: imagePending || isSavingDraft || isPublishing },
  );

  if (isLoading) return <AdminLoading label={tr('editor.loadingPost')} page />;

  return (
    <>
      <div
        className="pe-workspace"
        data-mobile-pane={isOwner ? mobilePane : 'document'}
        data-owner={isOwner || undefined}
        data-chat-open={isOwner && panes.open ? 'true' : 'false'}
      >
        <Form {...form}>
          <form
            className="pe-workspace-grid"
            ref={panes.formRef}
            style={panes.style}
            onSubmit={(e) => e.preventDefault()}
          >
            {isOwner && (
              <div className="pe-chat-column" id="writing-chat" hidden={!panes.open}>
                <ArticleChat
                  key={String(id ?? 'new') + '-' + sourceLanguage}
                  draft={{ title: sourceTitle, content: sourceBody, format }}
                  language={sourceLanguage}
                  onClose={() => {
                    panes.show(false);
                    setMobilePane('document');
                  }}
                  initial={initialConversation}
                  initialStyle={initialStyle}
                  sessionKey={sessionKey}
                  onRunning={trackWriting}
                  open={panes.open}
                  blocked={
                    imagePending ||
                    isSavingDraft ||
                    isPublishing ||
                    isGeneratingSummary ||
                    isGeneratingZhCN ||
                    !!translation.busy
                  }
                  onSnapshot={id ? undefined : captureConversation}
                  otherBodies={() =>
                    LOCALE_TABS.filter((l) => l.code !== sourceLanguage)
                      .map((l) => form.getValues(fieldNameFor('content', l.code, sourceLanguage)) ?? '')
                      .filter(Boolean)
                  }
                  onShowDocument={() => {
                    setActiveLocale(sourceLanguage);
                    setDocumentTab('document');
                    setEditorView('preview');
                    setMobilePane('document');
                  }}
                  onApply={(next) => {
                    form.setValue('title', next.title, { shouldDirty: true });
                    form.setValue('content', next.content, { shouldDirty: true });
                    form.setValue('format', next.format, { shouldDirty: true });
                    setActiveLocale(sourceLanguage);
                    setEditorView('preview');
                    setDocumentTab('document');
                    setMobilePane('document');
                  }}
                />
              </div>
            )}
            {isOwner && panes.open && (
              <ResizeHandle
                className="writing-divider"
                label={tr('writing.resize')}
                aria-controls="writing-chat"
                resizable={panes.region}
                hasDivider
              />
            )}
            <section className="pe-document" aria-label={tr('chat.manuscript')}>
              <header className="pe-pane-head">
                <div className="pe-heading">
                  <PanelRight size={17} aria-hidden />
                  <h2>{tr('chat.manuscript')}</h2>
                  {aiBusy && <output className="writing-lock-note">{tr('skills.locked')}</output>}
                </div>
                <div className="writing-head-actions">
                  {isOwner && (
                    <AdminButton
                      size="sm"
                      variant={panes.open ? 'primary' : 'secondary'}
                      aria-controls="writing-chat"
                      aria-expanded={panes.open}
                      iconPosition="start"
                      icon={<Sparkles size={14} aria-hidden />}
                      onClick={() => {
                        if ((panes.formRef.current?.clientWidth ?? window.innerWidth) <= 760) {
                          panes.show(true);
                          setMobilePane('chat');
                        } else {
                          panes.show(!panes.open);
                          setMobilePane(panes.open ? 'document' : 'chat');
                        }
                        setZenMode(false);
                      }}
                    >
                      AI
                    </AdminButton>
                  )}
                  <AdminButton
                    size="sm"
                    iconOnly
                    variant={editorView === 'source' ? 'primary' : 'secondary'}
                    disabled={imagePending || aiBusy}
                    aria-pressed={editorView === 'source'}
                    aria-label={tr(editorView === 'source' ? 'writing.visual' : 'writing.source')}
                    title={tr(editorView === 'source' ? 'writing.visual' : 'writing.source')}
                    onClick={() => {
                      setDocumentTab('document');
                      setEditorView(editorView === 'source' ? 'visual' : 'source');
                    }}
                  >
                    {editorView === 'source' ? <PenLine size={16} /> : <Code2 size={16} />}
                  </AdminButton>
                  <AdminButton
                    size="sm"
                    iconOnly
                    variant={editorView === 'preview' ? 'primary' : 'secondary'}
                    aria-label={tr(editorView === 'preview' ? 'writing.backToEdit' : 'writing.preview')}
                    title={tr(editorView === 'preview' ? 'writing.backToEdit' : 'writing.preview')}
                    aria-pressed={editorView === 'preview'}
                    onClick={() => {
                      setDocumentTab('document');
                      setEditorView(editorView === 'preview' ? 'visual' : 'preview');
                    }}
                  >
                    <Eye size={16} />
                  </AdminButton>
                  <WritingMenu
                    disabled={aiBusy}
                    label={tr('writing.more')}
                    icon={Ellipsis}
                    items={[
                      {
                        label: tr(documentTab === 'properties' ? 'chat.manuscript' : 'chat.properties'),
                        icon: SlidersHorizontal,
                        run: () => setDocumentTab(documentTab === 'properties' ? 'document' : 'properties'),
                      },
                      { label: tr('writing.openReader'), icon: ExternalLink, run: openPreview },
                      {
                        label: tr(zenMode ? 'editor.zen.exitLabel' : 'editor.zen.enterLabel'),
                        icon: zenMode ? Minimize2 : Maximize2,
                        run: () => {
                          setMobilePane('document');
                          setZenMode((v) => !v);
                        },
                      },
                    ]}
                  />
                </div>
              </header>
              <div
                className="pe-document-scroll pe-reader-preview"
                hidden={documentTab !== 'document' || editorView !== 'preview'}
              >
                <div className="writing-sheet">
                  <h1 className="pe-preview-title">{titleValue}</h1>
                  <PostPreview content={contentValue} format={format} />
                </div>
              </div>
              <fieldset
                className="writing-locked-fields"
                disabled={aiBusy}
                data-preview={documentTab === 'document' && editorView === 'preview'}
              >
                <div className="pe-document-scroll" hidden={documentTab !== 'document' || editorView === 'preview'}>
                  <div className="writing-sheet">
                    {isOwner && activeLocale !== sourceLanguage && (
                      <div className="pe-translation-box">
                        {translation.proposal ? (
                          <>
                            <strong>{tr('chat.translationPreview')}</strong>
                            <p>{translation.proposal.title}</p>
                            {translation.proposal.excerpt && (
                              <div>
                                <small>{tr('editor.summary.label')}</small>
                                <p>{translation.proposal.excerpt}</p>
                              </div>
                            )}
                            <PostPreview content={translation.proposal.content} format={format} />
                            <div className="article-chat-actions">
                              <AdminButton
                                size="sm"
                                disabled={isPublishing || isSavingDraft}
                                onClick={translation.accept}
                              >
                                {tr('chat.applyTranslation')}
                              </AdminButton>
                              <AdminButton size="sm" onClick={translation.dismiss}>
                                {tr('chat.discardTranslation')}
                              </AdminButton>
                            </div>
                          </>
                        ) : (
                          <AdminButton
                            size="sm"
                            loading={!!translation.busy}
                            icon={<Languages size={15} />}
                            disabled={!sourceBody.trim() || !!translation.busy || isPublishing || isSavingDraft}
                            onClick={() => void translation.manual()}
                          >
                            {translation.busy
                              ? tr('chat.translating', { language: tr('layout.languageName.' + translation.busy) })
                              : tr('chat.translateTo', { language: tr('layout.languageName.' + activeLocale) })}
                          </AdminButton>
                        )}
                      </div>
                    )}
                    {/* Title (per-locale) — 直接用 form.watch/setValue，避免 FormField 動態 name 的 bug */}
                    <AdminInput
                      key={`title-${activeLocale}`}
                      value={titleValue}
                      onChange={(e) => form.setValue(titleName, e.target.value, { shouldDirty: true })}
                      placeholder={tr('editor.titlePlaceholder')}
                      aria-label={tr('editor.titleLabel')}
                      readOnly={aiBusy}
                      className="pe-title"
                    />

                    {/* Content (per-locale)：原稿與預覽 */}
                    <div className="pe-frame" ref={frameRef}>
                      {editorView === 'source' ? (
                        <MonacoEditor
                          key={`monaco-${activeLocale}`}
                          path={`post.${activeLocale}.md`}
                          value={contentValue}
                          onChange={(v) => {
                            if (!aiRunningRef.current) form.setValue(contentName, v ?? '', { shouldDirty: true });
                          }}
                          language="markdown"
                          height={fullHeight}
                          showToolbar={false}
                          uploadImage={uploadManuscriptImage}
                          options={{ readOnly: aiBusy, domReadOnly: aiBusy }}
                          onSave={() => {
                            void form.handleSubmit(
                              (d) => onSaveDraft(d),
                              (errs) => toast.error(firstErrorText(errs)),
                            )();
                          }}
                        />
                      ) : (
                        <Suspense fallback={<AdminLoading label={tr('editor.loadingPost')} />}>
                          <VisualManuscript
                            readOnly={aiBusy}
                            language={activeLocale}
                            onUploading={setImagePending}
                            key={String(id ?? 'new') + '-' + activeLocale}
                            format={format}
                            value={contentValue}
                            componentVersions={componentVersions?.[activeLocale]}
                            onChange={(v, versions) => {
                              if (!aiRunningRef.current) {
                                form.setValue(contentName, v, { shouldDirty: true });
                                form.setValue(
                                  'component_versions',
                                  { ...form.getValues('component_versions'), [activeLocale]: versions },
                                  { shouldDirty: true },
                                );
                              }
                            }}
                          />
                        </Suspense>
                      )}
                    </div>
                  </div>
                </div>
                <div className="pe-side pe-properties-scroll p-4 space-y-5" hidden={documentTab !== 'properties'}>
                  <FormField
                    control={form.control}
                    name="content_origin"
                    render={({ field }) => (
                      <FormItem>
                        <ContentOriginFields value={field.value} onChange={field.onChange} />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {/* Category & Tags */}
                  <div>
                    <h3 className="pe-side-head">
                      <Folder className="h-3.5 w-3.5" />
                      {tr('editor.side.categoryTags')}
                    </h3>
                    <div className="space-y-4">
                      <FormField
                        control={form.control}
                        name="category"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{tr('editor.side.category')}</FormLabel>
                            <FormControl>
                              <AdminSelect
                                key={`category-${hydrated ? 'r' : 'i'}-${categories.length}`}
                                ref={field.ref}
                                label={tr('editor.side.category')}
                                placeholder={tr('editor.side.categoryPlaceholder')}
                                onChange={field.onChange}
                                value={field.value ?? ''}
                                options={categoryOptions(categories, tr('taxonomy.unassigned'))}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="tags"
                        render={({ field }) => {
                          const selectedTags = field.value ?? [];
                          return (
                            <FormItem>
                              <FormLabel>
                                {tr('editor.side.tags')}
                                <span className="text-muted-foreground/50 ml-1">
                                  {tr('editor.side.tagsAvailable', { n: tags.length })}
                                </span>
                              </FormLabel>
                              <ContentTagPicker options={tags} selected={selectedTags} onChange={field.onChange} />
                              <FormMessage />
                            </FormItem>
                          );
                        }}
                      />
                    </div>
                  </div>

                  {/* Series — 系列文 */}
                  <div>
                    <h3 className="pe-side-head">
                      <FileText className="h-3.5 w-3.5" />
                      {tr('editor.series.head')}
                    </h3>
                    <div className="space-y-3">
                      <FormField
                        control={form.control}
                        name="series_name"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{tr('editor.series.name')}</FormLabel>
                            <FormControl>
                              <AdminInput {...field} placeholder={tr('editor.series.namePlaceholder')} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="series_order"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{tr('editor.series.order')}</FormLabel>
                            <FormControl>
                              <AdminInput type="number" {...field} placeholder={tr('editor.series.orderPlaceholder')} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>

                  {/* Publishing Options */}
                  <div>
                    <h3 className="pe-side-head">
                      <Clock className="h-3.5 w-3.5" />
                      {tr('editor.publishing.head')}
                    </h3>
                    <div className="space-y-4">
                      {/* 狀態由頂列按下的那顆按鈕決定，這裡只顯示現在是什麼 */}
                      <p className="pe-state">
                        <span className="adm-caps">{tr('editor.publishing.now')}</span>
                        <span className="adm-status" data-status={currentStatus}>
                          {statusLabel(currentStatus)}
                        </span>
                      </p>

                      {!publishAt && (
                        <FormField
                          control={form.control}
                          name="article_date"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>{tr('editor.publishing.articleDate')}</FormLabel>
                              <AdminDateField
                                value={field.value ?? ''}
                                onChange={field.onChange}
                                label={tr('editor.publishing.articleDate')}
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}
                      <FormField
                        control={form.control}
                        name="publish_at"
                        render={({ field }) => {
                          // 值照舊是 datetime-local 的寫法（yyyy-MM-ddTHH:mm），拆成日期與時間兩格來填。
                          // 只填日期就當早上九點；只填時間就當今天
                          const [day = '', time = ''] = (field.value ?? '').split('T');
                          const setSchedule = (d: string, t: string) => {
                            if (!d && !t) return field.onChange('');
                            field.onChange(`${d || formatDate(new Date(), 'yyyy-MM-dd')}T${t || '09:00'}`);
                          };
                          return (
                            <FormItem>
                              <FormLabel>{tr('editor.publishing.schedule')}</FormLabel>
                              <div className="pe-schedule">
                                <AdminDateField
                                  label={tr('editor.publishing.scheduleDate')}
                                  value={day}
                                  onChange={(d) => setSchedule(d, time)}
                                />
                                <AdminTimeField
                                  label={tr('editor.publishing.scheduleTime')}
                                  value={time}
                                  onChange={(t) => setSchedule(day, t)}
                                />
                                {field.value && (
                                  <AdminButton
                                    size="sm"
                                    onClick={() => form.setValue('publish_at', '', { shouldDirty: true })}
                                  >
                                    {tr('editor.publishing.clear')}
                                  </AdminButton>
                                )}
                              </div>
                              <p className="pe-side-hint">
                                {field.value
                                  ? tr('editor.publishing.hintScheduled')
                                  : tr('editor.publishing.hintEmpty')}
                              </p>
                              <FormMessage />
                            </FormItem>
                          );
                        }}
                      />

                      {sourceLanguage !== 'zh-CN' && (
                        <AdminButton
                          size="sm"
                          loading={isGeneratingZhCN}
                          onClick={() => void handleGenerateZhCN()}
                          disabled={isGeneratingZhCN || isPublishing || isSavingDraft}
                          title={tr('editor.zhCn.buttonTitle')}
                        >
                          {tr('editor.zhCn.button')}
                        </AdminButton>
                      )}
                      <FormField
                        control={form.control}
                        name="source_language"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center gap-1.5">
                              <Languages className="h-3 w-3" />
                              {tr('editor.publishing.sourceLanguage')}
                            </FormLabel>
                            <FormControl>
                              <AdminSelect
                                key={`srclang-${hydrated ? 'r' : 'i'}`}
                                ref={field.ref}
                                label={tr('editor.publishing.sourceLanguage')}
                                onChange={(v) => {
                                  field.onChange(v);
                                  if (activeLocale === sourceLanguage) setActiveLocale(v);
                                }}
                                value={field.value ?? defaultLocale()}
                                options={SUPPORTED_LOCALES.map((locale) => ({
                                  value: locale,
                                  label: tr(`layout.languageName.${locale}`),
                                  lang: locale,
                                }))}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="slug"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{tr('editor.publishing.slug')}</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="blog-post-rendering-strategy"
                                variant="glass"
                                size="compact"
                              />
                            </FormControl>
                            <p className="text-fs-10 text-muted-foreground/60">{tr('editor.publishing.slugHint')}</p>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="layout_type"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center gap-1.5">
                              <LayoutTemplate className="h-3 w-3" />
                              {tr('editor.publishing.layout')}
                            </FormLabel>
                            <FormControl>
                              <AdminSelect
                                key={`layout-${hydrated ? 'r' : 'i'}`}
                                ref={field.ref}
                                label={tr('editor.publishing.layout')}
                                onChange={field.onChange}
                                value={field.value ?? 'record'}
                                options={[
                                  { value: 'record', label: tr('editor.publishing.layoutRecord') },
                                  { value: 'column', label: tr('editor.publishing.layoutColumn') },
                                ]}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="allow_comments"
                        render={({ field }) => (
                          <FormItem className="flex items-center justify-between">
                            <FormLabel>{tr('editor.publishing.allowComments')}</FormLabel>
                            <FormControl>
                              <AdminSwitch checked={field.value} onCheckedChange={field.onChange} />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      {/* Newsletter trigger — auto-broadcast on publish */}
                      <FormField
                        control={form.control}
                        name="send_newsletter"
                        render={({ field }) => (
                          <FormItem className="flex items-center justify-between">
                            <div className="flex flex-col gap-0.5">
                              <FormLabel>{tr('editor.newsletter.onPublish')}</FormLabel>
                              <span className="text-fs-10 text-muted-foreground/60">
                                {tr('editor.newsletter.onPublishHint')}
                              </span>
                            </div>
                            <FormControl>
                              <AdminSwitch checked={field.value} onCheckedChange={field.onChange} />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      {/* Manual broadcast — only for already-published posts */}
                      {id && form.watch('status') === 'published' && (
                        <AdminButton
                          className="pe-wide"
                          disabled={isSavingDraft || isPublishing}
                          onClick={() => {
                            void handleSendNewsletter();
                          }}
                        >
                          {tr('editor.newsletter.sendNow')}
                        </AdminButton>
                      )}
                    </div>
                  </div>

                  {/* Cover Image */}
                  <div>
                    <h3 className="pe-side-head">
                      <ImageIcon className="h-3.5 w-3.5" />
                      {tr('editor.cover.head')}
                    </h3>
                    <div className="space-y-4">
                      <FormField
                        control={form.control}
                        name="cover"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{tr('editor.cover.url')}</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="https://example.com/image.jpg"
                                variant="glass"
                                size="compact"
                              />
                            </FormControl>
                            {field.value && (
                              <div className="mt-2 overflow-hidden border">
                                <img src={field.value} alt={tr('editor.cover.alt')} className="w-full h-auto" />
                              </div>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-xs text-muted-foreground">
                            {tr('editor.summary.label')}{' '}
                            <span className="text-muted-foreground/50">({activeLocale})</span>
                          </label>
                          <AdminButton
                            size="sm"
                            loading={isGeneratingSummary}
                            icon={<Sparkles className="size-3" />}
                            onClick={() => {
                              void handleGenerateSummary();
                            }}
                            disabled={isGeneratingSummary}
                          >
                            {isGeneratingSummary ? tr('editor.summary.generating') : tr('editor.summary.generate')}
                          </AdminButton>
                        </div>
                        <AdminTextarea
                          key={`summary-${activeLocale}`}
                          value={summaryValue}
                          onChange={(e) => form.setValue(summaryName, e.target.value, { shouldDirty: true })}
                          placeholder={tr('editor.summary.placeholder')}
                          rows={4}
                          className="mt-1 resize-none"
                        />
                        <ExcerptLinksEditor
                          excerpt={summaryValue}
                          content={contentValue}
                          links={excerptLinks[activeLocale] ?? []}
                          localeLabel={LOCALE_TABS.find((t) => t.code === activeLocale)?.label}
                          onChange={(next) => setExcerptLinks((prev) => ({ ...prev, [activeLocale]: next }))}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <footer className="pe-document-footer">
                  {translation.notice && (
                    <div role="alert" className="pe-translation-notice">
                      {translation.notice}
                    </div>
                  )}
                  {isPublishing && translation.busy && (
                    <output>
                      {tr('chat.translating', { language: tr('layout.languageName.' + translation.busy) })}
                    </output>
                  )}
                  <div className="pe-footer-controls">
                    <div className="pe-version">
                      <Languages size={15} aria-hidden />
                      <AdminSelect
                        label={tr('chat.version')}
                        disabled={imagePending || isPublishing || isSavingDraft}
                        value={activeLocale}
                        onChange={(v) => {
                          setActiveLocale(v);
                          setDocumentTab('document');
                        }}
                        options={LOCALE_TABS.map((l) => ({
                          value: l.code,
                          label: l.label + (l.code === sourceLanguage ? ' · ' + tr('editor.sourceBadge') : ''),
                          lang: l.code,
                        }))}
                      />
                    </div>
                    <div className="pe-save-actions">
                      {(autosaveStatus || postAuto.state === 'failed' || postAuto.state === 'saving') && (
                        <output className="adm-meta writing-saved">
                          {tr(
                            postAuto.state === 'failed'
                              ? 'common.autoFailed'
                              : postAuto.state === 'saving'
                                ? 'common.saving'
                                : autosaveStatus === 'session'
                                  ? 'common.sessionSaved'
                                  : autosaveStatus === 'saved'
                                    ? 'common.draftSaved'
                                    : 'editor.restored',
                          )}
                        </output>
                      )}
                      <AdminButton
                        id="save-draft-btn"
                        type="button"
                        variant="secondary"
                        size="lg"
                        loading={isSavingDraft}
                        disabled={aiBusy || imagePending || isSavingDraft || isPublishing}
                        onClick={() =>
                          void form.handleSubmit(
                            (d) => onSaveDraft(d),
                            (errs) => toast.error(firstErrorText(errs)),
                          )()
                        }
                      >
                        {tr('writing.save')}
                      </AdminButton>
                      <AdminButton
                        id="publish-btn"
                        type="button"
                        variant="primary"
                        size="lg"
                        loading={isPublishing}
                        disabled={aiBusy || imagePending || isSavingDraft || isPublishing}
                        onClick={() => void form.handleSubmit(onPublish, (errs) => toast.error(firstErrorText(errs)))()}
                      >
                        {tr(publishAt ? 'layout.schedule' : 'writing.publish')}
                      </AdminButton>
                    </div>
                  </div>
                </footer>
              </fieldset>
            </section>
          </form>
        </Form>
      </div>
      {suggestion && <MetadataReview suggestion={suggestion.fields} keepTitle={!!suggestion.title.trim()}
        onApply={acceptSuggestion} onClose={()=>setSuggestion(null)}/>}
      {confirmDialog}
    </>
  );
}
