// Exercises only the disposable backend and MCP client provided by maintenance.mjs.
import { strict as assert } from 'node:assert';
import { ApiClient } from '../dist/api.js';
import { maintenanceTools } from '../dist/maintenance.js';
import { attachReview } from '../dist/films.js';
import { Readable } from 'node:stream';

export async function checkUploads(client, run, origin, token) {
  const owner = (name, body = {}, bad = false) => run('everme_' + name, body, bad);
  const guides = await client.listPrompts();
  assert.deepEqual(guides.prompts, (await owner('get_prompt')).prompts);
  assert.equal(guides.prompts.length, 5);
  const intro = await owner('get_started');
  assert.deepEqual(
    intro.prompts,
    guides.prompts.map(({ name }) => name),
  );
  assert.equal(intro.destinations.uploads, '/admin/integrations?view=uploads');
  for (const guide of guides.prompts) {
    const native = await client.getPrompt({ name: guide.name });
    assert.deepEqual(native, await owner('get_prompt', { name: guide.name }));
    const text = native.messages[0].content.text;
    assert(!text.includes(origin) && !text.includes('\\n') && text.includes('\n'));
  }
  await assert.rejects(client.getPrompt({ name: 'does-not-exist' }));
  await assert.rejects(client.getPrompt({ name: 'everme_capture', arguments: { scope: 'private/path' } }));
  await assert.rejects(client.getPrompt({ name: 'everme_capture', arguments: { url: 'https://example.org' } }));
  const scene = async (params) => owner('save_scene', (await owner('plan_scene', params)).save);
  const folder = await owner('ensure_category', { name: 'Transfer test' });
  const tag = await owner('ensure_tag', { name: 'Transfer label' });
  const original = await scene({
    name: 'Private-only name',
    summary: 'No exports of this sentence',
    place: 'coast',
    look: 'look-night-drift',
    rule: { category_id: folder.id, tag_ids: [tag.id], q: 'Shoreline', limit: 7 },
  });
  const dest = original.scene.id;
  const capture = await client.getPrompt({ name: 'everme_capture', arguments: { scope: 'fieldwork', scene_id: dest } });
  assert(capture.messages[0].content.text.includes(dest));
  assert(!capture.messages[0].content.text.includes('Private-only'));
  const exported = await owner('export_scene_template', { id: dest });
  assert.equal(exported.writes, 0);
  const { template } = exported;
  assert.deepEqual(template, {
    format: 'everme.scene.v1',
    place: 'coast',
    look: 'look-night-drift',
    rule: {
      category: 'local',
      keyword: true,
      tag_count: 1,
      untagged: false,
      match_any: false,
      kind: '',
      media: '',
      status: '',
      limit: 7,
    },
  });
  const bindings = { category_id: folder.id, tag_ids: [tag.id], q: 'Shoreline' };
  for (const bad of [
    { ...bindings, category_id: undefined },
    { ...bindings, q: undefined },
    { ...bindings, tag_ids: [] },
    { ...bindings, keys: ['document:1'] },
  ]) {
    await owner('plan_scene_from_template', { name: 'New', template, bindings: bad }, true);
  }
  for (const bad of [
    { ...template, keys: [] },
    { ...template, look: 'look-missing' },
    { ...template, rule: { ...template.rule, q: 'Injected' } },
    { ...template, place: 'valley' },
  ])
    await owner('plan_scene_from_template', { name: 'Copy', template: bad, bindings }, true);
  const proposed = await owner('plan_scene_from_template', { name: 'My beach', template, bindings });
  assert.equal(proposed.writes, 0);
  assert.notEqual(proposed.scene.id, dest);
  assert.equal(proposed.scene.revision, 0);
  const copy = await owner('save_scene', proposed.save);
  assert(copy.verified);
  const source = (id) => ({ scope: 'fieldwork', external_id: 'row-' + id });
  const staged = await owner('stage_image', {
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  });
  const items = [
    { kind: 'document', title: 'Shoreline', content: 'Two shells.\n\nA sketch.' },
    { kind: 'thought', content: 'Shoreline reflection' },
    { kind: 'resource', title: 'Shoreline book', entry: { kind: 'book', note: 'Private note' } },
    { kind: 'image', title: 'Portrait', image_url: staged.image.url },
  ].map((r, index) => ({ ...r, source: source(index), source_version: 1, category: folder.name, tags: [tag.name] }));
  const batch = { items, scene_id: dest };
  const before = (await owner('get_inventory')).total;
  const upload = (b, confirmation, bad = false) => owner('upload_resources', { ...b, confirmation }, bad);
  assert.equal((await owner('get_upload', source(0))).found, false);
  await owner('plan_upload', { items: [items[0], items[0]] }, true);
  await owner(
    'plan_upload',
    { items: Array.from({ length: 21 }, (_, n) => ({ ...items[0], source: source(n) })) },
    true,
  );
  await owner('plan_upload', { items: [{ ...items[0], source: { scope: 'x', external_id: '../file' } }] }, true);
  await owner('plan_upload', { items: [{ ...items[0], status: 'published' }] }, true);
  await owner('plan_upload', { items: [{ ...items[0], content: 'password=demo-test-only' }] }, true);
  const missing = await owner('plan_upload', { items: [{ ...items[0], category: 'Missing name' }] });
  assert.equal(missing.ready, false);
  assert.equal(missing.confirmation, null);
  const review = await owner('plan_upload', batch);
  assert(review.ready && review.writes === 0 && review.items.every((i) => i.action === 'create'));
  assert(!JSON.stringify(review).includes('Two shells'));
  await upload({ items: [...items].reverse(), scene_id: dest }, review.confirmation, true);
  await upload({ items }, review.confirmation, true);
  assert.equal((await owner('get_inventory')).total, before);
  const imported = await upload(batch, review.confirmation);
  assert(imported.verified, JSON.stringify(imported));
  assert(imported.scene.verified);
  assert.equal(imported.scene.matched, 3);
  assert.equal(imported.scene.placement[3].reason, 'filter');
  assert.equal(imported.scene.revision, 1);
  assert.equal((await owner('get_scene', { id: copy.scene.id })).total, 3);
  assert(!JSON.stringify(imported).includes('Two shells'));
  const repeated = await upload(batch, review.confirmation);
  assert(repeated.items.every((i) => i.action === 'unchanged'));
  assert.equal((await owner('get_inventory')).total, before + 4);
  assert.equal((await owner('get_upload', source(0))).receipt.source_version, 1);
  assert.equal((await fetch(origin + staged.image.url)).status, 404);
  const keys = imported.items.map((i) => i.receipt.key);
  const manual = await scene({ name: 'My trip', place: 'alpine', keys: [keys[1]] });
  const manualBatch = { items, scene_id: manual.scene.id };
  const manualReview = await owner('plan_upload', manualBatch);
  const placed = await upload(manualBatch, manualReview.confirmation);
  assert.equal(placed.scene.appended, 3);
  assert.equal(placed.scene.matched, 4);
  assert.deepEqual((await owner('get_scene', { id: manual.scene.id })).scene.keys, [
    keys[1],
    keys[0],
    keys[2],
    keys[3],
  ]);
  const retried = await upload(manualBatch, manualReview.confirmation);
  assert.equal(retried.scene.appended, 0);
  assert.equal(retried.scene.revision, 2);
  const clean = (await owner('export_scene_template', { id: manual.scene.id })).template;
  assert.deepEqual(clean, { format: 'everme.scene.v1', place: 'alpine', look: '', rule: null });
  const own = await owner('plan_scene_from_template', {
    name: 'Another',
    template: clean,
    bindings: { keys: [keys[3]] },
  });
  assert.deepEqual(own.scene.keys, [keys[3]]);
  const next = { items: [{ ...items[0], content: 'New source version.', source_version: 2 }] };
  const change = await owner('plan_upload', next);
  assert.equal(change.items[0].action, 'update');
  const modified = await upload(next, change.confirmation);
  assert.equal(modified.items[0].receipt.key, keys[0]);
  assert.equal((await owner('plan_upload', batch)).items[0].reason, 'older_version');
  const edited = await owner('update_draft', {
    key: keys[0],
    revision: modified.items[0].receipt.revision,
    content: 'My own paragraph.',
  });
  assert(edited.verified);
  await owner('list_uploads', {}, true);
  await owner('list_uploads', { scope: 'bad/path' }, true);
  assert.equal((await owner('list_uploads', { scope: 'field' })).total, 0);
  const local = await owner('list_uploads', { scope: 'fieldwork', state: 'edited' });
  assert.equal(local.total, 1);
  assert.equal(local.items[0].key, keys[0]);
  assert(local.items[0].scene_ids.includes(manual.scene.id));
  assert(!JSON.stringify(local).includes('My trip'));
  assert(!JSON.stringify(local).includes('My own paragraph.'));
  const mixed = {
    items: [
      { ...items[0], source: source(999) },
      { ...items[0], source_version: 3 },
    ],
  };
  const stop = await owner('plan_upload', mixed);
  assert(!stop.ready && stop.items[1].reason === 'edited' && stop.confirmation === null);
  assert.equal((await owner('get_upload', source(999))).found, false);
  assert.equal((await owner('get_upload', source(0))).receipt.state, 'edited');
  const add = { items: [mixed.items[0]], scene_id: dest };
  const locked = await owner('plan_upload', add);
  await scene({ ...original.scene, name: 'Changed before write' });
  await upload(add, locked.confirmation, true);
  assert.equal((await owner('get_upload', source(999))).found, false);
  // Lose a genuine server response after commit. A retry must recover the two
  // existing receipts and append all three originals, exactly once and in order.
  const home = (await scene({ name: 'Interrupted', place: 'coast', keys: [keys[1]] })).scene;
  const interrupted = {
    scene_id: home.id,
    items: [41, 42, 43].map((n) => ({ kind: 'thought', content: 'Leaf ' + n, source: source(n), source_version: 1 })),
  };
  const confirmation = (await owner('plan_upload', interrupted)).confirmation;
  const connection = new ApiClient({ baseUrl: origin, token });
  const request = connection.request.bind(connection);
  let writes = 0;
  connection.request = async (method, path, params) => {
    const result = await request(method, path, params);
    if (method === 'POST' && path === '/api/admin/resources/uploads' && ++writes === 2) throw Error('Dropped receipt');
    if (method === 'PUT' && path === '/api/admin/scenes/' + home.id) throw Error('Dropped scene reply');
    return result;
  };
  const submit = maintenanceTools(connection).find((t) => t.name === 'everme_upload_resources');
  const recover = () => submit.handler({ ...interrupted, confirmation });
  const lost = await recover();
  assert.equal(lost.verified, false);
  assert.equal(lost.items.length, 1);
  assert.equal(lost.check_index, 1);
  assert.equal(lost.remaining, 1);
  assert.equal((await owner('get_upload', source(42))).found, true);
  assert.equal((await owner('get_upload', source(43))).found, false);
  assert.deepEqual((await owner('get_scene', { id: home.id })).scene.keys, home.keys);
  const saved = await recover();
  assert.equal(saved.verified, true);
  assert.equal(saved.scene.verified, false);
  assert.deepEqual(
    saved.items.map((r) => r.action),
    ['unchanged', 'unchanged', 'create'],
  );
  const recovered = await upload(interrupted, confirmation);
  assert.equal(recovered.scene.appended, 0);
  assert.equal(recovered.scene.matched, 3);
  assert.equal(recovered.scene.revision, 2);
  assert.deepEqual((await owner('get_scene', { id: home.id })).scene.keys, [
    ...home.keys,
    ...saved.items.map((r) => r.receipt.key),
  ]);
  // Several links share one physical reading list. Each source and the
  // scene review must keep the revision of that particular link.
  const films = await scene({
    name: 'Private clips',
    place: 'coast',
    rule: { category_id: folder.id, kind: 'resource', q: 'Clip reel', limit: 20 },
  });
  const clips = {
    scene_id: films.scene.id,
    items: Array.from({ length: 6 }, (_, i) => ({
      kind: 'resource',
      source: { scope: 'films', external_id: 'clip-' + i },
      source_version: 1,
      category: folder.name,
      title: 'Clip reel ' + i,
      entry: { kind: 'link', url: 'https://example.org/watch/' + i, note: 'Original caption' },
    })),
  };
  const preview = await owner('plan_upload', clips);
  const delivered = await upload(clips, preview.confirmation);
  assert(delivered.verified && delivered.scene.verified && delivered.scene.matched === 6);
  const repeat = await upload(clips, preview.confirmation);
  assert(repeat.items.every((i) => i.action === 'unchanged'));
  assert.equal(repeat.scene.matched, 6);
  const receipts = delivered.items.map((i) => i.receipt);
  const visible = await owner('get_scene', { id: clips.scene_id });
  assert.deepEqual(
    visible.items.map((i) => i.key),
    receipts.map((i) => i.key).reverse(),
  );
  assert.equal((await owner('list_uploads', { scope: 'films', state: 'current' })).total, 6);
  const [clip] = receipts;
  const edit = await owner('update_draft', { key: clip.key, revision: clip.revision, category: null });
  assert(edit.verified);
  const again = await owner('plan_upload', clips);
  assert(!again.ready && again.items[0].reason === 'edited');
  assert(again.items.slice(1).every((i) => i.action === 'unchanged'));
  assert.equal((await owner('get_scene', { id: clips.scene_id })).total, 5);
  assert.equal((await owner('list_uploads', { scope: 'films', state: 'edited' })).total, 1);
  assert.equal((await owner('get_upload', source(2))).receipt.state, 'current');
  console.log('PASS multiple bookmarks, scene order, replay and independent manual edits.');
  const board = await owner('list_film_plans');
  assert.equal(board.visibility, 'private');
  assert(!JSON.stringify(board).includes('Clip reel'));
  const { selection } = await owner('list_film_plans', { scene_id: clips.scene_id });
  const selected = selection.sources[0];
  const brief = {
    title: 'First screening',
    channel: 'douyin',
    goal: 'follow',
    stage: 'draft',
    shots: [
      {
        scene_id: selection.id,
        scene_revision: selection.revision,
        key: selected.key,
        revision: selected.revision,
        place: selection.place,
        look: selection.look,
        seconds: 4,
        direction: 'Glide past',
        line: 'Follow the light',
      },
    ],
  };
  const plan = await owner('plan_film', brief);
  assert.equal(plan.writes, 0);
  assert.equal(plan.private_count, 1);
  assert(!JSON.stringify(plan).includes('Original caption'));
  await owner('save_film', { ...plan.save, plan: { ...plan.save.plan, title: 'Unreviewed change' } }, true);
  const savedFilm = await owner('save_film', plan.save);
  assert(savedFilm.verified && savedFilm.applied && savedFilm.selection_current);
  const replayFilm = await owner('save_film', plan.save);
  assert(replayFilm.verified && !replayFilm.applied);
  const result = await owner('get_film_plan', { id: savedFilm.id });
  assert.deepEqual(result.plan.shots, brief.shots);
  assert.equal(result.plan.revision, 1);
  assert.deepEqual(result.cuts, []);
  const atom = (kind, payload) => {
    const data = Buffer.from(payload);
    const header = Buffer.alloc(8);
    header.writeUInt32BE(data.length + 8);
    header.write(kind, 4);
    return Buffer.concat([header, data]);
  };
  const testCopy = Buffer.concat([
    atom('ftyp', 'isom0001'),
    atom('moov', atom('trak', atom('mdia', atom('hdlr', '00000000vide')))),
    atom('mdat', 'isolated fixture'),
  ]);
  const cutArgs = [savedFilm.id, '1', 'voice', '0'];
  const privateApi = new ApiClient({ baseUrl: origin, token });
  await assert.rejects(attachReview(privateApi, cutArgs, Readable.from([Buffer.from('plain text')])));
  const firstReview = await attachReview(privateApi, cutArgs, Readable.from([testCopy]));
  assert.equal(firstReview.verified, true);
  assert.deepEqual(await attachReview(privateApi, cutArgs, Readable.from([testCopy])), firstReview);
  assert.deepEqual((await owner('get_film_plan', { id: savedFilm.id })).cuts, [
    { track: 'voice', revision: 1, plan_revision: 1, bytes: testCopy.length },
  ]);
  assert.equal((await fetch(origin + '/api/admin/scene-films/' + savedFilm.id + '/cuts/voice/1')).status, 401);
  console.log('PASS owner-only review attachment, byte read-back, safe replay, anonymous rejection.');
  await owner('update_draft', { key: selected.key, revision: selected.revision, category: null });
  const stale = await owner('plan_film', { ...result.plan, title: 'Second cut' });
  assert.deepEqual(stale.missing, [0]);
  assert.equal(stale.save, null);
  assert.equal((await owner('get_film_plan', { id: savedFilm.id })).plan.title, brief.title);
  assert.equal((await fetch(origin + '/api/admin/scene-films/' + savedFilm.id)).status, 401);
  console.log('PASS private film preview, source check, revision, replay and manual edits.');
  console.log(
    'PASS dropped replies after the second item and after scene save. Read-back and retries preserved keys and order.',
  );
  console.log(
    'PASS source uploads: five prompts, four kinds, retry, edit conflict, manual append, rule and portable templates.',
  );
}
