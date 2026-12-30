// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { chooseAdminSelectOption, adminSelectOptionLabels } from '@/test-utils/adminSelect';
import { setAdminLang } from '@/i18n/admin-i18n';
import { TOKEN_KEY } from '@/lib/authToken';
import AiServiceSettings from './AiServiceSettings';
import type { AiServicesConfig, AiServicesUpdate } from '@everme/api-types';
const blank: AiServicesConfig = {
  revision: 0,
  provider_revision: 1,
  services: (['basic', 'title_summary', 'image_generation'] as const).map((purpose) => ({
    binding: { purpose, enabled: false, provider_id: null, model_id: null },
    available: false,
  })),
};
const models = [
  { id: 'text', model_id: 'text', name: '文字模型', enabled: true, capabilities: ['text'] },
  { id: 'image', model_id: 'image', name: '图片模型', enabled: true, capabilities: ['image_generation'] },
  { id: 'off', model_id: 'off', name: '停用模型', enabled: false, capabilities: ['text'] },
];
function api(status = 200, initial = blank) {
  let state = structuredClone(initial);
  const writes: AiServicesUpdate[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === '/api/auth/me') return Promise.resolve(Response.json({ id: 0, provider: 'admin', role: 'OWNER' }));
      if (url === '/api/auth/providers')
        return Promise.resolve(Response.json({ google: { enabled: false }, github: { enabled: false } }));
      if (url.includes('branding')) return Promise.resolve(Response.json({ revision: 0, navigation_icons: {} }));
      if (url === '/api/admin/ai/providers')
        return Promise.resolve(
          Response.json({
            revision: state.provider_revision,
            default_provider_id: null,
            providers: [{ id: 'p', name: '厂商', enabled: true, protocol: 'openai_chat', models }],
          }),
        );
      if (url === '/api/admin/ai/services') {
        if (init?.method === 'PUT') {
          if (typeof init.body !== 'string') throw new Error('Expected JSON body');
          const value = JSON.parse(init.body) as AiServicesUpdate;
          writes.push(value);
          if (status !== 200)
            return Promise.resolve(
              Response.json({ code: status === 409 ? 'ai_services_conflict' : 'failed' }, { status }),
            );
          state = {
            revision: state.revision + 1,
            provider_revision: state.provider_revision + 1,
            services: value.bindings.map((binding) => ({ binding, available: Boolean(binding.model_id) })),
          };
        }
        return Promise.resolve(Response.json(state));
      }
      return Promise.resolve(Response.json({}));
    }),
  );
  return writes;
}
beforeEach(async () => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  localStorage.setItem(TOKEN_KEY, 'fixture-service-token');
  vi.spyOn(window, 'scrollTo').mockImplementation(vi.fn());
  await setAdminLang('zh-CN');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function renderPage() {
  const rendered = await renderWithProviders(<AiServiceSettings />, { path: '/admin/ai-services' });
  await screen.findByRole('combobox', { name: '基础模型的模型' });
  return rendered;
}
it('separates purposes and filters models by enabled capability without intent routing', async () => {
  api();
  await renderPage();
  expect(screen.queryByText('意图识别')).toBeNull();
  expect(await adminSelectOptionLabels(screen.getByRole('combobox', { name: '基础模型的模型' }))).toEqual([
    '未设置',
    '文字模型 · 厂商',
  ]);
  expect(await adminSelectOptionLabels(screen.getByRole('combobox', { name: '图片生成的模型' }))).toEqual([
    '未设置',
    '图片模型 · 厂商',
  ]);
  expect(screen.queryByRole('switch', { name: '启用图片理解' })).toBeNull();
});
it('saves shared references and restores them after remount without credentials', async () => {
  const writes = api();
  const first = await renderPage();
  await chooseAdminSelectOption(screen.getByRole('combobox', { name: '基础模型的模型' }), '文字模型 · 厂商');
  fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
  await waitFor(() => expect(writes).toHaveLength(1));
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存配置' }).disabled).toBe(true));
  expect(writes[0].bindings[0]).toEqual({ purpose: 'basic', enabled: true, provider_id: 'p', model_id: 'text' });
  expect(JSON.stringify(writes)).not.toContain('api_key');
  first.unmount();
  await renderPage();
  expect(screen.getByRole('combobox', { name: '基础模型的模型' }).textContent).toBe('文字模型 · 厂商');
});
it.each([409, 500])('preserves edited model when saving returns %s', async (status) => {
  api(status);
  await renderPage();
  await chooseAdminSelectOption(screen.getByRole('combobox', { name: '标题与摘要的模型' }), '文字模型 · 厂商');
  fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('combobox', { name: '标题与摘要的模型' }).textContent).toBe('文字模型 · 厂商');
});
it('keeps unavailable model visible and allows disabling instead of silently replacing', async () => {
  const initial = structuredClone(blank);
  initial.services[1].binding = { purpose: 'title_summary', enabled: true, provider_id: 'p', model_id: 'removed' };
  api(200, initial);
  await renderPage();
  expect(screen.getByRole('combobox', { name: '标题与摘要的模型' }).textContent).toBe('原模型不可用');
  fireEvent.click(screen.getByRole('switch', { name: '启用标题与摘要' }));
  expect(screen.getByRole('switch', { name: '启用标题与摘要' }).getAttribute('aria-checked')).toBe('false');
});
