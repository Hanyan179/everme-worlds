import { createFileRoute } from '@tanstack/react-router';
import { localePagePrefixed, localeWrap } from '@/i18n/localePage';
import AboutFall from '@/components/about/AboutFall';
import { canonicalProfileLocation } from '@/data/worlds';
export const Route = createFileRoute('/$locale/about')({
  ...localePagePrefixed('about'),
  loader: ({ location }) => canonicalProfileLocation(location),
  component: localeWrap(AboutFall),
});
