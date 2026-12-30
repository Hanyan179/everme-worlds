import { createFileRoute, notFound } from '@tanstack/react-router';
import { defaultLocale } from '@/lib/locales';
import { blogCategoriesQueryOptions, blogTagsQueryOptions } from '@/data/blogList';
import { localePagePrefixed, localeWrap } from '@/i18n/localePage';
import Thinking from '@/components/blog/Thinking';
import { filteredThoughtsQueryOptions, thinkingSearch } from '@/data/thinkingData';
import { localeFromPrefix } from '@/i18n/start-i18n';

export const Route = createFileRoute('/$locale/thinking/')({
  ...localePagePrefixed('thinking'),
  component: localeWrap(Thinking),
  validateSearch: thinkingSearch,
  loaderDeps: ({ search }) => search,
  // 覆蓋守門 loader：保留前綴驗證，再預取碎念（碎念本身不分語系）
  loader: async ({ context, params, deps }) => {
    const locale = localeFromPrefix(params.locale);
    if (!locale || locale === defaultLocale()) throw notFound();
    await Promise.all([
      context.queryClient.prefetchInfiniteQuery(filteredThoughtsQueryOptions(deps.category, deps.tag, deps.month)),
      context.queryClient.prefetchQuery(blogCategoriesQueryOptions(locale)),
      context.queryClient.prefetchQuery(blogTagsQueryOptions(locale)),
    ]);
  },
});
