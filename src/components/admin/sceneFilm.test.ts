import { describe, expect, it } from 'vite-plus/test';
import type { FilmPlan, FilmReview, FilmScene, FilmSource } from '@everme/api-types';
import {
  closingRepository,
  issueCount,
  landscapeShot,
  problem,
  sourceFor,
  sourceGroups,
  subtitles,
  timings,
  visit,
  withSource,
} from './sceneFilm';
import { sectionFor } from './adminNavigation';

const source: FilmSource = {
  key: 'document:17',
  revision: 3,
  title: 'Private original',
  origin: 'x',
  kind: 'document',
  status: 'draft',
  modified: false,
};
const grove: FilmScene = {
  id: 'a'.repeat(32),
  name: 'Private scene',
  place: 'valley',
  look: 'look-forest',
  revision: 9,
  sources: [source],
};
const empty = { ...landscapeShot({ place: 'orbit', look: '' }), seconds: 3, direction: 'Private direction' };
const selected = withSource({ ...empty, seconds: 4, line: 'One caption' }, grove, source);
const plan: FilmPlan = {
  id: 'b'.repeat(32),
  title: 'Private title',
  revision: 2,
  goal: 'follow',
  stage: 'planned',
  channel: 'douyin',
  shots: [empty, selected],
};
const review: FilmReview = { plan, missing: [], changed: [], private_count: 1, applied: false };

describe('Private film source and export rules', () => {
  it('links only explicit repository captions on the final shot', () => {
    const link = 'https://github.com/site/worlds';
    const end = { ...empty, line: link };
    expect(closingRepository({ ...plan, shots: [empty, end] })).toBe(link);
    expect(closingRepository({ ...plan, shots: [end, empty] })).toBeUndefined();
    expect(closingRepository({ ...plan, shots: [{ ...empty, direction: link }] })).toBeUndefined();
    for (const line of [
      link + '?query',
      link + '#anchor',
      link + '/..',
      'https://github.com.example/site/worlds',
      'https://name@github.com/site/worlds',
      'http://127.0.0.1/site/worlds',
      'javascript:alert(1)',
    ])
      expect(closingRepository({ ...plan, shots: [{ ...empty, line }] })).toBeUndefined();
  });
  it('shows each source once while retaining both scene bindings and their own versions', () => {
    const shore: FilmScene = { ...grove, id: 'c'.repeat(32), place: 'coast', look: 'look-crosswind', revision: 1 };
    const bank = sourceGroups([grove, shore]);
    expect(bank).toEqual([{ source, scenes: [grove, shore] }]);
    expect(sourceFor(selected, [shore]).unavailable).toBe(true);
    expect(sourceFor(selected, [{ ...grove, revision: 10 }]).changed).toBe(true);
    expect(sourceFor(selected, [{ ...grove, sources: [{ ...source, revision: 4 }] }]).changed).toBe(true);
    expect(sourceFor(selected, [{ ...grove, sources: [] }]).unavailable).toBe(true);
    expect(visit(selected, shore)).toBeUndefined();
    expect(visit(selected, grove)).toContain('edition=private');
    expect(visit(selected, grove)).toContain('studio=' + grove.id);
    expect(visit(landscapeShot(grove))).toContain('sample=0');
    expect(visit(landscapeShot(grove))).not.toContain('studio=');
  });
  it('exports only authored captions, preserving silent shots and rejecting stale plans', () => {
    expect(timings(plan.shots).total).toBe(7);
    expect(subtitles(review, plan)).toBe('1\r\n00:00:03,000 --> 00:00:07,000\r\nOne caption\r\n');
    expect(subtitles({ ...review, changed: [0] }, plan)).toBe('');
    expect(subtitles({ ...review, missing: [1] }, plan)).toBe('');
    expect(subtitles(review, { ...plan, revision: 1 })).toBe('');
    expect(subtitles(review, { ...plan, shots: [...plan.shots].reverse() })).toBe('');
    expect(issueCount({ ...review, changed: [0], missing: [1] })).toBe(2);
  });
  it('prevents invalid timings, cue injection and secret-shaped text', () => {
    for (const line of ['<i>script</i>', 'bad\ncue', 'bad\u2028cue', 'api_key=synthetic_secret'])
      expect(problem({ ...plan, shots: [{ ...selected, line }] })).toBe('shotError');
    expect(problem({ ...plan, shots: [{ ...empty, seconds: 2.5 }] })).toBe('shotError');
    expect(problem({ ...plan, shots: Array.from({ length: 6 }, () => ({ ...empty, seconds: 60 })) })).toBe('limit');
    expect(problem({ ...plan, shots: Array.from({ length: 37 }, () => empty) })).toBe('limit');
  });
  it('keeps the studio out of other roles and labels its own deep links', () => {
    expect(sectionFor(false, '/admin/scene-films', '', '')).toBeUndefined();
    expect(sectionFor(true, '/admin/scene-films', '?id=' + plan.id, '')?.child?.label).toBe('film.title');
  });
});
