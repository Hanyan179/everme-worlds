import type { SkillProfile, SkillText, SkillTopic, WritingSkill } from '@everme/api-types';

export const topics: SkillTopic[] = ['linking', 'writing', 'management', 'scenes', 'sources', 'setup', 'development'];
export const skillSize = (s: string) => new TextEncoder().encode(s.trim()).byteLength;
export const validSkillId = (id: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length <= 64;
export const hasCredential = (text: string) =>
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-(?:proj-)?|gh[pousr]_|github_pat_)[a-z0-9_-]{18,}|\bBearer\s+[a-z0-9_.-]{12,}|\b(?:access[_-]?token|api[_-]?key|password|client[_-]?secret)\s*[:=]\s*\S{8,}/iu.test(
    text,
  );
export function emptyGuide(): SkillText {
  return {
    profile: {
      id: '',
      title: '',
      description: '',
      topic: 'management',
      audience: 'owner',
      input: '',
      output: '',
      example: '',
      related: [],
      enabled: true,
      assistant: false,
    },
    instructions: '',
  };
}
export function skillProblem(entry: SkillText) {
  const p = entry.profile;
  if (!validSkillId(p.id) || p.id.startsWith('everme-')) return 'skill_id';
  if ([p.id, p.title, p.description, p.input, p.output, p.example, entry.instructions].some(hasCredential))
    return 'skill_sensitive';
  if (!p.title.trim() || !p.description.trim() || !entry.instructions.trim()) return 'skill_required';
  if (skillSize(entry.instructions) > 24000) return 'skill_size';
  if (
    Array.from(p.title.trim()).length > 60 ||
    Array.from(p.description.trim()).length > 1024 ||
    Array.from(p.input).length > 300 ||
    Array.from(p.output).length > 300 ||
    Array.from(p.example).length > 1200 ||
    /\p{Cc}/u.test(p.title)
  )
    return 'skill_invalid';
  if (p.related.length > 8 || p.related.includes(p.id) || new Set(p.related).size !== p.related.length)
    return 'skill_relation';
  return null;
}

export function invalidStyle(styles: WritingSkill[]) {
  const names = new Set<string>();
  for (const s of styles) {
    const name = s.name.trim().toLowerCase();
    if (!name || !s.instructions.trim() || /[\p{Cc}@]/u.test(name) || names.has(name) || Array.from(name).length > 48)
      return { id: s.id, problem: 'style_invalid' };
    if (skillSize(s.instructions) > 24000) return { id: s.id, problem: 'skill_size' };
    if (hasCredential(s.instructions) || hasCredential(s.name)) return { id: s.id, problem: 'skill_sensitive' };
    names.add(name);
  }
  return null;
}

// Only descriptive fields are portable. Relationships may refer to private
// local ids. Never grant assistant access or install a tool from file metadata.
export function skillDocument({ profile: p, instructions }: SkillText) {
  if (!validSkillId(p.id) || !p.description.trim() || !instructions.trim()) throw Error('Invalid skill');
  const lines = ['---', 'name: ' + p.id, 'description: ' + JSON.stringify(p.description), 'metadata:'];
  for (const field of ['title', 'topic', 'audience', 'input', 'output', 'example'] as const) {
    if (p[field]) lines.push('  everme-' + field + ': ' + JSON.stringify(p[field]));
  }
  return [...lines, '---', '', instructions.trim(), ''].join('\n');
}

function scalar(raw: string): string {
  if (raw.startsWith('"')) {
    const result: unknown = JSON.parse(raw);
    if (typeof result !== 'string') throw Error('Expected a string');
    return result;
  }
  if (raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1).replaceAll("''", "'");
  if (/^[!&*{[>|]/.test(raw)) throw Error('Unsupported metadata');
  return raw;
}

export type SkillImport =
  | { entry: SkillText; ignored: boolean }
  | { error: 'skill_file' | 'skill_size' | 'skill_sensitive' | 'skill_invalid' };
export function readSkillDocument(source: string): SkillImport {
  if (new TextEncoder().encode(source).byteLength > 65536) return { error: 'skill_size' };
  if (hasCredential(source)) return { error: 'skill_sensitive' };
  const text = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  const result = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(text);
  if (!result?.[2].trim() || source.includes('\0')) return { error: 'skill_file' };
  const instructions = result[2].trim();
  if (skillSize(instructions) > 24000) return { error: 'skill_size' };
  const fields = new Map<string, string>();
  let metadata = false,
    ignored = false;
  const rows = result[1].split('\n');
  try {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.trim() || row.trimStart().startsWith('#')) continue;
      const item = /^([ ]*)([\w-]+):[ \t]*(.*)$/.exec(row);
      if (!item) {
        if (row.startsWith(' ')) {
          ignored = true;
          continue;
        }
        return { error: 'skill_file' };
      }
      const [, indent, field, value] = item;
      if (indent === '') metadata = field === 'metadata';
      if (!indent && metadata) {
        if (value.trim()) ignored = true;
        continue;
      }
      const key = indent
        ? metadata && /^everme-(title|topic|audience|input|output|example)$/.test(field)
          ? field.slice(7)
          : null
        : field === 'name' || field === 'description'
          ? field
          : null;
      if (!key) {
        ignored = true;
        continue;
      }
      if (fields.has(key)) return { error: 'skill_file' };
      let text = value.trim();
      if (!indent && key === 'description' && /^[>|][+-]?$/.test(text)) {
        const parts = [];
        while (i + 1 < rows.length && (!rows[i + 1].trim() || rows[i + 1].startsWith(' ')))
          parts.push(rows[++i].trim());
        text = parts.join(text.startsWith('>') ? ' ' : '\n');
      } else text = scalar(text);
      fields.set(key, text.trim());
    }
  } catch {
    return { error: 'skill_file' };
  }
  const id = fields.get('name') ?? '',
    description = fields.get('description') ?? '';
  if (!validSkillId(id) || !description) return { error: 'skill_file' };
  const { profile } = emptyGuide();
  const audience = fields.get('audience');
  const title = fields.get('title') ?? id.slice(0, 60);
  const next: SkillProfile = {
    ...profile,
    id,
    title,
    description,
    enabled: false,
    topic: topics.find((t) => t === fields.get('topic')) ?? 'management',
    audience: audience === 'developer' || audience === 'both' ? audience : 'owner',
    example: fields.get('example') ?? '',
    input: fields.get('input') ?? '',
    output: fields.get('output') ?? '',
  };
  const probe = skillProblem({ profile: { ...next, id: 'import-preview' }, instructions });
  if (probe) return { error: probe === 'skill_sensitive' ? 'skill_sensitive' : 'skill_invalid' };
  return { entry: { profile: next, instructions }, ignored };
}
