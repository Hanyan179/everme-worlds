import { describe, expect, it } from 'vite-plus/test';
import { sourceRule, sceneHref, moveSceneKey, assistantScope, assistantFilter } from './sceneDraft';
import { cardKey, isWorldReference, readingCard } from '@/lib/landscapeCollection';
import { recordingCaptions } from '@/lib/recordingCaptions';

const id = '0df031393c214bf2ba74a2aadcb24501';
const filter = {
  category: '0',
  kind: 'recording',
  media: '',
  q: 'wave',
  status: 'draft',
  tags: ['shore', 'water'],
  tag_mode: 'any',
  untagged: false,
};
const labels = [
  { id: 7, name: 'water' },
  { id: 2, name: 'shore' },
];

describe('Owner scene handoff', () => {
  it('carries exact filters, keeps zero distinct and refuses a missing tag or trash', () => {
    expect(sourceRule(filter, labels)).toMatchObject({
      category_id: 0,
      kind: 'recording',
      status: 'draft',
      q: 'wave',
      tag_ids: [2, 7],
      match_any: true,
    });
    expect(sourceRule({ ...filter, category: '' }, labels)?.category_id).toBeNull();
    expect(sourceRule(filter, labels.slice(1))).toBeNull();
    expect(sourceRule({ ...filter, status: 'trashed' }, labels)).toBeNull();
  });
  it('passes only reproducible filter IDs and blocks keywords or unrecognized conditions', () => {
    const draft = sourceRule({ ...filter, q: '' }, labels);
    const scope = assistantFilter(draft);
    expect(JSON.parse(scope ?? 'null')).toEqual({
      category_id: 0,
      tag_ids: [2, 7],
      match_any: true,
      kind: 'recording',
      status: 'draft',
    });
    expect(assistantFilter(sourceRule(filter, labels))).toBeNull();
    expect(assistantFilter(sourceRule({ ...filter, q: '', kind: 'unrecognized' }, labels))).toBeNull();
    expect(assistantFilter(sourceRule({ ...filter, q: '' }, []))).toBeNull();
  });
  it('reorders by identity without changing the original selection', () => {
    const original = ['image:a', 'thought:1', 'document:1', 'recording:1'];
    expect(moveSceneKey(original, 3, 0)).toEqual(['recording:1', 'image:a', 'thought:1', 'document:1']);
    expect(moveSceneKey(original, 1, 4)).toBe(original);
    expect(original[0]).toBe('image:a');
  });
  it('limits a link to the private scene and a handoff to revision pairs', () => {
    expect(sceneHref({ id, place: 'coast', look: 'look-night-drift' })).toBe(
      '/worlds/earth?place=coast&edition=private&look=look-night-drift&studio=' + id,
    );
    expect(sceneHref({ id, place: 'coast', look: 'look-forest' })).toBeUndefined();
    expect(sceneHref({ id, place: 'home', look: '' })).toBeUndefined();
    const row = {
      key: 'document:1',
      revision: 8,
      title: 'not included',
      url: 'https://example.org',
      summary: 'not included',
    };
    expect(JSON.parse(assistantScope([row]))).toEqual([{ key: row.key, revision: 8 }]);
  });
  it('keeps private files out of public world connections', () => {
    for (const [kind, sourceId] of [
      ['image', 'sample'],
      ['recording', '21'],
      ['document', '21'],
      ['resource', 'sample'],
      ['thought', '21'],
    ]) {
      const key = kind + ':' + sourceId;
      const card = readingCard({
        kind,
        id: sourceId,
        title: 'item',
        summary: '',
        key,
        revision: 2,
        category: null,
        tags: [],
      });
      expect(cardKey(card)).toBe(key);
      expect(isWorldReference(card.reference)).toBe(!['image', 'recording'].includes(kind));
      expect(card.url).toBe('/admin/resources?item=' + encodeURIComponent(key));
    }
  });
  it('preserves plain text and only converts timed subtitle exports into tracks', () => {
    expect(recordingCaptions('A recording with no times.')).toBeNull();
    expect(recordingCaptions('1\n00:00:02,010 --> 00:00:06,222\nField notes')).toBe(
      'WEBVTT\n\n1\n00:00:02.010 --> 00:00:06.222\nField notes',
    );
  });
});
