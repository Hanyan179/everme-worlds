#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { tsImport } from 'tsx/esm/api';

try {
  const [file, ...extra] = process.argv.slice(2);
  const extension = file ? extname(file).toLowerCase() : '';
  if (!file || extra.length || !['.md', '.markdown', '.mdx'].includes(extension)) {
    throw new Error('用法：node validate-draft.mjs <正文.md|正文.mdx>');
  }
  const content = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(file));
  if (!content.trim()) throw new Error('正文不能为空。');
  const { validateContent } = await tsImport('../../../../packages/mcp-server/src/validate.ts', import.meta.url);
  const result = await validateContent(content, extension === '.mdx' ? 'mdx' : 'markdown');
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
