// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { toast } from './adminToast';

import { useBranding, type BrandingConfig, type PublicBranding } from '@/data/branding';
import { at, setAdminLang } from '@/i18n/admin-i18n';
import { TOKEN_KEY } from '@/lib/authToken';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { chooseAdminSelectOption } from '@/test-utils/adminSelect';
import BrandingSettings from './BrandingSettings';

const TEST_TOKEN = 'fixture-branding-session';
const INITIAL: BrandingConfig = {
  revision: 7,
  avatar_url: '/uploads/current-avatar.png',
  logo_url: '/uploads/current-logo.png',
  favicon_url: null,
  navigation_icons: { posts: 'BookOpen' },
};
type BrandingWrite = Omit<BrandingConfig, 'revision'> & { expected_revision: number };

function publicFields(config: BrandingConfig): PublicBranding {
  return {
    revision: config.revision,
    avatar_url: config.avatar_url,
    logo_url: config.logo_url,
    favicon_url: config.favicon_url,
  };
}

function mockBrandingApi(options: { saveStatus?: number; uploadStatus?: number; readStatus?: number } = {}) {
  let stored = structuredClone(INITIAL);
  let readStatus = options.readStatus ?? 200;
  const writes: BrandingWrite[] = [];
  const uploads: FormData[] = [];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    switch (url) {
      case '/api/auth/providers':
        return Promise.resolve(
          Response.json({ google: { enabled: false, clientId: '' }, github: { enabled: false, clientId: '' } }),
        );
      case '/api/auth/me':
        return Promise.resolve(Response.json({ id: 0, displayName: '测试站长', provider: 'admin', role: 'OWNER' }));
      case '/api/site/branding':
        return Promise.resolve(Response.json(publicFields(stored)));
      case '/api/admin/site/branding': {
        if (init?.method !== 'PUT') return Promise.resolve(Response.json(stored, { status: readStatus }));
        if (typeof init.body !== 'string') throw new Error('Expected a JSON branding request');
        const body = JSON.parse(init.body) as BrandingWrite;
        writes.push(body);
        const status = options.saveStatus ?? (body.expected_revision === stored.revision ? 200 : 409);
        if (status !== 200) return Promise.resolve(Response.json({ error: 'fixture failure' }, { status }));
        const { expected_revision, ...fields } = body;
        stored = { ...fields, revision: expected_revision + 1 };
        return Promise.resolve(Response.json(stored));
      }
      case '/api/admin/upload':
        if (init?.body instanceof FormData) uploads.push(init.body);
        return Promise.resolve(
          Response.json({ url: '/uploads/pending-logo.png#metadata' }, { status: options.uploadStatus ?? 200 }),
        );
      default:
        return Promise.reject(new Error(`Unexpected request: ${url}`));
    }
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    fetchMock,
    writes,
    uploads,
    get stored() {
      return stored;
    },
    replaceStored(value: BrandingConfig) {
      stored = structuredClone(value);
    },
    allowReads() {
      readStatus = 200;
    },
  };
}

function PublicBrandingSnapshot() {
  return <output aria-label="已生效标识">{JSON.stringify(useBranding())}</output>;
}

function published() {
  return JSON.parse(screen.getByLabelText('已生效标识').textContent) as PublicBranding;
}

async function renderSettings() {
  const result = await renderWithProviders(
    <>
      <BrandingSettings />
      <PublicBrandingSnapshot />
    </>,
    { path: '/admin/preferences' },
  );
  await screen.findByRole('button', { name: '保存标识' });
  fireEvent.click(screen.getByText('导航图标'));
  await waitFor(() => expect(published().revision).toBe(INITIAL.revision));
  return result;
}

const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: '保存标识' });
const iconSelect = () => screen.getByRole<HTMLButtonElement>('combobox', { name: at('nav.posts') });
const logoUpload = () => screen.getByLabelText<HTMLInputElement>('上传系统 Logo', { selector: 'input' });

