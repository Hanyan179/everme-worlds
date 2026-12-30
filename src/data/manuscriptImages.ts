import type { ManuscriptImageRef } from '@everme/api-types';
import { authHeaders } from '@/lib/authToken';

const path = /^\/api\/manuscript-images\/([a-f0-9]{32})$/;
export function privateImageUrl(source: string) {
  if (/^\/uploads\/\d{4}\/\d{2}\/[\w-]+\.[a-z0-9]+(?:[#?].*)?$/i.test(source)) return source.split(/[?#]/)[0];
  return path.test(source) ? source.replace('/api/', '/api/admin/') : undefined;
}
export async function uploadManuscriptImage(file: File) {
  const r = await fetch('/api/admin/manuscript-images', { method: 'POST', headers: authHeaders(), body: file });
  if (!r.ok) throw new Error('image_upload_failed');
  const { url } = (await r.json()) as ManuscriptImageRef;
  if (!path.test(url)) throw new Error('image_upload_failed');
  return url;
}
