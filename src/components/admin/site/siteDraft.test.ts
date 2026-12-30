import { describe, expect, it } from 'vite-plus/test';
import { siteFieldChanged, siteProblems, type Draft } from './siteDraft';

const base: Draft = {
  default_locale: 'zh-TW',
  locales: ['zh-TW'],
  name: '宙と木',
  author: '',
  description: '',
  email: '',
  github: '',
  disabled_pages: [],
  theme: 'saturn',
  expected_revision: 0,
  page_titles: {},
  page_descriptions: {},
  launch_pad: { lat: 23.7, lon: 121 },
};

describe('siteFieldChanged', () => {
  it('restoring the same selections in another order is not an edit', () => {
    const saved = { ...base, locales: ['zh-TW', 'zh-CN', 'en'], disabled_pages: ['photos', 'friends'] };
    const restored = { ...saved, locales: ['zh-TW', 'en', 'zh-CN'], disabled_pages: ['friends', 'photos'] };
    expect(siteFieldChanged('locales', restored, saved)).toBe(false);
    expect(siteFieldChanged('disabled_pages', restored, saved)).toBe(false);
    expect(siteFieldChanged('locales', { ...saved, locales: ['zh-TW', 'ja', 'en'] }, saved)).toBe(true);
    expect(siteFieldChanged('disabled_pages', { ...saved, disabled_pages: ['photos'] }, saved)).toBe(true);
    expect(siteFieldChanged('default_locale', { ...saved, default_locale: 'en' }, saved)).toBe(true);
  });

  it('distinguishes an untouched translation from removing a saved title', () => {
    const saved = { ...base, page_titles: { works: { en: 'Works' } } };
    const blank = { ...base, page_titles: { works: { en: '' } } };
    expect(siteFieldChanged('page_titles', blank, base)).toBe(false);
    expect(siteFieldChanged('page_titles', blank, saved)).toBe(true);
    expect(siteFieldChanged('page_descriptions', { ...base, page_descriptions: { home: { en: '' } } }, base)).toBe(
      false,
    );
  });
});

describe('siteProblems', () => {
  it('站名空白或太長都擋', () => {
    expect(siteProblems({ ...base, name: '   ' })).toEqual([{ field: 'name', key: 'nameRequired' }]);
    expect(siteProblems({ ...base, name: '字'.repeat(61) })[0]).toMatchObject({ key: 'nameTooLong', max: 60 });
    expect(siteProblems(base)).toEqual([]);
  });

  it('信箱要有 @、GitHub 貼網址或帶 @ 也收', () => {
    expect(siteProblems({ ...base, email: 'nope' })).toEqual([{ field: 'email', key: 'email' }]);
    expect(siteProblems({ ...base, email: 'me@example.com' })).toEqual([]);
    expect(siteProblems({ ...base, github: 'https://github.com/Koimsurai/' })).toEqual([]);
    expect(siteProblems({ ...base, github: '@Koimsurai' })).toEqual([]);
    expect(siteProblems({ ...base, github: 'a/b' })).toEqual([{ field: 'github', key: 'github' }]);
  });

  it('發射台：緯度 ±70、經度 ±180，欄位清空（NaN）也擋', () => {
    const pad = (lat: number, lon: number) => siteProblems({ ...base, launch_pad: { lat, lon } });
    expect(pad(39.7, -105)).toEqual([]);
    expect(pad(71, 0)[0]).toMatchObject({ field: 'launch_pad', key: 'launchPad', max: 70 });
    expect(pad(0, 181)).toHaveLength(1);
    expect(pad(Number.NaN, 0)).toHaveLength(1);
  });
});
