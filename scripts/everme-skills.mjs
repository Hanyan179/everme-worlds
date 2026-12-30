#!/usr/bin/env node
// Offline project catalog. No environment file, user profile, network or executable skill code.
import { lstatSync, readFileSync, readdirSync, mkdirSync, writeFileSync, realpathSync } from 'node:fs';
import { join, resolve, basename, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = resolve(fileURLToPath(new URL('../.agents/skills/', import.meta.url)));
if (!lstatSync(dir).isDirectory() || !lstatSync(dirname(dir)).isDirectory())
  throw Error('Project skill folders must be regular directories.');
const usage =
  'node scripts/everme-skills.mjs list [--audience owner|developer] [--query TEXT] | read ID [references/FILE] | check | export <NEW-DIRECTORY>';
const regular = (path) => {
  if (!lstatSync(path).isFile()) throw Error('Expected a regular skill document.');
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
};
const output = (value) => process.stdout.write(JSON.stringify(value, null, 2) + '\n');
const manifest = JSON.parse(regular(join(dir, 'catalog.json')));
function inspect(row) {
  const id = row.id;
  if (!/^everme-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 64 || !lstatSync(join(dir, id)).isDirectory())
    throw Error('Invalid skill folder.');
  const doc = regular(join(dir, id, 'SKILL.md'));
  const parts = doc.match(/^---\n([\s\S]*?)\n---\n([\s\S]+)$/);
  const description = parts?.[1].match(/^description: (.+)$/m)?.[1].trim();
  if (
    parts?.[1].match(/^name: (.+)$/m)?.[1] !== id ||
    !description ||
    [...description].length > 1024 ||
    !parts[2].trim()
  )
    throw Error('Invalid frontmatter or missing instructions in ' + id);
  return { doc, description };
}
function reference(row, file) {
  if (
    !row.files.includes(file) ||
    !/^references\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*\.(md|json)$/.test(file) ||
    !lstatSync(join(dir, row.id, 'references')).isDirectory()
  )
    throw Error('Unknown reference.');
  return regular(join(dir, row.id, file));
}
function checkedCatalog() {
  const ids = new Set(manifest.map((s) => s.id));
  if (ids.size !== manifest.length) throw Error('Duplicate skill identifier.');
  const topics = new Set(['linking', 'writing', 'management', 'scenes', 'sources', 'setup', 'development']);
  let files = 0;
  const entries = new Map();
  const columns = ['id', 'title', 'topic', 'audience', 'input', 'output', 'example', 'related', 'tools', 'files'];
  const titles = new Set();
  for (const row of manifest) {
    const { doc } = inspect(row);
    if (Object.keys(row).some((k) => !columns.includes(k)) || !columns.every((k) => Object.hasOwn(row, k)))
      throw Error('Unexpected catalog fields for ' + row.id);
    if (titles.has(row.title.trim().toLowerCase())) throw Error('Duplicate skill title.');
    titles.add(row.title.trim().toLowerCase());
    entries.set(join(row.id, 'SKILL.md'), doc);
    if (
      !topics.has(row.topic) ||
      !['owner', 'developer', 'both'].includes(row.audience) ||
      ![row.title, row.input, row.output, row.example].every((v) => typeof v === 'string' && v.trim()) ||
      row.tools.some((s) => !/^everme_[a-z0-9_]+$/.test(s))
    )
      throw Error('Incomplete guide ' + row.id);
    if (row.related.some((id) => id === row.id || !ids.has(id)) || new Set(row.related).size !== row.related.length)
      throw Error('Invalid relation in ' + row.id);
    if (new Set(row.files).size !== row.files.length) throw Error('Duplicate reference.');
    for (const name of row.files) {
      const ref = reference(row, name);
      if (!ref.trim()) throw Error('Empty reference in ' + row.id);
      if (name.endsWith('.json')) JSON.parse(ref);
      entries.set(join(row.id, name), ref);
      files++;
    }
    for (const m of doc.matchAll(/\]\((references\/[\w.-]+\.(?:md|json))\)/g))
      if (!row.files.includes(m[1])) throw Error('Unlisted reference in ' + row.id);
  }
  const unlisted = readdirSync(dir, { withFileTypes: true }).filter(
    (o) => o.isDirectory() && o.name.startsWith('everme-') && !ids.has(o.name),
  );
  if (unlisted.length) throw Error('Unlisted project skills: ' + unlisted.map((d) => d.name).join(', '));
  return { entries, references: files };
}

