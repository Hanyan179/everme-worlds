import {createFileRoute} from '@tanstack/react-router';
import {localeWrap} from '@/i18n/localePage';
import ProductDetails, {loadProduct} from '@/components/about/ProductDetails';
export const Route=createFileRoute('/products_/$id')({
  loader:({context,params})=>{return loadProduct(context.queryClient,params.id)},
  head:({loaderData})=>({meta:loaderData?[{title:loaderData.name},{name:'description',content:loaderData.summary}]:[]}),
  component:localeWrap(ProductDetails),
});
