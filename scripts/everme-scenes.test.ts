import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vite-plus/test';
import type { AdminWorld, AdminWorldLinks, ProjectNotebook, WorldLink } from '@everme/api-types';
import { ApiClient } from '../packages/mcp-server/src/api';
import { connectionPlan, maintainPlace, selectionPlan } from '../packages/mcp-server/src/places';
import { attachedMedia, thoughtImages } from '../packages/mcp-server/src/attachedMedia';
import { notePlan } from '../packages/mcp-server/src/projectNotes';

describe('Scene authoring in a fresh checkout', () => {
  it('inspects and scaffolds offline without loading site credentials, dependencies or scene code', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'everme-author-'));
    const cli = 'scripts/everme-scenes.mjs';
    const options = { cwd, encoding: 'utf8' as const, env: { HOME: cwd } };
    const run = (...args: string[]) => JSON.parse(execFileSync(process.execPath, [cli, ...args], options));
    try {
      for (const path of [cli, 'scripts/scene-author.mjs', 'scene-kit/templates/scene.ts.tpl']) {
        mkdirSync(join(cwd, dirname(path)), { recursive: true });
        copyFileSync(path, join(cwd, path));
      }
      mkdirSync(join(cwd, 'src/scenes/looks'), { recursive: true });
      const catalog = join(cwd, 'src/scenes/catalog.json');
      writeFileSync(catalog, '{}');
      expect(run('inspect')).toMatchObject({ edition: 'scene-kit', looks: [], unregistered: [] });
      const created = run('create', 'local', '--place', 'valley');
      expect(created.source).toBe('scaffold');
      expect(created).not.toHaveProperty('ownerView');
      expect(run('inspect', created.id).looks[0]).toMatchObject(created);
      const registered = readFileSync(catalog, 'utf8');
      const file = join(cwd, created.file);
      const inert = "throw new Error('Not for execution');";
      writeFileSync(file, inert);
      expect(run('inspect').looks[0].source).toBe('present');
      expect(spawnSync(process.execPath, [cli, 'create', 'local', '--place', 'coast'], options).status).toBe(1);
      expect(readFileSync(catalog, 'utf8')).toBe(registered);
      expect(readFileSync(file, 'utf8')).toBe(inert);
      mkdirSync(join(cwd, 'backend'));
      writeFileSync(join(cwd, 'backend/Cargo.toml'), '');
      mkdirSync(join(cwd, '.env.backend'));
      const site = run('inspect', created.id);
      expect(site.edition).toBe('site');
      expect(site.looks[0].trial).toBe('/worlds/earth?place=valley&edition=private&look=look-local&sample=0');
      rmSync(file);
      expect(run('inspect').looks[0].source).toBe('missing');
      expect(spawnSync(process.execPath, [cli, 'inspect', '../private'], options).stderr).toContain('Unregistered');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});

const doc = { kind: 'document', id: 7 } as const;
const song = { kind: 'thought', id: 7 } as const;
const initial: AdminWorld = {
  config: { revision: 8, items: [doc], scene: 'coast', title: '', summary: '' },
  resolved: [],
};
const newInput = { place: 'coast', items: [doc, song] };
const route: WorldLink = {
  from: { scene: 'coast', reference: song },
  to: { scene: 'alpine', reference: doc },
  caption: 'Across the water',
};
const links: AdminWorldLinks = { config: { revision: 2, links: [route] }, resolved: [route] };

