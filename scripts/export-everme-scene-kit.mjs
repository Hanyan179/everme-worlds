#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Export only reviewed scene code, authoring tools and their documentation.
import { cp, mkdir, mkdtemp, rm, readFile, writeFile, lstat, readdir, realpath } from 'node:fs/promises';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { version as viteVersion } from 'vite';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { root, validateLook } from './scene-author.mjs';

const to = process.argv[2];
const nested = process.argv[3] === '--workshop-child';
if (!to || process.argv.length !== (nested ? 4 : 3)) throw Error('Choose a new empty destination directory.');
const dest = resolve(to);
await mkdir(dirname(dest), { recursive: true });
await mkdir(dest, { mode: 0o755 });
const emitted = new Map();
async function emit(file, body) {
  if (!body || file.startsWith('/') || file.includes('..') || emitted.has(file)) throw Error('Invalid output ' + file);
  if (
    /\/Users\/|\.codex\/sessions|(?:Bearer|Basic)\s+[A-Za-z0-9_.-]{28,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}|(?:ghp_|sk-proj-)[a-z0-9_-]{16,}/i.test(
      body,
    )
  )
    throw Error('Review potentially private material in ' + file);
  await mkdir(dirname(join(dest, file)), { recursive: true });
  await writeFile(join(dest, file), body, { flag: 'wx', mode: 0o644 });
  emitted.set(file, createHash('sha256').update(body).digest('hex'));
}
async function source(file) {
  const absolute = join(root, file);
  const info = await lstat(absolute);
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    (await realpath(absolute)) !== absolute ||
    relative(root, absolute).startsWith('..' + sep)
  )
    throw Error('Only regular local source files are allowed.');
  return readFile(absolute, 'utf8');
}
const approved = [
  'LICENSE',
  'scripts/everme-scenes.mjs',
  'scripts/scene-author.mjs',
  'scripts/check-everme-scenes.mjs',
  'src/scenes/scene.ts',
  'src/scenes/ensemble.ts',
  'src/scenes/reading.ts',
  'src/scenes/distance.ts',
  'src/scenes/gesture.ts',
  'src/lib/evermeEnvironments/renderScale.ts',
  'src/scenes/ribbons.ts',
  'src/scenes/catalog.ts',
  'src/scenes/looks/look-night-drift.ts',
  'src/scenes/ocean/blueWhale.ts',
  'src/scenes/ocean/dropoff.ts',
  'src/scenes/ocean/bloom.ts',
  'src/scenes/ocean/reef.ts',
  'src/scenes/ocean/reefPass.ts',
  'src/scenes/ocean/eagleRay.ts',
  'src/scenes/ocean/echoColors.ts',
  'src/scenes/ocean/limestone.ts',
  'src/scenes/ocean/colonies.ts',
  'src/scenes/ocean/shoals.ts',
  'src/scenes/ocean/phosphorescence.ts',
  'src/scenes/looks/look-sea-rail.ts',
  ...['train', 'model', 'line', 'horizon', 'wildflowers'].map((name) => 'src/scenes/rail/' + name + '.ts'),
  'src/scenes/looks/look-side-b.ts',
  'src/scenes/looks/look-forest.ts',
  'src/scenes/woodland/canopy.ts',
  'src/scenes/woodland/path.ts',
  'src/scenes/looks/look-stars.ts',
  'docs/design/WORLD.md',
  'src/scenes/looks/look-ink-flight.ts',
  'src/scenes/looks/look-crosswind.ts',
  ...['pen', 'traveller', 'station', 'details', 'spread', 'crossing', 'tickets'].map(
    (name) => 'src/scenes/crosswind/' + name + '.ts',
  ),
  'src/scenes/looks/look-daybreak.ts',
  ...['sky', 'land', 'clouds', 'gull', 'wing', 'plumage', 'passage', 'distant', 'flight', 'arrival'].map(
    (name) => 'src/scenes/daybreak/' + name + '.ts',
  ),
  'src/scenes/ink/skiffs.ts',
  'src/scenes/ink/drift.ts',
  'src/scenes/ink/paper.ts',
  'src/scenes/ink/shores.ts',
  'src/scenes/ink/winterPlum.ts',
  'scene-kit/preview.mjs',
  'scene-kit/build-preview.mjs',
  'scene-kit/templates/scene.ts.tpl',
  ...['app.ts', 'env.d.ts', 'index.html', 'style.css'].map((name) => 'scene-kit/preview/' + name),
  ...['api', 'credentials', 'profile', 'places', 'projectNotes', 'toolSpec', 'prompts', 'serve', 'scenes'].map(
    (name) => 'packages/mcp-server/src/' + name + '.ts',
  ),
  '.agents/skills/everme-start/SKILL.md',
  '.agents/skills/everme-start/agents/openai.yaml',
  ...['SKILL.md', 'agents/openai.yaml', 'references/data.md', 'references/scene.md'].map(
    (name) => '.agents/skills/everme-scenes/' + name,
  ),
];
for (const file of approved) {
  // The combined checkout installs this skill once at its repository root.
  if (nested && file.startsWith('.agents/skills/everme-scenes/')) continue;
  await emit(file, await source(file));
}
const skillLinks = (doc) =>
  nested ? doc.replaceAll('(.agents/skills/everme-scenes/', '(../.agents/skills/everme-scenes/') : doc;