beforeEach(async () => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  localStorage.setItem(TOKEN_KEY, TEST_TOKEN);
  await setAdminLang('zh-CN');
  vi.spyOn(window, 'scrollTo').mockImplementation(vi.fn());
  vi.spyOn(toast, 'error').mockReturnValue('fixture-error');
  vi.spyOn(toast, 'success').mockReturnValue('fixture-success');
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 64, height: 64, close: vi.fn() }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('个人与站点标识设置', () => {
  it('选择默认图标会清除自定义项，保存时不写入下拉框内部空值', async () => {
    const api = mockBrandingApi();
    await renderSettings();
    await chooseAdminSelectOption(iconSelect(), '默认图标');
    expect(iconSelect().textContent).toBe('默认图标');
    fireEvent.click(saveButton());
    await waitFor(() => expect(api.writes).toHaveLength(1));
    expect(api.writes[0].navigation_icons).toEqual({});
  });

  it('读取服务中的标识，修改图标后按读取的版本保存，并同步已生效配置', async () => {
    const api = mockBrandingApi();
    await renderSettings();
    expect(iconSelect().textContent).toBe('书本');
    expect(saveButton().disabled).toBe(true);
    expect(api.fetchMock).toHaveBeenCalledWith('/api/admin/site/branding', {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });

    await chooseAdminSelectOption(iconSelect(), '星星');
    expect(saveButton().disabled).toBe(false);
    expect(screen.getByText('已暂存于本标签页，保存后生效')).toBeTruthy();
    expect(api.writes).toHaveLength(0);
    expect(published()).toEqual(publicFields(INITIAL));
    fireEvent.click(saveButton());

    await waitFor(() => expect(api.writes).toHaveLength(1));
    expect(api.writes[0]).toEqual({
      expected_revision: 7,
      avatar_url: INITIAL.avatar_url,
      logo_url: INITIAL.logo_url,
      favicon_url: null,
      navigation_icons: { posts: 'Star' },
    });
    expect(api.fetchMock).toHaveBeenCalledWith('/api/admin/site/branding', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${TEST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(api.writes[0]),
    });
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(iconSelect().textContent).toBe('星星');
    expect(published()).toEqual(publicFields(api.stored));
    expect(published()).not.toHaveProperty('navigation_icons');
    expect(toast.success).toHaveBeenCalledWith('标识设置已保存');
  });

  it('409 保留当前编辑，禁止再次覆盖，明确重新载入后显示最新配置', async () => {
    const api = mockBrandingApi();
    const view = await renderSettings();
    await chooseAdminSelectOption(iconSelect(), '星星');
    api.replaceStored({
      ...INITIAL,
      revision: 8,
      logo_url: '/uploads/remote-logo.png',
      navigation_icons: { posts: 'Compass' },
    });
    fireEvent.click(saveButton());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('当前修改已保留');
    expect(iconSelect().textContent).toBe('星星');
    expect(view.container.querySelector('img[src="/uploads/current-logo.png"]')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    expect(api.writes[0]?.expected_revision).toBe(7);
    expect(api.stored.navigation_icons.posts).toBe('Compass');

    fireEvent.click(screen.getByRole('button', { name: '载入最新设置' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(iconSelect().textContent).toBe('指南针');
    expect(view.container.querySelector('img[src="/uploads/remote-logo.png"]')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    expect(api.writes).toHaveLength(1);
  });

  it('保存失败不改变已生效配置或清空编辑，撤销可恢复服务旧值', async () => {
    const api = mockBrandingApi({ saveStatus: 500 });
    await renderSettings();
    await chooseAdminSelectOption(iconSelect(), '星星');
    fireEvent.click(saveButton());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('保存失败，当前修改已保留。'));
    expect(iconSelect().textContent).toBe('星星');
    expect(saveButton().disabled).toBe(false);
    expect(api.stored).toEqual(INITIAL);
    expect(published()).toEqual(publicFields(INITIAL));

    fireEvent.click(screen.getByRole('button', { name: '撤销修改' }));
    expect(iconSelect().textContent).toBe('书本');
    expect(saveButton().disabled).toBe(true);
    expect(api.writes).toHaveLength(1);
  });

  it('上传成功只更新待保存预览，点击保存后才修改站点标识', async () => {
    const api = mockBrandingApi();
    const view = await renderSettings();
    const file = new File(['fixture image'], 'selected-image.png', { type: 'image/png' });
    fireEvent.change(logoUpload(), { target: { files: [file] } });

    await waitFor(() => expect(view.container.querySelector('img[src="/uploads/pending-logo.png"]')).toBeTruthy());
    expect(createImageBitmap).toHaveBeenCalledWith(file);
    expect(api.uploads).toHaveLength(1);
    const uploadedFile = api.uploads[0]?.get('file');
    expect(uploadedFile).toBeInstanceOf(File);
    expect((uploadedFile as File).name).toBe('branding.png');
    expect(api.writes).toHaveLength(0);
    expect(api.stored.logo_url).toBe(INITIAL.logo_url);
    expect(published().logo_url).toBe(INITIAL.logo_url);
    expect(saveButton().disabled).toBe(false);
    expect(screen.getByText('已暂存于本标签页，保存后生效')).toBeTruthy();

    fireEvent.click(saveButton());
    await waitFor(() => expect(published().logo_url).toBe('/uploads/pending-logo.png'));
    expect(api.writes[0]?.logo_url).toBe('/uploads/pending-logo.png');
    expect(api.writes[0]?.expected_revision).toBe(7);
    expect(saveButton().disabled).toBe(true);
  });

  it('上传失败保留原图片和已生效配置', async () => {
    const api = mockBrandingApi({ uploadStatus: 500 });
    const view = await renderSettings();
    fireEvent.change(logoUpload(), { target: { files: [new File(['image'], 'photo.webp', { type: 'image/webp' })] } });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('图片上传失败，请重试。'));
    expect(view.container.querySelector('img[src="/uploads/current-logo.png"]')).toBeTruthy();
    expect(api.writes).toHaveLength(0);
    expect(published()).toEqual(publicFields(INITIAL));
    expect(saveButton().disabled).toBe(true);
  });

  it('取消文件选择不会上传、写入配置或产生未保存状态', async () => {
    const api = mockBrandingApi();
    await renderSettings();
    fireEvent.change(logoUpload(), { target: { files: [] } });
    expect(createImageBitmap).not.toHaveBeenCalled();
    expect(api.uploads).toHaveLength(0);
    expect(api.writes).toHaveLength(0);
    expect(toast.error).not.toHaveBeenCalled();
    expect(saveButton().disabled).toBe(true);
  });

  it.each([
    {
      name: '不支持的格式',
      type: 'image/svg+xml',
      size: 20,
      width: 64,
      error: '请选择不超过 4 MB 的 PNG、JPG 或 WebP 图片。',
    },
    {
      name: '超过大小限制',
      type: 'image/png',
      size: 4 * 1024 * 1024 + 1,
      width: 64,
      error: '请选择不超过 4 MB 的 PNG、JPG 或 WebP 图片。',
    },
    { name: '尺寸过小', type: 'image/png', size: 20, width: 8, error: '图片宽高需要在 16 到 4096 像素之间。' },
  ])('$name 的图片不会上传或修改配置', async ({ type, size, width, error }) => {
    const api = mockBrandingApi();
    vi.mocked(createImageBitmap).mockResolvedValue({ width, height: 64, close: vi.fn() });
    await renderSettings();
    fireEvent.change(logoUpload(), {
      target: { files: [new File([new Uint8Array(size)], 'invalid-image', { type })] },
    });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(error));
    expect(api.uploads).toHaveLength(0);
    expect(api.writes).toHaveLength(0);
    expect(api.stored).toEqual(INITIAL);
    expect(saveButton().disabled).toBe(true);
  });

  it('读取失败显示重试，成功重新读取后恢复服务中的配置', async () => {
    const api = mockBrandingApi({ readStatus: 503 });
    await renderWithProviders(<BrandingSettings />, { path: '/admin/preferences' });
    expect((await screen.findByRole('alert')).textContent).toContain('暂时无法读取标识设置');
    expect(screen.queryByRole('button', { name: '保存标识' })).toBeNull();

    api.allowReads();
    fireEvent.click(screen.getByRole('button', { name: '重新读取' }));
    await screen.findByRole('button', { name: '保存标识' });
    fireEvent.click(screen.getByText('导航图标'));
    expect(iconSelect().textContent).toBe('书本');
    expect(saveButton().disabled).toBe(true);
    expect(api.writes).toHaveLength(0);
  });
});
