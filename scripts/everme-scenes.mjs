#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readFile, lstat, watch } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const help = `Everme · Personal scenes
  node scripts/everme-scenes.mjs inspect [LOOK_ID]   (offline source inventory, no dependencies)
  node scripts/everme-scenes.mjs status
  node scripts/everme-scenes.mjs list [--kind document|thought|product|resource] [--q TEXT] [--page 1]
  node scripts/everme-scenes.mjs show valley|prairie|coast|alpine|blackhole|comet|saturn|links [--with-titles]
  node scripts/everme-scenes.mjs show project ID [--details]
  node scripts/everme-scenes.mjs plan|apply PLACE selection.json
  node scripts/everme-scenes.mjs plan|apply links connections.json
  node scripts/everme-scenes.mjs plan|apply project ID notes.json
  node scripts/everme-scenes.mjs watch PLACE|links file.json [--apply]
  node scripts/everme-scenes.mjs watch project ID notes.json [--apply]
  node scripts/everme-scenes.mjs create SLUG --place PLACE [--title TITLE] [--carrier NAME] [--action ACTION] [--walk LABEL] [--back LABEL] [--wide 5] [--portrait 3] [--motion ink|dive|rise]
  node scripts/everme-scenes.mjs check
  node scripts/everme-scenes.mjs preview [--port 14028]