describe('Scene CLI and MCP use the same private revision', () => {
  it('keeps images when omitted and requires a current revision to replace or remove them', () => {
    const url = '/api/manuscript-images/' + 'a'.repeat(32);
    const input = { url, alt: 'Sea at twilight' };
    expect(thoughtImages({}, true)).toEqual({});
    expect(thoughtImages({ images: [input] }, false)).toEqual({
      images: [{ ...input, width: null, height: null }],
    });
    expect(() => thoughtImages({ images: [] }, true)).toThrow(/revision/);
    expect(thoughtImages({ images: [], expected_revision: 2 }, true)).toEqual({ images: [] });
    expect(() => thoughtImages({ images: [input, input] }, false)).toThrow(/distinct/);
    expect(() => thoughtImages({ images: [{ ...input, width: 128 }] }, false)).toThrow(/pair/);
    expect(() => thoughtImages({ images: [{ url: 'file:///private/photo.jpg' }] }, false)).toThrow();
    expect(() => thoughtImages({ images: Array(5).fill(input) }, false)).toThrow(/four/);
  });

  it('attach a known title once without fabricating details or invoking an external provider', () => {
    const media = { kind: 'track', title: '  Tide  ' };
    expect(attachedMedia({ media }, false)).toEqual({
      verb: 'listened',
      ref: { type: 'media', json: { kind: 'track', title: 'Tide', source: 'direct' } },
    });
    expect(attachedMedia({ expected_revision: 1, media }, true)).not.toHaveProperty('verb');
    expect(() => attachedMedia({ media }, true)).toThrow(/revision/);
    expect(() => attachedMedia({ media, refUrl: 'https://example.org' }, false)).toThrow(/single attachment/);
    expect(() => attachedMedia({ media: { ...media, url: 'file:///local' } }, false)).toThrow(/HTTP/);
    expect(() => attachedMedia({ media: { ...media, progress: 'read' } }, false)).toThrow(/Only books/);
    expect(() => attachedMedia({ media: { ...media, tmdbId: 123 } }, false)).toThrow();
  });
  it('only writes a changed selection with an explicit matching revision', async () => {
    const api = new ApiClient({ baseUrl: 'http://localhost.invalid' });
    const req = vi.spyOn(api, 'request').mockResolvedValue(initial);
    expect((await maintainPlace(api, newInput, false)).added).toEqual([song]);
    expect(req.mock.calls.map(([method, path]) => [method, path])).toEqual([
      ['GET', '/api/admin/pages/places/coast/draft'],
      ['POST', '/api/admin/pages/places/coast/plan'],
    ]);
    await expect(maintainPlace(api, { ...newInput, revision: 7 }, true)).rejects.toThrow(/revision/);
    await expect(maintainPlace(api, { ...newInput, revision: 8, public: true }, true)).rejects.toThrow(/Unknown field/);
    const noChange = await maintainPlace(api, { place: 'coast', items: [doc], revision: 8 }, true);
    expect(noChange.applied).toBe(false);
    expect(req.mock.calls.some(([method]) => method === 'PUT')).toBe(false);
    const saved = { ...initial, config: { ...initial.config, revision: 9, items: newInput.items } };
    req.mockResolvedValueOnce(initial).mockResolvedValueOnce(saved).mockResolvedValueOnce(saved);
    expect((await maintainPlace(api, { ...newInput, revision: 8 }, true)).applied).toBe(true);
    expect(req.mock.calls.slice(-3).map(([method, path]) => [method, path])).toEqual(
      ['GET', 'PUT', 'GET'].map((method) => [method, '/api/admin/pages/places/coast/draft']),
    );
    req.mockResolvedValueOnce(initial).mockResolvedValueOnce(saved).mockResolvedValueOnce(initial);
    await expect(maintainPlace(api, { ...newInput, revision: 8 }, true)).rejects.toThrow(/read-back changed/);
  });
  it('retains hidden references when appending and rejects duplicates or an overflow atomically', () => {
    expect(selectionPlan(initial, { items: [song] }).items).toEqual([doc, song]);
    expect(selectionPlan(initial, { mode: 'replace', items: [song] }).removed).toEqual([doc]);
    expect(() => selectionPlan(initial, { items: [doc, doc] })).toThrow(/Duplicate/);
    expect(() =>
      selectionPlan(initial, { items: Array.from({ length: 100 }, (_, i) => ({ kind: 'thought', id: i + 1 })) }),
    ).toThrow(/exceed/);
    expect(initial.config.items).toEqual([doc]);
  });
  it('never turns an appended reverse path into an implicit rewrite of the original caption', () => {
    const reverse = { from: route.to, to: route.from, caption: 'Back to the starting point' };
    expect(connectionPlan(links, { links: [route] }).changed).toBe(false);
    expect(() => connectionPlan(links, { links: [reverse] })).toThrow(/differs/);
    expect(() => connectionPlan(links, { links: [reverse, route] })).toThrow(/Duplicate/);
    expect(connectionPlan(links, { mode: 'replace', links: [reverse] }).modified).toEqual([reverse]);
  });
  it('deduplicates project evidence without clearing notes or reaching the public product', () => {
    const event = { occurred: '2025-08', fact: 'Prototype reviewed', source: 'Workshop record' };
    const current: ProjectNotebook = {
      id: 'sample',
      name: 'Example',
      revision: 5,
      facts: { events: [event], objective: 'Record', contribution: '', methods: '', result: '' },
    };
    const input = { id: current.id, appendEvents: [event, { ...event, fact: 'Added captions' }] };
    const result = notePlan(current, input);
    expect(result.summary.appended).toBe(1);
    expect(notePlan({ ...current, facts: result.facts }, input).summary.changed).toBe(false);
    expect(current.facts.events).toHaveLength(1);
    expect(() => notePlan(current, { ...input, fields: { objective: '  ' } })).toThrow(/cannot clear/);
    expect(() => notePlan(current, { ...input, fields: { status: 'published' } })).toThrow(/Unknown private/);
    expect(() => notePlan(current, { ...input, appendEvents: [{ ...event, source: '' }] })).toThrow(/source/);
  });
});
