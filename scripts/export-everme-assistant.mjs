// SPDX-License-Identifier: AGPL-3.0-only
// Export only the private maintenance client. The full admin server and local settings stay outside.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const project = resolve(root, 'packages/mcp-server');
const out = resolve(process.argv[2] || root);
const rel = relative(root, out);
if (!process.argv[2] || existsSync(out) || !(rel.startsWith('../') || rel.startsWith('..\\') || isAbsolute(rel)))
  throw Error('Choose a new directory outside the repository.');
const version = (name) =>
  JSON.parse(
    readFileSync(
      resolve(name === '@modelcontextprotocol/sdk' ? project : root, 'node_modules', name, 'package.json'),
      'utf8',
    ),
  ).version;
const modules = [
  'api',
  'assistant',
  'attachedMedia',
  'credentials',
  'profile',
  'harness',
  'dailyReviews',
  'skills',
  'studio',
  'sceneTemplate',
  'uploads',
  'films',
  'prompts',
  'privateNote',
  'maintenance',
  'places',
  'projectNotes',
  'recordings',
  'recordingFolder',
  'recordingSpeech',
  'serve',
  'toolSpec',
];
const copy = (src, dest) => {
  const target = resolve(out, dest);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(resolve(root, src), target);
};
const json = (file, body) => writeFileSync(resolve(out, file), JSON.stringify(body, null, 2) + '\n');
execFileSync(
  process.execPath,
  [resolve(root, 'node_modules/typescript/bin/tsc'), '-p', resolve(project, 'tsconfig.json')],
  { cwd: project, stdio: 'inherit' },
);
mkdirSync(out, { mode: 0o700 });
for (const name of modules)
  for (const [folder, ext] of [
    ['src', 'ts'],
    ['dist', 'js'],
  ]) {
    const file = folder + '/' + name + '.' + ext;
    copy('packages/mcp-server/' + file, file);
  }
copy('packages/mcp-server/tests/maintenance.mjs', 'tests/maintenance.mjs');
copy('packages/mcp-server/tests/recordings.mjs', 'tests/recordings.mjs');
copy('packages/mcp-server/tests/uploads.mjs', 'tests/uploads.mjs');
copy('packages/mcp-server/tests/codex.mjs', 'tests/codex.mjs');
for (const file of ['batch.json', 'upload.mjs', 'shore.scene.json', 'collection.scene.json'])
  copy('packages/mcp-server/examples/' + file, 'examples/' + file);
const { ownerPrompts } = await import(pathToFileURL(resolve(out, 'dist/prompts.js')).href);
writeFileSync(
  resolve(out, 'PROMPTS.md'),
  [
    '# Everme · 用自己的资料搭建个人世界',
    '选一段交给自己的编程助手。先说想做什么，再指定允许使用的资料和目标场景。以下提示词不包含站点配置。连接站长插件后也能通过 `everme_get_prompt` 按名称取得。',
    ...ownerPrompts.map((p) =>
      ['## ' + p.title, p.description + '  \n`' + p.name + '`', '```text\n' + p.text + '\n```'].join('\n\n'),
    ),
  ].join('\n\n') + '\n',
);
copy('scripts/export-everme-codex.mjs', 'scripts/export-everme-codex.mjs');
for (const file of ['requirements.txt', 'setup.py', 'recognize.py'])
  copy('packages/mcp-server/asr/' + file, 'asr/' + file);
copy('packages/api-types/index.ts', 'src/contracts.d.ts');
const guide = readFileSync(resolve(project, 'MAINTENANCE.md'), 'utf8');
writeFileSync(resolve(out, 'README.md'), guide.replaceAll('(../../.agents/skills/', '(.agents/skills/'));
for (const file of [
  '.agents/skills/everme-start/SKILL.md',
  '.agents/skills/everme-start/agents/openai.yaml',
  '.agents/skills/everme-maintain/SKILL.md',
  '.agents/skills/everme-maintain/agents/openai.yaml',
  '.agents/skills/everme-upload/SKILL.md',
  '.agents/skills/everme-upload/references/scene-intake.md',
  '.agents/skills/everme-links/SKILL.md',
  '.agents/skills/everme-links/agents/openai.yaml',
  '.agents/skills/everme-links/references/preview.md',
  'LICENSE',
])
  copy(file, file);
writeFileSync(
  resolve(out, 'NOTICE.md'),
  'Everme private maintenance client. Derived from Koimsurai/sora-to-ki v0.2.2 (https://github.com/Koimsurai/sora-to-ki). Modified by Everme contributors. AGPL-3.0-only. Source included. Run npm ci and npm run build to rebuild.\n',
);
json('package.json', {
  name: 'everme-maintain',
  version: '0.1.0',
  private: true,
  type: 'module',
  license: 'AGPL-3.0-only',
  engines: { node: '>=26' },
  scripts: { test: 'node tests/maintenance.mjs', build: 'tsc -p tsconfig.json', start: 'node dist/assistant.js mcp' },
  dependencies: { '@modelcontextprotocol/sdk': version('@modelcontextprotocol/sdk') },
  devDependencies: { '@types/node': version('@types/node'), typescript: version('typescript') },
});
json('tsconfig.json', {
  compilerOptions: {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'bundler',
    lib: ['ES2023'],
    types: ['node'],
    strict: true,
    skipLibCheck: true,
    rootDir: 'src',
    outDir: 'dist',
    paths: { '@everme/api-types': ['./src/contracts.d.ts'] },
  },
  include: ['src'],
});
execFileSync(
  process.platform === 'win32' ? 'npm.cmd' : 'npm',
  [
    'install',
    '--package-lock-only',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--registry=https://registry.npmjs.org',
    '--fetch-retries=2',
  ],
  { cwd: out, stdio: 'inherit' },
);
console.log('Exported Everme maintenance client.');
