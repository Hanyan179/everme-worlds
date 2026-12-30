import type { ContentOrigin, ThoughtImage } from '@everme/api-types';
import type { Thought } from '@/types/thought';
import { thoughtCard, type ThoughtCard } from '@/lib/thoughtRef';
import type { Candidate } from './thoughtCandidates';

export type Attach =
  | { type: 'none' }
  | { type: 'keep'; card: ThoughtCard }
  | { type: 'record'; c: Candidate }
  | { type: 'link'; url: string };

export type Reviewed = Thought & { revision?: number };

export interface Draft {
  content: string;
  images: ThoughtImage[];
  attach: Attach;
  category: string;
  tags: string[];
  origin: ContentOrigin | null;
}

export function existingAttachment(th?: Thought): Attach {
  const existing = th && thoughtCard(th);
  if (th?.ref_type === 'link' && th.ref_url) return { type: 'link', url: th.ref_url };
  return existing ? { type: 'keep', card: existing } : { type: 'none' };
}

export function draftOf(th: Thought): Draft {
  return {
    content: th.content,
    images: th.images ?? [],
    attach: existingAttachment(th),
    category: th.category ?? '',
    tags: th.tags,
    origin: th.content_origin ?? null,
  };
}

const fields = ['content', 'images', 'attach', 'origin', 'category', 'tags'] as const;
export type Field = (typeof fields)[number];
export type Choices = Partial<Record<Field, 'mine' | 'latest'>>;

function value(draft: Draft, field: Field) {
  switch (field) {
    case 'images':
      return draft.images.map((image) => [image.url, image.alt ?? '', image.width, image.height]);
    case 'origin':
      return [draft.origin?.platform, draft.origin?.url, !!draft.origin?.show_url];
    case 'tags':
      return [...draft.tags].sort();
    default:
      return draft[field];
  }
}

export function signature(draft: Draft) {
  return JSON.stringify(fields.map((field) => value(draft, field)));
}

/** Non-overlapping changes can be brought back together. Never resolve an overlap or submit on the user's behalf. */
export function reconcileThought(base: Draft, mine: Draft, latest: Draft, choices: Choices) {
  const next = { ...mine };
  const changes: { field: Field; overlap: boolean }[] = [];
  let ready = true;
  for (const field of fields) {
    const old = JSON.stringify(value(base, field));
    const incoming = JSON.stringify(value(latest, field));
    const local = JSON.stringify(value(mine, field));
    if (old === incoming || incoming === local) continue;
    const overlap = local !== old;
    changes.push({ field, overlap });
    if (overlap && !choices[field]) ready = false;
    if (!overlap || choices[field] === 'latest') Object.assign(next, { [field]: latest[field] });
  }
  return { changes, next, ready };
}
