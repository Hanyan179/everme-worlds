import { describe, expect, it } from 'vite-plus/test';
import type { AtlasEntry, ThoughtOut, WorldLinkEditor, WorldScene } from '@everme/api-types';
import { readingPlan, projectedAtlas } from './scenicReading';
import { activityHeading, activityRooms, monthWindows } from './sceneActivities';
import {
  advanceAlong,
  voyageWaypoint,
  waterHint,
  flightProgress,
  seaProgress,
  stopAtPier,
  harborStop,
  boatSeat,
  boatBerth,
  oarTurns,
  oarStrokes,
  connections,
  railStop,
  railStops,
  travelLength,
  adjacent,
  overlapFor,
  positionOnPath,
  returnFromRail,
  voyage,
} from './voyage';
import { worldScene } from './worlds';
import { passageBetween } from './evermeEnvironments/landscapes/crossings';
import { pathsFrom, referenceId, stopKey } from './landscapeCollection';

describe('one route to each selected source', () => {
  it('uses the original private link in a named scene without changing either selection', () => {
    const repo: AtlasEntry = { reference: { kind: 'resource', id: 'src' }, title: 'Code' };
    const project: AtlasEntry = { reference: { kind: 'product', id: 'work' }, title: 'Work' };
    const from = { scene: 'comet' as const, reference: project.reference };
    const to = { scene: 'blackhole' as const, reference: repo.reference };
    const plan = readingPlan({
      choices: [
        { scene: 'comet', items: [project] },
        { scene: 'blackhole', items: [repo] },
      ],
      config: { revision: 1, links: [{ from, to, caption: 'Source' }] },
    });
    const key = referenceId(repo.reference);
    const room = { place: 'comet' as const };
    expect(plan.linkScene(key, room)).toBe('comet');
    const scene = plan.linkScene(key, room, true);
    expect(pathsFrom(plan.paths, { scene, reference: repo.reference })).toEqual([
      { next: from, back: true, caption: 'Source' },
    ]);
    expect(plan.items(room).map((item) => item.entry)).toEqual([project]);
    expect(plan.linkScene('resource:missing', room, true)).toBe('comet');
  });

  it('resolves repeated works to their primary collection while retaining meaningful paths in both directions', () => {
    const project: AtlasEntry = { reference: { kind: 'product', id: 'model' }, title: 'Trial' };
    const other: AtlasEntry = { reference: { kind: 'product', id: 'trial' }, title: 'Trial' };
    const thought: AtlasEntry = { reference: { kind: 'thought', id: 17 }, title: 'Trial' };
    const song: AtlasEntry = { reference: { kind: 'thought', id: 4 }, title: 'Trial' };
    const letter: AtlasEntry = { reference: { kind: 'document', id: 17 }, title: 'Trial' };
    const source: AtlasEntry = { reference: { kind: 'document', id: 18 }, title: 'Trial' };
    const pick = (scene: WorldScene, entry: AtlasEntry) => ({ scene, reference: entry.reference });
    const from = pick('valley', thought);
    const catalog: WorldLinkEditor = {
      choices: [
        { scene: 'prairie', items: [other, project] },
        { scene: 'comet', items: [project] },
        { scene: 'valley', items: [thought] },
        { scene: 'coast', items: [song] },
        { scene: 'saturn', items: [song] },
        { scene: 'alpine', items: [letter] },
        { scene: 'blackhole', items: [source] },
      ],
      config: {
        revision: 6,
        links: [
          { from, to: pick('prairie', other), caption: 'origin' },
          { from: pick('prairie', other), to: from, caption: 'same path' },
          { from: pick('prairie', project), to: pick('comet', project), caption: 'same work' },
          { from: pick('blackhole', source), to: pick('alpine', letter), caption: 'response' },
          { from: pick('alpine', letter), to: pick('comet', project), caption: 'next' },
          {
            from,
            to: pick('comet', { title: 'unselected', reference: { kind: 'product', id: 'missing' } }),
            caption: 'stale',
          },
        ],
      },
    };
    const original = structuredClone(catalog);
    const plan = readingPlan(catalog);
    expect(plan.distinct).toBe(6);
    expect(Array.from(plan.rooms.values()).flat()).toHaveLength(6);
    expect(plan.paths.map((e) => e.caption)).toEqual(['origin', 'response', 'next']);
    expect(plan.items({ place: 'comet' }).map((x) => x.entry)).toEqual([project, other]);
    expect(plan.items({ place: 'prairie' }).map((x) => x.entry)).toEqual([thought]);
    expect(plan.items({ place: 'prairie', look: 'look-daybreak' }).map((x) => x.entry)).toEqual([letter]);
    expect(plan.route(referenceId(song.reference))?.look).toBe('look-night-drift');
    expect(plan.items({ place: 'saturn' })).toEqual([]);
    expect(plan.endpoint(stopKey(pick('prairie', other)))).toBe(stopKey(pick('comet', other)));
    expect(plan.endpoint(stopKey(from))).toBe(stopKey(pick('prairie', thought)));
    const projection = projectedAtlas(
      {
        distinct: 0,
        projects: 2,
        documents: 2,
        links: 0,
        thoughts: 2,
        resources: 0,
        places: catalog.choices.map((group) => ({ ...group, count: group.items.length, first: group.items[0] })),
      },
      plan,
    );
    expect(projection.places.reduce((n, place) => n + place.count, 0)).toBe(plan.distinct);
    expect(projection.places.find((p) => p.scene === 'prairie')).toMatchObject({ first: thought, count: 2 });
    expect(projection.places.find((p) => p.scene === 'coast')).toMatchObject({ count: 1, first: song });
    expect(catalog).toEqual(original);
  });

  it('opens a shared private document in every chosen room and keeps the links of each stop local', () => {
    const note: AtlasEntry = { reference: { kind: 'document', id: 4 }, title: 'A shared note' };
    const other: AtlasEntry = { reference: { kind: 'document', id: 7 }, title: 'A shared note' };
    const path = (scene: WorldScene, next: WorldScene, caption: string) => ({
      from: { scene, reference: note.reference },
      to: { scene: next, reference: other.reference },
      caption,
    });
    const choices = [
      { scene: 'valley' as const, items: [note] },
      { scene: 'blackhole' as const, items: [note] },
      { scene: 'saturn' as const, items: [note] },
      { scene: 'coast' as const, items: [other] },
      { scene: 'prairie' as const, items: [other] },
    ];
    const plan = readingPlan({
      choices,
      config: { revision: 1, links: [path('valley', 'coast', 'West'), path('blackhole', 'prairie', 'East')] },
    });
    const key = referenceId(note.reference);
    expect(plan.distinct).toBe(2);
    for (const place of ['valley', 'blackhole', 'saturn'] as const) {
      expect(plan.items({ place }).map((row) => row.entry)).toEqual([note]);
      expect(plan.route(key, { place })?.source).toBe(place);
    }
    expect(plan.route(key, { place: 'valley', look: 'look-forest' })?.source).toBe('blackhole');
    const directions = (place: 'valley' | 'blackhole' | 'saturn') =>
      pathsFrom(plan.paths, { scene: plan.linkScene(key, { place }), reference: note.reference }).map((x) => x.caption);
    expect(directions('valley')).toEqual(['West']);
    expect(directions('blackhole')).toEqual(['East']);
    expect(directions('saturn')).toEqual([]);
    // A different studio view cannot silently pick one of several editorial paths.
    expect(plan.linkScene(key, { place: 'alpine' }, true)).toBe('alpine');
    expect(plan.linkScene(key, { place: 'valley', look: 'look-forest' }, true)).toBe('blackhole');
    const projected = projectedAtlas(
      {
        distinct: 0,
        projects: 0,
        documents: 2,
        thoughts: 0,
        links: 2,
        resources: 0,
        places: choices.map((g) => ({ ...g, first: g.items[0], count: 1 })),
      },
      plan,
    );
    expect(projected.distinct).toBe(2);
    expect(projected.places.map((p) => p.count)).toEqual([1, 1, 1, 1, 1]);
  });

  it('keeps a coast selection in its original room and shows the same record on the dive', () => {
    const note: AtlasEntry = { reference: { kind: 'thought', id: 1 }, title: 'music, reading and play' };
    const index = readingPlan({ choices: [{ scene: 'coast', items: [note] }], config: { revision: 1, links: [] } });
    expect(index.items({ place: 'coast' })[0].entry).toEqual(note);
    expect(index.items({ place: 'coast', look: 'look-night-drift' })[0].entry).toEqual(note);
    expect(index.items({ place: 'saturn', look: 'look-side-b' })).toEqual([]);
    expect(index.distinct).toBe(1);
    expect(index.route('thought:1', { place: 'coast', look: 'look-night-drift' })?.look).toBe('look-night-drift');
    expect(index.items({ place: 'coast', look: 'look-sea-rail' })).toEqual([]);
  });
});