await emit('AGENTS.md', skillLinks(await source('scene-kit/templates/AGENTS.md.in')));
await emit(
  'README.md',
  skillLinks(
    (await source('scene-kit/README.md'))
      .replaceAll('(../.agents/skills/', '(.agents/skills/')
      .replaceAll('(../docs/', '(docs/'),
  ),
);
await emit('tsconfig.json', await source('scene-kit/tsconfig.template.json'));
await emit('THREE-LICENSE', await readFile(join(root, 'node_modules/three/LICENSE'), 'utf8'));
await emit('.gitignore', 'node_modules/\n.env*\n*.local\n*.log\n.DS_Store\n');
const catalog = JSON.parse(await source('src/scenes/catalog.json'));
const scenes = [
  'look-night-drift',
  'look-side-b',
  'look-ink-flight',
  'look-crosswind',
  'look-daybreak',
  'look-sea-rail',
  'look-forest',
  'look-stars',
];
const artwork = Object.fromEntries(
  scenes.map((id) => {
    validateLook(id, catalog[id]);
    return [id, catalog[id]];
  }),
);
await emit('src/scenes/catalog.json', JSON.stringify(artwork, null, 2) + '\n');
// Reuse the generated service types and include just the contracts this client needs.
const generated = ts.createSourceFile(
  'index.ts',
  await source('packages/api-types/index.ts'),
  ts.ScriptTarget.ESNext,
  true,
);
const types = [
  'WorldPageId',
  'WorldScene',
  'WorldContentRef',
  'WorldConfig',
  'WorldCard',
  'WorldContentOptions',
  'AdminWorld',
  'WorldStop',
  'WorldLink',
  'WorldLinks',
  'AdminWorldLinks',
  'ProjectEvent',
  'ProjectFacts',
  'ProjectNotebook',
];
const aliases = generated.statements
  .filter((s) => ts.isTypeAliasDeclaration(s) && types.includes(s.name.text))
  .map((s) => s.getText(generated));
if (aliases.length !== types.length) throw Error('Regenerate API types before exporting.');
await emit('packages/api-types/index.ts', '// Generated from the host service types.\n' + aliases.join('\n\n') + '\n');
const version = async (name, dir = '') =>
  JSON.parse(await readFile(join(root, dir, 'node_modules', name, 'package.json'), 'utf8')).version;
const pkg = {
  name: 'everme-scene-kit',
  version: '0.1.0',
  license: 'AGPL-3.0-only',
  private: true,
  type: 'module',
  engines: { node: '>=26' },
  scripts: {
    check: 'tsc --noEmit && node scripts/everme-scenes.mjs check',
    build: 'node scene-kit/build-preview.mjs',
    preview: 'node scripts/everme-scenes.mjs preview',
    mcp: 'node --import tsx packages/mcp-server/src/scenes.ts',
  },
  dependencies: {
    three: await version('three'),
    tsx: await version('tsx'),
    '@modelcontextprotocol/sdk': await version('@modelcontextprotocol/sdk', 'packages/mcp-server'),
  },
  devDependencies: {
    typescript: await version('typescript'),
    '@types/node': await version('@types/node'),
    '@types/three': await version('@types/three'),
    vite: viteVersion,
  },
};
await emit('package.json', JSON.stringify(pkg, null, 2) + '\n');
const locked = await source('scene-kit/npm-lock.json');
const versions = JSON.parse(locked).packages[''];
for (const group of ['dependencies', 'devDependencies']) {
  if (
    Object.keys(versions[group]).length !== Object.keys(pkg[group]).length ||
    Object.entries(pkg[group]).some(([key, value]) => versions[group][key] !== value)
  )
    throw Error('Update the kit lock using a fresh install of the approved dependencies.');
}
await emit('package-lock.json', locked);
// Compile only after staging. User modules outside this allowlist cannot enter the HTML bundle via a glob.
// Build with this package's own locked compiler. A different bundler patch in the host may change the HTML.
const scratch = await mkdtemp(join(tmpdir(), 'everme-preview-'));
try {
  for (const file of emitted.keys()) {
    await mkdir(dirname(join(scratch, file)), { recursive: true });
    await cp(join(dest, file), join(scratch, file));
  }
  const run = promisify(execFile);
  const options = {
    cwd: scratch,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, CI: 'true' },
    timeout: 180000,
    maxBuffer: 4194304,
  };
  await run(
    'npm',
    ['ci', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund', '--registry=https://registry.npmjs.org'],
    options,
  );
  await run(process.execPath, ['scene-kit/build-preview.mjs'], options);
  await emit('preview.html', await readFile(join(scratch, 'preview.html'), 'utf8'));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
const manifest = [...emitted]
  .sort(([a], [b]) => a.localeCompare(b, 'en'))
  .map(([name, hash]) => hash + '  ' + name)
  .join('\n');
await emit('SHA256SUMS', manifest + '\n');
const files = (await readdir(dest, { recursive: true, withFileTypes: true })).filter((entry) => !entry.isDirectory());
if (files.length !== emitted.size || files.some((entry) => entry.isSymbolicLink()))
  throw Error('Unexpected file in export.');
console.log(JSON.stringify({ target: dest, files: emitted.size, scenes }));
