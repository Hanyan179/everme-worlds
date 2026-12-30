import { notFound, useParams } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PublicProduct } from '@everme/api-types';
import { isPageDisabled } from '@/data/siteConfig';
import { productsQuery } from '@/data/profilePages';
import { postDetailQueryOptions } from '@/data/blogList';
import { MdxContent } from '@/components/mdx/MdxContent';
import { BlogImage } from '@/components/blog/BlogImage';
import NotFound from '@/components/layout/NotFound';
import { ProductPresentation } from './ShowcasePages';
import '@/components/common/article-shell.css';

export async function loadProduct(qc: QueryClient, id: string) {
  if (await isPageDisabled(qc, 'products')) throw notFound();
  const all = await qc.fetchQuery({ ...productsQuery, staleTime: 0 });
  const product = all.find((item) => item.id === id);
  if (!product) throw notFound();
  if (product.introduction) await qc.prefetchQuery(postDetailQueryOptions(product.introduction.id, ''));
  return product;
}
function ProductBody({ id }: { id: number }) {
  const { data, error } = useQuery(postDetailQueryOptions(id, ''));
  const { t } = useTranslation();
  if (error) return <p role="alert">{t('profile.loadError')}</p>;
  return (
    <div className="article-content prose">
      {data?.compiledMdx ? (
        <MdxContent compiled={data.compiledMdx} baseComponents={{ img: BlogImage }} />
      ) : (
        data?.content
      )}
    </div>
  );
}
export default function ProductDetails() {
  const { id } = useParams({ strict: false });
  const { data, isPending } = useQuery(productsQuery);
  const product: PublicProduct | undefined = data?.find((p) => p.id === id);
  if (isPending) return null;
  if (!product) return <NotFound />;
  return (
    <ProductPresentation product={product}>
      {product.introduction && <ProductBody id={product.introduction.id} />}
    </ProductPresentation>
  );
}
