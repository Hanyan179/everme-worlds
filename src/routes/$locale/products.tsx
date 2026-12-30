import { createFileRoute } from '@tanstack/react-router';
import { localePagePrefixed, localeWrap } from '@/i18n/localePage';
import { ProductsPage } from '@/components/about/ShowcasePages';
export const Route = createFileRoute('/$locale/products')({
  ...localePagePrefixed('products'),
  component: localeWrap(ProductsPage),
});
