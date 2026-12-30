// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { toast } from './adminToast';

import {
  useAiProviders,
  type AiProviderView,
  type AiProvidersConfig,
  type AiProvidersUpdate,
  type AiProviderCheckResponse,
} from '@/data/aiProviders';
import { setAdminLang } from '@/i18n/admin-i18n';
import { TOKEN_KEY } from '@/lib/authToken';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { chooseAdminSelectOption } from '@/test-utils/adminSelect';
import AiSettings from './AiSettings';

const ENDPOINT = '/api/admin/ai/providers';
const TEST_TOKEN = 'fixture-ai-session';
const NEW_KEY = 'fixture-new-key-only';
const PRIMARY: AiProviderView = {
  id: 'account-primary',
  preset_id: 'custom',
  name: '测试账号',
  protocol: 'openai_chat',
  base_url: 'https://provider.example.test/v1',
  enabled: true,
  credential: { mode: 'stored', env_var: null, has_api_key: true },
  models: [{ id: 'internal-model-1', model_id: 'fixture-model', name: '主模型', enabled: true }],
  default_model_id: 'internal-model-1',
};
const INITIAL: AiProvidersConfig = { revision: 7, default_provider_id: PRIMARY.id, providers: [PRIMARY] };
const EMPTY: AiProvidersConfig = { revision: 0, default_provider_id: null, providers: [] };

function mockAiApi(
  options: {
    initial?: AiProvidersConfig;
    role?: 'OWNER' | 'ADMIN';
    saveStatus?: number;
    readStatus?: number;
    holdSave?: boolean;
    models?: { id: string; name: string }[];
    truncated?: boolean;
    modelsStatus?: number;
    holdModels?: boolean;
    checkResult?: Partial<AiProviderCheckResponse>;
    checkHttpStatus?: number;
  } = {},
) {
  let stored = structuredClone(options.initial ?? INITIAL);
  let readStatus = options.readStatus ?? 200;
  let finishPendingSave: (() => void) | undefined;
  let finishPendingModels: (() => void) | undefined;
  let rejectNextCheck = false;
  const writes: AiProvidersUpdate[] = [];
  const operations: {
    providerId: string;
    kind: string;
    body: { expected_revision: number; model_id?: string | null };
  }[] = [];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === '/api/auth/providers') {
      return Promise.resolve(
        Response.json({ google: { enabled: false, clientId: '' }, github: { enabled: false, clientId: '' } }),
      );
    }
    if (url === '/api/auth/me') {
      return Promise.resolve(
        Response.json({ id: 0, displayName: '测试站长', provider: 'admin', role: options.role ?? 'OWNER' }),
      );
    }
    const operation = /^\/api\/admin\/ai\/providers\/([^/]+)\/(models|check)$/.exec(url);
    if (operation) {
      if (init?.method !== 'POST' || typeof init.body !== 'string')
        throw new Error('Expected an explicit provider operation');
      const body = JSON.parse(init.body) as { expected_revision: number; model_id?: string | null };
      const providerId = decodeURIComponent(operation[1]);
      const kind = operation[2];
      operations.push({ providerId, kind, body });
      if (kind === 'models') {
        const response =
          options.modelsStatus && options.modelsStatus !== 200
            ? Response.json({ code: 'ai_upstream_rejected' }, { status: options.modelsStatus })
            : Response.json({
                provider_id: providerId,
                revision: stored.revision,
                models: options.models ?? [],
                truncated: options.truncated ?? false,
                latency_ms: 24,
                server_local: false,
              });
        if (options.holdModels)
          return new Promise<Response>((resolve) => {
            finishPendingModels = () => resolve(response);
          });
        return Promise.resolve(response);
      }
      const provider = stored.providers.find((item) => item.id === providerId);
      if (rejectNextCheck) {
        rejectNextCheck = false;
        return Promise.reject(new TypeError('fixture network failure'));
      }
      const selectedModel = provider?.models.find((model) => model.id === body.model_id);
      return Promise.resolve(
        Response.json(
          {
            provider_id: providerId,
            revision: stored.revision,
            mode: body.model_id ? 'model' : 'catalog',
            model_id: body.model_id ?? null,
            model: selectedModel?.model_id ?? null,
            status: 'ok',
            code: null,
            latency_ms: 25,
            server_local: false,
            ...options.checkResult,
          },
          { status: options.checkHttpStatus ?? 200 },
        ),
      );
    }
    if (url !== ENDPOINT) return Promise.reject(new Error(`Unexpected request: ${url}`));
    if (init?.method !== 'PUT') return Promise.resolve(Response.json(stored, { status: readStatus }));
    if (typeof init.body !== 'string') throw new Error('Expected a JSON AI configuration');
    const body = JSON.parse(init.body) as AiProvidersUpdate;
    writes.push(body);
    const respond = () => {
      const status = options.saveStatus ?? (body.expected_revision === stored.revision ? 200 : 409);
      if (status !== 200) return Response.json({ code: 'fixture-save-failure' }, { status });
      const previous = stored;
      stored = {
        revision: body.expected_revision + 1,
        default_provider_id: body.default_provider_id,
        providers: body.providers.map(({ credential, ...provider }) => ({
          ...provider,
          credential: {
            mode: credential.mode,
            env_var: credential.mode === 'env' ? credential.env_var : null,
            has_api_key:
              credential.mode === 'stored' &&
              (credential.action === 'replace'
                ? Boolean(credential.api_key)
                : credential.action === 'keep' &&
                  Boolean(previous.providers.find((item) => item.id === provider.id)?.credential.has_api_key)),
          },
        })),
      };
      return Response.json(stored);
    };
    if (options.holdSave) {
      return new Promise<Response>((resolve) => {
        finishPendingSave = () => resolve(respond());
      });
    }
    return Promise.resolve(respond());
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    fetchMock,
    writes,
    operations,
    get stored() {
      return stored;
    },
    replaceStored(value: AiProvidersConfig) {
      stored = structuredClone(value);
    },
    allowReads() {
      readStatus = 200;
    },
    finishSave() {
      if (!finishPendingSave) throw new Error('No pending AI save');
      finishPendingSave();
    },
    finishModels() {
      if (!finishPendingModels) throw new Error('No pending model request');
      finishPendingModels();
    },
    failNextCheck() {
      rejectNextCheck = true;
    },
  };
}

