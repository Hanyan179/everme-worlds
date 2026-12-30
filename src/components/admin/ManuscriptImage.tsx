import type { ImgHTMLAttributes } from 'react';
import { useManuscriptImageSource } from '@/contexts/manuscriptMedia';
import { BlogImage } from '@/components/blog/BlogImage';
export function ManuscriptImage({
  src = '',
  alt = '',
  editing = false,
  ...rest
}: ImgHTMLAttributes<HTMLImageElement> & { editing?: boolean }) {
  const safe = useManuscriptImageSource(src, true);
  if (!safe) return <span>{alt}</span>;
  return editing ? <img {...rest} src={safe} alt={alt} /> : <BlogImage {...rest} src={safe} alt={alt} />;
}
