// Opt-in extension to the disposable maintenance test. Never opens a user's
// Codex profile or installs a plugin into the active Codex session.
import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const standalone =
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).name === 'everme-maintain';
const exporter = fileURLToPath(
  new URL(
    standalone ? '../scripts/export-everme-codex.mjs' : '../../../scripts/export-everme-codex.mjs',
    import.meta.url,
  ),
);
const signer = fileURLToPath(new URL('../dist/harness.js', import.meta.url));
const uploader = fileURLToPath(new URL('../examples/upload.mjs', import.meta.url));
const example = (name) => JSON.parse(readFileSync(new URL('../examples/' + name, import.meta.url), 'utf8'));

export async function checkCodex({ origin, token }) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const dir = mkdtempSync(join(tmpdir(), 'everme-codex-'));
  const clients = [];
  const ownerFile = join(dir, 'owner.env');
  const senderFile = join(dir, 'sender.json');
  const batch = example('batch.json');
  function upload(args, body = batch, code = 0) {
    const result = spawnSync(process.execPath, [uploader, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: dir, KOIMSURAI_API_URL: origin, KOIMSURAI_ENV_FILE: ownerFile },
      input: typeof body === 'string' ? body : JSON.stringify(body),
      timeout: 30000,
    });
    for (const text of [result.stdout, result.stderr]) {
      for (const secret of [token, origin, ownerFile, ...batch.items.flatMap((i) => [i.content, i.source.external_id])])
        assert(!text.includes(secret));
    }
    assert.equal(result.status, code, 'upload example ' + (args[0] ?? 'default'));
    return JSON.parse(result.stdout);
  }
  function cli(command, args, home = dir, input) {
    return execFileSync(command, args, {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: join(home, '.codex') },
      input,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  }
  async function plugin(mode) {
    const home = join(dir, mode);
    const market = join(home, 'market');
    const profile = mode === 'owner' ? ownerFile : senderFile;
    const name = 'everme-' + mode;
    mkdirSync(join(home, '.codex'), { mode: 0o700, recursive: true });
    cli(process.execPath, [exporter, mode, market, profile], home);
    const manifest = readFileSync(join(market, 'plugins', name, '.mcp.json'), 'utf8');
    assert(
      !manifest.includes(token) &&
        !manifest.includes('ADMIN_PASSWORD') &&
        !manifest.includes(JSON.parse(readFileSync(senderFile, 'utf8')).key.d),
    );
    cli('codex', ['plugin', 'marketplace', 'add', market], home);
    cli('codex', ['plugin', 'add', name + '@' + name + '-local'], home);
    const servers = JSON.parse(cli('codex', ['mcp', 'list', '--json'], home)).filter((s) =>
      s.name.startsWith('everme'),
    );
    assert.equal(servers.length, 1);
    assert.equal(servers[0].name, name);
    assert.equal(servers[0].enabled, true);
    const { command, args } = servers[0].transport;
    const runtime = mode === 'owner' ? '../dist/assistant.js' : '../dist/harness.js';
    assert.equal(args[0], fileURLToPath(new URL(runtime, import.meta.url)));
    const client = new Client({ name: 'test-' + mode, version: '1.0.0' });
    clients.push(client);
    await client.connect(
      new StdioClientTransport({
        command,
        args,
        env: {
          HOME: home,
          KOIMSURAI_API_URL: 'http://127.0.0.1:1',
          KOIMSURAI_ADMIN_TOKEN: 'ignore-inherited-credentials',
        },
        stderr: 'pipe',
      }),
    );
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    if (mode === 'sender') {
      assert.deepEqual(names, ['everme_send_task_result']);
      assert.equal(client.getServerCapabilities().prompts, undefined);
    } else {
      assert.equal((await client.listPrompts()).prompts.length, 5);
      assert(
        [
          'plan_upload',
          'upload_resources',
          'get_upload',
          'list_uploads',
          'get_prompt',
          'export_scene_template',
          'plan_scene_from_template',
        ].every((n) => names.includes('everme_' + n)),
      );
      assert(
        names.includes('everme_get_inventory') &&
          names.includes('everme_save_scene') &&
          names.includes('everme_organize_resources'),
      );
      assert(names.includes('everme_list_skills') && names.includes('everme_get_skill'));
      assert(names.includes('everme_list_task_receipts') && names.includes('everme_read_task_result'));
      assert(!names.includes('everme_send_task_result') && !names.some((n) => /publish|delete/.test(n)));
    }
    return async (tool, params = {}, error = false) => {
      const result = await client.callTool({ name: 'everme_' + tool, arguments: params });
      assert.equal(Boolean(result.isError), error, mode + ' ' + tool);
      assert(!result.content[0].text.includes(token));
      return error ? result.content[0].text : JSON.parse(result.content[0].text);
    };
  }
  async function api(path, body, method = 'POST') {
    const response = await fetch(origin + '/api/admin/' + path, {
      method: method === 'PUT' ? 'PUT' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
    });
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    return response;
  }
  try {
    writeFileSync(ownerFile, 'KOIMSURAI_API_URL=' + origin + '\nKOIMSURAI_ADMIN_TOKEN=' + token + '\n', {
      mode: 0o600,
    });
    const sender = JSON.parse(cli(process.execPath, [signer, 'init', senderFile, origin]));
    assert.equal(statSync(senderFile).mode & 0o777, 0o600);
    assert.throws(() => cli(process.execPath, [signer, 'init', senderFile, origin]));
    assert.deepEqual(JSON.parse(cli(process.execPath, [signer, 'pair', senderFile])), sender);
    const owner = await plugin('owner'),
      send = await plugin('sender');
    assert.equal((await owner('get_started')).role, 'OWNER');
    const methods = await owner('list_skills', { audience: 'developer', q: 'everme-develop' });
    assert.equal(methods.items[0].id, 'everme-develop');
    assert.equal('instructions' in methods.items[0], false);
    const guide = await owner('get_skill', { id: 'everme-links' });
    assert.equal(guide.origin, 'project');
    assert(guide.instructions.includes('everme_get_resource'));
    const doc = { kind: 'document', title: 'Integration test', content: 'A private draft.' };
    const plan = await owner('plan_draft', doc);
    assert.equal(plan.writes, 0);
    const draft = await owner('create_draft', { ...doc, request_id: plan.request_id });
    assert(draft.verified);
    assert.equal((await owner('create_draft', { ...doc, request_id: plan.request_id })).key, draft.key);
    const update = { key: draft.key, revision: draft.revision, content: 'Edited.' };
    const saved = await owner('update_draft', update);
    assert(saved.verified);
    await owner('update_draft', update, true);
    assert.equal((await owner('get_resource', { key: draft.key, include_content: true })).content, update.content);
    assert.equal((await fetch(origin + '/api/resources/document/' + draft.key.split(':')[1])).status, 404);
    const category = await owner('ensure_category', { name: 'Plug-in test' });
    const organization = {
      action: 'category',
      items: [{ key: draft.key, revision: saved.revision }],
      category: category.name,
    };
    const previewOrg = await owner('plan_organization', organization);
    assert((await owner('organize_resources', { ...organization, confirmation: previewOrg.confirmation })).verified);
    const previewScene = await owner('plan_scene', {
      name: 'Test view',
      place: 'prairie',
      rule: { category_id: category.id },
    });
    const savedScene = await owner('save_scene', previewScene.save);
    assert.equal((await owner('get_scene', { id: savedScene.scene.id })).items[0].key, draft.key);
    const inventory = await owner('get_inventory');
    assert.deepEqual(
      inventory.scene_filters.find((item) => item.id === savedScene.scene.id),
      {
        id: savedScene.scene.id,
        category_id: category.id,
        tag_ids: [],
      },
    );
    assert(inventory.kinds.every((row) => Number.isInteger(row.uncategorized_drafts)));
    const scope = batch.items[0].source.scope;
    const check = () => owner('get_upload', batch.items[0].source);
    const initial = upload([]);
    assert.equal(initial.writes, 0);
    assert.deepEqual(
      initial.actions.map((v) => v.action),
      ['create', 'create'],
    );
    assert.match(initial.batch_id, /^[0-9a-f]{64}$/);
    assert.equal(upload(['plan'], 'bad input', 2).writes, 0);
    assert.equal(upload(['plan'], { ...batch, target: origin }, 2).writes, 0);
    assert.equal(upload(['apply', '0'.repeat(64)], batch, 2).error, 'preview_changed');
    assert.equal(upload(['sync', 'another'], batch, 2).writes, 0);
    const sceneId = savedScene.scene.id;
    const withScene = { ...batch, scene_id: sceneId };
    assert.equal(upload(['sync', scope], withScene, 2).writes, 0);
    assert.equal(upload(['sync', scope, sceneId], batch, 2).writes, 0);
    const multi = structuredClone(batch);
    multi.items[1].source.scope = 'another';
    assert.equal(upload(['sync', scope], multi, 2).writes, 0);
    assert.equal((await check()).found, false);
    assert.equal(upload(['apply', initial.batch_id]).saved.length, 2);
    assert(upload(['sync', scope]).saved.every((i) => i.action === 'unchanged'));
    const missed = upload(['sync', scope, sceneId], withScene, 4);
    assert.equal(missed.scene.matched, 0);
    assert.equal(missed.scene.excluded.length, 2);
    const newer = structuredClone(withScene);
    for (const row of newer.items) {
      row.category = category.name;
      row.source_version++;
    }
    const updated = upload(['sync', scope, sceneId], newer);
    assert.equal(updated.scene.matched, 2);
    assert(updated.saved.every((i) => i.action === 'update'));
    assert.equal((await owner('get_scene', { id: sceneId })).total, 3);
    const { key, revision } = (await check()).receipt;
    await owner('update_draft', { key, revision, content: 'Edited by the owner.' });
    assert.equal(upload(['sync', scope, sceneId], newer, 2).blocked, 'source_conflict');
    assert.equal((await check()).receipt.state, 'edited');
    const empty = await owner('plan_scene_from_template', {
      name: 'Unbound',
      template: example('shore.scene.json'),
      bindings: { keys: [] },
    });
    assert.equal(empty.total, 0);
    const template = example('collection.scene.json');
    const rulePlan = await owner('plan_scene_from_template', {
      name: 'Collection',
      template,
      bindings: { category_id: category.id },
    });
    assert.equal(rulePlan.total, 3);
    template.rule.category = 'all';
    const open = { name: 'All', template, bindings: {} };
    await owner('plan_scene_from_template', open, true);
    assert.equal((await owner('plan_scene_from_template', { ...open, bindings: { allow_all: true } })).writes, 0);
    console.log(
      'PASS example runner: private previews, pinned scope and scene, replay, rule inclusion, edit stop, both templates',
    );
    await send('get_scene', { id: savedScene.scene.id }, true);
    const daily = {
      source: 'https://chatgpt.com/c/11111111-2222-4333-8444-555555555555',
      text: '【今日总结｜2026-01-03｜正式 v1】\n自由整理的私人总结。',
    };
    await send('preview_daily_review', daily, true);
    await owner('preview_daily_review', { ...daily, source: daily.source.replace('11111111', '22222222') }, true);
    const preview = await owner('preview_daily_review', daily);
    assert.equal(preview.writes, 0);
    assert.equal(preview.action, 'create');
    assert(!JSON.stringify(preview).includes('私人总结'));
    const verified = {
      ...daily,
      day: preview.day,
      source_version: preview.source_version,
      expected_revision: preview.expected_revision,
      preview_id: preview.preview_id,
    };
    await owner('import_daily_review', { ...verified, text: daily.text + ' changed before save' }, true);
    assert((await owner('import_daily_review', verified)).verified);
    assert.equal((await owner('import_daily_review', verified)).action, 'reuse');
    await owner('import_daily_review', { ...verified, text: daily.text + ' changed' }, true);
    const payload = {
      eventId: 'lab_128',
      outcome: 'failure',
      title: 'Fixture alert',
      message: '<script>untrusted()</script>',
    };
    await send('list_resources', {}, true);
    await send('list_task_receipts', {}, true);
    await send('send_task_result', { ...payload, url: origin }, true);
    assert.match(await send('send_task_result', payload, true), /401/);
    const result = await api('task-sources', { name: 'Test source', pairingCode: sender.pairingCode });
    assert.equal(result.status, 201);
    const source = await result.json();
    assert.equal(source.id, sender.sourceId);
    const receipt = await send('send_task_result', payload);
    assert(!receipt.duplicate);
    const again = JSON.parse(cli(process.execPath, [signer, 'send', senderFile], dir, JSON.stringify(payload)));
    assert(again.duplicate);
    assert.equal(again.receivedAt, receipt.receivedAt);
    assert.match(await send('send_task_result', { ...payload, title: 'Changed' }, true), /409/);
    await send('send_task_result', { ...payload, eventId: 'lab_129', outcome: 'success' });
    const list = await owner('list_task_receipts');
    assert.equal(list.total, 2);
    assert.equal(list.unread, 1);
    assert(!JSON.stringify(list).includes('untrusted') && !JSON.stringify(list).includes('Fixture alert'));
    assert(!list.receipts[0].has_content);
    assert.equal(list.receipts[1].event_id, receipt.eventId);
    assert.equal(list.receipts[1].received_at, receipt.receivedAt);
    const detail = await owner('read_task_result', { id: list.receipts[1].id });
    assert.equal(detail.untrusted_data.message, payload.message);
    assert.equal((await owner('list_task_receipts', { unread_only: true })).total, 1);
    assert.equal(
      (
        await api(
          'task-sources/' + source.id,
          { revision: source.revision, includeSuccess: false, revoke: true },
          'PUT',
        )
      ).status,
      204,
    );
    assert.match(await send('send_task_result', { ...payload, eventId: 'lab_130' }, true), /401/);
    console.log('PASS two isolated Codex installs, owner draft and receipt tools, signed sender, retry, revocation');
  } finally {
    await Promise.allSettled(clients.map((client) => client.close()));
    rmSync(dir, { recursive: true, force: true });
  }
}
