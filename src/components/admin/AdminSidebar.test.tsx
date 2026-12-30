// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { setAdminLang } from '@/i18n/admin-i18n';
import { DEFAULT_BRANDING, type BrandingConfig } from '@/data/branding';
import { TOKEN_KEY } from '@/lib/authToken';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import AdminLayout from './AdminLayout';
import UnsavedGuard from './UnsavedGuard';

function mockMobileViewport() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 768px)',
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

function mockAdminApi(role = 'OWNER', avatar?: string, branding: Partial<BrandingConfig> = {}) {
  const config: BrandingConfig = { ...DEFAULT_BRANDING, navigation_icons: {}, ...branding };
  const { navigation_icons, ...publicBranding } = config;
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
          return Promise.resolve(Response.json({ id: 0, displayName: '测试站长', provider: 'admin', role, avatar }));
        case '/api/admin/inbox?counts_only=true&receipts=true':
          return Promise.resolve(Response.json({ items: [], unread: 0, total: 0 }));
        case '/api/site/config':
          return Promise.resolve(Response.json({ name: 'Fixture site' }));
        case '/api/site/branding':
          return Promise.resolve(Response.json(publicBranding));
        case '/api/admin/site/branding':
          return Promise.resolve(Response.json({ ...publicBranding, navigation_icons }));
        default:
          return Promise.reject(new Error(`Unexpected request: ${url}`));
      }
    }),
  );
}

async function renderAdmin() {
  const result = await renderWithProviders(<AdminLayout />, { path: '/admin/dashboard' });
  await waitFor(() => expect(result.container.querySelector('.adm-main')).toBeTruthy());
  return result;
}

async function openProfile(name = '测试站长 · 设置与个人偏好') {
  const trigger = screen.getByRole('button', { name });
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'Enter' });
  const menu = await screen.findByRole('menu');
  await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
  return trigger;
}

beforeEach(async () => {
  // jsdom has no native dialog top layer. Only model open/close here;
  // browser checks cover focus trapping, Escape, scrim and focus restoration.
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    },
  });
  // jsdom has no scrolling implementation; router navigation still runs normally.
  vi.spyOn(window, 'scrollTo').mockImplementation(vi.fn());
  localStorage.clear();
  localStorage.setItem(TOKEN_KEY, 'fixture-sidebar-session');
  await setAdminLang('zh-CN');
  mockAdminApi();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.adminTheme;
});

