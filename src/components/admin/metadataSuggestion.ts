export interface MetadataSuggestion {
  title: string;
  summary: string;
  tags: string[];
}

// Model text is untrusted. Do not let non-string entries reach the tag picker
// or insert malformed JSON as a manuscript field.
export function metadataSuggestion(text: string): MetadataSuggestion | null {
  const match = /\{[\s\S]*\}/u.exec(text);
  if (!match) return null;
  let value: unknown;
  try {
    value = JSON.parse(match[0]);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const { title, summary, tags } = value as Record<string, unknown>;
  if (typeof summary !== 'string' || !summary.trim() || summary.length > 10_000) return null;
  if (title !== undefined && (typeof title !== 'string' || Array.from(title).length > 180 || /\p{Cc}/u.test(title)))
    return null;
  if (
    tags !== undefined &&
    (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string' || Array.from(t).length > 80 || /\p{Cc}/u.test(t)))
  )
    return null;
  return {
    title: typeof title === 'string' ? title.trim() : '',
    summary: summary.trim(),
    tags: Array.isArray(tags) ? [...new Set((tags as string[]).map((t) => t.trim()).filter(Boolean))].slice(0, 8) : [],
  };
}
