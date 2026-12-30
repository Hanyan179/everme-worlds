// @vitest-environment jsdom
import { expect, it, vi } from 'vite-plus/test';
import type { HomeJourney } from '@/lib/homeJourney';
import { createDeskScreens } from './deskScreens';
import { RoomFurniture } from './roomGeometry';

it('keeps the coastal wallpaper still as the clock and reading page change', () => {
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const rig = new RoomFurniture();
  try {
    const screens = createDeskScreens(rig);
    const page: HomeJourney = {
      personal: true,
      progress: 0,
      stop: { name: 'arrival', progress: 0, at: 0 },
      author: 'Demo',
      entries: [],
      desk: { locale: 'zh-CN', aboutLabel: '关于', chronicleLabel: '纪事', currentTitle: '近况', currentBody: '' },
    };
    const versions = () => [screens.notebook.version, screens.handset.version];
    const start = Date.UTC(2026, 11, 3, 1, 29, 0);
    screens.update(page, start);
    const [notebook, phone] = versions();
    page.progress = 0.36;
    screens.update(page, start + 59_999);
    expect(versions()).toEqual([notebook, phone]);
    screens.update(page, start + 60_000);
    expect(versions()).toEqual([notebook, phone + 1]);
    screens.update({ ...page, entries: [{ year: '2026', title: '公开纪事', subtitle: '', body: '' }] }, start + 60_001);
    expect(versions()).toEqual([notebook, phone + 2]);
  } finally {
    rig.dispose();
    context.mockRestore();
  }
});
