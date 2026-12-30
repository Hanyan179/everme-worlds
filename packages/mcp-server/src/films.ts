// SPDX-License-Identifier: AGPL-3.0-only
// Source IDs locate private context. They never become narration or public links.
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { FilmBoard, FilmCut, FilmPlan, FilmReview } from '@everme/api-types';
import type { ApiClient } from './api.js';
import type { Tool } from './toolSpec.js';
import { stamp } from './studio.js';

const base = '/api/admin/scene-films';
const obj = (properties: Record<string, unknown>, required = Object.keys(properties)): Tool['inputSchema'] => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const id = { type: 'string', pattern: '^[a-f0-9]{32}$' };
const revision = { type: 'integer', minimum: 0, maximum: 4294967295 };
const choice = (...values: string[]) => ({ type: 'string', enum: values });
const shot = obj({
  place: choice('home', 'orbit', 'coast', 'valley', 'prairie', 'alpine', 'comet', 'blackhole', 'saturn'),
  look: { type: 'string', maxLength: 96 },
  scene_id: { type: 'string', pattern: '^(?:[a-f0-9]{32})?$' },
  scene_revision: revision,
  key: { type: 'string', maxLength: 174 },
  revision,
  seconds: { type: 'integer', minimum: 1, maximum: 60 },
  direction: { type: 'string', maxLength: 300 },
  line: { type: 'string', maxLength: 120 },
});
const fields = {
  title: { type: 'string', minLength: 1, maxLength: 96 },
  channel: choice('douyin', 'x', 'other'),
  goal: choice('follow', 'comment', 'visit', 'build'),
  stage: choice('draft', 'planned', 'archived'),
  shots: { type: 'array', items: shot, minItems: 1, maxItems: 36 },
};
const form = { id, revision, ...fields };
const location = (key: string) => '/admin/scene-films?id=' + key;
const clear = (r: FilmReview) => !r.missing.length && !r.changed.length;
const details = (api: ApiClient, key: string) => api.request<FilmReview>('GET', base + '/' + encodeURIComponent(key));