describe('后台侧边栏', () => {
  it('Astryx 链接保留未保存拦截，并在保存快照更新后立即允许导航', async () => {
    let dirty = true;
    await renderWithProviders(
      <>
        <UnsavedGuard dirty={() => dirty} />
        <AdminLayout />
      </>,
      { path: '/admin/dashboard' },
    );
    fireEvent.click(await screen.findByRole('link', { name: '资源库' }));
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '留下' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('link', { name: '仪表盘' }).getAttribute('aria-current')).toBe('page');
    // A successful save updates the snapshot synchronously, before a React render.
    dirty = false;
    fireEvent.click(screen.getByRole('link', { name: '资源库' }));
    await waitFor(() => expect(screen.getByRole('link', { name: '资源库' }).getAttribute('aria-current')).toBe('page'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
  it('收起后只显示分组，分类浮层提供页面入口并保留折叠偏好', async () => {
    const first = await renderAdmin();
    const collapse = screen.getByRole('button', { name: '收起侧边栏' });
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    expect(collapse.getAttribute('aria-controls')).toBe('adm-side');
    expect(collapse.querySelector('img, svg')).toBeTruthy();
    expect(screen.queryByRole('link', { name: '模型供应商' })).toBeNull();
    expect(screen.getByRole('link', { name: 'AI 配置' }).getAttribute('href')).toBe('/admin/ai-services');
    expect(screen.getByRole('button', { name: '系统设置' })).toBeTruthy();
    expect(
      within(screen.getByRole('navigation', { name: '后台' }))
        .getByRole('link', { name: 'Fixture site' })
        .getAttribute('href'),
    ).toBe('/admin/dashboard');

    fireEvent.click(collapse);
    expect(first.container.querySelector('.admin-layout')?.getAttribute('data-collapsed')).toBe('true');
    expect(localStorage.getItem('personal-admin-sidebar-collapsed')).toBe('true');
    expect(screen.getByRole('button', { name: '展开侧边栏' }).getAttribute('aria-expanded')).toBe('false');
    for (const group of ['工作台', '内容管理', '我的宇宙', '站点管理', '系统设置']) {
      expect(screen.getByRole('button', { name: group })).toBeTruthy();
    }
    expect(within(screen.getByRole('navigation', { name: '后台' })).queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryByRole('link', { name: '资源库' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '站点管理' }));
    const photos = await screen.findByRole('link', { name: '场景管理' });
    expect(photos.getAttribute('href')).toBe('/admin/scenes');
    expect(photos.querySelector('svg')).toBeTruthy();
    fireEvent.click(photos);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(localStorage.getItem('personal-admin-sidebar-collapsed')).toBe('true');

    first.unmount();
    const refreshed = await renderAdmin();
    fireEvent.click(screen.getByRole('button', { name: '展开侧边栏' }));
    expect(refreshed.container.querySelector('.admin-layout')?.hasAttribute('data-collapsed')).toBe(false);
    expect(localStorage.getItem('personal-admin-sidebar-collapsed')).toBe('false');
    expect(screen.getByRole('link', { name: '资源库' }).hasAttribute('data-tip')).toBe(false);

    refreshed.unmount();
    await renderAdmin();
    expect(screen.getByRole('button', { name: '收起侧边栏' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('收起分组后链接不再可达，刷新保留选择并可重新展开', async () => {
    const first = await renderAdmin();
    expect(screen.getByRole('link', { name: '资源库' })).toBeTruthy();
    const contentGroup = screen.getByRole('button', { name: '内容管理' });
    fireEvent.click(contentGroup);
    expect(contentGroup.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link', { name: '资源库' })).toBeNull();
    expect(screen.queryByRole('link', { name: '项目管理' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '站点管理' }));
    expect(screen.queryByRole('link', { name: '站点设置' })).toBeNull();
    expect(screen.getByRole('link', { name: '仪表盘' })).toBeTruthy();

    first.unmount();
    await renderAdmin();
    expect(screen.queryByRole('link', { name: '资源库' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '内容管理' }));
    expect(screen.getByRole('link', { name: '资源库' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '内容管理' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('个性化入口导航到正式页面，侧栏不常驻语言控件或打开弹窗', async () => {
    await renderAdmin();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('menuitem')).toBeNull();
    expect(screen.getByRole('link', { name: '站点设置' }).getAttribute('href')).toBe('/admin/site');

    await openProfile();
    expect(screen.queryByRole('menuitem', { name: '站点设置' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: '账号管理' }).getAttribute('href')).toBe('/admin/users');
    const preferences = screen.getByRole('menuitem', { name: '个性化' });
    expect(preferences.getAttribute('href')).toBe('/admin/preferences');
    fireEvent.click(preferences);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    await waitFor(() => expect(screen.getByRole('link', { name: '仪表盘' }).hasAttribute('aria-current')).toBe(false));
  });

  it('Escape 关闭用户菜单后将焦点交回用户按钮', async () => {
    await renderAdmin();
    const profile = await openProfile();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(profile));

    expect(profile.getAttribute('aria-expanded')).toBe('false');
  });

  it('用户菜单保留姓名与头像头部，展开在顶部、收起在右侧', async () => {
    // Give Floating UI a real viewport and room above/right of the user trigger.
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1024);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(768);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('adm-profile') ? new DOMRect(8, 600, 44, 44) : new DOMRect(0, 0, 232, 280);
    });
    await renderAdmin();
    const profile = await openProfile();
    let menu = screen.getByRole('menu');
    expect(within(screen.getByRole('dialog')).getByText('测试站长')).toBeTruthy();
    expect(screen.getByRole('dialog').querySelector('.astryx-avatar')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: '收起侧边栏' }));
    expect(profile.querySelector('.astryx-avatar')).toBeTruthy();
    await openProfile();
    menu = screen.getByRole('menu');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(within(screen.getByRole('dialog')).getByText('测试站长')).toBeTruthy();
  });

  it('有头像地址时在用户按钮和菜单头部展示该头像', async () => {
    // jsdom does not download images; model a successful avatar image load.
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(48);
    const avatar = 'https://example.test/fixture-avatar.png';
    mockAdminApi('OWNER', avatar);
    await renderAdmin();
    const profile = await openProfile();
    expect(profile.querySelector('img')?.getAttribute('src')).toBe(avatar);
    expect(screen.getByRole('dialog').querySelector('img')?.getAttribute('src')).toBe(avatar);
    expect(within(screen.getByRole('dialog')).getByText('测试站长')).toBeTruthy();
  });

  it('后台保存的标识、头像与导航图标应用到侧栏，配置头像优先于账号头像', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(48);
    const logo = 'https://example.test/fixture-logo.svg';
    const configuredAvatar = 'https://example.test/fixture-brand-avatar.png';
    mockAdminApi('OWNER', 'https://example.test/fixture-account-avatar.png', {
      revision: 3,
      logo_url: logo,
      avatar_url: configuredAvatar,
      navigation_icons: { library: 'Star' },
    });
    await renderAdmin();

    const logoButton = screen.getByRole('button', { name: '收起侧边栏' });
    await waitFor(() => expect(logoButton.querySelector('img')?.getAttribute('src')).toBe(logo));
    expect(logoButton.querySelector('svg')).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('link', { name: '资源库' }).querySelector('svg.lucide-star')).toBeTruthy(),
    );

    const profile = await openProfile();
    expect(profile.querySelector('img')?.getAttribute('src')).toBe(configuredAvatar);
    expect(screen.getByRole('dialog').querySelector('img')?.getAttribute('src')).toBe(configuredAvatar);
  });

  it('非站长账号不出现账号管理菜单', async () => {
    mockAdminApi('ADMIN');
    await renderAdmin();
    expect(screen.queryByRole('link', { name: 'AI 配置' })).toBeNull();
    expect(screen.queryByRole('link', { name: '任务收件箱' })).toBeNull();
    expect(screen.queryByRole('link', { name: '每日回顾' })).toBeNull();
    expect(screen.queryByRole('link', { name: '外部接入' })).toBeNull();
    expect(screen.getByRole('link', { name: '站点设置' })).toBeTruthy();
    await openProfile();
    expect(screen.queryByRole('menuitem', { name: '账号管理' })).toBeNull();
  });

  it('手机抽屉导航后关闭，桌面折叠偏好保持不变', async () => {
    mockMobileViewport();
    localStorage.setItem('personal-admin-sidebar-collapsed', 'true');
    await renderAdmin();
    const menuButton = screen.getByRole('button', { name: '菜单' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(menuButton);
    const drawer = await screen.findByRole('dialog');
    expect(drawer.tagName).toBe('DIALOG');
    expect(menuButton.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(drawer).getByRole('button', { name: '内容管理' }));
    expect(within(drawer).queryByRole('link', { name: '资源库' })).toBeNull();
    fireEvent.click(within(drawer).getByRole('button', { name: '内容管理' }));
    fireEvent.click(within(drawer).getByRole('link', { name: '资源库' }));
    await waitFor(() => expect(menuButton.getAttribute('aria-expanded')).toBe('false'));
    expect(localStorage.getItem('personal-admin-sidebar-collapsed')).toBe('true');
  });

  it('手机抽屉可显式关闭，原生取消事件同步开关状态', async () => {
    mockMobileViewport();
    await renderAdmin();
    const menuButton = screen.getByRole('button', { name: '菜单' });
    fireEvent.click(menuButton);
    const drawer = await screen.findByRole('dialog');
    fireEvent(drawer, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(menuButton.getAttribute('aria-expanded')).toBe('false'));
    fireEvent.click(menuButton);
    fireEvent.click(await screen.findByRole('button', { name: '收起菜单' }));
    expect(menuButton.getAttribute('aria-expanded')).toBe('false');
  });

  it('后台设计系统不写入公开站的主题属性', async () => {
    document.documentElement.dataset.theme = 'public-theme';
    const view = await renderAdmin();
    expect(document.documentElement.dataset.theme).toBe('public-theme');
    view.unmount();
    expect(document.documentElement.dataset.theme).toBe('public-theme');
    delete document.documentElement.dataset.theme;
  });
});

it('keeps media filters and individual place choices inside their editors', async () => {
  await renderAdmin();
  expect(screen.queryByRole('link', { name: '场景选编' })).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: '场景管理' }));
  const places = await screen.findByRole('link', { name: '场景选编' });
  expect(places.getAttribute('href')).toBe('/admin/pages?tab=worlds#private-valley');
  expect(screen.getByRole('link', { name: '海边书房' }).getAttribute('href')).toBe('/admin/pages?tab=about#study');
  expect(screen.getByRole('link', { name: '每日回顾' }).getAttribute('href')).toBe('/admin/daily');
  expect(screen.getByRole('link', { name: '任务收件箱' }).getAttribute('href')).toBe('/admin/inbox');
  expect(screen.getByRole('link', { name: '外部接入' }).getAttribute('href')).toBe('/admin/integrations');
  expect(screen.queryByRole('link', { name: '音乐' })).toBeNull();
  fireEvent.click(places);
  await waitFor(() => expect(places.getAttribute('aria-current')).toBe('page'));
  expect(screen.getByRole('link', { name: '星图入口' }).hasAttribute('aria-current')).toBe(false);
  const links = screen.getByRole('link', { name: '场景之间' });
  fireEvent.click(links);
  await waitFor(() => expect(links.getAttribute('aria-current')).toBe('page'));
  expect(places.hasAttribute('aria-current')).toBe(false);
});

it('keeps the model and provider together and exposes the full skill library separately', async () => {
  await renderAdmin();
  const section = screen.getByRole('link', { name: 'AI 配置' });
  fireEvent.click(section);
  const provider = await screen.findByRole('link', { name: '模型供应商' });
  expect(provider.getAttribute('href')).toBe('/admin/ai');
  expect(screen.getByRole('link', { name: 'Skill 库' }).getAttribute('href')).toBe('/admin/skills');
  expect(screen.queryByRole('link', { name: '写作技能' })).toBeNull();
  fireEvent.click(provider);
  await waitFor(() => expect(provider.getAttribute('aria-current')).toBe('page'));
  expect(section.getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('link', { name: 'AI 服务' }).hasAttribute('aria-current')).toBe(false);
});
