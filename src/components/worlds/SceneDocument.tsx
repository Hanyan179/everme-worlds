// SPDX-License-Identifier: AGPL-3.0-only
import { useRef, type ReactNode, type ComponentProps } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CodeBlock, CustomParagraph } from '@/components/blog/BlogPost';
import { BlogImage } from '@/components/blog/BlogImage';
import { MdxContent } from '@/components/mdx/MdxContent';
import { MermaidSvgContext } from '@/contexts/mermaidSvgs';
import { postDetailQueryOptions } from '@/data/blogList';
import { useLocale } from '@/hooks/useLocale';
import { articleDisplayDate } from '@/lib/serverDate';
import { slugify } from '@/lib/mdx/blogContent';

function jump(to: HTMLElement | undefined) {
  if (!to) return;
  to.tabIndex = -1;
  to.focus({ preventScroll: true });
  to.scrollIntoView({ block: 'start' });
}

// Use native links for external destinations. Resolve headings only inside
// this paper so the landscape waypoint in the location hash stays intact.
function PaperLink({ href, children, ...rest }: ComponentProps<'a'>) {
  if (!href?.startsWith('#'))
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  return (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const fragment = href.slice(1);
        const host = event.currentTarget.closest('.post-content');
        if (!host || !fragment) return;
        const all = Array.from(host.querySelectorAll<HTMLElement>(chapters + ',[id]'));
        jump(
          all.find(
            (el) =>
              el.id === fragment ||
              (el.matches(chapters) &&
                [slugify(el.innerText), encodeURIComponent(slugify(el.innerText))].includes(fragment)),
          ),
        );
      }}
    >
      {children}
    </a>
  );
}
const elements = {
  a: PaperLink,
  code: CodeBlock,
  pre: ({ children }: { children?: ReactNode }) => <>{children}</>,
  p: CustomParagraph,
  img: BlogImage,
};
const chapters = 'h1,h2,h3,h4';

export default function SceneDocument({ id }: { id: number }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const bodyRef = useRef<HTMLElement>(null);
  const query = useQuery({
    ...postDetailQueryOptions(id, locale),
    refetchOnMount: 'always',
    staleTime: 0,
    retry: false,
  });
  const row = query.data;
  if (query.isPending || (!query.isFetchedAfterMount && query.isFetching))
    return <output>{t('worlds.loading')}</output>;
  if (query.isError || !row || row.id !== id || row.status !== 'published')
    return (
      <button type="button" onClick={() => void query.refetch()}>
        {t('worlds.retry')}
      </button>
    );
  const repetitions = new Map<string, number>();
  const entries = row.headings?.map((heading, index) => {
    const occurrence = repetitions.get(heading.id) ?? 0;
    repetitions.set(heading.id, occurrence + 1);
    return { text: heading.text, index, key: heading.id + '/' + occurrence };
  });
  return (
    <>
      <div className="reading-chapters">
        <time dateTime={row.created_at}>{articleDisplayDate(row.created_at)}</time>
        {!!entries?.length && (
          <select
            aria-label={t('blog.toc')}
            value=""
            onChange={(event) => {
              const all = bodyRef.current?.querySelectorAll<HTMLElement>(chapters);
              jump(all?.[Number(event.target.value)]);
            }}
          >
            <option value="" disabled>
              {t('blog.toc')} · {entries.length}
            </option>
            {entries.map((h) => (
              <option value={h.index} key={h.key}>
                {h.text}
              </option>
            ))}
          </select>
        )}
      </div>
      <h2 lang={row.locale}>{row.title}</h2>
      <article className="post-content" lang={row.locale} ref={bodyRef}>
        <MermaidSvgContext value={row.mermaidSvgs ?? {}}>
          {row.compiledMdx ? (
            <MdxContent compiled={row.compiledMdx} baseComponents={elements} />
          ) : (
            <p className="reading-text">{row.content}</p>
          )}
        </MermaidSvgContext>
      </article>
      {row.author?.trim() && <p className="reading-credit">{row.author}</p>}
    </>
  );
}
