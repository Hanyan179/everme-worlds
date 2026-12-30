import { expect, it } from 'vite-plus/test';
import { readFileSync } from 'node:fs';
import {
  emptyGuide,
  hasCredential,
  invalidStyle,
  readSkillDocument,
  skillDocument,
  skillProblem,
  validSkillId,
} from './skillDocument';

function sample() {
  const s = emptyGuide();
  Object.assign(s.profile, {
    id: 'review',
    title: '复核 "方案" #1',
    description: '核对三项资料\n交付: 一份表格',
    topic: 'development',
    audience: 'developer',
    input: '版本编号',
    output: '核对表',
    example: '先检查，再拟稿。',
    related: ['private-project'],
    assistant: true,
  });
  s.instructions = '## 核对\n\n保留原始数据。\n\n---\n\n检查来源。';
  return s;
}
it('round-trips the human fields without exporting links to private guides or granting access', () => {
  const entry = sample(),
    doc = skillDocument(entry);
  expect(doc).not.toMatch(/private-project|assistant|enabled/);
  const parsed = readSkillDocument('\uFEFF' + doc.replaceAll('\n', '\r\n'));
  expect(parsed).toEqual({
    entry: { ...entry, profile: { ...entry.profile, related: [], enabled: false, assistant: false } },
    ignored: false,
  });
});
it('imports descriptions without evaluating permission declarations or the body', () => {
  const text = [
    '---',
    'name: story',
    'description: >-',
    '  Write from',
    '  approved notes.',
    'allowed-tools: shell',
    'metadata:',
    '  everme-assistant: true',
    '  enabled: true',
    '---',
    '<img src="x">',
  ].join('\n');
  const value = readSkillDocument(text);
  expect(value).toMatchObject({
    ignored: true,
    entry: {
      profile: {
        id: 'story',
        title: 'story',
        description: 'Write from approved notes.',
        enabled: false,
        assistant: false,
      },
      instructions: '<img src="x">',
    },
  });
});
it('reads the checked-in guide format and refuses malformed headers or missing instructions', () => {
  const file = readFileSync('.agents/skills/everme-links/SKILL.md', 'utf8');
  expect(readSkillDocument(file)).toMatchObject({ entry: { profile: { id: 'everme-links', assistant: false } } });
  for (const header of [
    'name: ../folder',
    'name: a--b',
    'name: Test',
    'name: a\nname: b',
    'name: good\ndescription: duplicate',
    'name: &tag x',
  ]) {
    expect(readSkillDocument('---\n' + header + '\ndescription: Check\n---\nReview')).toEqual({ error: 'skill_file' });
  }
  expect(readSkillDocument('---\nname: test\ndescription: example\n---\n')).toEqual({ error: 'skill_file' });
});
it('checks byte length independently of character count and rejects credentials before storage', () => {
  const item = sample();
  item.instructions = '文'.repeat(8000);
  expect(skillProblem(item)).toBeNull();
  item.instructions += 'a';
  expect(skillProblem(item)).toBe('skill_size');
  for (const s of ['password=example-password', 'Bearer test-placeholder-value', ['-----BEGIN', 'PRIVATE KEY-----'].join(' ')]) {
    expect(hasCredential(s)).toBe(true);
    expect(readSkillDocument(skillDocument({ ...item, instructions: s }))).toEqual({ error: 'skill_sensitive' });
  }
  expect(validSkillId('a'.repeat(65))).toBe(false);
  expect(validSkillId('review-v2')).toBe(true);
  expect(skillProblem({ ...sample(), profile: { ...sample().profile, id: 'everme-local' } })).toBe('skill_id');
});
it('checks all legacy writing styles before the list is updated', () => {
  const style = { name: 'Review', id: 'studio', instructions: 'Verify claims', enabled: true, tools: false };
  expect(invalidStyle([style, { ...style, id: 'new', name: ' review ' }])).toEqual({
    id: 'new',
    problem: 'style_invalid',
  });
  expect(invalidStyle([{ ...style, name: '@bad' }])?.problem).toBe('style_invalid');
  expect(invalidStyle([{ ...style, instructions: 'password=sample-test' }])?.problem).toBe('skill_sensitive');
});
