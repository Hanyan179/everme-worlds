import type { FilmPlan, FilmReview, FilmScene, FilmShot, FilmSource, WorldScene } from '@everme/api-types';
import { newSceneId } from '@/data/studio';
import { hasCredential } from '@/lib/skillDocument';
import { collectionScene, COLLECTION_PLACES, isCollectionPlace, trialHref } from '@/lib/worlds';
import type { EvermeSceneId } from '@/lib/evermeWorld';
import { ids, lookFor, looks } from '@/scenes/catalog';
import { sceneHref } from './sceneDraft';

export const channels = ['douyin', 'x', 'other'];
export const goals = ['comment', 'follow', 'visit', 'build'];
export const stages = ['draft', 'planned', 'archived'];
export const tracks = ['music', 'voice'];
export const origins = ['douyin', 'x', 'document', 'github', 'codex', 'thought', 'image', 'resource'];
export type SceneChoice = Pick<FilmShot, 'place' | 'look'>;
export const backdrops: SceneChoice[] = [
  ...ids.map((look) => ({ place: looks[look].place, look })),
  ...(['orbit', 'home', ...COLLECTION_PLACES] as WorldScene[]).map((place) => ({ place, look: '' })),
];
export function locationOf({ place, look }: SceneChoice): EvermeSceneId {
  if (isCollectionPlace(place)) return collectionScene(place, lookFor(place, look));
  return place === 'home' ? 'hearth-ridge' : 'orbital-cosmos';
}
export function posterFor(shot: SceneChoice, phone = false) {
  const scene = locationOf(shot);
  return (
    '/worlds/low-power/' + (scene === 'look-night-drift' ? 'star-whale' : scene) + (phone ? '-phone' : '') + '.webp'
  );
}
export function visit(shot: FilmShot, scene?: FilmScene) {
  if (shot.scene_id) return scene && scene.id === shot.scene_id ? sceneHref(scene) : undefined;
  if (isCollectionPlace(shot.place)) return trialHref(shot.place, 0, lookFor(shot.place, shot.look));
  return shot.place === 'home' ? '/about?space=earth' : '/';
}
export function landscapeShot(at: SceneChoice): FilmShot {
  return {
    place: at.place,
    look: at.look,
    key: '',
    scene_id: '',
    scene_revision: 0,
    revision: 0,
    seconds: 4,
    line: '',
    direction: '',
  };
}
export function withSource(from: FilmShot, scene: FilmScene, source: FilmSource): FilmShot {
  return {
    ...from,
    place: scene.place,
    look: scene.look,
    scene_id: scene.id,
    scene_revision: scene.revision,
    key: source.key,
    revision: source.revision,
  };
}
export function draft(first: FilmShot = landscapeShot({ place: 'orbit', look: '' })): FilmPlan {
  return {
    id: newSceneId(),
    revision: 0,
    title: '',
    channel: 'douyin',
    goal: 'comment',
    stage: 'draft',
    shots: [first],
  };
}
export function sourceFor(shot: FilmShot, scenes: FilmScene[]) {
  const scene = scenes.find((s) => s.id === shot.scene_id);
  const item = scene?.sources.find((s) => s.key === shot.key);
  const unavailable = !!shot.scene_id && (!scene || !item);
  const changed = !!(
    item &&
    scene &&
    (item.revision !== shot.revision ||
      scene.revision !== shot.scene_revision ||
      shot.look !== scene.look ||
      shot.place !== scene.place)
  );
  return { scene, item, unavailable, changed };
}
// A source can have multiple editorial homes. Count it once, retain every choice.
export function sourceGroups(scenes: FilmScene[]) {
  const groups = new Map<string, { source: FilmSource; scenes: FilmScene[] }>();
  for (const scene of scenes)
    for (const source of scene.sources) {
      const match = groups.get(source.key);
      if (match) match.scenes.push(scene);
      else groups.set(source.key, { source, scenes: [scene] });
    }
  return [...groups.values()];
}
export function timings(shots: FilmShot[]) {
  let time = 0;
  const ranges = shots.map((shot, index) => {
    const start = time;
    time += Number.isInteger(shot.seconds) && shot.seconds > 0 ? shot.seconds : 0;
    return { index, shot, start, end: time };
  });
  return { ranges, total: time };
}
export function clockLabel(second: number) {
  const n = Math.floor(Math.max(0, second));
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}
export const issueCount = (f: FilmReview) => f.changed.length + f.missing.length;

// An owner can put a canonical repository address alone on the closing slate.
// Never infer it from an original, production notes or a different shot.
export function closingRepository(plan: FilmPlan) {
  const value = plan.shots.at(-1)?.line.trim();
  if (!value || !/^https:\/\/github\.com\/[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d_][a-z\d_.-]{0,99}$/i.test(value))
    return undefined;
  return value;
}
const unsafe = (value: string, limit: number) =>
  Array.from(value).length > limit || /[\p{Cc}\u2028\u2029]/u.test(value) || hasCredential(value);
export const invalidShot = (s: FilmShot) =>
  !Number.isInteger(s.seconds) ||
  s.seconds < 1 ||
  s.seconds > 60 ||
  (!s.line.trim() && !s.direction.trim()) ||
  unsafe(s.line, 120) ||
  unsafe(s.direction, 300) ||
  /[<>]/.test(s.line);
export function problem(plan: FilmPlan) {
  if (!plan.title.trim() || unsafe(plan.title, 96)) return 'titleError';
  if (plan.shots.length < 1 || plan.shots.length > 36 || timings(plan.shots).total > 300) return 'limit';
  if (plan.shots.some(invalidShot)) return 'shotError';
  return undefined;
}
export function samePlan(a: FilmPlan, b: FilmPlan) {
  return (
    a.id === b.id &&
    a.revision === b.revision &&
    a.title === b.title &&
    a.channel === b.channel &&
    a.goal === b.goal &&
    a.stage === b.stage &&
    a.shots.length === b.shots.length &&
    a.shots.every((shot, i) => (Object.keys(shot) as (keyof FilmShot)[]).every((k) => shot[k] === b.shots[i][k]))
  );
}
// The export has no title, path, direction, source metadata or implicit placeholder text.
export function subtitles(current: FilmReview, expected: FilmPlan) {
  const { plan } = current;
  if (!samePlan(plan, expected) || issueCount(current) || problem(plan)) return '';
  return timings(plan.shots)
    .ranges.filter(({ shot }) => shot.line.trim())
    .map(({ shot, start, end }, i) =>
      [String(i + 1), '00:' + clockLabel(start) + ',000 --> 00:' + clockLabel(end) + ',000', shot.line.trim(), ''].join(
        '\r\n',
      ),
    )
    .join('\r\n');
}
