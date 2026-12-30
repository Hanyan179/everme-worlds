import { createFileRoute } from '@tanstack/react-router';
import { localePage, localeWrap } from '@/i18n/localePage';
import { LibraryPage } from '@/components/about/ShowcasePages';
export const Route = createFileRoute('/library')({
  ...localePage('library'),
  component: localeWrap(LibraryPage),
});
