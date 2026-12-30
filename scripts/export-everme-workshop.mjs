#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// The workshop combines the two explicit distribution lists, never the checkout.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './scene-author.mjs';

const out = resolve(process.argv[2] || root);
const outside = (p) => {
  const rel = relative(realpathSync(root), p);
  return isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep);
};
if (process.argv.length !== 3 || existsSync(out) || !outside(out) || !outside(realpathSync(dirname(out))))
  throw Error('Choose a new directory under an existing directory outside the repository.');
mkdirSync(out, { mode: 0o700 });
const run = (script, folder, ...flags) =>
  execFileSync(process.execPath, [join(root, 'scripts', script), join(out, folder), ...flags], {
    cwd: root,
    stdio: 'inherit',
  });
run('export-everme-scene-kit.mjs', 'scene-kit', '--workshop-child');
run('export-everme-assistant.mjs', 'owner-client');
const read = (file) => readFileSync(join(out, file), 'utf8');
const source = (file) => {
  const path = join(root, file);
  if (!lstatSync(path).isFile() || realpathSync(path) !== path) throw Error('Expected a regular project file.');
  return readFileSync(path, 'utf8');
};
const entry = (file) => source(join('scene-kit/workshop', file));
const write = (file, data) => writeFileSync(join(out, file), data, { mode: 0o644, flag: 'wx' });
const client = (name) => import(pathToFileURL(join(out, 'owner-client/dist', name + '.js')).href);
const { ownerPrompts } = await client('prompts');
const { parseTemplate } = await client('sceneTemplate');
const catalogue = JSON.parse(read('scene-kit/src/scenes/catalog.json'));
const { rule } = JSON.parse(read('owner-client/examples/collection.scene.json'));
const methods = [
  { id: 'manual', title: '手动编排', description: '自己选择原件和顺序。', rule: null },
  { id: 'folder', title: '按分类收录', description: '跟随一个主分类和它的子分类。', rule },
  {
    id: 'tag',
    title: '按标签收录',
    description: '跨分类收录带同一标签的资料。',
    rule: { ...rule, category: 'all', tag_count: 1 },
  },
];
// Only public empty-scene captures produced by scripts/everme-scene-posters.mjs.
const approvedLooks = [
  'look-sea-rail',
  'look-forest',
  'look-night-drift',
  'look-daybreak',
  'look-ink-flight',
  'look-crosswind',
  'look-side-b',
  'look-stars',
];
const scenes = approvedLooks.map((id) => {
  const { title, place, wide, portrait } = catalogue[id];
  const file = join(root, 'public/worlds/low-power', id + '.webp');
  if (!lstatSync(file).isFile() || realpathSync(file) !== file) throw Error('Expected an approved scene still.');
  const bytes = readFileSync(file);
  if (bytes.toString('ascii', 8, 12) !== 'WEBP' || bytes.includes('EXIF') || bytes.includes('XMP '))
    throw Error('Check the poster format and metadata for ' + id);
  const templates = methods.map(({ rule }) => parseTemplate({ format: 'everme.scene.v1', place, look: id, rule }));
  return { id, title, wide, portrait, image: 'data:image/webp;base64,' + bytes.toString('base64'), templates };
});
const data = JSON.stringify({ scenes, methods, prompts: ownerPrompts }).replaceAll('<', '\\u003c');
const html = entry('index.html')
  .replace('/*WORKSHOP_DATA*/', () => data)
  .replace('/*WORKSHOP_CSS*/', () => entry('style.css'))
  .replace('/*WORKSHOP_JS*/', () => entry('guide.js'));
write('index.html', html);
write('AGENTS.md', entry('AGENTS.md.in'));
// Nested directories inherit the root skill. A second SKILL.md would be listed twice.
for (const file of ['SKILL.md', 'agents/openai.yaml', 'references/scene.md', 'references/data.md']) {
  const target = '.agents/skills/everme-scenes/' + file;
  mkdirSync(dirname(join(out, target)), { recursive: true });
  write(target, source(target).replaceAll('(../../../docs/', '(../../../scene-kit/docs/'));
}
write('README.md', entry('README.md.in'));
write('LICENSE', read('owner-client/LICENSE'));
const files = [];
for (const item of readdirSync(out, { recursive: true, withFileTypes: true })) {
  if (item.isDirectory()) continue;
  const path = join(item.parentPath, item.name);
  const name = relative(out, path).split(sep).join('/');
  if (!item.isFile() || /(^|\/)(?:\.env|\.git\/|node_modules\/)|\.(?:sqlite|db|key|pem|log)$/i.test(name))
    throw Error('Unexpected file in workshop.');
  const bytes = readFileSync(path);
  const text = bytes.toString('utf8');
  if (
    text.includes('/Users/') ||
    /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/.test(text) ||
    /\.codex\/sessions|(?:Bearer|Basic)\s+[A-Z0-9_.-]{28,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:ghp_|sk-proj-)[a-z0-9_-]{16,}/i.test(
      text,
    )
  )
    throw Error('Review potentially private material in ' + name);
  files.push(createHash('sha256').update(bytes).digest('hex') + '  ' + name);
}
write('SHA256SUMS', files.sort().join('\n') + '\n');
console.log('Workshop ready. Open the checkout in Codex to work on your scene.');
