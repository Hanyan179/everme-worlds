// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import AdminTooltips from './AdminTooltips';

let anchorRect: DOMRect;

function CollapsibleLogo() {
  const [collapsed, setCollapsed] = useState(false);
  const label = collapsed ? '展开侧边栏' : '收起侧边栏';
  return (
    <button aria-label={label} data-tip={label} data-tip-side="right" onClick={() => setCollapsed(!collapsed)}>
      Logo
    </button>
  );
}

function renderTips() {
  render(
    <>
      <AdminTooltips />
      <button id="first-tip" data-tip="文章提示" data-tip-side="right" aria-describedby="existing-note">
        文章
      </button>
      <p id="existing-note">已有说明</p>
      <button id="second-tip" data-tip="照片提示" data-tip-side="right">
        照片
      </button>
      <button id="legacy-tip" title="旧提示" aria-label="旧入口" />
      <button>其他操作</button>
    </>,
  );
  return {
    first: screen.getByRole('button', { name: '文章' }),
    second: screen.getByRole('button', { name: '照片' }),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('innerWidth', 800);
  vi.stubGlobal('innerHeight', 600);
  document.body.classList.add('admin-mode');
  anchorRect = new DOMRect(24, 100, 40, 32);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.getAttribute('role') === 'tooltip') return new DOMRect(0, 0, 120, 40);
    return anchorRect;
  });
});

afterEach(() => {
  cleanup();
  document.body.classList.remove('admin-mode');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('后台操作提示', () => {
  it('键盘聚焦立即显示右侧提示，Escape 关闭并保留原有说明关联', () => {
    const { first } = renderTips();
    act(() => first.focus());

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.textContent).toBe('文章提示');
    expect(tooltip.getAttribute('data-side')).toBe('right');
    expect(tooltip.style.left).toBe('72px');
    expect(tooltip.style.top).toBe('96px');
    expect(tooltip.id).toBeTruthy();
    expect(first.getAttribute('aria-describedby')?.split(/\s+/)).toEqual(['existing-note', tooltip.id]);

    fireEvent.keyDown(first, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(first.getAttribute('aria-describedby')).toBe('existing-note');
  });

  it.each([
    { top: -10, expected: '8px' },
    { top: 560, expected: '552px' },
  ])('右侧提示在目标 top=$top 时保持在可视区域内', ({ top, expected }) => {
    anchorRect = new DOMRect(24, top, 40, 32);
    const { first } = renderTips();
    act(() => first.focus());
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.style.left).toBe('72px');
    expect(tooltip.style.top).toBe(expected);
  });

  it('移动焦点时替换提示，离开后清理两处说明关联', () => {
    const { first, second } = renderTips();
    act(() => first.focus());
    act(() => second.focus());
    expect(screen.getByRole('tooltip').textContent).toBe('照片提示');
    expect(first.getAttribute('aria-describedby')).toBe('existing-note');
    expect(second.getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id);

    act(() => second.blur());
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(second.hasAttribute('aria-describedby')).toBe(false);
  });

  it('鼠标停留满 400ms 才显示，切换目标会取消旧提示和旧计时', () => {
    const { first, second } = renderTips();
    fireEvent.pointerOver(first);
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('tooltip').textContent).toBe('文章提示');

    fireEvent.pointerOut(first, { relatedTarget: second });
    fireEvent.pointerOver(second);
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    act(() => first.focus());
    expect(screen.getByRole('tooltip').textContent).toBe('文章提示');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.getByRole('tooltip').textContent).toBe('文章提示');
    expect(second.hasAttribute('aria-describedby')).toBe(false);
  });

  it.each(['scroll', 'pointerdown'] as const)('%s 关闭提示并移除临时的说明关联', (event) => {
    const { first } = renderTips();
    act(() => first.focus());
    expect(screen.getByRole('tooltip')).toBeTruthy();
    if (event === 'scroll') fireEvent.scroll(document);
    else fireEvent.pointerDown(first);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(first.getAttribute('aria-describedby')).toBe('existing-note');
  });

  it('点击改变按钮状态后不残留聚焦时的旧提示，再悬停显示新文案', () => {
    render(
      <>
        <AdminTooltips />
        <CollapsibleLogo />
      </>,
    );
    const logo = screen.getByRole('button', { name: '收起侧边栏' });
    fireEvent.pointerDown(logo);
    act(() => logo.focus());
    expect(screen.getByRole('tooltip').textContent).toBe('收起侧边栏');

    fireEvent.click(logo);
    expect(screen.getByRole('button', { name: '展开侧边栏' })).toBe(logo);
    expect(document.activeElement).toBe(logo);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(logo.hasAttribute('aria-describedby')).toBe(false);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.pointerOver(logo);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.getByRole('tooltip').textContent).toBe('展开侧边栏');
  });

  it('没有指定方向时仍显示在下方，并兼容旧 title 提示', () => {
    anchorRect = new DOMRect(200, 100, 40, 32);
    renderTips();
    const legacy = screen.getByRole('button', { name: '旧入口' });
    act(() => legacy.focus());
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.textContent).toBe('旧提示');
    expect(tooltip.style.left).toBe('160px');
    expect(tooltip.style.top).toBe('140px');
    expect(legacy.hasAttribute('title')).toBe(false);
    expect(legacy.getAttribute('data-tip')).toBe('旧提示');
    expect(legacy.getAttribute('aria-label')).toBe('旧入口');
  });
});
