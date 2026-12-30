// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { AdminSelect, type AdminSelectProps, type SelectOption } from './AdminFields';

const scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
const scrollIntoViewMock = vi.fn();
const OPTIONS: SelectOption[] = [
  { value: '', label: '未设置' },
  { value: 'alpha', label: 'Alpha' },
  { value: 'beta', label: 'Beta' },
];

function ControlledSelect({
  initial = '',
  onPick,
  ...props
}: Omit<AdminSelectProps, 'value' | 'onChange'> & {
  initial?: string;
  onPick?: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <AdminSelect
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        onPick?.(next);
      }}
    />
  );
}

async function openSelect(label = '选项') {
  const trigger = screen.getByRole('combobox', { name: label });
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  return screen.findByRole('listbox');
}

async function choose(label: string) {
  fireEvent.click(await screen.findByRole('option', { name: label }));
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
}

beforeEach(() => {
  document.body.classList.add('admin-mode');
  // jsdom has no scrolling implementation; Radix still runs its actual focus logic.
  scrollIntoViewMock.mockClear();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoViewMock });
});

afterEach(() => {
  cleanup();
  document.body.classList.remove('admin-mode');
  vi.restoreAllMocks();
  if (scrollDescriptor) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollDescriptor);
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

describe('后台共享下拉', () => {
  it('兼容旧调用，真实空值可显示、选择并保持勾选，不与相似哨兵值冲突', async () => {
    const onPick = vi.fn();
    const options = [...OPTIONS, { value: '""', label: '两个引号' }, { value: '__empty__', label: '同名字符串' }];
    render(<ControlledSelect options={options} label="选项" onPick={onPick} />);
    const trigger = screen.getByRole('combobox', { name: '选项' });
    expect(trigger.textContent).toBe('未设置');
    await openSelect();
    expect(screen.getByRole('option', { name: '未设置' }).getAttribute('aria-selected')).toBe('true');
    await choose('两个引号');
    expect(onPick).toHaveBeenLastCalledWith('""');
    expect(trigger.textContent).toBe('两个引号');

    await openSelect();
    await choose('同名字符串');
    expect(onPick).toHaveBeenLastCalledWith('__empty__');
    await openSelect();
    await choose('未设置');
    expect(onPick).toHaveBeenLastCalledWith('');
    expect(trigger.textContent).toBe('未设置');
    await openSelect();
    expect(screen.getByRole('option', { name: '未设置' }).getAttribute('aria-selected')).toBe('true');
  });

  it('转发 id、说明、无效状态、required、语言及表单 ref/onBlur', async () => {
    const ref = createRef<HTMLButtonElement>();
    const onBlur = vi.fn();
    render(
      <>
        <label htmlFor="interface-language">界面语言</label>
        <p id="language-help">只改变管理界面的语言</p>
        <AdminSelect
          id="interface-language"
          label="界面语言"
          ref={ref}
          onBlur={onBlur}
          value="en"
          onChange={vi.fn()}
          options={[{ value: 'en', label: 'English', lang: 'en' }]}
          aria-describedby="language-help"
          aria-invalid
          required
        />
        <button type="button">其他控件</button>
      </>,
    );
    const trigger = screen.getByRole('combobox', { name: '界面语言' });
    expect(screen.getByLabelText('界面语言', { selector: 'button' })).toBe(trigger);
    expect(ref.current).toBe(trigger);
    expect(trigger.getAttribute('aria-describedby')).toContain('language-help');
    expect(trigger.getAttribute('aria-invalid')).toBe('true');
    expect(trigger.getAttribute('aria-required')).toBe('true');
    expect(trigger.querySelector('[lang="en"]')?.textContent).toBe('English');
    await openSelect('界面语言');
    expect(screen.getByRole('option', { name: 'English' }).querySelector('[lang]')?.getAttribute('lang')).toBe('en');
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    act(() => screen.getByRole('button', { name: '其他控件' }).focus());
    expect(onBlur).toHaveBeenCalled();
  });

  it('未匹配的值显示占位文字，不暗中选择第一项或通知父组件改值', async () => {
    const onChange = vi.fn();
    const view = render(
      <AdminSelect value="missing" options={OPTIONS} label="选项" placeholder="请选择" onChange={onChange} />,
    );
    expect(screen.getByRole('combobox', { name: '选项' }).textContent).toBe('请选择');
    expect(onChange).not.toHaveBeenCalled();
    view.rerender(<AdminSelect value="beta" options={OPTIONS} label="选项" placeholder="请选择" onChange={onChange} />);
    expect(screen.getByRole('combobox', { name: '选项' }).textContent).toBe('Beta');
    await openSelect();
    expect(screen.getByRole('option', { name: 'Beta' }).getAttribute('aria-selected')).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('方向键跳过禁用选项，Enter 选择，Escape 关闭且归还焦点', async () => {
    const onPick = vi.fn();
    render(
      <ControlledSelect
        label="选项"
        initial="alpha"
        onPick={onPick}
        options={[
          { value: 'alpha', label: 'Alpha' },
          { value: 'blocked', label: '不可用', disabled: true },
          { value: 'beta', label: 'Beta' },
        ]}
      />,
    );
    const trigger = screen.getByRole('combobox', { name: '选项' });
    await openSelect();
    const blocked = screen.getByRole('option', { name: '不可用' });
    expect(blocked.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(blocked);
    expect(onPick).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(trigger.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Alpha' }).id),
    );
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const beta = screen.getByRole('option', { name: 'Beta' });
    await waitFor(() => expect(trigger.getAttribute('aria-activedescendant')).toBe(beta.id));
    fireEvent.keyDown(trigger, { key: 'Enter' });
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(onPick).toHaveBeenCalledWith('beta');
    expect(trigger.textContent).toBe('Beta');

    await openSelect();
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('触摸选项时保留浏览器点击，关掉后键盘仍能操作', async () => {
    const pick = vi.fn();
    render(<ControlledSelect label="画风" initial="alpha" onPick={pick} options={OPTIONS} />);
    const trigger = screen.getByRole('combobox', { name: '画风' });
    const touch = { pointerId: 11, pointerType: 'touch', isPrimary: true, button: 0 };
    fireEvent.pointerDown(trigger, touch);
    fireEvent.pointerUp(trigger, touch);
    fireEvent.click(trigger);
    const item = await screen.findByRole('option', { name: 'Beta' });
    // WebKit cancels the compatibility click if the option cancels the touch pointerdown.
    expect(fireEvent.pointerDown(item, touch)).toBe(true);
    fireEvent.pointerUp(item, touch);
    fireEvent.click(item);
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(pick).toHaveBeenCalledExactlyOnceWith('beta');
    await openSelect('画风');
    await waitFor(() =>
      expect(trigger.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Beta' }).id),
    );
    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    await waitFor(() => expect(trigger.textContent).toBe('Alpha'));
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it('整个控件禁用时不能打开，不提交表单字段', () => {
    const onChange = vi.fn();
    render(
      <form aria-label="设置表单">
        <AdminSelect label="选项" name="choice" value="alpha" options={OPTIONS} onChange={onChange} disabled />
      </form>,
    );
    const trigger = screen.getByRole<HTMLButtonElement>('combobox', { name: '选项' });
    expect(trigger.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    const form = screen.getByRole<HTMLFormElement>('form', { name: '设置表单' });
    expect(new FormData(form).has('choice')).toBe(false);
  });

  it('继承 fieldset 禁用状态，不参与原生表单提交和 required 校验', () => {
    render(
      <form aria-label="设置表单">
        <fieldset disabled>
          <legend>保存中的设置</legend>
          <AdminSelect label="选项" name="choice" value="" options={OPTIONS} onChange={vi.fn()} required />
        </fieldset>
      </form>,
    );
    const trigger = screen.getByRole('combobox', { name: '选项' });
    expect(trigger.matches(':disabled')).toBe(true);
    // jsdom focuses tabindex=0 buttons even inside a disabled fieldset.
    // Assert native disabled semantics here; do not emulate browser focus rules.
    const form = screen.getByRole<HTMLFormElement>('form', { name: '设置表单' });
    expect(new FormData(form).has('choice')).toBe(false);
    expect(form.checkValidity()).toBe(true);
  });

  it('原生表单提交真实空值与普通值，required 阻止空值并聚焦可见控件', async () => {
    render(
      <form aria-label="设置表单">
        <ControlledSelect label="选项" name="choice" options={OPTIONS} required />
      </form>,
    );
    const form = screen.getByRole<HTMLFormElement>('form', { name: '设置表单' });
    const trigger = screen.getByRole('combobox', { name: '选项' });
    expect(new FormData(form).getAll('choice')).toEqual(['']);
    act(() => {
      expect(form.checkValidity()).toBe(false);
    });
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-invalid')).toBe('true');
    await openSelect();
    await choose('Alpha');
    expect(new FormData(form).getAll('choice')).toEqual(['alpha']);
    expect(form.checkValidity()).toBe(true);
    expect(trigger.getAttribute('aria-invalid')).not.toBe('true');
    await openSelect();
    await choose('未设置');
    expect(new FormData(form).getAll('choice')).toEqual(['']);
    act(() => {
      expect(form.checkValidity()).toBe(false);
    });
    expect(document.activeElement).toBe(trigger);
  });

  it('长列表的末项可通过 End 到达并选择，不受菜单显示高度限制', async () => {
    const onPick = vi.fn();
    const options = Array.from({ length: 80 }, (_, index) => ({ value: String(index), label: `项目 ${index + 1}` }));
    render(<ControlledSelect label="选项" initial="0" options={options} onPick={onPick} />);
    await openSelect();
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(80);
    scrollIntoViewMock.mockClear();
    fireEvent.keyDown(screen.getByRole('combobox', { name: '选项' }), { key: 'End' });
    const last = screen.getByRole('option', { name: '项目 80' });
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: '选项' }).getAttribute('aria-activedescendant')).toBe(last.id),
    );
    fireEvent.keyDown(screen.getByRole('combobox', { name: '选项' }), { key: 'Enter' });
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(onPick).toHaveBeenCalledWith('79');
    expect(screen.getByRole('combobox', { name: '选项' }).textContent).toBe('项目 80');
  });
});
