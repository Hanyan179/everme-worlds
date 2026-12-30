// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import AdminPasswordLogin from '@/components/admin/AdminPasswordLogin';
import { setAdminLang } from '@/i18n/admin-i18n';
import { TOKEN_KEY } from '@/lib/authToken';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { useAuth } from './auth';

// These are test fixtures, never deployment credentials.
const TEST_TOKEN = 'fixture-session-token';
const TEST_PASSWORD = 'fixture-password-only';

function SessionGate() {
  const { loading, isAdmin, user, logout } = useAuth();
  if (loading) return <p>正在恢复会话</p>;
  if (!isAdmin) return <AdminPasswordLogin />;
  return (
    <>
      <p>
        已登录：{user?.displayName} / {user?.role}
      </p>
      <button type="button" onClick={logout}>
        退出后台
      </button>
    </>
  );
}

function mockAuthApi(options: { loginStatus?: number; meStatus?: number; role?: string } = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    switch (url) {
      case '/api/auth/providers':
        return Promise.resolve(
          Response.json({
            google: { enabled: false, clientId: '' },
            github: { enabled: false, clientId: '' },
          }),
        );
      case '/api/auth/login':
        return Promise.resolve(
          Response.json(
            {
              token: TEST_TOKEN,
              user: { id: 1, username: 'fixture-owner', role: 'admin' },
            },
            { status: options.loginStatus ?? 200 },
          ),
        );
      case '/api/auth/me':
        return Promise.resolve(
          Response.json(
            {
              id: 0,
              displayName: '测试站长',
              provider: 'admin',
              role: options.role ?? 'OWNER',
            },
            { status: options.meStatus ?? 200 },
          ),
        );
      case '/api/auth/logout':
        return Promise.resolve(Response.json({ message: 'ok' }));
      default:
        return Promise.reject(new Error(`Unexpected request: ${url}`));
    }
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function signIn() {
  const username = await screen.findByLabelText('账号');
  fireEvent.change(username, { target: { value: 'fixture-owner' } });
  fireEvent.change(screen.getByLabelText('密码'), { target: { value: TEST_PASSWORD } });
  fireEvent.click(screen.getByRole('button', { name: '登录后台' }));
}

beforeEach(async () => {
  localStorage.clear();
  await setAdminLang('zh-CN');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('管理员密码登录', () => {
  it('使用 /me 的规范身份进入后台，刷新恢复会话，退出清除登录状态', async () => {
    const fetchMock = mockAuthApi();
    const first = await renderWithProviders(<SessionGate />, { path: '/admin/posts' });
    await signIn();

    expect(await screen.findByText('已登录：测试站长 / OWNER')).toBeTruthy();
    expect(localStorage.getItem(TOKEN_KEY)).toBe(TEST_TOKEN);
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'fixture-owner', password: TEST_PASSWORD }),
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });

    first.unmount();
    await renderWithProviders(<SessionGate />, { path: '/admin/posts' });
    expect(await screen.findByText('已登录：测试站长 / OWNER')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '退出后台' }));
    expect(await screen.findByRole('button', { name: '登录后台' })).toBeTruthy();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' });
  });

  it('另一个标签退出时立即关闭私人内容，历史页面回来后也重新核对身份', async () => {
    mockAuthApi();
    localStorage.setItem(TOKEN_KEY, TEST_TOKEN);
    await renderWithProviders(<SessionGate />, { path: '/admin/pages' });
    expect(await screen.findByText('已登录：测试站长 / OWNER')).toBeTruthy();
    localStorage.removeItem(TOKEN_KEY);
    fireEvent(window, new StorageEvent('storage', { key: TOKEN_KEY, oldValue: TEST_TOKEN }));
    expect(await screen.findByRole('button', { name: '登录后台' })).toBeTruthy();
    localStorage.setItem(TOKEN_KEY, TEST_TOKEN);
    fireEvent(window, new StorageEvent('storage', { key: TOKEN_KEY, newValue: TEST_TOKEN }));
    expect(await screen.findByText('已登录：测试站长 / OWNER')).toBeTruthy();
    localStorage.clear();
    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
    expect(await screen.findByRole('button', { name: '登录后台' })).toBeTruthy();
    expect(screen.queryByText(/测试站长/)).toBeNull();
  });

  it('错误密码保留输入并提示重试，不保存登录凭证', async () => {
    const fetchMock = mockAuthApi({ loginStatus: 401 });
    await renderWithProviders(<SessionGate />);
    await signIn();

    expect((await screen.findByRole('alert')).textContent).toBe('账号或密码不正确，请重新输入。');
    expect(screen.getByLabelText<HTMLInputElement>('密码').value).toBe(TEST_PASSWORD);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/auth/me')).toHaveLength(0);
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '登录后台' }).disabled).toBe(false),
    );
  });

  it('登录接口成功但身份校验失败时，不进入后台或留下未验证凭证', async () => {
    mockAuthApi({ meStatus: 503 });
    await renderWithProviders(<SessionGate />);
    await signIn();

    expect((await screen.findByRole('alert')).textContent).toBe('无法确认登录状态，请稍后重试。');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('不能把 /me 返回的普通用户自行提升成管理员', async () => {
    mockAuthApi({ role: 'USER' });
    await renderWithProviders(<SessionGate />);
    await signIn();

    expect((await screen.findByRole('alert')).textContent).toBe('这个账号没有后台权限。');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('恢复已过期的会话时清除凭证并显示登录表单', async () => {
    mockAuthApi({ meStatus: 401 });
    localStorage.setItem(TOKEN_KEY, TEST_TOKEN);
    await renderWithProviders(<SessionGate />);

    expect(await screen.findByLabelText('账号')).toBeTruthy();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('表单和认证错误跟随现有后台语言', async () => {
    mockAuthApi({ loginStatus: 401 });
    await setAdminLang('en');
    await renderWithProviders(<SessionGate />);

    fireEvent.change(await screen.findByLabelText('Username'), { target: { value: 'fixture-owner' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: TEST_PASSWORD } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Incorrect username or password. Please try again.');
    expect(screen.getByRole('heading', { name: 'Content admin' })).toBeTruthy();
  });
});