describe('journal carried by the train and seasons', () => {
  const row: ThoughtOut = {
    id: 3,
    status: 'published',
    content: 'Reading in a studio',
    ref_type: null,
    ref_url: null,
    ref_json: null,
    likes: 0,
    dislikes: 0,
    comment_count: 0,
    created_at: '2024-01-31 17:04:02',
    updated_at: null,
    edited: false,
    category: null,
    tags: [],
    ref: null,
    verb: null,
  };
  it('keeps a standalone address out of automatic captions without rewriting published text', () => {
    const date = '2026.06.15';
    const note = { ...row, content: 'me@example.org' };
    expect(activityHeading(note, date, 'Email')).toEqual({
      title: 'Email · ' + date,
      summary: note.content,
      label: date,
    });
    const reply = { ...row, content: 'A note about using an @ sign' };
    expect(activityHeading(reply, date, 'Email').title).toBe(reply.content);
  });

  it('uses the publication time zone and never presents a partial page as a daily calendar', () => {
    const rows = [row, { ...row, id: 4, created_at: '2024-02-29 00:00:00' }];
    const [window] = monthWindows([{ month: '2024-02', count: 2 }], rows);
    expect(window.days).toHaveLength(29);
    expect(window.days[0]).toBe(1);
    expect(window.days[28]).toBe(1);
    expect(monthWindows([{ month: '2024-02', count: 3 }], rows)[0].days).toEqual([]);
  });
  it('uses explicit activities and keeps duplicated page boundaries out of the landscape', () => {
    const result = activityRooms([
      row,
      row,
      { ...row, id: 8 },
      { ...row, id: 5, verb: 'listened' },
      { ...row, id: 6, verb: 'played' },
      { ...row, id: 7, verb: 'read' },
      { ...row, id: 9, verb: 'shared' },
    ]);
    expect(result.pages.map((v) => v.id)).toEqual([3, 7]);
    expect(result.notes.map((v) => v.id)).toEqual([8]);
    expect(result.listening.map((v) => v.id)).toEqual([5]);
    expect(result.leisure.map((v) => v.id)).toEqual([6]);
    expect(result.published.map((v) => v.id)).toEqual([9]);
  });
});

