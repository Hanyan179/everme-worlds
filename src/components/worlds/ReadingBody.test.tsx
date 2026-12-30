// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { ReadingBody } from './ReadingBody';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps a saved paragraph through a collapsed loading state without overriding a new scroll', () => {
  let measure: () => void = () => undefined;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(run: () => void) {
        measure = run;
      }
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  const positions = new Map([
    ['page/A', 590],
    ['note/A', 184],
  ]);
  const props = { positions, label: 'Morning', position: 'page/A' };
  const view = render(
    <ReadingBody {...props} paper>
      Early
    </ReadingBody>,
  );
  const page = screen.getByRole('region', { name: 'Morning' });
  let height = 1840;
  Object.defineProperties(page, { scrollHeight: { get: () => height }, clientHeight: { value: 410 } });
  act(measure);
  expect(page.scrollTop).toBe(590);
  height = 410;
  fireEvent.scroll(page, { target: { scrollTop: 0 } });
  expect(positions.get('page/A')).toBe(590);
  height = 1820;
  act(measure);
  expect(page.scrollTop).toBe(590);
  fireEvent.wheel(page);
  fireEvent.scroll(page, { target: { scrollTop: 315 } });
  act(measure);
  expect(page.scrollTop).toBe(315);
  expect(positions.get('page/A')).toBe(315);
  view.rerender(
    <ReadingBody {...props} paper position="note/A">
      Note
    </ReadingBody>,
  );
  expect(page.scrollTop).toBe(184);
});

it('turns a page only on an intentional horizontal gesture on text', () => {
  const turn = vi.fn();
  render(
    <ReadingBody label="Field notes" positions={new Map()} position="note/1" turn={turn}>
      <p>Text</p>
      <button type="button">Play</button>
      <pre>Code</pre>
    </ReadingBody>,
  );
  const text = screen.getByText('Text');
  const drag = (el: HTMLElement, x: number, y: number) => {
    const opts = { pointerId: 7, isPrimary: true, pointerType: 'touch' };
    fireEvent.pointerDown(el, { ...opts, clientX: 160, clientY: 150 });
    fireEvent.pointerUp(el, { ...opts, clientX: x, clientY: y });
  };
  drag(text, 110, 142);
  drag(text, 92, 14);
  drag(screen.getByText('Code'), 60, 148);
  drag(screen.getByRole('button'), 60, 150);
  expect(turn).not.toHaveBeenCalled();
  drag(text, 60, 144);
  drag(text, 245, 155);
  expect(turn.mock.calls).toEqual([[1], [-1]]);
  const selection = document.getSelection();
  selection?.selectAllChildren(text);
  drag(text, 250, 144);
  selection?.removeAllRanges();
  expect(turn).toHaveBeenCalledTimes(2);
});
