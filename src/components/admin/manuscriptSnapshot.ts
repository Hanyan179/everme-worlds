import { postSchema, type PostFormInput } from '@/schemas/post';
import type { ExcerptLink } from '@everme/api-types';

// Compare editable fields only. Loaded records also contain server metadata,
// and mounting optional form controls normalizes null/missing strings to ''.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, v]) => [key, canonical(v)]),
    );
  }
  return value;
}

export function manuscriptSnapshot(values: PostFormInput, links: Record<string, ExcerptLink[]>) {
  const fields = Object.fromEntries(
    Object.keys(postSchema.shape).map((key) => {
      const value = values[key as keyof PostFormInput];
      return [key, value ?? (key === 'tags' ? [] : key === 'content_origin' ? null : '')];
    }),
  );
  const meaningfulLinks = Object.fromEntries(Object.entries(links).filter(([, list]) => list.length > 0));
  return JSON.stringify(canonical([fields, meaningfulLinks]));
}