it('keeps every main passage reversible and takes a side trip back to its original edition', () => {
  expect(positionOnPath(0.87 + 0.33 - 0.91 - 0.29).phase).toBe(0);
  expect(positionOnPath(1 + Number.EPSILON).phase).toBe(0);
  // Chromium dispatches fractional wheel distances as 32-bit floats.
  const shore = travelLength('mirror-bay');
  const back = advanceAlong('mirror-bay', 1, 0, -Math.fround(shore * 1360) / 1360);
  expect(positionOnPath(back).phase).toBe(0);
  expect(positionOnPath(-1 / 1360).phase).toBeGreaterThan(0);
  for (const stop of voyage.slice(0, -1)) {
    const to = adjacent(stop.id, 1);
    if (!to) throw new Error('Missing next scene after ' + stop.id);
    expect(adjacent(to.id, -1)?.id).toBe(stop.id);
    expect(overlapFor(stop.id, to.id)).toBe(overlapFor(to.id, stop.id));
    const halfway = overlapFor(stop.id, to.id) / 2;
    expect(positionOnPath(1 + halfway, 2 * halfway).phase).toBeCloseTo(0.5);
    expect(positionOnPath(-halfway, 2 * halfway).phase).toBeCloseTo(0.5);
  }
  expect(passageBetween('hearth-ridge', 'look-sea-rail')?.name).toBe('page');
  expect(passageBetween('look-sea-rail', 'hearth-ridge', true)).toEqual({ name: 'boarding', sign: -1 });
  expect(returnFromRail('desk', 'private')).toBe('/about?space=earth&edition=private#home-present');
  expect(returnFromRail('port', 'private')).toBe('/?view=harbor&edition=private');
});

