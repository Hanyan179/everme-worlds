import { createFileRoute } from '@tanstack/react-router';
import { localePage, localeWrap } from '@/i18n/localePage';
import { ProductsPage } from '@/components/about/ShowcasePages';
export const Route = createFileRoute('/products')({
  ...localePage('products'),
  component: localeWrap(ProductsPage),
});