// Explicit stdin only. No MCP tool can read a workstation path or fetch a remote file.
export async function attachReview(api: ApiClient, args: string[], input: AsyncIterable<Uint8Array>) {
  const [key, plan, track, current] = args;
  if (
    args.length !== 4 ||
    !/^[a-f0-9]{32}$/.test(key) ||
    !/^[1-9]\d{0,9}$/.test(plan) ||
    !['voice', 'music'].includes(track) ||
    !/^(?:0|[1-9]\d{0,9})$/.test(current)
  )
    throw Error('Expected film-cut ID PLAN_REVISION voice|music CURRENT_CUT_REVISION < review.mp4');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(api.origin).hostname))
    throw Error('Review copies are limited to the local owner site.');
  const before = await details(api, key);
  if (!clear(before) || before.plan.revision !== Number(plan)) throw Error('Review the current plan and sources.');
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of input) {
    bytes += chunk.length;
    if (bytes > 48 * 1024 * 1024) throw Error('Use a review copy up to 48 MiB.');
    parts.push(chunk);
  }
  const data = Buffer.concat(parts);
  if (data.toString('ascii', 4, 8) !== 'ftyp') throw Error('Expected an MP4 file.');
  const sha256 = createHash('sha256').update(data).digest('hex');
  const endpoint = base + '/' + key + '/cuts';
  const cut = await api.request<FilmCut>('PUT', endpoint + '/' + track + '/' + current, {
    query: { plan_revision: Number(plan) },
    body: new Blob([data], { type: 'video/mp4' }),
  });
  const latest = (await api.request<FilmCut[]>('GET', endpoint)).find((v) => v.track === track);
  if (
    !isDeepStrictEqual(cut, latest) ||
    cut.track !== track ||
    cut.plan_revision !== Number(plan) ||
    ![Number(current), Number(current) + 1].includes(cut.revision) ||
    cut.sha256 !== sha256 ||
    cut.bytes !== bytes ||
    !data.equals(await api.filmCut(key, track, cut.revision))
  )
    throw Error('Review copy verification failed.');
  return {
    visibility: 'private',
    verified: true,
    track,
    bytes,
    revision: cut.revision,
    plan_revision: cut.plan_revision,
    admin_path: location(key),
  };
}
export function filmTools(api: ApiClient): Tool[] {
  return [
    {
      name: 'everme_list_film_plans',
      description:
        '列出本人的短片策划和可选场景。仅在指定 scene_id 时返回该场景的选材标题、来源标记、状态与版本。来源标记不代表可公开或可转载。',
      inputSchema: obj({ scene_id: id }, []),
      handler: async ({ scene_id }) => {
        const board = await api.request<FilmBoard>('GET', base);
        const selection = scene_id ? board.scenes.find((s) => s.id === scene_id) : undefined;
        if (scene_id && !selection) throw Error('Unknown scene.');
        return {
          visibility: 'private',
          films: board.films.map(({ plan, changed, missing }) => ({
            id: plan.id,
            revision: plan.revision,
            title: plan.title,
            stage: plan.stage,
            channel: plan.channel,
            goal: plan.goal,
            seconds: plan.shots.reduce((n, s) => n + s.seconds, 0),
            issues: changed.length + missing.length,
            admin_path: location(plan.id),
          })),
          scenes: board.scenes.map(({ sources, ...s }) => ({ ...s, count: sources.length })),
          selection,
        };
      },
    },
    {
      name: 'everme_get_film_plan',
      description: '读取一份私人分镜、字幕和待核对项。变动或缺失的镜头编号从零开始。不会请求原件正文。',
      inputSchema: obj({ id }),
      handler: async (args) => ({
        visibility: 'private',
        ...(await details(api, String(args.id))),
        cuts: (await api.request<FilmCut[]>('GET', base + '/' + encodeURIComponent(String(args.id)) + '/cuts')).map(
          ({ track, revision, plan_revision, bytes }) => ({ track, revision, plan_revision, bytes }),
        ),
        admin_path: location(String(args.id)),
      }),
    },
    {
      name: 'everme_plan_film',
      description:
        '预演短片分镜，整片不超过 300 秒。新建省略 id、revision。纯风景的 scene_id、key 留空，两处修订填 0。绑定原件时用所选场景和选材的实际编号、版本及画风。direction 为私人镜头说明，line 为单独撰写的字幕。不复制原文，不写入。',
      inputSchema: obj(form, Object.keys(fields)),
      handler: async (args) => {
        if ((args.id === undefined) !== (args.revision === undefined))
          throw Error('Supply both plan id and revision for edits.');
        const input = { id: randomUUID().replaceAll('-', ''), revision: 0, ...args };
        const result = await api.request<FilmReview>('POST', base + '/preview', { body: input });
        const plan = result.plan;
        return {
          writes: 0,
          visibility: 'private',
          ready: clear(result),
          ...result,
          save: clear(result) ? { plan, confirmation: stamp(api.origin, 'film', plan) } : null,
          admin_path: location(plan.id),
        };
      },
    },
    {
      name: 'everme_save_film',
      description:
        '只提交本人已授权且预演通过的完整 save 对象，回读分镜及选材版本。稿件只保存在本站，不导出原文、不运行脚本、不对外发布。',
      inputSchema: obj({ plan: obj(form), confirmation: { type: 'string', pattern: '^[a-f0-9]{64}$' } }),
      handler: async (args) => {
        const plan = args.plan as FilmPlan;
        if (stamp(api.origin, 'film', plan) !== args.confirmation)
          throw Error('Review this plan on the target site first.');
        const saved = await api.request<FilmReview>('PUT', base + '/' + encodeURIComponent(plan.id), { body: plan });
        const after = await details(api, plan.id);
        const verified =
          isDeepStrictEqual(saved.plan, after.plan) &&
          isDeepStrictEqual({ ...plan, revision: saved.plan.revision }, after.plan) &&
          [plan.revision, plan.revision + 1].includes(after.plan.revision);
        return {
          visibility: 'private',
          id: plan.id,
          revision: after.plan.revision,
          verified,
          applied: saved.applied,
          selection_current: clear(after),
          admin_path: location(plan.id),
        };
      },
    },
  ];
}