it('keeps named encounters inside the matching camera phase without selecting a neighbouring route', () => {
  const sea = 'look-night-drift';
  const encounter = (name: string) => {
    const at = voyageWaypoint(sea, name);
    expect(at).toBeDefined();
    return waterHint(at ?? 0);
  };
  expect(encounter('dive-ray')).toBe('ray');
  expect(encounter('dive-shoal')).toBe('shoal');
  expect(encounter('dive-whale')).toBe('whale');
  expect(encounter('dive-jellyfish')).toBe('lanterns');
  expect(encounter('dive-ascent')).toBe('stardust');
  expect(positionOnPath(voyageWaypoint(sea, 'dive-ascent') ?? -1)).toMatchObject({ walk: 1, phase: 0 });
  expect(voyageWaypoint('tidal-inlet', 'dive-whale')).toBeUndefined();
  expect(voyageWaypoint('mirror-bay', 'bay-arch')).toBeUndefined();
  expect(voyageWaypoint(sea, '')).toBeUndefined();
  expect(voyageWaypoint(sea, '0.59')).toBeUndefined();
});

it('uses the same distance when reversing across a long descent and a short shoreline', () => {
  for (const { id } of voyage) {
    const frame = 0.67;
    const delta = 0.33 * travelLength(id) + 0.193;
    const next = advanceAlong(id, frame, 0, delta);
    const shifted = positionOnPath(next);
    expect(shifted.walk).toBe(1);
    expect(advanceAlong(id, shifted.walk, next - 1, -delta)).toBeCloseTo(frame);
    expect(advanceAlong(id, 0, 0, -0.291)).toBeCloseTo(-0.291);
  }
});

it('catches a long stroke at the harbour and waits for a separate gesture in either direction', () => {
  for (const finish of [0.523, 0.651, 1, 5.72]) {
    expect(stopAtPier(0, finish, true, false)).toBe(harborStop);
  }
  expect(stopAtPier(0.91, 0.14, true, false)).toBe(harborStop);
  expect(stopAtPier(harborStop, 1, false, true)).toBe(harborStop);
  expect(stopAtPier(harborStop, 1, true, false)).toBe(harborStop);
  expect(stopAtPier(harborStop, 0.9, true, true)).toBe(0.9);
  expect(stopAtPier(harborStop, 0.3, true, true)).toBe(0.3);
  expect(oarTurns(boatSeat)).toBe(0);
  expect(oarTurns(boatBerth)).toBe(oarStrokes);
});

it('allows a new gesture to begin with a fractional trackpad delta at the pier', () => {
  // The screen and the walk use different units. Reproject the stored
  // phase exactly as the next wheel event will see it.
  const fromPx = (x: number) => (1540 + 2100 * x - 1540) / 2100;
  for (const sign of [-1, 1]) {
    let at = fromPx(harborStop);
    expect(stopAtPier(at, at + sign * 0.13, false, true)).toBe(harborStop);
    for (const px of [0.014, 0.102, 1.8, 7, 17, 28, 44]) {
      const next = fromPx(at) + (sign * px) / 2100;
      at = stopAtPier(fromPx(at), next, px < 0.02, true);
      expect(at).toBeCloseTo(next, 10);
    }
  }
});