// No scans of personal folders or arbitrary files. The archive intentionally
// has no profiles, plugins, site data, script dependencies or executable skills.
function exportGuides(destination) {
  const { entries, references } = checkedCatalog();
  const sensitive =
    /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-(?:proj-)?|gh[pousr]_|github_pat_)[a-z0-9_-]{18,}|\bBearer\s+[a-z0-9_.-]{12,}|\b(?:access[_-]?token|api[_-]?key|password|client[_-]?secret)["']?\s*[:=]\s*\S{8,}|\/(?:Users|home)\/[a-z0-9._-]+\//iu;
  if ([JSON.stringify(manifest), ...entries.values()].some((text) => sensitive.test(text)))
    throw Error('Review possible credentials or personal paths in the project guides before export.');
  const here = realpathSync(join(dir, '../..'));
  const dest = resolve(destination);
  const out = join(realpathSync(dirname(dest)), basename(dest));
  const local = relative(here, out);
  if (!local.startsWith('..' + sep) && !isAbsolute(local)) throw Error('Choose a new directory outside the project.');
  const roles = { owner: '站长', developer: '开发者', both: '站长和开发者' };
  const fence = String.fromCharCode(96).repeat(3);
  const docs = [
    '# Everme 项目技能指南',
    '',
    '站长、开发者和编程助手可以查找内置技能、查看示例并逐项核对参考资料。此包只供查阅，无需登录或联网。没有站点服务、个人技能、写作风格配置及凭据。文中涉及的站点工具、项目文档和业务脚本在完整源码或已授权的站长客户端中使用。',
    '',
    '## 按任务查找',
    '',
    '| 指南 | 适用对象 | 使用示例 |',
    '| --- | --- | --- |',
    ...manifest.map(
      (row) =>
        '| [' +
        row.title +
        '](.agents/skills/' +
        row.id +
        '/SKILL.md) | ' +
        roles[row.audience] +
        ' | ' +
        row.example.replaceAll('|', '&#124;') +
        ' |',
    ),
    '',
    '## 离线查询',
    '',
    '在本目录使用 Node.js 执行以下命令。目录中的 .agents 文件夹可能被文件管理器隐藏。',
    '',
    fence + 'sh',
    'node scripts/everme-skills.mjs check',
    'node scripts/everme-skills.mjs list --audience developer',
    'node scripts/everme-skills.mjs read everme-links',
    'node scripts/everme-skills.mjs read everme-links references/preview.md',
    fence,
    '',
    '先按任务读取所需说明，再按当前用户的授权决定是否操作。导入到后台时只接受单个 SKILL.md 文本。仅存在于完整项目的链接已标为源码路径。',
    '',
    '本包来自 Everme，沿用 Koimsurai/sora-to-ki v0.2.2 的 AGPL-3.0 许可。版权及许可见 [LICENSE](LICENSE)。',
    '',
  ].join('\n');
  const writer = regular(fileURLToPath(import.meta.url));
  const license = regular(join(here, 'LICENSE'));
  // An exclusive top-level directory prevents overwriting an existing export.
  mkdirSync(out, { mode: 0o700 });
  function add(name, text) {
    const path = join(out, name);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, text, { flag: 'wx', mode: 0o600 });
  }
  add('README.md', docs);
  add('LICENSE', license);
  add('scripts/everme-skills.mjs', writer);
  add('.agents/skills/catalog.json', JSON.stringify(manifest, null, 2) + '\n');
  for (const [name, content] of entries) {
    // Keep the original paths for bundled material. A source-only link is
    // printed as a location, not a broken or executable link in the export.
    const text = name.endsWith('.md')
      ? content.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, label, path) => {
          if (entries.has(join(dirname(name), path))) return match;
          return label + '（完整项目内 ' + path.replace(/^(\.\.\/)+/, '') + '）';
        })
      : content;
    add(join('.agents/skills', name), text);
  }
  output({ exported: true, skills: manifest.length, references });
}

function run(args) {
  const [action = 'list', ...options] = args;
  if (action === '--help') return console.log(usage);
  if (action === 'check' && !options.length) {
    const { references } = checkedCatalog();
    output({ valid: true, skills: manifest.length, references });
    return;
  }
  if (action === 'export' && options.length === 1 && options[0]) return exportGuides(options[0]);
  if (action === 'read' && (options.length === 1 || options.length === 2)) {
    const row = manifest.find((s) => s.id === options[0]);
    if (!row) throw Error('Unknown project skill.');
    const { doc } = inspect(row);
    process.stdout.write(options.length === 2 ? reference(row, options[1]) : doc);
    return;
  }
  if (action !== 'list' || options.length % 2 !== 0) throw Error(usage);
  let role = '',
    query = '';
  for (let i = 0; i < options.length; i += 2) {
    if (options[i] === '--audience' && ['owner', 'developer'].includes(options[i + 1])) role = options[i + 1];
    else if (options[i] === '--query') query = options[i + 1].toLowerCase().trim();
    else throw Error(usage);
  }
  const items = manifest.flatMap((row) => {
    if (role && row.audience !== 'both' && row.audience !== role) return [];
    const { description } = inspect(row);
    if (![row.id, row.title, description, row.topic, ...row.tools].join(' ').toLowerCase().includes(query)) return [];
    const { id, title, topic, audience, related, files } = row;
    return [{ id, title, description, topic, audience, related, files }];
  });
  output({ source: 'project', items });
}
try {
  run(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : usage);
  process.exitCode = 1;
}
