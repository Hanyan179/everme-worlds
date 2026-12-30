// SPDX-License-Identifier: AGPL-3.0-only
import { readFile, readdir, writeFile, rename, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const catalogPath = join(root, 'src/scenes/catalog.json');
const slots = ['valley', 'prairie', 'coast', 'alpine', 'comet', 'blackhole', 'saturn'];
export const sceneFile = (id) => join(root, 'src/scenes/looks/' + id + '.ts');
const labelKeys = ['title', 'action', 'back', 'carrier', 'walk'];
export function validateLook(id, look) {
  if (!/^look-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) || id.length > 55)
    throw Error('Use a short lower-case scene slug, for example tidal-garden.');
  if (!slots.includes(look?.place)) throw Error('Use --place ' + slots.join('|'));
  for (const [key, value] of Object.entries(look)) {
    if (![...labelKeys, 'wide', 'portrait', 'place', 'languages', 'motion'].includes(key))
      throw Error('Unsupported display field ' + key);
    if (
      key === 'motion' &&
      value !== 'ink' &&
      !(value === 'dive' && look.place === 'coast') &&
      !(value === 'rise' && look.place === 'prairie')
    )
      throw Error('Use ink for a paper transition, dive at the coast or rise over the prairie.');
    if (key === 'languages') {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error('Expected an object of translations.');
      for (const [language, row] of Object.entries(value)) {
        if (!/^[a-z]{2}(?:-[A-Z]{2})?$/.test(language) || !row || typeof row !== 'object' || Array.isArray(row))
          throw Error('Invalid locale in scene catalog.');
        for (const [part, copy] of Object.entries(row))
          if (!labelKeys.includes(part) || !shortLabel(copy)) throw Error('Invalid translated scene label.');
      }
    }
  }
  for (const k of labelKeys) if (!shortLabel(look[k])) throw Error('Use short display text for --' + k + '.');
  if (
    !Number.isInteger(look.wide) ||
    !Number.isInteger(look.portrait) ||
    look.portrait < 1 ||
    look.portrait > look.wide ||
    look.wide > 12
  )
    throw Error('Choose 1 to 12 foreground subjects. Portrait capacity cannot exceed wide capacity.');
}
function shortLabel(value) {
  return typeof value === 'string' && value.trim() && Array.from(value).length <= 48 && !/[<>\p{Cc}]/u.test(value);
}
const hasSite = () => existsSync(join(root, 'backend/Cargo.toml'));
const template = () => readFile(join(root, 'scene-kit/templates/scene.ts.tpl'), 'utf8');
function scenePaths(id, place) {
  const body = ['saturn', 'comet', 'blackhole'].includes(place) ? place : 'earth';
  const ownerView = '/worlds/' + body + '?place=' + place + '&edition=private&look=' + id;
  return {
    id,
    file: 'src/scenes/looks/' + id + '.ts',
    preview: '?look=' + id,
    ...(hasSite() ? { ownerView, trial: ownerView + '&sample=0' } : {}),
  };
}

// Works immediately after cloning. Inspect source only, never import a scene or connect to an owner's site.
export async function inspectScenes(requested) {
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
  if (requested !== undefined && !Object.hasOwn(catalog, requested))
    throw Error('Unregistered look. Run inspect for IDs.');
  const files = await readdir(join(root, 'src/scenes/looks'), { withFileTypes: true });
  const modules = new Set(files.filter((f) => f.isFile() && f.name.endsWith('.ts')).map((f) => f.name.slice(0, -3)));
  const initial = await template();
  const looks = [];
  for (const [id, look] of Object.entries(catalog)) {
    if (requested !== undefined && id !== requested) continue;
    validateLook(id, look);
    const source = modules.has(id) ? await readFile(sceneFile(id), 'utf8') : null;
    const scaffold = initial.replaceAll('__CAPACITY__', String(look.wide));
    looks.push({
      ...scenePaths(id, look.place),
      place: look.place,
      wide: look.wide,
      portrait: look.portrait,
      source: source === null ? 'missing' : source.trim() === scaffold.trim() ? 'scaffold' : 'present',
    });
  }
  return {
    edition: hasSite() ? 'site' : 'scene-kit',
    guide: 'AGENTS.md',
    catalog: 'src/scenes/catalog.json',
    contract: 'src/scenes/scene.ts',
    places: slots,
    looks,
    unregistered: [...modules].filter((id) => !Object.hasOwn(catalog, id)).sort(),
  };
}

export async function createLook(slug, options) {
  const id = 'look-' + (slug ?? '');
  const name = options.title ?? slug;
  const look = {
    place: options.place,
    title: name,
    carrier: options.carrier ?? 'Objects',
    action: options.action ?? name,
    walk: options.walk ?? 'Approach',
    back: options.back ?? 'Return',
    wide: Number(options.wide ?? 5),
    portrait: Number(options.portrait ?? 3),
    ...(options.motion === undefined ? {} : { motion: options.motion }),
  };
  validateLook(id, look);
  const before = await readFile(catalogPath, 'utf8');
  const existing = JSON.parse(before);
  if (Object.hasOwn(existing, id)) throw Error('That look already exists. Pick a different name.');
  const source = (await template()).replaceAll('__CAPACITY__', String(look.wide));
  const file = sceneFile(id);
  const temp = catalogPath + '.' + randomUUID() + '.tmp';
  await writeFile(file, source, { flag: 'wx' });
  try {
    await writeFile(temp, JSON.stringify({ ...existing, [id]: look }, null, 2) + '\n', { flag: 'wx' });
    if ((await readFile(catalogPath, 'utf8')) !== before)
      throw Error('Catalog changed. Inspect the other edit before retrying.');
    await rename(temp, catalogPath);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    if ((await readFile(file, 'utf8').catch(() => null)) === source) await unlink(file);
    throw error;
  }
  return { ...scenePaths(id, look.place), source: 'scaffold' };
}
