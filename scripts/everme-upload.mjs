#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { tsImport } from 'tsx/esm/api';

const usage = `上传到 Everme 后台草稿
  node scripts/everme-upload.mjs FILE.md [--title 标题]
  node scripts/everme-upload.mjs FILE.mdx
  node scripts/everme-upload.mjs - --title 标题 [--format markdown|mdx]

默认连接 http://127.0.0.1:14998，远端通过 KOIMSURAI_API_URL 和该站点的凭据指定。`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { title: { type: 'string' }, format: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return console.log(usage);
  if (positionals.length !== 1) throw new Error(usage);
  const [file] = positionals;
  const stdin = file === '-';
  const ext = extname(file).toLowerCase();
  if (!stdin && !['.md', '.markdown', '.mdx'].includes(ext)) {
    throw new Error('请先将文档转换为 Markdown（.md）或 Everme 受控组件（.mdx）。');
  }
  const format = values.format ?? (ext === '.mdx' ? 'mdx' : 'markdown');
  if (!['markdown', 'mdx'].includes(format) || (!stdin && (format === 'mdx') !== (ext === '.mdx'))) {
    throw new Error('文件格式与扩展名必须一致。标准输入可指定 --format markdown 或 mdx。');
  }

  const { importDocument, MAX_DOCUMENT_BYTES } = await tsImport(
    '../packages/mcp-server/src/import-document.ts',
    import.meta.url,
  );
  const chunks = [];
  let size = 0;
  for await (const chunk of stdin ? process.stdin : createReadStream(file)) {
    size += chunk.length;
    if (size > MAX_DOCUMENT_BYTES) throw new Error('文档上限为 512 KiB。');
    chunks.push(chunk);
  }
  const content = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
  const firstHeading = /^#[ \t]+([^\r\n]+)/.exec(content.trimStart())?.[1].trim();
  const title = values.title ?? firstHeading ?? (stdin ? '' : basename(file, extname(file)));
  const { ApiClient } = await tsImport('../packages/mcp-server/src/api.ts', import.meta.url);
  const { apiConnection } = await tsImport('../packages/mcp-server/src/credentials.ts', import.meta.url);
  const config = apiConnection('http://127.0.0.1:14998', fileURLToPath(new URL('../.env.backend', import.meta.url)));
  const result = await importDocument(new ApiClient(config), { title, content, format });
  console.log(JSON.stringify({ ...result, edit_url: new URL(result.edit_path, config.baseUrl).href }));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