function SavedConfiguration() {
  const { data } = useAiProviders();
  return <output aria-label="已保存的 AI 配置">{JSON.stringify(data ?? null)}</output>;
}

function published() {
  return JSON.parse(screen.getByLabelText('已保存的 AI 配置').textContent) as AiProvidersConfig;
}

async function renderSettings(openFirst = true) {
  const result = await renderWithProviders(
    <>
      <AiSettings />
      <SavedConfiguration />
    </>,
    { path: '/admin/ai' },
  );
  await screen.findByRole('button', { name: '保存配置' });
  const configure = screen.queryAllByRole('button', { name: /^配置 / }).at(0);
  if (openFirst && configure) fireEvent.click(configure);
  return result;
}

const checkResult = () => screen.getByRole('status', { name: '检查结果' });
const saveButton = () => screen.getByRole('button', { name: '保存配置' });
const providerName = () => screen.getByLabelText<HTMLInputElement>('名称');
const keyInput = () => screen.getByLabelText<HTMLInputElement>('API 密钥');

async function submitAndWait(api: ReturnType<typeof mockAiApi>) {
  const count = api.writes.length;
  fireEvent.click(saveButton());
  await waitFor(() => expect(api.writes).toHaveLength(count + 1));
  await waitFor(() => expect(saveButton().matches(':disabled')).toBe(true));
  return api.writes[count];
}

