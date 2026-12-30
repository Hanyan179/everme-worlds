// @vitest-environment jsdom
import { afterEach, expect, it } from 'vite-plus/test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import InteractiveBlock from './InteractiveView';
afterEach(cleanup);
const items = [
  { label: '起草', title: '写成初稿', body: '保留明确的来源。' },
  { label: '核验', title: '检查依据', body: '点击后显示这段核对说明。' },
];
it('switches the visible explanation using the OpenAI segmented control', () => {
  render(<InteractiveBlock view={{ kind: 'explore', title: '选择场景', items }} />);
  expect(screen.getByRole('heading', { name: '写成初稿' })).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: '核验' }));
  expect(screen.getByRole('heading', { name: '检查依据' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: '写成初稿' })).toBeNull();
});
it('updates checklist progress when a reader checks an item', () => {
  render(<InteractiveBlock view={{ kind: 'checklist', title: '完成检查', items }} />);
  fireEvent.click(screen.getAllByRole('checkbox')[0]);
  expect(screen.getByRole('progressbar')).toHaveProperty('value', 1);
  expect(screen.getByRole('status').textContent).toBe('1 / 2');
});
it('recomputes the result when a reader adjusts the numeric range', () => {
  render(
    <InteractiveBlock
      view={{
        kind: 'calculator',
        title: '试算',
        inputs: [{ id: 'hours', label: '工作时间', min: 0, max: 10, step: 1, initial: 2, unit: '小时' }],
        outputs: [{ label: '成本', base: 0, terms: [{ input: 'hours', factor: 3 }], unit: '元' }],
      }}
    />,
  );
  const slider = screen.getByRole('slider');
  fireEvent.change(slider, { target: { value: '3' } });
  expect(screen.getByRole('status').textContent).toBe('9元');
});

it('preserves negative input and clamps an out-of-range number without changing its sign', () => {
  render(
    <InteractiveBlock
      view={{
        kind: 'calculator',
        title: 'Signed values',
        inputs: [{ id: 'delta', label: 'Change', min: -5, max: 5, step: 0.5, initial: 2 }],
        outputs: [{ label: 'Result', base: 0, terms: [{ input: 'delta', factor: 2 }] }],
      }}
    />,
  );
  const input = screen.getByRole('spinbutton', { name: 'Change' });
  fireEvent.change(input, { target: { value: '-1' } });
  fireEvent.blur(input);
  expect(screen.getByRole('status').textContent).toBe('-2');
  fireEvent.change(input, { target: { value: '-99' } });
  fireEvent.blur(input);
  expect(screen.getByRole('status').textContent).toBe('-10');
  fireEvent.change(input, { target: { value: '' } });
  fireEvent.blur(input);
  expect(screen.getByRole('status').textContent).toBe('-10');
});

it('resets just the selected activity and keeps the other reader choices', () => {
  const view = { kind: 'checklist', title: '完成检查', items };
  render(
    <>
      <InteractiveBlock view={view} />
      <InteractiveBlock view={{ ...view, title: '再次核对' }} />
    </>,
  );
  fireEvent.click(screen.getAllByRole('checkbox')[0]);
  fireEvent.click(screen.getAllByRole('checkbox')[2]);
  fireEvent.click(screen.getByRole('button', { name: /完成检查/ }));
  expect(screen.getAllByRole('progressbar').map((item) => item.getAttribute('value'))).toEqual(['0', '1']);
});
