// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vite-plus/test';
import { fireEvent } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import SpaceBackdropShell from '@/components/backdrop/SpaceBackdropShell';
import { setRealmMode, setStageFocus } from '@/store/evermeStage';
import EvermeHome from './EvermeHome';

vi.mock('@/hooks/useHardwareGpu', () => ({ useHardwareGpu: () => false }));

describe('EvermeHome 统一三维地球与连续镜头巡航', () => {
  it('无 GPU 时保留旧首页入口与陪伴小精灵，且静止态不堆砌预览文字', async () => {
    const { container, getAllByRole } = await renderWithProviders(
      <>
        <SpaceBackdropShell />
        <EvermeHome />
      </>,
      { path: '/' },
    );

    expect(container.querySelector('.everme-world-stage')).toBeNull();
    expect(container.querySelector('.ev-orbit-visitor,span[aria-hidden="true"] svg circle')).toBeTruthy();
    expect(container.querySelector('.everme-readout')).toBeNull();

    const links = getAllByRole('link');
    const hrefs = links.map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/blog');
    expect(hrefs).toContain('/thinking');
    expect(hrefs).toContain('/products');
    expect(hrefs).toContain('/about');
  });

  it('悬停地球坐标信标时渐进披露单条实时内容与经纬海拔标识', async () => {
    const { container } = await renderWithProviders(<EvermeHome />, {
      path: '/',
    });

    const momentsWp = container.querySelector<HTMLElement>('.everme-wp--moments');
    expect(momentsWp).toBeTruthy();
    if (momentsWp) fireEvent.pointerEnter(momentsWp);

    expect(container.querySelector('.everme-readout')).toBeTruthy();
    setStageFocus(null);
  });

  it('旧巡航入口仍可从双星进入冬季机位并显示真实场景海拔', async () => {
    setRealmMode('auto');
    const { container } = await renderWithProviders(<EvermeHome />, {
      path: '/',
    });

    const whisperBtn = container.querySelector<HTMLButtonElement>('.everme-world-whisper');
    expect(whisperBtn).toBeTruthy();
    expect(whisperBtn?.textContent).toMatch(/(?:双星|雙星)/);
    if (whisperBtn) fireEvent.click(whisperBtn);
    expect(whisperBtn?.textContent).toMatch(/ALT 3\.8 KM.*(?:极光冰湖|極光冰湖)/);
    setRealmMode('auto');
  });
});
