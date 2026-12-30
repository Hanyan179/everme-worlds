// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { DEFAULT_BRANDING } from '@/data/branding';
import { ADMIN_APPEARANCE_KEY } from '@/hooks/useAdminAppearance';
import { loadAdminI18n, setAdminLang } from '@/i18n/admin-i18n';
import { TOKEN_KEY } from '@/lib/authToken';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import AdminPreferences from './AdminPreferences';

function mockAdminApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      switch (url) {
        case '/api/auth/providers':
          return Promise.resolve(
            Response.json({
              google: { enabled: false, clientId: '' },
              github: { enabled: false, clientId: '' },
            }),
          );
        case '/api/auth/me':
          return Promise.resolve(Response.json({ id: 0, displayName: '测试站长', provider: 'admin', role: 'OWNER' }));
        case '/api/site/branding':
          return Promise.resolve(Response.json(DEFAULT_BRANDING));
        case '/api/admin/site/branding':
          return Promise.resolve(Response.json({ ...DEFAULT_BRANDING, navigation_icons: {} }));
        default:
          return Promise.reject(new Error(`Unexpected request: ${url}`));
      }
    }),
  );
}

async function renderPreferences() {
  const result = await renderWithProviders(<AdminPreferences />, { path: '/admin/preferences' });
  await screen.findByRole('button', { name: /^(保存标识|Save identity)$/ });
  return result;
}

beforeEach(async () => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(window, 'scrollTo').mockImplementation(vi.fn());
  localStorage.clear();
  localStorage.setItem(TOKEN_KEY, 'fixture-preferences-session');
  document.documentElement.dataset.theme = 'saturn';
  await setAdminLang('zh-CN');
  mockAdminApi();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.adminTheme;
  delete document.documentElement.dataset.theme;
});

describe('后台个性化页面', () => {
  it('以页面呈现有标签的外观与语言控件，本地偏好无需提交且标识设置单独保存', async () => {
    await renderPreferences();

    expect(screen.getByRole('heading', { level: 1, name: '个性化' })).toBeTruthy();
    const appearance = screen.getByRole('group', { name: '外观' });
    expect(within(appearance).getAllByRole('radio')).toHaveLength(3);
    expect(within(appearance).getByRole<HTMLInputElement>('radio', { name: '浅色' }).checked).toBe(true);
    expect(within(appearance).getByRole('radio', { name: '深色' })).toBeTruthy();
    expect(within(appearance).getByRole('radio', { name: '跟随系统' })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '简体中文' }).checked).toBe(true);
    expect(screen.getByText('更改会自动保存在当前浏览器')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      appearance
        .closest('.adm-preferences-fields')
        ?.querySelector('button:not([role="combobox"]):not([role="switch"])'),
    ).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存标识' }).disabled).toBe(true);
  });

  it('自动翻译与后台语言分别保存，选择的译文语言在再次打开时恢复', async () => {
    const view = await renderPreferences();
    const toggle = screen.getByRole('switch', { name: '发布原稿时自动翻译' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('checkbox', { name: 'English' }));
    view.unmount();
    await renderPreferences();
    expect(screen.getByRole('switch', { name: '发布原稿时自动翻译' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'English' }).checked).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '简体中文' }).checked).toBe(true);
  });

  it('外观选择立即保存并在重新进入页面后恢复，公开站点主题保持独立', async () => {
    const first = await renderPreferences();
    fireEvent.click(screen.getByRole('radio', { name: '深色' }));
    expect(localStorage.getItem(ADMIN_APPEARANCE_KEY)).toBe('dark');
    expect(document.documentElement.dataset.adminTheme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('saturn');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存标识' }).disabled).toBe(true);

    first.unmount();
    await renderPreferences();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '深色' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: '跟随系统' }));
    expect(localStorage.getItem(ADMIN_APPEARANCE_KEY)).toBe('system');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '跟随系统' }).checked).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('saturn');
  });

  it('语言切换更新页面和控件标签，刷新初始化仍采用已保存的语言', async () => {
    const first = await renderPreferences();
    fireEvent.click(screen.getByRole('radio', { name: 'English' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Personalization' })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'English' }).checked).toBe(true);
    expect(screen.getByRole('group', { name: 'Appearance' })).toBeTruthy();
    await waitFor(() => expect(localStorage.getItem('koimsurai_admin_lang')).toBe('en'));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save identity' }).disabled).toBe(true);

    first.unmount();
    await loadAdminI18n();
    await renderPreferences();
    expect(screen.getByRole('heading', { level: 1, name: 'Personalization' })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'English' }).checked).toBe(true);
  });
});