it('keeps a chosen station and its origin on a reverse trip, independently of the public or private view', () => {
  for (const edition of ['public', 'private'] as const) {
    for (const source of ['port', 'desk', 'cloud', 'coast', 'direct']) {
      for (const [stop, view] of Object.entries(railStops)) {
        const query = '?stop=' + stop + (source === 'direct' ? '' : '&via=' + source);
        const train = connections('look-sea-rail', query, true);
        const href = train.route(true, edition);
        expect(href).toBeTruthy();
        expect(train.after?.id).toBe(view.id);
        expect(passageBetween('look-sea-rail', view.id)?.name).toBe('rail');
        expect(passageBetween(view.id, 'look-sea-rail')?.sign).toBe(-1);
        expect(href?.includes('edition=private')).toBe(edition === 'private');
        const stopQuery = href?.split('?')[1] ?? '';
        const station = connections(view.id, stopQuery, true);
        expect(station.before?.id).toBe('look-sea-rail');
        expect(station.after?.id).toBe(adjacent(view.id, 1)?.id);
        const other = edition === 'private' ? 'public' : 'private';
        const changed = station.here(view.place, other);
        expect(connections(view.id, changed.split('?')[1], true).route(false, other)).toBe(train.here('coast', other));
        const back = station.route(false, edition)?.split('?')[1] ?? '';
        expect(railStop(back)).toBe(stop);
        expect(back.includes('edition=private')).toBe(edition === 'private');
        expect(connections('look-sea-rail', back, true).route(false, edition)).toBe(train.route(false, edition));
      }
    }
  }
  const sea = connections('tidal-inlet', '?via=boat', true);
  expect(sea.route(false, 'public')).toBe('/?view=harbor');
  expect(sea.before?.id).toBe('hearth-ridge');
  expect(connections('look-night-drift', '', true).before?.id).toBe('tidal-inlet');
  for (const search of ['', '?via=port', '?via=desk', '?via=cloud', '?via=coast', '?via=port&stop=invalid']) {
    expect(railStop(search)).toBeUndefined();
    const ride = connections('look-sea-rail', search, true);
    expect(ride.after).toBeUndefined();
    expect(ride.route(true, 'public')).toBeUndefined();
  }
  expect(connections('look-sea-rail', '?via=desk&stop=home', true).route(true, 'private')).toBe(
    '/?view=harbor&edition=private',
  );
  expect(connections('look-sea-rail', '?via=desk&stop=home', false).after).toBeUndefined();
  expect(connections('look-sea-rail', '?via=desk&stop=forest', true).route(false, 'public')).toBe(
    '/about?space=earth#home-present',
  );
  expect(connections('saturn-orbit', '?rail=port', true).before?.id).toBe('workshop-orbit');
});

it('completes every seasonal walk on the return train while preserving the original ticket on reversal', () => {
  for (const [name, first] of Object.entries(railStops)) {
    const train = connections('look-sea-rail', '?via=desk&stop=' + name, true);
    let story = connections(first.id, train.route(true, 'public')?.split('?')[1] ?? '', true);
    const visited = [first.id];
    while (visited.at(-1) !== 'look-sea-rail') {
      expect(visited.length).toBeLessThan(10);
      const id = story.after?.id;
      const url = story.route(true, 'public');
      if (!id || !url) throw new Error('Missing route from ' + visited.at(-1));
      expect(['archive-orbit', 'look-night-drift', 'tidal-inlet', 'orbital-cosmos']).not.toContain(id);
      if (id === 'look-daybreak') expect(story.nearby('prairie', 'public', id)).toBe(url);
      visited.push(id);
      story = connections(id, url.split('?')[1], true);
    }
    expect(story.destination).toBe('home');
    expect(story.route(true, 'public')).toBe('/?view=harbor');
    expect(story.backLabel).toBe('backCoast');
    visited.pop();
    for (const id of visited.reverse()) {
      expect(story.before?.id).toBe(id);
      const back = story.route(false, 'private');
      if (!back) throw new Error('Missing return route to ' + id);
      expect(back).toContain('edition=private');
      story = connections(id, back.split('?')[1], true);
    }
    expect(story.station).toBe(name);
    expect(story.backLabel).toBe('backTrain');
    expect(train.backLabel).toBe('shut');
    expect(story.route(false, 'public')).toBe(train.here('coast', 'public'));
  }
});