beforeEach(async () => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  localStorage.setItem(TOKEN_KEY, TEST_TOKEN);
  await setAdminLang('zh-CN');
  vi.spyOn(window, 'scrollTo').mockImplementation(vi.fn());
  vi.spyOn(toast, 'success').mockReturnValue('fixture-success');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AI 供应商与模型配置', () => {
  it('普通管理员看不到编辑界面，也不会请求站长配置接口', async () => {
    const api = mockAiApi({ role: 'ADMIN' });
    await renderWithProviders(<AiSettings />, { path: '/admin/ai' });
    expect((await screen.findByRole('alert')).textContent).toBe('仅站长可以管理 AI 配置。');
    expect(screen.queryByRole('button', { name: '新增供应商' })).toBeNull();
    expect(screen.queryByRole('button', { name: '保存配置' })).toBeNull();
    expect(api.fetchMock.mock.calls.filter(([url]) => url === ENDPOINT)).toHaveLength(0);
  });

  it('空配置不预置供应商或型号，只有新增入口且保存不可用', async () => {
    mockAiApi({ initial: EMPTY });
    await renderSettings();
    expect(screen.getByText('尚未添加供应商。')).toBeTruthy();
    expect(screen.queryByLabelText('模型 ID')).toBeNull();
    expect(screen.queryByLabelText('名称')).toBeNull();
    expect(screen.getByRole('link', { name: 'AI 服务' }).getAttribute('href')).toBe('/admin/ai-services');
    expect(saveButton().matches(':disabled')).toBe(true);
  });

  it('同一厂商可添加多个账号，自定义型号留空显示名时用模型 ID 保存', async () => {
    const api = mockAiApi({ initial: EMPTY });
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '新增供应商' }));
    await chooseAdminSelectOption(screen.getByRole('combobox', { name: '厂商预设' }), 'OpenAI');
    fireEvent.change(providerName(), { target: { value: '账号一' } });
    expect(screen.queryByLabelText('模型 ID')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '添加模型' }));
    expect(screen.getByLabelText<HTMLInputElement>('模型 ID').value).toBe('');
    fireEvent.change(screen.getByLabelText('模型 ID'), { target: { value: '  my-own-model  ' } });
    expect(screen.getByLabelText<HTMLInputElement>('显示名称').value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: '新增供应商' }));
    await chooseAdminSelectOption(screen.getByRole('combobox', { name: '厂商预设' }), 'OpenAI');
    fireEvent.change(providerName(), { target: { value: '账号二' } });
    expect(screen.queryByLabelText('模型 ID')).toBeNull();
    const write = await submitAndWait(api);
    expect(write.providers).toHaveLength(2);
    expect(new Set(write.providers.map((provider) => provider.id)).size).toBe(2);
    expect(write.providers.map((provider) => provider.preset_id)).toEqual(['openai', 'openai']);
    const modelId = write.providers[0].models[0].id;
    expect(modelId).not.toBe('my-own-model');
    expect(write.providers[0].models).toEqual([
      { id: modelId, model_id: 'my-own-model', name: 'my-own-model', enabled: true },
    ]);
    expect(write.providers[0].default_model_id).toBeNull();
    expect(write.default_provider_id).toBeNull();
    expect(write.providers[1].models).toEqual([]);
    expect(api.fetchMock.mock.calls.every(([url]) => typeof url === 'string' && url.startsWith('/api/'))).toBe(true);
  });

  it('已有密钥不回显，普通修改发送 keep；保存期间字段集不可编辑，成功后更新查询', async () => {
    const api = mockAiApi({ holdSave: true });
    await renderSettings();
    expect(keyInput().type).toBe('password');
    expect(keyInput().value).toBe('');
    expect(keyInput().placeholder).toBe('留空保留已保存的密钥');
    expect(api.fetchMock).toHaveBeenCalledWith(ENDPOINT, { headers: { Authorization: `Bearer ${TEST_TOKEN}` } });
    fireEvent.change(providerName(), { target: { value: '更新后的账号' } });
    fireEvent.click(saveButton());
    expect(providerName().matches(':disabled')).toBe(true);
    expect(
      screen
        .getAllByRole('combobox')
        .every((control) => control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true'),
    ).toBe(true);
    expect(screen.getByRole('button', { name: '添加模型' }).matches(':disabled')).toBe(true);
    expect(screen.getByRole('button', { name: '正在保存…' }).matches(':disabled')).toBe(true);
    expect(published()).toEqual(INITIAL);
    expect(api.writes[0].expected_revision).toBe(7);
    expect(api.writes[0]).not.toHaveProperty('revision');
    expect(api.writes[0].providers[0].credential).toEqual({
      mode: 'stored',
      env_var: null,
      action: 'keep',
      api_key: null,
    });
    expect(api.writes[0].providers[0].credential).not.toHaveProperty('has_api_key');

    act(() => api.finishSave());
    await waitFor(() => expect(published().revision).toBe(8));
    expect(providerName().matches(':disabled')).toBe(false);
    expect(providerName().value).toBe('更新后的账号');
    expect(keyInput().value).toBe('');
    expect(saveButton().matches(':disabled')).toBe(true);
    expect(toast.success).toHaveBeenCalledWith('AI 配置已保存');
  });

  it('输入新密钥只在本次写入发送 replace，保存响应和再次显示不包含密钥', async () => {
    const api = mockAiApi();
    await renderSettings();
    fireEvent.change(keyInput(), { target: { value: NEW_KEY } });
    const write = await submitAndWait(api);
    expect(write.providers[0].credential).toEqual({
      mode: 'stored',
      env_var: null,
      action: 'replace',
      api_key: NEW_KEY,
    });
    expect(keyInput().value).toBe('');
    expect(published().providers[0].credential.has_api_key).toBe(true);
    expect(JSON.stringify(published())).not.toContain(NEW_KEY);
  });

  it('清除密钥后凭据变为未配置，写入 clear 且没有密钥内容', async () => {
    const api = mockAiApi();
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '清除已保存的密钥' }));
    expect(screen.queryByLabelText('API 密钥')).toBeNull();
    expect(screen.getByRole('combobox', { name: '凭据方式' }).textContent).toBe('未配置凭据');
    const write = await submitAndWait(api);
    expect(write.providers[0].credential).toEqual({ mode: 'none', env_var: null, action: 'clear', api_key: null });
  });

  it('切换到环境变量只提交变量名，不把之前输入的密钥带入', async () => {
    const api = mockAiApi();
    await renderSettings();
    fireEvent.change(keyInput(), { target: { value: NEW_KEY } });
    await chooseAdminSelectOption(screen.getByRole('combobox', { name: '凭据方式' }), '环境变量引用');
    fireEvent.change(screen.getByLabelText('环境变量名称'), { target: { value: ' FIXTURE_PROVIDER_KEY ' } });
    expect(screen.queryByLabelText('API 密钥')).toBeNull();
    const write = await submitAndWait(api);
    expect(write.providers[0].credential).toEqual({
      mode: 'env',
      env_var: 'FIXTURE_PROVIDER_KEY',
      action: 'clear',
      api_key: null,
    });
    expect(JSON.stringify(write)).not.toContain(NEW_KEY);
  });

  it.each([
    { label: '厂商预设', value: 'anthropic', option: 'Anthropic / Claude' },
    { label: '接口协议', value: 'anthropic', option: 'Anthropic Messages' },
    { label: 'Base URL', value: 'https://another-provider.example.test/v1', option: undefined },
  ])('修改 $label 会清空旧凭据和刚输入的密钥，不能带到新连接', async ({ label, value, option }) => {
    const api = mockAiApi();
    await renderSettings();
    fireEvent.change(keyInput(), { target: { value: NEW_KEY } });
    if (option) await chooseAdminSelectOption(screen.getByRole('combobox', { name: label }), option);
    else fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(screen.getByRole('combobox', { name: '凭据方式' }).textContent).toBe('未配置凭据');
    expect(screen.queryByLabelText('API 密钥')).toBeNull();
    const write = await submitAndWait(api);
    expect(write.providers[0].credential).toEqual({ mode: 'none', env_var: null, action: 'clear', api_key: null });
    expect(JSON.stringify(write)).not.toContain(NEW_KEY);
  });

  it('供应商页将用途配置交给独立服务页', async () => {
    mockAiApi({
      initial: {
        ...INITIAL,
        providers: [
          PRIMARY,
          { ...PRIMARY, id: 'disabled-account', name: '停用账号', enabled: false },
          { ...PRIMARY, id: 'no-default-model', name: '未选模型', default_model_id: null },
          {
            ...PRIMARY,
            id: 'no-enabled-model',
            name: '无启用模型',
            default_model_id: null,
            models: [{ ...PRIMARY.models[0], enabled: false }],
          },
        ],
      },
    });
    await renderSettings();
  });

  it('默认用途选择只在服务页面维护，供应商保留已有默认引用', async () => {
    const api = mockAiApi();
    await renderSettings();
    expect(screen.queryByRole('combobox', { name: '默认模型' })).toBeNull();
    fireEvent.change(providerName(), { target: { value: '重命名' } });
    const write = await submitAndWait(api);
    expect(write.default_provider_id).toBe(INITIAL.default_provider_id);
    expect(write.providers[0].default_model_id).toBe(PRIMARY.default_model_id);
  });

  it.each(['disable-model', 'remove-model', 'disable-provider', 'remove-provider'] as const)(
    '%s 后清除关联的默认供应商，保存不会留下悬空引用',
    async (operation) => {
      const api = mockAiApi();
      await renderSettings();
      if (operation === 'disable-model') fireEvent.click(screen.getByLabelText('启用模型'));
      else if (operation === 'remove-model') fireEvent.click(screen.getByRole('button', { name: '移除模型 主模型' }));
      else if (operation === 'disable-provider') fireEvent.click(screen.getByLabelText('启用供应商'));
      else fireEvent.click(screen.getByRole('button', { name: '删除供应商' }));
      const write = await submitAndWait(api);
      expect(write.default_provider_id).toBeNull();
      if (operation === 'remove-provider') expect(write.providers).toEqual([]);
      else if (operation !== 'disable-provider') expect(write.providers[0].default_model_id).toBeNull();
    },
  );

  it('删除供应商先保留撤销记录，撤销恢复原顺序与默认供应商和模型', async () => {
    const secondary = { ...PRIMARY, id: 'account-secondary', name: '备用账号' };
    const api = mockAiApi({ initial: { ...INITIAL, providers: [PRIMARY, secondary] } });
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '删除供应商' }));
    expect(screen.getByText('已移除 测试账号，保存后生效。')).toBeTruthy();
    expect(screen.queryByLabelText('名称')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '配置 备用账号' }));
    expect(providerName().value).toBe('备用账号');
    expect(api.writes).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '撤销删除' }));
    expect(providerName().value).toBe('测试账号');
    fireEvent.click(screen.getByRole('button', { name: '返回供应商总览' }));
    const providerCards = within(screen.getByRole('region', { name: '已配置供应商' })).getAllByRole('article');
    expect(providerCards.map((card) => card.getAttribute('aria-label'))).toEqual(['测试账号', '备用账号']);
    expect(saveButton().matches(':disabled')).toBe(true);
  });

  it('409 保留草稿与未提交密钥，明确放弃草稿重载后才替换为服务最新配置', async () => {
    const api = mockAiApi();
    await renderSettings();
    fireEvent.change(providerName(), { target: { value: '本地草稿' } });
    fireEvent.change(keyInput(), { target: { value: NEW_KEY } });
    api.replaceStored({ ...INITIAL, revision: 8, providers: [{ ...PRIMARY, name: '服务最新账号' }] });
    fireEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('当前草稿已保留');
    expect(providerName().value).toBe('本地草稿');
    expect(keyInput().value).toBe(NEW_KEY);
    expect(saveButton().matches(':disabled')).toBe(true);
    expect(published()).toEqual(INITIAL);
    expect(api.writes[0].expected_revision).toBe(7);

    fireEvent.click(screen.getByRole('button', { name: '放弃草稿并载入最新配置' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(providerName().value).toBe('服务最新账号');
    expect(keyInput().value).toBe('');
    expect(published().revision).toBe(8);
    expect(saveButton().matches(':disabled')).toBe(true);
    expect(api.writes).toHaveLength(1);
  });

  it('保存失败保留草稿与查询旧值，撤销修改能恢复原配置', async () => {
    const api = mockAiApi({ saveStatus: 500 });
    await renderSettings();
    fireEvent.change(providerName(), { target: { value: '失败后保留的草稿' } });
    fireEvent.change(keyInput(), { target: { value: NEW_KEY } });
    fireEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toBe('保存失败，当前草稿已保留。');
    expect(providerName().value).toBe('失败后保留的草稿');
    expect(keyInput().value).toBe(NEW_KEY);
    expect(saveButton().matches(':disabled')).toBe(false);
    expect(published()).toEqual(INITIAL);
    expect(api.stored).toEqual(INITIAL);
    fireEvent.click(screen.getByRole('button', { name: '撤销修改' }));
    expect(providerName().value).toBe(PRIMARY.name);
    expect(keyInput().value).toBe('');
    expect(saveButton().matches(':disabled')).toBe(true);
  });

  it('读取失败可以重试，成功后恢复编辑界面', async () => {
    const api = mockAiApi({ readStatus: 503 });
    await renderWithProviders(<AiSettings />, { path: '/admin/ai' });
    expect((await screen.findByRole('alert')).textContent).toContain('无法读取 AI 配置');
    expect(screen.queryByLabelText('名称')).toBeNull();
    api.allowReads();
    fireEvent.click(screen.getByRole('button', { name: '重新读取' }));
    await screen.findByRole('button', { name: '保存配置' });
    fireEvent.click(screen.getByRole('button', { name: `配置 ${PRIMARY.name}` }));
    expect(providerName().value).toBe(PRIMARY.name);
    expect(saveButton().matches(':disabled')).toBe(true);
  });

  it('默认展示启用与未启用卡片，预设只作为添加入口，搜索不会自动创建配置', async () => {
    const api = mockAiApi({
      initial: { ...INITIAL, providers: [PRIMARY, { ...PRIMARY, id: 'off', name: '停用账号', enabled: false }] },
    });
    await renderSettings(false);
    expect(screen.queryByLabelText('名称')).toBeNull();
    expect(
      within(screen.getByRole('region', { name: '已配置供应商' })).getByRole('article', { name: '测试账号' }),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: '已配置供应商' })).getByRole('article', { name: '停用账号' }),
    ).toBeTruthy();
    const presets = screen.getByRole('region', { name: '可添加厂商' });
    expect(within(presets).getByRole('button', { name: '添加 OpenAI' })).toBeTruthy();
    expect(within(presets).queryByRole('switch')).toBeNull();
    fireEvent.change(screen.getByLabelText('搜索供应商、协议或地址'), { target: { value: 'Anthropic' } });
    expect(screen.queryByRole('button', { name: '配置 测试账号' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '添加 Anthropic / Claude' }));
    expect(providerName().value).toBe('Anthropic / Claude');
    expect(screen.getByLabelText<HTMLInputElement>('Base URL').value).toBe('https://api.anthropic.com');
    expect(published()).toEqual(api.stored);
    expect(api.writes).toHaveLength(0);
    expect(api.operations).toHaveLength(0);
  });

  it('卡片原地启停，等待写入时撤销可恢复默认项', async () => {
    const api = mockAiApi();
    await renderSettings(false);
    const toggle = screen.getByRole('switch', { name: '启用或停用 测试账号' });
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.isConnected).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('switch', { name: '启用或停用 测试账号' }));
    expect(
      within(screen.getByRole('region', { name: '已配置供应商' })).getByRole('article', { name: '测试账号' }),
    ).toBeTruthy();
    expect(api.writes).toHaveLength(0);
    expect(published()).toEqual(INITIAL);
    fireEvent.click(screen.getByRole('button', { name: '撤销修改' }));
    expect(screen.getByRole('region', { name: '已配置供应商' })).toBeTruthy();
    expect(saveButton().matches(':disabled')).toBe(true);
  });

  it('未保存修改和未保存供应商不能发起获取或检查，原因可见', async () => {
    const api = mockAiApi();
    await renderSettings();
    fireEvent.change(providerName(), { target: { value: '尚未保存' } });
    expect(screen.getByText('请先保存配置，再获取模型或检查连接。')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '获取模型' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '检查连接' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '获取模型' }));
    expect(api.operations).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '撤销修改' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '检查连接' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '新增供应商' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '获取模型' }).disabled).toBe(true);
    expect(api.operations).toHaveLength(0);
  });

  it('获取候选后只把选中且未存在的模型导入草稿，不改手工模型或默认项，保存才生效', async () => {
    const api = mockAiApi({
      models: [
        { id: 'fixture-model', name: '上游改名' },
        { id: 'remote-new', name: '新模型' },
        { id: 'remote-other', name: '其他模型' },
      ],
      truncated: true,
    });
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '获取模型' }));
    await screen.findByRole('region', { name: '获取到的模型' });
    expect(api.operations[0]).toEqual({ providerId: PRIMARY.id, kind: 'models', body: { expected_revision: 7 } });
    expect(screen.getByText('当前仅显示部分模型，列表可能不完整。仍可手动添加其他模型。')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '导入模型 fixture-model' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: '导入模型 remote-new' }));
    fireEvent.click(screen.getByRole('button', { name: '导入所选模型（1）' }));
    expect(published()).toEqual(INITIAL);
    expect(api.writes).toHaveLength(0);
    const write = await submitAndWait(api);
    expect(write.providers[0].models[0]).toEqual(PRIMARY.models[0]);
    expect(write.providers[0].models[1]).toMatchObject({ model_id: 'remote-new', name: '新模型', enabled: true });
    expect(write.providers[0].models).toHaveLength(2);
    expect(write.providers[0].default_model_id).toBe(PRIMARY.default_model_id);
    expect(write.default_provider_id).toBe(PRIMARY.id);
    expect(api.operations[0].body).not.toHaveProperty('api_key');
  });

  it('检查范围区分目录与模型，发送保存的内部模型ID，时间与结果仅对应当前选择', async () => {
    const api = mockAiApi();
    await renderSettings();
    expect(
      screen.getByText('选择模型进行探测可能产生少量调用费用。请求仅含固定测试文本，不发送本站正文。'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '检查连接' }));
    await waitFor(() => expect(checkResult().textContent).toContain('接口可访问'));
    expect(api.operations[0].body).toEqual({ expected_revision: 7, model_id: null });
    expect(checkResult().textContent).not.toContain('模型可调用');
    expect(screen.getByText(/^检查时间：/)).toBeTruthy();
    await chooseAdminSelectOption(screen.getByRole('combobox', { name: '检查范围' }), '主模型');
    expect(checkResult().textContent).toBe('未检查');
    fireEvent.click(screen.getByRole('button', { name: '检查连接' }));
    await waitFor(() => expect(checkResult().textContent).toContain('模型可调用'));
    expect(api.operations[1].body).toEqual({ expected_revision: 7, model_id: 'internal-model-1' });
    expect(checkResult().textContent).toContain('fixture-model');
    await chooseAdminSelectOption(screen.getByRole('combobox', { name: '检查范围' }), '仅检查模型目录接口');
    expect(checkResult().textContent).toBe('未检查');
    fireEvent.click(screen.getByRole('button', { name: '返回供应商总览' }));
    const card = screen.getByRole('article', { name: PRIMARY.name });
    expect(card.textContent).toContain('模型可调用 · fixture-model');
    expect(card.querySelector('time')?.dateTime).toMatch(/^\d{4}-/);
    expect(api.writes).toHaveLength(0);
  });

  it('模型目录获取失败不否定之前的接口检查，也不阻止手动添加', async () => {
    const api = mockAiApi({ modelsStatus: 404 });
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '检查连接' }));
    await waitFor(() => expect(checkResult().textContent).toContain('接口可访问'));
    fireEvent.click(screen.getByRole('button', { name: '获取模型' }));
    expect((await screen.findByRole('alert')).textContent).toContain('仍可手动维护模型');
    expect(checkResult().textContent).toContain('接口可访问');
    // The shared button observes its fieldset. Its enabled state can arrive
    // just after the error message from the completed request.
    const add = () => screen.getByRole('button', { name: '添加模型' });
    await waitFor(() => expect(add().matches(':disabled')).toBe(false));
    fireEvent.click(add());
    const inputs = screen.getAllByLabelText<HTMLInputElement>('模型 ID');
    expect(inputs).toHaveLength(2);
    fireEvent.change(inputs[1], { target: { value: 'added-manually' } });
    expect(inputs.map((el) => el.value)).toEqual(['fixture-model', 'added-manually']);
    expect(api.writes).toHaveLength(0);
  });

  it('空输出的模型探测显示未能确认，不宣称模型不可用', async () => {
    mockAiApi({ checkResult: { status: 'error', code: 'ai_check_inconclusive' } });
    await renderSettings();
    await chooseAdminSelectOption(screen.getByRole('combobox', { name: '检查范围' }), '主模型');
    fireEvent.click(screen.getByRole('button', { name: '检查连接' }));
    await waitFor(() => expect(checkResult().textContent).toContain('本次未能确认调用'));
    expect(checkResult().textContent).not.toContain('本次检查失败');
  });

  it('切回总览并打开另一供应商后，迟到的模型结果不会挂到新卡片或草稿', async () => {
    const secondary = { ...PRIMARY, id: 'secondary', name: '另一账号' };
    const api = mockAiApi({
      initial: { ...INITIAL, providers: [PRIMARY, secondary] },
      models: [{ id: 'old-result', name: '旧结果' }],
      holdModels: true,
    });
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '获取模型' }));
    expect(screen.getByRole('button', { name: '获取中…' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '返回供应商总览' }));
    fireEvent.click(screen.getByRole('button', { name: '配置 另一账号' }));
    await act(async () => {
      api.finishModels();
      await Promise.resolve();
    });
    expect(providerName().value).toBe('另一账号');
    expect(screen.queryByRole('region', { name: '获取到的模型' })).toBeNull();
    expect(checkResult().textContent).toBe('未检查');
    expect(api.writes).toHaveLength(0);
  });

  it('操作遇到版本冲突保留当前配置并要求载入最新版本', async () => {
    const api = mockAiApi({ modelsStatus: 409 });
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '获取模型' }));
    expect((await screen.findByRole('alert')).textContent).toContain('当前草稿已保留');
    expect(screen.getByText('请先载入最新配置，解决版本冲突。')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '检查连接' }).disabled).toBe(true);
    expect(published()).toEqual(INITIAL);
    expect(api.writes).toHaveLength(0);
  });

  it('成功后重试遇到网络失败会替换旧成功状态，不保留成功标记', async () => {
    const api = mockAiApi();
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '检查连接' }));
    await waitFor(() => expect(checkResult().textContent).toContain('接口可访问'));
    api.failNextCheck();
    fireEvent.click(screen.getByRole('button', { name: '检查连接' }));
    await waitFor(() => expect(checkResult().textContent).toContain('本次检查失败'));
    expect(checkResult().textContent).not.toContain('接口可访问');
    fireEvent.click(screen.getByRole('button', { name: '返回供应商总览' }));
    const card = screen.getByRole('article', { name: PRIMARY.name });
    expect(card.textContent).toContain('本次检查失败');
    expect(card.textContent).not.toContain('接口可访问');
    expect(api.writes).toHaveLength(0);
  });

  it('仅本地地址或本地预设在保存前解释服务器与Docker的地址视角', async () => {
    const api = mockAiApi();
    await renderSettings();
    expect(screen.queryByText(/host.docker.internal；服务需要监听/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Base URL'), { target: { value: 'http://localhost:11434/v1' } });
    expect(screen.getByText(/localhost 指服务器或容器自身/)).toBeTruthy();
    expect(screen.getByText(/host.docker.internal；服务需要监听/)).toBeTruthy();
    expect(api.operations).toHaveLength(0);
  });

  it('成功后安全解析失败会显示代理 DNS 提示并清除旧成功状态', async () => {
    const api = mockAiApi();
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '检查连接' }));
    await waitFor(() => expect(checkResult().textContent).toContain('接口可访问'));
    api.fetchMock.mockImplementationOnce(() =>
      Promise.resolve(Response.json({ code: 'ai_dns_proxy_failed' }, { status: 502 })),
    );
    fireEvent.click(screen.getByRole('button', { name: '检查连接' }));
    await waitFor(() =>
      expect(checkResult().textContent).toContain(
        '代理返回了虚拟地址，安全解析未完成。请检查网站服务器的网络或代理 DNS。',
      ),
    );
    expect(checkResult().textContent).toContain('本次检查失败');
    expect(checkResult().textContent).not.toContain('接口可访问');
    fireEvent.click(screen.getByRole('button', { name: '返回供应商总览' }));
    const card = screen.getByRole('article', { name: PRIMARY.name });
    expect(card.textContent).toContain('本次检查失败');
    expect(card.textContent).not.toContain('接口可访问');
    expect(api.writes).toHaveLength(0);
  });
});

