/* 後台編輯器的「所見即所得」預覽：跟前台文章頁走同一套渲染管線 —— MDX 走 compileMdx、
   Markdown 走 compileMarkdown（都在伺服器編成 hast，RPC），再用 MdxContent 渲染，共用前台的
   code/p/img/a 元件（程式碼高亮、mermaid、行內連結 hover 卡、圖片燈箱）。→ 預覽跟實際發布長得一樣。
   編譯器是 server-only（不進 client bundle），這裡在 client 端 debounce 後 RPC 呼叫。 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { MdxContent } from '@/components/mdx/MdxContent';
import { CodeBlock, CustomParagraph } from '@/components/blog/BlogPost';
import { ManuscriptImage } from './ManuscriptImage';
import { LinkHoverPreview } from '@/components/common/LinkHoverPreview';
import { compileMarkdown, compileMdx } from '@/lib/mdx/mdx-compile';
import { renderMermaidSvgs } from '@/lib/mdx/mermaidRender';
import { extractMermaidFences } from '@/lib/mdx/mermaidFences';
import { DiagramPendingContext, MermaidSvgContext } from '@/contexts/mermaidSvgs';
import { ManuscriptMediaPreviewContext } from '@/contexts/manuscriptMedia';
import { useAdminT } from '@/i18n/admin-i18n';

// 行內連結 → hover 預覽卡（跟前台一致）；錨點（#foo）不預覽。
const Anchor = ({
  href,
  children,
  ...rest
}: { href?: string; children?: React.ReactNode } & React.HTMLAttributes<HTMLAnchorElement>) => {
  const h = typeof href === 'string' ? href : '';
  if (!h || h.startsWith('#'))
    return (
      <a href={h} {...rest}>
        {children}
      </a>
    );
  return (
    <LinkHoverPreview href={h} className={(rest as { className?: string }).className}>
      {children}
    </LinkHoverPreview>
  );
};
const Img = ({ src, alt, ...rest }: { src?: string; alt?: string }) => (
  <ManuscriptImage src={src} alt={alt} {...rest} />
);

// pre 透傳（CodeBlock 自出 wrapper，避免 div-in-pre），跟前台文章頁同一組
const MDX_BASE = {
  code: CodeBlock,
  pre: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  p: CustomParagraph,
  img: Img,
  a: Anchor,
};

// 編譯結果：{ src } 記錄是哪份內容編出來的 → 內容變了但還沒編完時可顯示「準備預覽…」。
interface Compiled {
  src: string;
  code?: string;
  error?: string;
}

export function PostPreview({
  content,
  format,
  anchor = Anchor,
  streaming = false,
}: {
  content: string;
  format?: string;
  anchor?: typeof Anchor;
  streaming?: boolean;
}) {
  const { t } = useAdminT();
  const isMdx = format === 'mdx';
  const latestContentRef = useRef(content);
  useEffect(() => {
    latestContentRef.current = content;
  }, [content]);
  const finalContent = streaming ? null : content;
  const [compiled, setCompiled] = useState<Compiled | null>(null);

  // mermaid 也在 server 端渲染（渲染器不進 client bundle），跟編譯一樣 debounce 後 RPC。
  // markdown 與 mdx 都要——mermaid 圍籬兩種格式都能寫。
  const needsDiagrams =
    finalContent !== null && (finalContent.includes('<Sketch') || extractMermaidFences(finalContent).length > 0);
  const [diagrams, setDiagrams] = useState<{ source: string; svgs: Record<string, string> } | null>(null);
  useEffect(() => {
    if (!needsDiagrams) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void renderMermaidSvgs({ data: finalContent })
        .then((svgs) => {
          if (!cancelled) setDiagrams({ source: finalContent, svgs });
        })
        .catch(() => {
          if (!cancelled) setDiagrams({ source: finalContent, svgs: {} });
        });
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [finalContent, needsDiagrams]);

  // 兩種格式都在伺服器編（同前台文章頁）；debounce 400ms 避免每次打字都 RPC。setState 都在 async callback 內（非 effect 同步體）。
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let last: string | undefined;
    const compile = async () => {
      const text = finalContent ?? latestContentRef.current;
      if (text && text !== last) {
        last = text;
        try {
          const code = await (isMdx ? compileMdx : compileMarkdown)({ data: text });
          if (!cancelled) setCompiled({ src: text, code });
        } catch (e) {
          if (!cancelled && !streaming) setCompiled({ src: text, error: e instanceof Error ? e.message : String(e) });
        }
      }
      if (!cancelled && streaming) timer = setTimeout(() => void compile(), 300);
    };
    timer = setTimeout(() => void compile(), streaming ? 0 : 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [finalContent, isMdx, streaming]);

  const body = useMemo(() => {
    if (!content) return <p className="text-muted-foreground text-sm">{t('editor.preview.empty')}</p>;
    if (streaming) {
      const rendered = compiled?.code && content.startsWith(compiled.src) ? compiled : null;
      return (
        <>
          {rendered?.code && <MdxContent compiled={rendered.code} baseComponents={{ ...MDX_BASE, a: anchor }} />}
          <span className="article-chat-pending">{content.slice(rendered?.src.length ?? 0)}</span>
        </>
      );
    }
    if (compiled?.error && compiled.src === content) {
      return (
        <div className="mdx-error">
          <strong>{isMdx ? t('editor.preview.mdxFailed') : t('editor.preview.mdFailed')}</strong>
          <pre>{compiled.error}</pre>
        </div>
      );
    }
    if (compiled?.code && compiled.src === content)
      return <MdxContent compiled={compiled.code} baseComponents={{ ...MDX_BASE, a: anchor }} />;
    return (
      <p className="text-muted-foreground text-sm">
        {content ? t('editor.preview.preparing') : t('editor.preview.empty')}
      </p>
    );
  }, [isMdx, content, compiled, t, anchor, streaming]);

  return (
    <DiagramPendingContext value={needsDiagrams && diagrams?.source !== finalContent}>
      <MermaidSvgContext value={diagrams && diagrams.source === finalContent ? diagrams.svgs : {}}>
        <ManuscriptMediaPreviewContext value={true}>
          <article className="post-content">{body}</article>
        </ManuscriptMediaPreviewContext>
      </MermaidSvgContext>
    </DiagramPendingContext>
  );
}