it('keeps the boat, the reading shelf and the train on different return paths', () => {
  const coast = connections('tidal-inlet', '?via=boat', true);
  const dive = coast.nearby('coast', 'public', 'look-night-drift');
  const sea = connections('look-night-drift', dive.split('?')[1], true);
  expect(sea.nearby('coast', 'public')).toBe('/worlds/earth?place=coast&via=boat');
  const valley = connections('cascade-falls', '?rail=desk', true);
  const path = valley.nearby('valley', 'public', 'look-forest');
  const woods = connections('look-forest', path.split('?')[1], true);
  expect(woods.station).toBeUndefined();
  expect(woods.nearby('valley', 'public')).toBe('/worlds/earth?place=valley&rail=desk');
  const shelf = connections('look-forest', '?via=shelf', true);
  for (const forward of [true, false]) {
    expect(shelf.route(forward, 'public')).toBe('/about?space=earth#home-shelf');
    expect(woods.route(forward, 'public')).toBe('/worlds/earth?place=valley&rail=desk');
    expect(connections('look-side-b', '?via=player', true).route(forward, 'private')).toBe(
      '/about?space=earth&edition=private#home-player',
    );
    expect(connections('look-stars', '?via=garden', true).route(forward, 'public')).toBe(
      '/about?space=earth#home-outlook',
    );
  }
});

it('returns both the diver and the time traveller to the central landing without replaying the opening', () => {
  expect(adjacent('orbital-cosmos', -1)).toBeUndefined();
  for (const edition of ['public', 'private'] as const) {
    const inlet = worldScene('worlds/earth', undefined, { place: 'coast', via: 'boat' });
    const early = connections(inlet, '?place=coast&via=boat', true);
    expect(early.before?.id).toBe('hearth-ridge');
    const through = early.route(true, edition);
    expect(through).toContain('look=look-night-drift&via=boat');
    if (!through) throw Error('Dive has no direction');
    const sea = connections('look-night-drift', through.split('?')[1], true);
    expect(sea.route(false, edition)).toBe(early.here('coast', edition));
    expect(sea.after?.id).toBe('hearth-ridge');
    expect(sea.route(true, edition)).toBe('/?view=harbor' + (edition === 'private' ? '&edition=private' : ''));
    const ring = connections('saturn-orbit', '', true);
    expect(ring.after?.id).toBe('archive-orbit');
    const well = connections('archive-orbit', '?trail=sea', true);
    expect(well.before?.id).toBe('saturn-orbit');
    expect(well.route(true, edition)).toBe('/?view=harbor' + (edition === 'private' ? '&edition=private' : ''));
    expect(well.landAtPier).toBe(true);
    expect(passageBetween('look-night-drift', 'archive-orbit')).toBeUndefined();
    expect(passageBetween('archive-orbit', 'hearth-ridge')?.name).toBe('return');
    expect(passageBetween('look-night-drift', 'hearth-ridge')?.name).toBe('surface');
  }
  expect(adjacent('archive-orbit', 1, false)).toBeUndefined();
  expect(adjacent('look-night-drift', 1, false)).toBeUndefined();
});