it('自动写入时继续切换同一个开关，第二次写入使用第一次的回执版本', async () => {
  const api = mockAiApi({ holdSave: true });
  await renderSettings(false);
  const button = screen.getByRole('switch', { name: '启用或停用 测试账号' });
  fireEvent.click(button);
  await waitFor(() => expect(api.writes).toHaveLength(1), { timeout: 3000 });
  expect(api.writes[0].providers[0].enabled).toBe(false);
  fireEvent.click(button);
  expect(api.writes).toHaveLength(1);
  act(() => api.finishSave());
  await waitFor(() => expect(api.writes).toHaveLength(2));
  expect(api.writes[1].expected_revision).toBe(INITIAL.revision + 1);
  expect(api.writes[1].providers[0].enabled).toBe(true);
  act(() => api.finishSave());
  await waitFor(() => expect(published().revision).toBe(INITIAL.revision + 2));
  expect(screen.getByRole('switch', { name: '启用或停用 测试账号' })).toBe(button);
  expect(api.operations).toHaveLength(0);
});

it('卡片自动保存失败时保留原位和最近输入，并在卡片提供重试入口', async () => {
  const api = mockAiApi({ saveStatus: 500 });
  await renderSettings(false);
  const button = screen.getByRole('switch', { name: '启用或停用 测试账号' });
  fireEvent.click(button);
  const retry = await screen.findByRole('button', { name: '重试 测试账号' }, { timeout: 3000 });
  expect(button.getAttribute('aria-checked')).toBe('false');
  expect(published()).toEqual(INITIAL);
  fireEvent.click(retry);
  await waitFor(() => expect(api.writes).toHaveLength(2));
  expect(api.operations).toHaveLength(0);
});

it('自动保存后可以直接撤销，恢复原来的默认供应商', async () => {
  const api = mockAiApi();
  await renderSettings(false);
  const sw = screen.getByRole('switch', { name: '启用或停用 测试账号' });
  fireEvent.click(sw);
  const undo = await screen.findByRole('button', { name: '撤销 测试账号' }, { timeout: 3000 });
  expect(published().default_provider_id).toBeNull();
  fireEvent.click(undo);
  await waitFor(() => expect(published().default_provider_id).toBe(PRIMARY.id), { timeout: 3000 });
  expect(api.writes).toHaveLength(2);
  expect(api.stored.providers[0].enabled).toBe(true);
});
