// Run against a disposable, empty backend. Never read workstation credentials.
import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { checkRecordings } from './recordings.mjs';
import { checkUploads } from './uploads.mjs';

const server = fileURLToPath(new URL('../dist/assistant.js', import.meta.url));
const name = 'everme-maintenance-' + randomUUID();
const auth = { ADMIN_USERNAME: 'fixture', ADMIN_PASSWORD: randomBytes(24).toString('hex') };
const env = {
  ...auth,
  JWT_SECRET: randomBytes(48).toString('hex'),
  AI_CONFIG_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  BIND_ADDR: '0.0.0.0:3002',
  DATABASE_URL: 'sqlite:///tmp/empty.sqlite',
  SITE_URL: 'http://localhost',
  EVERME_DAILY_CONVERSATION_ID: '11111111-2222-4333-8444-555555555555',
  GEOIP_DOWNLOAD: '0',
  ENABLE_SIMKL_SYNC: '0',
  ENABLE_BAHAMUT_SYNC: '0',
  ENABLE_TW_ISBN_SYNC: '0',
};
function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', env: { ...process.env, ...env } }).trim();
}
const client = new Client({ name: 'isolated-owner', version: '1.0.0' });
let calls = 0;
async function run(name, args = {}, expectError = false) {
  const result = await client.callTool({ name, arguments: args });
  calls++;
  assert.equal(!!result.isError, expectError, name + ' ' + result.content[0].text.slice(0, 200));
  return expectError ? result.content[0].text : JSON.parse(result.content[0].text);
}
docker(
  'run',
  '-d',
  '--name',
  name,
  '--rm',
  '--pull',
  'never',
  '-p',
  '127.0.0.1::3002',
  ...Object.keys(env).flatMap((k) => ['-e', k]),
  process.env.EVERME_TEST_BACKEND_IMAGE || 'everme/backend:local',
);
try {
  const origin = 'http://' + docker('port', name, '3002/tcp');
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(origin + '/api/health')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await pause(250);
  }
  const login = await fetch(origin + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: auth.ADMIN_USERNAME, password: auth.ADMIN_PASSWORD }),
  });
  assert(login.ok);
  const { token } = await login.json();
  assert(token);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [server, 'mcp'],
    env: {
      KOIMSURAI_API_URL: origin,
      KOIMSURAI_ADMIN_TOKEN: token,
      ...(process.env.EVERME_TEST_ASR_HOME ? { EVERME_ASR_HOME: process.env.EVERME_TEST_ASR_HOME } : {}),
    },
    stderr: 'pipe',
  });
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.match(client.getInstructions(), /everme_get_started/);
  assert(!tools.some((t) => /publish|delete|set_status|withdraw|gallery_sync/.test(t.name)));
  const welcome = await run('everme_get_started');
  assert.equal(welcome.destinations.skills, '/admin/skills');
  const directory = await run('everme_list_skills');
  assert(directory.items.some((item) => item.id === 'everme-links'));
  assert(directory.items.every((item) => !('instructions' in item)));
  const developers = await run('everme_list_skills', { audience: 'developer', q: 'everme-develop' });
  assert.deepEqual(
    developers.items.map((s) => s.id),
    ['everme-develop'],
  );
  for (const item of directory.items) {
    const detail = await run('everme_get_skill', { id: item.id });
    assert.equal(detail.origin, 'project');
    assert(detail.instructions.length > 0);
    for (const tool of detail.suggested_tools)
      assert(
        tools.some((candidate) => candidate.name === tool),
        tool,
      );
    for (const reference of detail.references) {
      const file = await run('everme_get_skill', { id: item.id, reference });
      assert.equal(file.reference, reference);
      assert(file.content.length > 0);
      assert(!('instructions' in file));
    }
  }
  await run('everme_get_skill', { id: '../site' }, true);
  await run('everme_get_skill', { id: 'everme-links', reference: 'references/unknown.md' }, true);
  await run('everme_get_skill', { id: 'everme-links', assistant: false }, true);
  const guide = {
    profile: {
      id: 'case-guide',
      title: 'Guide',
      description: 'Read with consent',
      topic: 'development',
      audience: 'both',
      input: '',
      output: '',
      example: '',
      related: ['everme-develop'],
      enabled: true,
      assistant: false,
    },
    instructions: 'Synthetic private instruction',
  };
  const changeGuide = async (method, expected_revision) => {
    const url = origin + '/api/admin/skills' + (method === 'POST' ? '' : '/case-guide');
    const save = await fetch(url, {
      method: method === 'POST' ? 'POST' : 'PUT',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ expected_revision, skill: guide }),
    });
    assert.equal(save.status, 200);
    assert.equal((await save.json()).revision, expected_revision + 1);
  };
  await changeGuide('POST', 0);
  assert.equal((await run('everme_list_skills', { q: 'case-guide' })).total, 0);
  await run('everme_get_skill', { id: 'case-guide' }, true);
  guide.profile.assistant = true;
  await changeGuide('PUT', 1);
  const shared = await run('everme_get_skill', { id: 'case-guide' });
  assert.equal(shared.instructions, guide.instructions);
  assert.equal(shared.origin, 'owner');
  guide.profile.enabled = false;
  await changeGuide('PUT', 2);
  await run('everme_get_skill', { id: 'case-guide' }, true);
  assert.equal(welcome.resources, 0);
  assert.equal(welcome.site, origin);
  assert.equal(new URL(welcome.destinations.daily, origin).searchParams.get('edition'), 'private');
  await run(
    'everme_create_draft',
    { kind: 'document', title: 'No', content: 'Denied', status: 'published', request_id: randomUUID() },
    true,
  );
  await run('koimsurai_set_post_status', { status: 'published', id: 1 }, true);
  const rows = [];
  for (const item of [
    { kind: 'document', title: 'Ocean notes', content: 'A field recording', tags: ['audio', 'coast'] },
    { kind: 'thought', content: 'A track', media: { kind: 'track', title: 'Test score' }, tags: ['audio'] },
    { kind: 'resource', title: 'Book', entry: { kind: 'book' } },
  ]) {
    const plan = await run('everme_plan_draft', item);
    assert.equal(plan.writes, 0);
    const input = { ...item, request_id: plan.request_id };
    const result = await run('everme_create_draft', input);
    assert(result.verified);
    assert.equal(result.status, 'draft');
    assert.equal((await run('everme_create_draft', input)).key, result.key);
    assert.match(await run('everme_create_draft', { ...input, tags: ['different'] }, true), /409/);
    rows.push(result);
  }
  const [doc, thought] = rows;
  assert.equal((await run('everme_list_resources')).total, 3);
  for (const [tag_mode, total] of [
    ['all', 1],
    ['any', 2],
  ]) {
    for (const tool of ['everme_list_resources', 'everme_find_place_sources']) {
      const result = await run(tool, { tags: ['coast', 'audio'], tag_mode });
      assert.equal(result.total, total, tool + ' tag_mode ' + tag_mode);
    }
  }
  assert.equal((await run('everme_find_place_sources', { media: 'music' })).total, 1);
  const { tags } = await run('everme_list_labels');
  const defaults = await run('everme_read_private_source', { place: 'coast' });
  await run('everme_save_private_source', {
    ...defaults,
    place: 'coast',
    tag_ids: tags.map((tag) => tag.id),
    match_any: true,
  });
  await run('everme_save_private_source', { ...defaults, place: 'coast' }, true);
  assert.equal((await run('everme_read_private_place', { place: 'coast' })).config.items.length, 0);
  for (const [place, row] of [
    ['coast', doc],
    ['saturn', doc],
    ['comet', thought],
  ]) {
    const items = [row.reference];
    const plan = await run('everme_plan_private_place', { place, items });
    assert.equal(plan.applied, false);
    assert.equal(plan.unavailable.length, 0);
    const write = await run('everme_save_private_place', { place, items, revision: plan.revision });
    assert.equal(write.applied, true);
    await run('everme_save_private_place', { place, items, revision: plan.revision }, true);
    assert.equal((await run('everme_plan_private_place', { place, items })).changed, false);
  }
  const links = [
    {
      from: { scene: 'coast', reference: doc.reference },
      to: { scene: 'comet', reference: thought.reference },
      caption: 'A recording becomes a track',
    },
  ];
  const plans = await run('everme_plan_private_connections', { links });
  await run('everme_save_private_connections', { links, revision: plans.revision });
  assert.equal((await run('everme_read_private_connections')).config.links.length, 1);
  const edit = { key: doc.key, revision: doc.revision, title: 'Updated', tags: ['audio', 'coast', 'photo'] };
  const changed = await run('everme_update_draft', edit);
  assert.equal(changed.key, doc.key);
  await run('everme_update_draft', edit, true);
  const reread = await run('everme_get_resource', { key: doc.key, include_content: true });
  assert.equal(reread.content, 'A field recording');
  assert.equal(reread.tags.length, 3);
  for (const place of ['coast', 'saturn']) {
    const result = await run('everme_read_private_place', { place });
    assert.equal(result.resolved[0].title, 'Updated');
    assert.equal(new URL(result.preview, origin).searchParams.get('field'), place === 'saturn' ? 'stars' : null);
    const publicArea = await fetch(origin + '/api/pages/places/' + place);
    assert(publicArea.ok);
    assert.deepEqual(await publicArea.json(), []);
  }
  assert.equal((await fetch(origin + '/api/admin/resources')).status, 401);
  const usage = await run('everme_get_resource', { key: doc.key });
  assert.deepEqual(
    usage.used_by
      .filter((u) => u.edition === 'private')
      .map((u) => u.scene)
      .sort(),
    ['coast', 'saturn'],
  );
  assert.equal(usage.has_unpublished_changes, false);
  const extra = await run('everme_ensure_tag', { name: 'samples' });
  assert(extra.created);
  assert.equal((await run('everme_ensure_tag', { name: 'samples' })).created, false);
  const book = rows[2];
  const updatedBook = await run('everme_update_draft', {
    key: book.key,
    revision: book.revision,
    title: 'A new title',
    tags: ['samples'],
  });
  assert.equal(updatedBook.title, 'A new title');
  const upload = await run('everme_stage_image', {
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    alt: 'fixture',
  });
  assert.equal((await fetch(origin + upload.image.url)).status, 404);
  const image = { kind: 'image', title: 'Private image', image_url: upload.image.url, tags: ['coast'] };
  const preview = await run('everme_plan_draft', image);
  const asset = await run('everme_create_draft', { ...image, request_id: preview.request_id });
  assert.equal(asset.reference, null);
  const updatedImage = await run('everme_update_draft', {
    key: asset.key,
    revision: asset.revision,
    title: 'A new image name',
    tags: ['samples'],
  });
  assert.equal(updatedImage.title, 'A new image name');
  assert.equal(
    (await run('everme_get_resource', { key: asset.key, include_content: true })).image_url,
    upload.image.url,
  );
  const edited = await run('everme_update_draft', {
    key: thought.key,
    revision: thought.revision,
    images: [upload.image],
    media: { kind: 'playlist', title: 'Test playlist' },
  });
  const card = await run('everme_get_resource', { key: edited.key, include_content: true });
  assert.equal(card.media.title, 'Test playlist');
  assert.equal(card.images.length, 1);
  assert.equal((await fetch(origin + upload.image.url)).status, 404);
  await run('everme_stage_image', { data: 'invalid input' }, true);
  await run('everme_update_draft', { key: thought.key, revision: edited.revision, status: 'published' }, true);
  const seed = await fetch(origin + '/api/admin/projects', {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: 0, projects: [{ id: 'example', name: 'Sample project' }] }),
  });
  assert(seed.ok);
  const project = { id: 'example', appendEvents: [{ occurred: '2025', fact: 'Private draft', source: 'Fixture' }] };
  const notebook = await run('everme_plan_project_notebook', project);
  await run('everme_update_project_notebook', { ...project, revision: notebook.revision });
  assert.equal((await run('everme_read_project_notebook', { id: project.id })).facts.events.length, 1);
  assert.equal((await run('everme_plan_project_notebook', project)).changed, false);
  assert.equal((await fetch(origin + '/api/pages/products')).status, 200);
  assert(!(await (await fetch(origin + '/api/pages/products')).text()).includes('Private draft'));
  const note = { title: 'Across the water', content: 'Private scene note 744', places: ['valley', 'prairie'] };
  const before = await run('everme_get_started');
  const first = await run('everme_plan_note', note);
  assert.equal(first.writes, 0);
  assert.equal(first.document, 'create');
  assert.equal((await run('everme_get_started')).resources, before.resources);
  const save = { ...note, confirmation: first.confirmation };
  await run('everme_save_note', { ...save, places: ['coast'] }, true);
  await run('everme_save_note', { ...save, content: 'Changed after plan' }, true);
  await run('everme_save_note', { ...save, visibility: 'public' }, true);
  const sceneNote = await run('everme_save_note', save);
  assert(sceneNote.verified && sceneNote.visibility === 'private');
  assert.equal(sceneNote.locations.length, 2);
  const again = await run('everme_save_note', save);
  assert(again.reused && again.verified && again.key === sceneNote.key);
  assert.deepEqual(
    again.locations.map((v) => v.revision),
    sceneNote.locations.map((v) => v.revision),
  );
  assert.equal((await run('everme_get_started')).resources, before.resources + 1);
  for (const place of note.places) {
    const here = await run('everme_read_private_place', { place });
    assert.deepEqual(
      here.config.items.filter((x) => x.kind === 'document' && x.id === sceneNote.reference.id),
      [sceneNote.reference],
    );
    const publicPlace = await fetch(origin + '/api/pages/places/' + place);
    assert.equal(publicPlace.status, 200);
    assert(!(await publicPlace.text()).includes(note.title));
  }
  await run('everme_plan_note', { ...note, content: 'Same title, other draft' }, true);
  const revisit = { ...note, places: ['saturn', 'blackhole'] };
  const { confirmation, locations } = await run('everme_plan_note', revisit);
  assert.deepEqual(
    locations.map((entry) => new URL(entry.preview, origin).searchParams.get('field')),
    ['stars', 'library'],
  );
  const seen = await run('everme_save_note', { ...revisit, confirmation });
  assert(seen.verified && seen.reused && seen.key === sceneNote.key);
  const second = { ...note, title: 'Version boundary', places: ['alpine'] };
  const pending = await run('everme_plan_note', second);
  const add = { place: 'alpine', items: [sceneNote.reference] };
  const changes = await run('everme_plan_private_place', add);
  await run('everme_save_private_place', { ...add, revision: changes.revision });
  await run('everme_save_note', { ...second, confirmation: pending.confirmation }, true);
  assert.equal((await run('everme_get_started')).resources, before.resources + 1);
  const unplaced = { ...second, places: [] };
  const loose = await run('everme_plan_note', unplaced);
  const receipt = await run('everme_save_note', { ...unplaced, confirmation: loose.confirmation });
  assert(receipt.verified && !receipt.locations.length);
  assert(!JSON.stringify(receipt).includes(note.content));
  await checkRecordings({ run, server, origin, token });
  const parent = await run('everme_ensure_category', { name: 'Visits' });
  assert(parent.created && parent.verified);
  const child = await run('everme_ensure_category', { name: 'Field notes', parent_id: parent.id });
  assert.equal((await run('everme_ensure_category', { name: 'Field notes', parent_id: parent.id })).created, false);
  await run('everme_ensure_category', { name: 'Field notes' }, true);
  await run('everme_ensure_category', { name: 'Wrong parent', parent_id: 999999 }, true);
  const studio = await run('everme_list_scenes');
  assert.equal(studio.looks['look-night-drift'].place, 'coast');
  const proposal = {
    name: 'Window onto the sea',
    place: 'coast',
    look: 'look-night-drift',
    rule: { category_id: parent.id, tag_ids: [extra.id] },
  };
  const planScene = await run('everme_plan_scene', proposal);
  assert.equal(planScene.items.length, 0);
  assert.equal((await run('everme_list_scenes')).scenes.length, 0);
  await run('everme_save_scene', { ...planScene.save, scene: { ...planScene.save.scene, name: 'Changed' } }, true);
  const stored = await run('everme_save_scene', planScene.save);
  assert(stored.verified && stored.applied && stored.selection_current);
  assert.equal((await run('everme_save_scene', planScene.save)).applied, false);
  const readScene = () => run('everme_get_scene', { id: stored.scene.id });
  const field = {
    title: 'By the shore',
    content: 'One synthetic draft',
    places: [],
    category: child.name,
    tags: ['samples'],
  };
  const fieldPlan = await run('everme_plan_note', field);
  await run('everme_save_note', { ...field, confirmation: fieldPlan.confirmation, category: parent.name }, true);
  await run('everme_plan_note', { ...field, tags: ['No such tag'] }, true);
  const fieldDraft = await run('everme_save_note', { ...field, confirmation: fieldPlan.confirmation });
  assert.equal(fieldDraft.category, child.name);
  assert.equal(fieldDraft.verified, true);
  assert.equal((await readScene()).items[0].key, fieldDraft.key);
  await run('everme_plan_note', { ...field, category: parent.name }, true);
  const types = ['recording', 'resource', 'image', 'thought', 'document'];
  const items = await Promise.all(
    types.map(async (kind) => {
      const entry = (await run('everme_list_resources', { kind, status: 'draft', page_size: 1 })).items[0];
      return { key: entry.key, revision: entry.revision };
    }),
  );
  const arranged = await run('everme_plan_scene', {
    name: 'In my own order',
    place: 'valley',
    keys: items.map((item) => item.key),
  });
  const categorize = { items, action: 'category', category: child.name };
  const orgPreview = await run('everme_plan_organization', categorize);
  assert.equal(orgPreview.writes, 0);
  assert.equal(orgPreview.changes.length, 5);
  await run(
    'everme_organize_resources',
    { ...categorize, category: parent.name, confirmation: orgPreview.confirmation },
    true,
  );
  const organized = await run('everme_organize_resources', { ...categorize, confirmation: orgPreview.confirmation });
  assert(organized.verified && organized.updated >= 4);
  await run('everme_save_scene', arranged.save, true);
  const latest = organized.changes.map(({ key, revision }) => ({ key, revision }));
  const same = { ...categorize, items: latest };
  const noChange = await run('everme_plan_organization', same);
  assert.equal((await run('everme_organize_resources', { ...same, confirmation: noChange.confirmation })).updated, 0);
  const tagsToAdd = { items: latest, action: 'add_tags', tags: ['samples'] };
  const labelsPreview = await run('everme_plan_organization', tagsToAdd);
  const labeled = await run('everme_organize_resources', { ...tagsToAdd, confirmation: labelsPreview.confirmation });
  assert(labeled.verified);
  assert((await readScene()).items.length >= 5);
  const ordered = await run('everme_plan_scene', arranged.scene);
  const selected = await run('everme_save_scene', ordered.save);
  assert.deepEqual(
    selected.items.map((r) => r.key),
    items.map((r) => r.key),
  );
  const references = (await run('everme_get_resource', { key: items[0].key })).used_by;
  assert(references.some((r) => r.scene_id === selected.scene.id && r.admin_path === selected.admin_path));
  const report = await run('everme_get_inventory');
  assert.deepEqual(
    report.scene_filters.find((r) => r.id === stored.scene.id),
    { id: stored.scene.id, category_id: parent.id, tag_ids: [extra.id] },
  );
  assert(!report.scene_filters.some((r) => r.id === selected.scene.id));
  await run('everme_plan_scene', { ...proposal, summary: 'api_key=not-a-real-key' }, true);
  await run('everme_ensure_category', { name: 'password=synthetic-example' }, true);
  assert(report.categories.find((c) => c.id === parent.id).total >= 5);
  assert.equal(report.categories.find((c) => c.id === parent.id).direct, 0);
  const draftsToFile = await run('everme_list_resources', { category: 0, status: 'draft' });
  assert.equal(
    draftsToFile.total,
    report.kinds.reduce((n, k) => n + k.uncategorized_drafts, 0),
  );
  assert(draftsToFile.items.every((item) => item.status === 'draft'));
  assert.equal(
    report.total,
    report.categories.reduce((n, category) => n + category.direct, 0) +
      report.kinds.reduce((n, k) => n + k.uncategorized, 0),
  );
  const revA = await run('everme_plan_scene', { ...selected.scene, name: 'Revised' });
  const revB = await run('everme_plan_scene', { ...selected.scene, name: 'Late arrival' });
  assert.equal((await run('everme_save_scene', revA.save)).scene.revision, 2);
  await run('everme_save_scene', revB.save, true);
  await run('everme_plan_scene', { ...proposal, keys: [items[0].key] }, true);
  await run('everme_plan_scene', { ...proposal, look: 'look-forest' }, true);
  await run('everme_plan_scene', { ...proposal, published: true }, true);
  assert.equal((await fetch(origin + '/api/admin/scenes/' + stored.scene.id)).status, 401);
  await run(
    'everme_plan_draft',
    { kind: 'resource', title: 'Unknown path', entry: { kind: 'book' }, category: 'No such category' },
    true,
  );
  const incoming = {
    kind: 'resource',
    title: 'Second bookmark',
    entry: { kind: 'book' },
    category: child.name,
    tags: ['samples'],
  };
  const intakePlan = await run('everme_plan_draft', incoming);
  const intake = await run('everme_create_draft', { ...incoming, request_id: intakePlan.request_id });
  assert.equal(intake.category, child.name);
  assert.equal((await run('everme_create_draft', { ...incoming, request_id: intakePlan.request_id })).key, intake.key);
  assert((await readScene()).items.some((r) => r.key === intake.key));
  for (const kind of ['image', 'resource', 'recording']) {
    const row = (await run('everme_list_resources', { kind, status: 'draft' })).items[0];
    const tool = kind === 'recording' ? 'everme_annotate_recording' : 'everme_update_draft';
    const cleared = await run(tool, { key: row.key, revision: row.revision, category: null });
    assert(cleared.verified);
    assert.equal(cleared.category, null);
    const put = await run(tool, { key: row.key, revision: cleared.revision, category: child.name });
    assert.equal(put.category, child.name);
    assert.equal((await run('everme_get_resource', { key: row.key })).category, child.name);
  }
  await checkUploads(client, run, origin, token);
  if (process.env.EVERME_TEST_CODEX === '1') {
    const { checkCodex } = await import('./codex.mjs');
    await checkCodex({ origin, token });
  }
  console.log('PASS', tools.length, 'tools,', calls, 'real MCP calls, no public content');
} finally {
  try {
    await client.close();
  } finally {
    docker('stop', '-t', '1', name);
  }
}
