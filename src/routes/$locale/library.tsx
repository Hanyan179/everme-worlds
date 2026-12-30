import { createFileRoute } from '@tanstack/react-router';
import { localePagePrefixed, localeWrap } from '@/i18n/localePage';
import { LibraryPage } from '@/components/about/ShowcasePages';
export const Route = createFileRoute('/$locale/library')({
  ...localePagePrefixed('library'),
  component: localeWrap(LibraryPage),
});
