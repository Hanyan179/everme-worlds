import { expect, it, vi } from 'vite-plus/test';
import { emptyGuide } from '@/lib/skillDocument';
import { asStyle, copyGuide, match, type LibraryItem } from './skillLibraryModel';
vi.mock('@/i18n/admin-i18n', () => ({ at: (key: string) => (key === 'skillLibrary.duplicateSuffix' ? '副本' : key) }));
function guide(): LibraryItem {
  return {
    profile: {
      ...emptyGuide().profile,
      id: 'everme-links',
      title: '内容关联',
      description: '检查私人选编的两端',
      topic: 'linking',
      related: ['everme-scenes'],
      audience: 'both',
      assistant: true,
    },
    files: [],
    tools: ['everme_plan_private_connections'],
    builtin: true,
  };
}
it('combines audience, origin, enabled state and all keywords without treating audience as access', () => {
  const item = guide();
  expect(match(item, 'private 关联', 'developer', 'builtins', 'linking', 'enabled')).toBe(true);
  expect(match(item, '选编', 'owner', 'styles', '', '')).toBe(false);
  expect(match(item, '', 'assistant', 'all', '', '')).toBe(true);
  item.profile.assistant = false;
  expect(match(item, '', 'assistant', 'all', '', 'enabled')).toBe(false);
  expect(match(item, '', 'developer', 'all', '', '')).toBe(true);
  const style = asStyle({ id: 'studio', name: '示例风格', instructions: '测试风格', tools: false, enabled: false });
  expect(match(style, '示例', 'owner', 'styles', 'writing', 'disabled')).toBe(true);
  expect(match(style, '', 'assistant', 'all', '', '')).toBe(false);
  expect(style.profile.related).toEqual(['everme-studio']);
});
it('avoids reserved names and collisions, cloning relationships locally but never on file import', () => {
  const item = guide(),
    entry = { profile: item.profile, instructions: 'Check' };
  const first = copyGuide(entry, [item]);
  expect(first.profile).toMatchObject({
    id: 'my-links',
    title: '内容关联 · 副本',
    assistant: false,
    related: ['everme-scenes'],
  });
  const second = copyGuide(entry, [item, { ...item, profile: first.profile }], true);
  expect(second.profile).toMatchObject({ id: 'my-links-2', enabled: false, assistant: false, related: [] });
  expect(item.profile.assistant).toBe(true);
});
