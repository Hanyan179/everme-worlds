import { describe, expect, it } from 'vite-plus/test';
import { manuscriptSnapshot } from './manuscriptSnapshot';
import type { PostFormInput } from '@/schemas/post';

describe('manuscript save snapshot', () => {
  it('ignores server metadata, optional-field mounting and empty locale link lists', () => {
    const initial = { title: 'Title', content: 'Body' };
    const mounted = { content: 'Body', title: 'Title', summary: '', cover: '', tags: [], revision: 4 };
    expect(manuscriptSnapshot(initial, {})).toBe(manuscriptSnapshot(mounted, { en: [] }));
  });
  it('keeps actual text and metadata edits dirty, including edits made during a save', () => {
    const values: PostFormInput = { title: 'Title', content: 'Body', category: 'Before' };
    const submitted = manuscriptSnapshot(values, {});
    values.content = 'Body\n';
    expect(manuscriptSnapshot(values, {})).not.toBe(submitted);
    values.content = 'Body';
    values.category = 'After';
    expect(manuscriptSnapshot(values, {})).not.toBe(submitted);
  });
  it('keeps AI history dirty after restoring the original visible component', () => {
    const values: PostFormInput = { title: 'Title', content: '<Note>Original</Note>', component_versions: {} };
    const before = manuscriptSnapshot(values, {});
    values.component_versions = {
      en: [
        {
          id: 'component',
          block_index: 0,
          active: 1,
          versions: [
            { number: 1, source: '<Note>Original</Note>', created_at: '2026-11-12T00:00:00Z', instruction: '' },
            {
              number: 2,
              source: '<Note>AI rewrite</Note>',
              created_at: '2026-11-12T01:00:00Z',
              instruction: 'Rewrite',
            },
          ],
        },
      ],
    };
    expect(manuscriptSnapshot(values, {})).not.toBe(before);
  });
});
