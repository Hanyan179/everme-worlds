#!/usr/bin/env node
// Render the public, unbound scenery for devices with no accelerated WebGL 2.
// Write to a fresh staging directory. Review the images before placing them in public/worlds.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from '@playwright/test';
import { catalogPath, validateLook } from './scene-author.mjs';

const origin = process.env.EVERME_POSTER_ORIGIN ?? 'http://127.0.0.1:14998';
if (!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(origin)) throw Error('Use the loopback site for scene captures.');
const study = new Map([
  ['hearth-ridge', 'arrival'],
  ['home-book', 'arrival'],
  ['home-passage', 'passage'],
  ['home-sunset', 'sunset'],
  ['home-outlook', 'outlook'],
]);
if (!process.argv[2]) throw Error('Choose a fresh output directory and optionally one or more scene names.');
const output = resolve(process.argv[2]);
const voyages = new Map([
  ['launch-bow', 0],
  ['launch-bay', 3],
  ['launch-pier', 5],
]);
const shoals = new Map([
  ['lagoon', 63],
  ['bow-ray', 98],
]);
const ocean = new Map([
  ['reef-light', 31],
  ['star-whale', 60],
  ['sea-depth', 99],
]);
const horizon = new Map([
  ['photon-rim', 40],
  ['tidal-core', 72],
]);
const scenes = {
  ...Object.fromEntries([...horizon.keys()].map((name) => [name, '/worlds/blackhole?place=blackhole'])),
  ...Object.fromEntries([...voyages.keys()].map((name) => [name, '/?view=harbor'])),
  'orbital-cosmos': '/',
  'atlas-orbit': '/?view=atlas',
  'arrival-port': '/?view=harbor',
  'last-train': '/worlds/earth?place=coast&look=look-sea-rail&via=coast&stop=home',
  ...Object.fromEntries([...shoals.keys()].map((name) => [name, '/worlds/earth?place=coast&via=boat'])),
  ...Object.fromEntries([...ocean.keys()].map((name) => [name, '/worlds/earth?place=coast&look=look-night-drift'])),
  'earth-orbit': '/worlds/earth',
  'cascade-falls': '/worlds/earth?place=valley',
  'prairie-aurora': '/worlds/earth?place=prairie',
  'mirror-bay': '/worlds/earth?place=coast',
  'tidal-inlet': '/worlds/earth?place=coast&via=boat',
  'alpine-peaks': '/worlds/earth?place=alpine',
  'archive-orbit': '/worlds/blackhole?place=blackhole',
  'saturn-orbit': '/worlds/saturn?place=saturn',
  'workshop-orbit': '/worlds/comet?place=comet',
};
const seasonShots = JSON.parse(await readFile(new URL('../src/scenes/seasonShots.json', import.meta.url), 'utf8'));
for (const shot of seasonShots) {
  assert(Object.hasOwn(scenes, shot.scene) && !Object.hasOwn(scenes, shot.name));
  assert(/^[a-z-]+$/.test(shot.name) && shot.at > 0 && shot.at <= 1);
  scenes[shot.name] = scenes[shot.scene] + '#' + shot.name;
}
const looks = JSON.parse(await readFile(catalogPath, 'utf8'));
for (const [id, look] of Object.entries(looks)) {
  validateLook(id, look);
  const body = ['saturn', 'comet', 'blackhole'].includes(look.place) ? look.place : 'earth';
  scenes[id] = '/worlds/' + body + '?place=' + look.place + '&look=' + id;
}
const wanted = new Set(process.argv.slice(3));
// A book on an actual site can carry the owner's words. Only stage the study explicitly on a neutral copy.
const captureStudy = [...wanted].some((id) => study.has(id));
if (captureStudy) {
  for (const id of study.keys()) scenes[id] = '/about?space=earth';
  const loadPublic = async (path) => {
    const response = await fetch(origin + path, { redirect: 'error' });
    assert(response.ok);
    return response.json();
  };
  const site = await loadPublic('/api/site/config');
  const profile = await loadPublic('/api/pages/profile');
  if (
    site.author !== 'Everme' ||
    profile.chapters?.length !== 0 ||
    profile.skills?.length ||
    profile.jobs?.length ||
    profile.quote?.text
  )
    throw Error('Capture the study on an empty starter profile using its default identity.');
}
if ([...wanted].some((id) => !Object.hasOwn(scenes, id))) throw Error('Choose a registered scene name.');
await mkdir(output, { recursive: false });
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
try {
  for (const phone of [false, true]) {
    const context = await browser.newContext({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      deviceScaleFactor: phone ? 1.5 : 1,
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    let ownerRequests = 0;
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin && url.protocol !== 'data:' && url.protocol !== 'blob:') return route.abort();
      if (url.pathname.startsWith('/api/admin/')) {
        ownerRequests++;
        return route.abort();
      }
      if (captureStudy && url.pathname === '/api/pages/study-journey') {
        return route.fulfill({ json: { revision: 0, enabled: true, handset: {}, passage: {}, dedication: {} } });
      }
      if (
        url.pathname === '/api/pages/worlds' ||
        url.pathname.startsWith('/api/pages/places/') ||
        url.pathname === '/api/pages/world-links'
      )
        return route.fulfill({ json: [] });
      return route.continue();
    });
    for (const [scene, path] of Object.entries(scenes)) {
      if (wanted.size && !wanted.has(scene)) continue;
      const strokes = voyages.get(scene);
      if (strokes !== undefined) await page.emulateMedia({ reducedMotion: 'no-preference' });
      const response = await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
      // Two stops can share a path and differ only by their fragment.
      assert(response ? response.ok() : page.url() === origin + path, scene);
      const station = study.get(scene);
      const distance = shoals.get(scene) ?? ocean.get(scene) ?? horizon.get(scene);
      const frame = seasonShots.find((shot) => shot.name === scene);
      const active = frame
        ? frame.scene
        : station || scene === 'arrival-port' || strokes !== undefined
          ? 'hearth-ridge'
          : shoals.has(scene)
            ? 'tidal-inlet'
            : ocean.has(scene)
              ? 'look-night-drift'
              : scene === 'last-train'
                ? 'look-sea-rail'
                : horizon.has(scene)
                  ? 'archive-orbit'
                  : scene;
      const canvas = page.locator('.everme-world-stage[data-scene="' + active + '"] canvas.everme-world-canvas');
      await canvas.waitFor({ timeout: 12000 });
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('canvas.everme-world-canvas')).opacity === '1',
      );
      if (frame) {
        await page.waitForFunction(
          (target) => Number(document.querySelector('.walk-control input')?.value) === target,
          Math.round(100 * frame.at),
        );
        await page.waitForTimeout(442);
      } else if (station) {
        await page.waitForSelector('#home-passage', { state: 'attached', timeout: 9500 });
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.waitForTimeout(490);
        assert.equal(await page.locator('[data-memory-entry]').count(), 0);
        const book = scene === 'home-book';
        await page.emulateMedia({ reducedMotion: book ? 'no-preference' : 'reduce' });
        await page.evaluate(
          ({ stop, book }) => {
            const el = document.querySelector('[data-home-waypoint][data-home-station="' + stop + '"]');
            const line = (el.querySelector('h1,h2,h3') ?? el).getBoundingClientRect();
            const y = scrollY + line.top + line.height * 0.5 - innerHeight * (innerWidth < 768 ? 0.72 : 0.48);
            let top =
              stop === 'outlook' ? document.documentElement.scrollHeight : stop === 'arrival' ? 0 : Math.ceil(y) + 2;
            if (book) {
              const windowLine = document.querySelector('[data-home-station="threshold"]').getBoundingClientRect();
              const end =
                scrollY + windowLine.top + windowLine.height * 0.5 - innerHeight * (innerWidth < 768 ? 0.72 : 0.48);
              // On a neutral profile the first landmarks are the desk and doorway.
              // The home stop is fixed at zero even when the mobile
              // greeting sits at the bottom of the living room.
              top = end * (0.59 / 0.737);
            }
            scrollTo({ top, behavior: 'instant' });
          },
          { stop: station, book },
        );
        await page.waitForSelector('.everme-world-stage[data-home-station="' + station + '"]', { timeout: 8400 });
        await page.waitForTimeout(1480);
        const held = await page.evaluate(() => [
          document.querySelector('.ev-about')?.dataset.homeChapter,
          document.querySelector('.everme-world-stage')?.dataset.homeStation,
        ]);
        assert.deepEqual(held, [station, station], 'The requested frame moved during layout.');
      } else if (strokes !== undefined) {
        // Render an anonymous seat in the same live launch used by the site.
        await page.waitForFunction(
          () =>
            document.querySelector('.opening')?.dataset.stage === 'port' && !document.documentElement.dataset.passage,
        );
        await page
          .locator('.arrival-point[data-mark="bay"]:visible, .landing-choice[data-choice="bay"]:visible')
          .first()
          .click();
        await page.waitForSelector('.harbor-ride');
        await page.waitForSelector('.everme-world-stage[data-scene="tidal-inlet"]');
        // The first frame of a new crossing can still be the old pier.
        // Wait for actual movement before asking whether the boat has settled.
        await page.waitForFunction(() => document.documentElement.dataset.passage === 'travel');
        const settle = async () => {
          await page.waitForTimeout(247);
          await page.waitForFunction(() => !document.documentElement.dataset.passage);
          await page.waitForTimeout(338);
        };
        await settle();
        for (let i = 0; i < strokes; i++) await page.locator('.oar-row button').first().click();
        await settle();
        assert.equal(await page.locator('.harbor-ride').count(), 1);
      } else if (distance !== undefined) {
        const control = page.locator('.walk-control input');
        await control.waitFor();
        await page.waitForTimeout(640);
        await control.evaluate((el, value) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(value));
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }, distance);
        await page.waitForTimeout(1060);
      } else {
        if (scene === 'arrival-port') await page.waitForSelector('.opening[data-stage="port"]');
        await page.waitForTimeout(
          path === '/' || scene === 'earth-orbit' || scene === 'arrival-port' || scene === 'atlas-orbit' ? 1830 : 732,
        );
      }
      assert.equal(ownerRequests, 0);
      assert.equal(await page.locator('.collection').count(), 0);
      const pixels = await (strokes !== undefined ? page.locator('.everme-world-canvas') : canvas).evaluate(
        (el) =>
          new Promise((done, fail) => {
            if (el.dataset.lookFallback) {
              fail(Error('Missing renderer'));
              return;
            }
            requestAnimationFrame(() => {
              const data = el.toDataURL('image/webp', 0.888);
              if (data.length < 2500 || !data.startsWith('data:image/webp;base64,')) {
                fail(Error('Blank capture'));
                return;
              }
              done(data.split(',')[1]);
            });
          }),
      );
      const key = scene + (phone ? '-phone' : '') + '.webp';
      const bytes = Buffer.from(pixels, 'base64');
      await writeFile(join(output, key), bytes, { flag: 'wx' });
      if (!phone && ['hearth-ridge', 'alpine-peaks', 'mirror-bay', 'cascade-falls', 'prairie-aurora'].includes(scene)) {
        const jpeg = await canvas.evaluate(
          (el) =>
            new Promise((resolve) =>
              requestAnimationFrame(() => resolve(el.toDataURL('image/jpeg', 0.92).split(',')[1])),
            ),
        );
        await writeFile(join(output, scene + '.jpg'), Buffer.from(jpeg, 'base64'), { flag: 'wx' });
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      console.log(key, bytes.length);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
