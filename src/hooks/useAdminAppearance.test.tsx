// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { ADMIN_APPEARANCE_KEY, useAdminAppearance } from './useAdminAppearance';

class ThemeMediaQuery extends EventTarget {
  matches = false;

  change(dark: boolean) {
    this.matches = dark;
    this.dispatchEvent(new Event('change'));
  }
}

let media: ThemeMediaQuery;

beforeEach(() => {
  localStorage.clear();
  media = new ThemeMediaQuery();
  vi.stubGlobal('matchMedia', () => media);
  document.documentElement.dataset.theme = 'saturn';
  delete document.documentElement.dataset.adminTheme;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('后台外观偏好', () => {
  it('默认白色，保存选择后重新挂载恢复，不修改公开站点主题', () => {
    const first = renderHook(useAdminAppearance);
    expect(first.result.current.appearance).toBe('light');

    act(() => first.result.current.setAppearance('dark'));
    expect(localStorage.getItem(ADMIN_APPEARANCE_KEY)).toBe('dark');
    expect(document.documentElement.dataset.adminTheme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('saturn');

    first.unmount();
    const restored = renderHook(useAdminAppearance);
    expect(restored.result.current.appearance).toBe('dark');
    expect(restored.result.current.resolvedTheme).toBe('dark');
  });

  it('同页多个消费者同步，跨标签页更新和清空偏好也生效', () => {
    const first = renderHook(useAdminAppearance);
    const second = renderHook(useAdminAppearance);
    act(() => first.result.current.setAppearance('dark'));
    expect(second.result.current.resolvedTheme).toBe('dark');

    act(() => {
      localStorage.setItem(ADMIN_APPEARANCE_KEY, 'system');
      window.dispatchEvent(new StorageEvent('storage', { key: ADMIN_APPEARANCE_KEY, newValue: 'system' }));
    });
    expect(first.result.current.appearance).toBe('system');
    expect(second.result.current.appearance).toBe('system');

    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(first.result.current.appearance).toBe('light');
    expect(second.result.current.appearance).toBe('light');
  });

  it('跟随系统会响应系统变化，明确选择黑色后不被系统覆盖', () => {
    const { result } = renderHook(useAdminAppearance);
    act(() => result.current.setAppearance('system'));
    expect(result.current.resolvedTheme).toBe('light');
    act(() => media.change(true));
    expect(result.current.resolvedTheme).toBe('dark');
    act(() => media.change(false));
    expect(result.current.resolvedTheme).toBe('light');

    act(() => result.current.setAppearance('dark'));
    act(() => media.change(true));
    act(() => media.change(false));
    expect(result.current.resolvedTheme).toBe('dark');
  });

  it('存储被阻止时仍能在当前页面切换，损坏的存储值回到白色', () => {
    localStorage.setItem(ADMIN_APPEARANCE_KEY, 'unknown-theme');
    const first = renderHook(useAdminAppearance);
    const second = renderHook(useAdminAppearance);
    expect(first.result.current.appearance).toBe('light');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    act(() => first.result.current.setAppearance('dark'));
    expect(first.result.current.resolvedTheme).toBe('dark');
    expect(second.result.current.resolvedTheme).toBe('dark');
    expect(document.documentElement.dataset.adminTheme).toBe('dark');
  });
});

it('主题色在多个消费者及刷新后保持，独立于公开主题', () => {
  const first = renderHook(useAdminAppearance);
  const second = renderHook(useAdminAppearance);
  expect(first.result.current.accent).toBe('graphite');
  act(() => first.result.current.setAccent('blue'));
  expect(second.result.current.accent).toBe('blue');
  expect(document.documentElement.dataset.adminAccent).toBe('blue');
  expect(document.documentElement.dataset.theme).toBe('saturn');
  first.unmount();
  expect(renderHook(useAdminAppearance).result.current.accent).toBe('blue');
});
