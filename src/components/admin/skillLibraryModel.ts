import type { SkillSummary, SkillText, SkillWrite, WritingSkill } from '@everme/api-types';
import { at } from '@/i18n/admin-i18n';
import { emptyGuide, hasCredential } from '@/lib/skillDocument';

export interface GuideDraft extends SkillWrite {
  create: boolean;
}

export function safeGuide(draft: GuideDraft | null) {
  if (!draft) return true;
  const { profile: p, instructions } = draft.skill;
  return ![p.id, p.title, p.description, p.input, p.output, p.example, instructions].some(hasCredential);
}
export interface LibraryItem extends SkillSummary {
  style?: WritingSkill;
}
export type LibraryFilter = 'all' | 'builtins' | 'custom' | 'styles';
export type AudienceFilter = 'everyone' | 'owner' | 'developer' | 'assistant';
export function asStyle(style: WritingSkill): LibraryItem {
  return {
    builtin: false,
    style,
    tools: [],
    files: [],
    profile: {
      ...emptyGuide().profile,
      id: 'style:' + style.id,
      topic: 'writing',
      title: style.name,
      description: at(style.tools ? 'skills.withTools' : 'skills.textOnly'),
      input: at('skillLibrary.styleInput'),
      output: at('skillLibrary.styleOutput'),
      enabled: style.enabled,
      related: ['everme-studio'],
    },
  };
}
export function origin(item: LibraryItem): Exclude<LibraryFilter, 'all'> {
  return item.style ? 'styles' : item.builtin ? 'builtins' : 'custom';
}
export function match(
  item: LibraryItem,
  query: string,
  audience: AudienceFilter,
  filter: LibraryFilter,
  topic: string,
  status: string,
) {
  const p = item.profile;
  if (filter !== 'all' && origin(item) !== filter) return false;
  if (
    audience === 'assistant'
      ? !(p.assistant && p.enabled)
      : audience !== 'everyone' && p.audience !== 'both' && audience !== p.audience
  )
    return false;
  if (topic && p.topic !== topic) return false;
  if (status && p.enabled !== (status === 'enabled')) return false;
  const terms = query.trim().toLowerCase().split(/\s+/);
  const words = [p.id, p.title, p.description, at('skillLibrary.topics.' + p.topic), p.input, p.output, ...item.tools]
    .join(' ')
    .toLowerCase();
  return terms.every((term) => words.includes(term));
}

export function copyGuide(text: SkillText, catalog: SkillSummary[], imported = false) {
  const { profile: p } = text;
  const taken = (id: string) => catalog.some((s) => s.profile.id === id);
  const prefix = p.id
    .replace(/^everme-/, '')
    .slice(0, 53)
    .replace(/-+$/, '');
  let id = p.id;
  if (!imported || id.startsWith('everme-') || taken(id)) {
    id = 'my-' + prefix;
    for (let n = 2; taken(id); n++) id = 'my-' + prefix + '-' + n;
  }
  let title = p.title;
  for (let n = 1; catalog.some((s) => s.profile.title.toLowerCase() === title.toLowerCase()); n++) {
    title =
      Array.from(p.title).slice(0, 46).join('') + ' · ' + at('skillLibrary.duplicateSuffix') + (n === 1 ? '' : ' ' + n);
  }
  return {
    instructions: text.instructions,
    profile: { ...p, id, title, assistant: false, enabled: !imported, related: imported ? [] : p.related.slice() },
  };
}
