import {createFileRoute,notFound} from '@tanstack/react-router';
import {localeFromPrefix} from '@/i18n/start-i18n';
import {defaultLocale} from '@/lib/locales';
import {localeWrap} from '@/i18n/localePage';
import ProductDetails, {loadProduct} from '@/components/about/ProductDetails';
export const Route=createFileRoute('/$locale/products_/$id')({
  loader:({context,params})=>{if (!localeFromPrefix(params.locale) || localeFromPrefix(params.locale) === defaultLocale()) throw notFound();return loadProduct(context.queryClient,params.id)},
  head:({loaderData})=>({meta:loaderData?[{title:loaderData.name},{name:'description',content:loaderData.summary}]:[]}),
  component:localeWrap(ProductDetails),
});
