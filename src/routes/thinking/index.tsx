import { createFileRoute } from '@tanstack/react-router';
import { blogCategoriesQueryOptions, blogTagsQueryOptions } from '@/data/blogList';
import { localePage, localeWrap } from '@/i18n/localePage';
import { defaultLocale } from '@/lib/locales';
import Thinking from '@/components/blog/Thinking';
import { filteredThoughtsQueryOptions, thinkingSearch } from '@/data/thinkingData';

export const Route = createFileRoute('/thinking/')({
  ...localePage('thinking'),
  component: localeWrap(Thinking),
  validateSearch: thinkingSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const locale = defaultLocale();
    await Promise.all([
      context.queryClient.prefetchInfiniteQuery(filteredThoughtsQueryOptions(deps.category, deps.tag, deps.month)),
      context.queryClient.prefetchQuery(blogCategoriesQueryOptions(locale)),
      context.queryClient.prefetchQuery(blogTagsQueryOptions(locale)),
    ]);
  },
});