it('preserves only travel directions and never copies personal or trial state to a public view', () => {
  const ignore = '&edition=private&sample=13&replay=moment&from=source&record=other';
  const train = connections('look-sea-rail', '?via=desk&stop=forest' + ignore, true);
  expect(train.here('coast', 'public')).toBe('/worlds/earth?place=coast&look=look-sea-rail&via=desk&stop=forest');
  const route = connections('look-sea-rail', '?via=bogus&stop=bogus' + ignore, true);
  expect(route.here('coast', 'public')).toBe('/worlds/earth?place=coast&look=look-sea-rail');
  const boat = connections('tidal-inlet', '?via=boat' + ignore, true).here('coast', 'public');
  expect(boat).toBe('/worlds/earth?place=coast&via=boat');
  expect(connections('archive-orbit', '?trail=sea' + ignore, true).here('blackhole', 'public')).toBe(
    '/worlds/blackhole?place=blackhole',
  );
  expect(connections('look-forest', '?via=shelf' + ignore, true).here('valley', 'private')).toBe(
    '/worlds/earth?place=valley&edition=private&look=look-forest&via=shelf',
  );
});

it('closes the sketchbook at the desk without boarding the train or retaining trial data', () => {
  const book = connections(
    'look-crosswind',
    '?place=coast&look=look-crosswind&via=port&sample=100&rail=desk&stop=valley',
    true,
  );
  expect(book.backLabel).toBe('shut');
  expect(book.restore).toBe(true);
  expect(book.here('coast', 'public')).toBe('/worlds/earth?place=coast&look=look-crosswind');
  expect(passageBetween('hearth-ridge', 'look-crosswind')).toEqual({ name: 'page', sign: 1 });
  expect(passageBetween('look-crosswind', 'hearth-ridge', true)).toEqual({ name: 'page', sign: -1 });
  for (const forward of [true, false]) {
    expect(book.route(forward, 'public')).toBe('/about?space=earth#home-present');
    expect(book.route(forward, 'private')).toBe('/about?space=earth&edition=private#home-present');
    expect(connections('look-crosswind', '', false).route(forward, 'public')).toBe('/worlds/earth?place=coast');
  }
});

it('keeps the ink painting in the living room and returns to its wall from either end', () => {
  expect(adjacent('alpine-peaks', 1)?.id).toBe('cascade-falls');
  expect(passageBetween('hearth-ridge', 'look-ink-flight')).toEqual({ name: 'panel', sign: 1 });
  expect(passageBetween('look-ink-flight', 'hearth-ridge')).toEqual({ name: 'panel', sign: -1 });
  const framed = connections('look-ink-flight', '?place=alpine&look=look-ink-flight', true);
  for (const direction of [true, false]) {
    expect(framed.route(direction, 'public')).toBe('/about?space=earth#home-painting');
    expect(framed.route(direction, 'private')).toBe('/about?space=earth&edition=private#home-painting');
    expect(connections('look-ink-flight', '', false).route(direction, 'public')).toBe('/worlds/earth?place=valley');
  }
});

it('shares the distance across the clouds and sea and resolves the final subpixel after a pause', () => {
  expect(flightProgress(true, 1, 1)).toBeCloseTo(flightProgress(false, 0, 0), 10);
  expect(flightProgress(false, 1, 1)).toBeCloseTo(1, 10);
  expect(seaProgress('departure', 1)).toBeCloseTo(seaProgress('inlet', 0), 10);
  expect(seaProgress('inlet', 1, 1)).toBeCloseTo(seaProgress('underwater', 0), 10);
  expect(seaProgress('underwater', 1, 1)).toBeCloseTo(1, 10);
  for (const span of [overlapFor('look-night-drift', 'hearth-ridge'), overlapFor('look-daybreak', 'mirror-bay')]) {
    expect(positionOnPath(1 + span, span).phase).toBe(1);
    expect(positionOnPath(-span, span).phase).toBe(1);
    expect(positionOnPath(1 + span - 0.0001, span).phase).toBeLessThan(1);
  }
});
