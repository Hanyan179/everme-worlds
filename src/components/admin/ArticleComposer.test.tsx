// @vitest-environment jsdom
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { setAdminLang } from '@/i18n/admin-i18n';
import AdminDesignSystem from './AdminDesignSystem';
import { ArticleComposer } from './ArticleComposer';

type Props = ComponentProps<typeof ArticleComposer>;
const styles: Props['skills'] = [
  { id: 'studio', name: '精品', instructions: '保留事实', enabled: true, tools: true },
  { id: 'concise', name: '简洁', instructions: '简洁表达', enabled: true, tools: false },
];
const models: Props['models'] = [
  {
    value: '["provider","default"]',
    label: '示例供应商 · 默认模型',
    modelName: '默认模型',
    providerName: '示例供应商',
    providerId: 'provider',
    presetId: 'openai',
    isDefault: true,
    choice: { provider_id: 'provider', model_id: 'default' },
  },
  {
    value: '["provider","alternate"]',
    label: '示例供应商 · 备用模型',
    modelName: '备用模型',
    providerName: '示例供应商',
    providerId: 'provider',
    presetId: 'openai',
    isDefault: false,
    choice: { provider_id: 'provider', model_id: 'alternate' },
  },
];

async function composer(overrides: Partial<Props> = {}) {
  const onSend = vi.fn();
  const onStop = vi.fn();
  const onSkill = vi.fn();
  const onModel = vi.fn();
  function Harness() {
    const [input, setInput] = useState(overrides.input ?? '写一段文字');
    const [skillId, setSkillId] = useState<string | null>(null);
    const [model, setModel] = useState<Props['model']>(null);
    return (
      <AdminDesignSystem mode="light">
        <ArticleComposer
          input={input}
          onInput={setInput}
          skillId={skillId}
          skill={styles.find((s) => s.id === skillId)}
          skills={styles}
          onSkill={(id) => {
            onSkill(id);
            setSkillId(id);
          }}
          model={model}
          models={models}
          onModel={(choice) => {
            onModel(choice);
            setModel(choice);
          }}
          busy={false}
          disabled={false}
          loading={false}
          include={true}
          onInclude={vi.fn()}
          onSend={onSend}
          onStop={onStop}
          {...overrides}
        />
      </AdminDesignSystem>
    );
  }
  await renderWithProviders(<Harness />, { path: '/admin/posts/create' });
  return { onSend, onStop, onSkill, onModel, input: screen.getByRole('textbox', { name: '给 AI 的消息' }) };
}

beforeEach(async () => {
  await setAdminLang('zh-CN');
});
afterEach(() => cleanup());

it('chooses a mentioned style on Enter without sending or losing the surrounding input', async () => {
  const { input, onSend, onSkill } = await composer();
  fireEvent.change(input, { target: { value: '请写一段 @简', selectionStart: 8 } });
  expect(screen.getByRole('option', { name: '@简洁' })).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onSkill).toHaveBeenCalledWith('concise');
  expect(onSend).not.toHaveBeenCalled();
  expect(input).toHaveProperty('value', '请写一段 ');
  expect(screen.queryByRole('listbox', { name: '选择写作风格' })).toBeNull();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onSend).toHaveBeenCalledTimes(1);
});

it('does not send while an IME composition or legacy composition key is active', async () => {
  const { input, onSend } = await composer();
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onSend).toHaveBeenCalledTimes(1);
});

it('keeps stop available during generation even when sending is disabled and input is empty', async () => {
  const { onStop, onSend } = await composer({ busy: true, disabled: true, loading: true, input: '' });
  const stop = screen.getByRole('button', { name: '停止' });
  expect(stop.matches(':disabled')).toBe(false);
  expect(stop.getAttribute('aria-disabled')).not.toBe('true');
  fireEvent.click(stop);
  expect(onStop).toHaveBeenCalledTimes(1);
  expect(onSend).not.toHaveBeenCalled();
});

it('switches models without clearing the composed message or sending it', async () => {
  const { input, onModel, onSend } = await composer();
  fireEvent.click(screen.getByRole('button', { name: '对话模型' }));
  fireEvent.click(await screen.findByRole('button', { name: /备用模型/ }));
  expect(onModel).toHaveBeenCalledWith({ provider_id: 'provider', model_id: 'alternate' });
  await waitFor(() => expect(screen.getByRole('button', { name: '对话模型' }).textContent).toContain('备用模型'));
  expect(input).toHaveProperty('value', '写一段文字');
  expect(onSend).not.toHaveBeenCalled();
});

it('discloses the highlighted style description while keyboard navigation keeps focus in the composer', async () => {
  const { input, onSkill, onSend } = await composer();
  fireEvent.change(input, { target: { value: '@', selectionStart: 1 } });
  const detail = screen.getByRole('region', { name: '风格介绍' });
  expect(detail.textContent).toContain('保留事实');
  expect(detail.textContent).toContain('可使用图表与配图工具');
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(detail.textContent).toContain('简洁表达');
  expect(detail.textContent).toContain('专注文字表达');
  expect(onSkill).not.toHaveBeenCalled();
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByRole('region', { name: '风格介绍' })).toBeNull();
});
it('shows hovered style details without selecting or sending', async () => {
  const { input, onSkill, onSend } = await composer();
  fireEvent.change(input, { target: { value: '@', selectionStart: 1 } });
  fireEvent.mouseEnter(screen.getByRole('option', { name: '@简洁' }));
  expect(screen.getByRole('region', { name: '风格介绍' }).textContent).toContain('简洁表达');
  expect(onSkill).not.toHaveBeenCalled();
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '@不存在', selectionStart: 4 } });
  expect(screen.queryByRole('region', { name: '风格介绍' })).toBeNull();
  expect(screen.getByText('没有匹配的风格')).toBeTruthy();
});
