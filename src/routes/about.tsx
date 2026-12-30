import { createFileRoute } from '@tanstack/react-router';
import { localePage, localeWrap } from '@/i18n/localePage';
import AboutFall from '@/components/about/AboutFall';
import { canonicalProfileLocation } from '@/data/worlds';
export const Route = createFileRoute('/about')({
  ...localePage('about'),
  loader: ({ location }) => canonicalProfileLocation(location),
  component: localeWrap(AboutFall),
});
