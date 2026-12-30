#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// One invocation, one JSON batch. The owner server alone opens the protected
// profile. Never let a source choose the site, MCP command, profile or schedule.
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { siteOrigin } from '../dist/profile.js';

const usage = [
  'node examples/upload.mjs [plan] < batch.json',
  'node examples/upload.mjs apply BATCH_ID < batch.json',
  'node examples/upload.mjs sync SCOPE [SCENE_ID] < batch.json',
  'Set KOIMSURAI_API_URL and KOIMSURAI_ENV_FILE. Use sync only for explicitly authorized inputs.',
].join('\n');
const output = (data, code = 0) => {
  process.exitCode = code;
  console.log(JSON.stringify(data));
};
async function readBatch() {
  let size = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) throw Error();
    chunks.push(chunk);
  }
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  if (!Array.isArray(data?.items) || !data.items.length || data.items.length > 20) throw Error();
  return data;
}
let stage = 'input';
async function main() {
  const [mode = 'plan', ...args] = process.argv.slice(2);
  if (mode === '--help') return console.log(usage);
  if (
    process.stdin.isTTY ||
    !(
      (mode === 'plan' && !args.length) ||
      (mode === 'apply' && args.length === 1 && /^[a-f0-9]{64}$/.test(args[0])) ||
      (mode === 'sync' && (args.length === 1 || (args.length === 2 && /^[a-f0-9]{32}$/.test(args[1]))))
    )
  )
    throw Error();
  const body = await readBatch();
  if (mode === 'sync' && (body.scene_id !== args[1] || body.items.some((i) => i?.source?.scope !== args[0])))
    return output({ error: 'outside_authorized_scope', writes: 0 }, 2);
  stage = 'connection';
  const origin = siteOrigin(process.env.KOIMSURAI_API_URL || '');
  const profile = process.env.KOIMSURAI_ENV_FILE || '';
  if (!isAbsolute(profile)) throw Error();
  const client = new Client({ name: 'everme-upload-example', version: '1.0.0' });
  async function call(name, params) {
    const result = await client.callTool({ name: 'everme_' + name, arguments: params }, undefined, { timeout: 180000 });
    if (result.isError || result.content?.[0]?.type !== 'text') throw Error();
    return JSON.parse(result.content[0].text);
  }
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL('../dist/assistant.js', import.meta.url)), 'codex', profile, origin],
        stderr: 'ignore',
      }),
    );
    const identity = await call('get_started', {});
    if (identity.role !== 'OWNER' || identity.site !== origin) throw Error();
    stage = 'preview';
    const plan = await call('plan_upload', body);
    const actions = plan.items.map(({ index, action, reason }) => ({ index, action, reason }));
    if (!plan.ready || !plan.confirmation) return output({ blocked: plan.blocked, writes: 0, actions }, 2);
    const { batch_id } = plan.confirmation;
    if (mode === 'plan') return output({ writes: 0, batch_id, actions, scene: plan.scene?.mode ?? null });
    if (mode === 'apply' && batch_id !== args[0]) return output({ error: 'preview_changed', writes: 0 }, 2);
    stage = 'submit';
    const report = await call('upload_resources', { ...body, confirmation: plan.confirmation });
    const saved = report.items.map(({ index, action }) => ({ index, action }));
    if (!report.verified || saved.length !== body.items.length)
      return output({ saved, check_index: report.check_index, next: 'check_source_receipts' }, 3);
    if (!body.scene_id) return output({ saved, scene: null });
    if (!report.scene?.verified) return output({ saved, next: 'check_scene' }, 4);
    const excluded = report.scene.placement
      .filter((row) => !row.included)
      .map(({ index, reason }) => ({ index, reason }));
    const { matched, appended } = report.scene;
    return output({ saved, scene: { matched, appended, excluded } }, excluded.length ? 4 : 0);
  } finally {
    await client.close().catch(() => undefined);
  }
}
main().catch(() => {
  // Unexpected transport loss can follow a successful commit. Never report it as zero writes.
  if (stage === 'submit') output({ error: 'unconfirmed', next: 'check_source_receipts' }, 3);
  else output({ error: stage, writes: 0 }, 2);
});