Use - for stdin with plan or apply. All writes require the exact revision.
A single plan or apply targets one private collection, its connections, or one project's notes.
Watching only observes new local saves while the process runs. It does not import the file on startup.
Watch defaults to preview and accepts append operations only. Ctrl+C stops it.`;

function emit(value) {
  if (value !== undefined) console.log(JSON.stringify(value, null, 2));
}
async function contentOf(path) {
  const limit = 2_000_000;
  if (path === '-') {
    let value = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      value += chunk;
      if (value.length > limit) throw Error('Manifest too large.');
    }
    return value;
  }
  const info = await lstat(path);
  if (!info.isFile() || info.size > limit) throw Error('Expected a regular manifest under 2 MB.');
  return readFile(path, 'utf8');
}
function manifest(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error('Invalid JSON manifest.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || 'place' in data || 'id' in data)
    throw Error('Use an object. Select the target on the command line.');
  return data;
}
const fingerprint = (value) => createHash('sha256').update(value).digest('hex');

// One explicit foreground process, one file, one destination. Watch the containing directory so that
// editors saving via atomic rename keep working. Do not retry a rejected revision on the user's behalf.
async function observe(path, apply, processUpdate) {
  if (path === '-') throw Error('Watch requires a local file.');
  const file = resolve(path),
    name = basename(file);
  const changes = watch(dirname(file));
  let previous = fingerprint(await contentOf(file));
  emit({ watching: true, apply });
  for await (const change of changes) {
    if (change.filename && change.filename !== name) continue;
    try {
      const text = await contentOf(file);
      const next = fingerprint(text);
      if (next === previous) continue;
      previous = next;
      const input = manifest(text);
      if (input.mode === 'replace' || 'fields' in input) throw Error('Watch accepts append-only changes.');
      const result = await processUpdate(input, apply);
      emit({
        changed: result.changed,
        applied: result.applied,
        revision: result.revision,
        added: result.added?.length ?? result.appended ?? 0,
      });
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      // Never echo a malformed input, an API response, or an event source in unattended output.
      console.error('Update not confirmed. Check the file and current revision with plan before saving again.');
    }
  }
}
async function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      kind: { type: 'string' },
      q: { type: 'string' },
      page: { type: 'string' },
      ...Object.fromEntries(
        ['place', 'title', 'action', 'carrier', 'walk', 'back', 'wide', 'portrait', 'motion', 'port'].map((k) => [
          k,
          { type: 'string' },
        ]),
      ),
      'with-titles': { type: 'boolean' },
      details: { type: 'boolean' },
      apply: { type: 'boolean' },
    },
  });
  const [action, place, third, fourth] = positionals;
  if (values.help || !action) {
    console.log(help);
    return;
  }
  if (action === 'inspect') {
    if (positionals.length > 2 || Object.keys(values).length) throw Error('Use inspect [LOOK_ID] without flags.');
    const { inspectScenes } = await import('./scene-author.mjs');
    return inspectScenes(place);
  }
  if (action === 'create' && positionals.length === 2) {
    const { createLook } = await import('./scene-author.mjs');
    return createLook(place, values);
  }
  if (action === 'preview' && positionals.length === 1) {
    const { preview } = await import('../scene-kit/preview.mjs');
    return preview(Number(values.port ?? 14028));
  }
  if (action === 'check') {
    const { checkScenes } = await import('./check-everme-scenes.mjs');
    return checkScenes();
  }
  if (values.apply && action !== 'watch') throw Error('--apply is only used with watch.');
  const { tsImport } = await import('tsx/esm/api');
  const load = (f) => tsImport('../packages/mcp-server/src/' + f + '.ts', import.meta.url);
  const [{ apiConnection }, { ApiClient }, places, notes] = await Promise.all(
    ['credentials', 'api', 'places', 'projectNotes'].map(load),
  );
  const local = 'http://127.0.0.1:14998';
  if (!process.env.KOIMSURAI_API_URL && !existsSync(new URL('../backend/Cargo.toml', import.meta.url)))
    throw Error('Set KOIMSURAI_API_URL to your own Everme installation. Preview and check do not require a site.');
  const connection = apiConnection(local, fileURLToPath(new URL('../.env.backend', import.meta.url)));
  if (
    connection.baseUrl !== local &&
    !process.env.KOIMSURAI_ADMIN_TOKEN &&
    !(process.env.KOIMSURAI_ADMIN_USERNAME && process.env.KOIMSURAI_ADMIN_PASSWORD)
  )
    throw Error('An alternate site requires explicit credentials in its environment.');
  const api = new ApiClient(connection);
  if (action === 'status' && positionals.length === 1) {
    const atlas = await api.request('GET', '/api/admin/pages/world-atlas');
    return {
      distinct: atlas.distinct,
      links: atlas.links,
      documents: atlas.documents,
      thoughts: atlas.thoughts,
      resources: atlas.resources,
      projects: atlas.projects,
      places: atlas.places.map(({ scene, count }) => ({ scene, count })),
    };
  }
  if (action === 'list' && positionals.length === 1)
    return places.findPlaceItems(api, { kind: values.kind, q: values.q, page: values.page ? Number(values.page) : 1 });
  const project = place === 'project';
  if (action === 'show' && positionals.length === (project ? 3 : 2)) {
    if (project) {
      const notebook = await notes.readNotebook(api, third);
      const { id, revision, facts } = notebook;
      return values.details ? notebook : { id, revision, eventCount: facts.events.length };
    }
    if (place === 'links') {
      const data = await places.readConnections(api);
      const { revision, links } = data.config;
      return values['with-titles']
        ? { revision, links, inactive: data.inactive }
        : { revision, count: links.length, active: data.resolved.length, inactive: data.inactive.length };
    }
    const data = await places.readPlace(api, place);
    const { revision, items } = data.config;
    return {
      place,
      revision,
      items,
      missing: data.unavailable,
      preview: data.preview,
      ...(values['with-titles'] ? { titles: data.resolved.map((c) => c.title) } : {}),
    };
  }
  if (['plan', 'apply', 'watch'].includes(action) && positionals.length === (project ? 4 : 3)) {
    const file = project ? fourth : third;
    const update = (input, commit) => {
      if (project) return notes.maintainNotebook(api, { ...input, id: third }, commit);
      if (place === 'links') return places.maintainConnections(api, input, commit);
      return places.maintainPlace(api, { ...input, place }, commit);
    };
    if (action === 'watch') return observe(file, !!values.apply, update);
    return update(manifest(await contentOf(file)), action === 'apply');
  }
  throw Error(help);
}
run()
  .then(emit)
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'Scene operation failed');
    process.exitCode = 1;
  });
