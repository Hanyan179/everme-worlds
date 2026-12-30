// @vitest-environment jsdom
import { useEffect } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { Tab, Tabs } from './mdx-blocks';
import InteractiveBlock from './InteractiveView';
import { YouTube } from './MediaEmbed';

afterEach(cleanup);
const choose = (name: string) =>
  fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0, ctrlKey: false });
const calculator = (label: string) => ({
  kind: 'calculator',
  title: label,
  inputs: [{ id: 'count', label, min: 0, max: 8, step: 1, initial: 3 }],
  outputs: [{ label: 'Minutes', base: 40, terms: [{ input: 'count', factor: 50 }] }],
});

it('preserves nested selection and calculator input across inner and outer tabs without sharing plan state', async () => {
  render(
    <Tabs>
      <Tab title="Plan A">
        <Tabs>
          <Tab title="Calculate">
            <InteractiveBlock view={calculator('Plan A count')} />
          </Tab>
          <Tab title="Evidence">
            <p>Plan A evidence</p>
          </Tab>
        </Tabs>
      </Tab>
      <Tab title="Plan B">
        <InteractiveBlock view={calculator('Plan B count')} />
      </Tab>
    </Tabs>,
  );
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Plan A count' }), { target: { value: '2' } });
  fireEvent.blur(screen.getByRole('spinbutton', { name: 'Plan A count' }));
  expect(screen.getByRole('status').textContent).toBe('140');
  choose('Evidence');
  expect(screen.queryByRole('spinbutton')).toBeNull();
  choose('Plan B');
  expect(screen.getByRole('spinbutton', { name: 'Plan B count' })).toHaveProperty('value', '3');
  choose('Plan A');
  expect(screen.getByRole('tab', { name: 'Evidence' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.queryByRole('spinbutton')).toBeNull();
  choose('Calculate');
  expect(await screen.findByRole('spinbutton', { name: 'Plan A count' })).toHaveProperty('value', '2');
  expect(screen.getByRole('status').textContent).toBe('140');
});

it('mounts an unvisited panel lazily and cleans up effects while a visited panel is hidden', () => {
  const startA = vi.fn(),
    stopA = vi.fn(),
    startB = vi.fn();
  function Probe({ name }: { name: 'A' | 'B' }) {
    useEffect(() => {
      if (name === 'A') {
        startA();
        return stopA;
      }
      startB();
    }, [name]);
    return <span>Panel {name}</span>;
  }
  render(
    <Tabs>
      <Tab title="A">
        <Probe name="A" />
      </Tab>
      <Tab title="B">
        <Probe name="B" />
      </Tab>
    </Tabs>,
  );
  expect(startA).toHaveBeenCalledTimes(1);
  expect(startB).not.toHaveBeenCalled();
  choose('B');
  expect(stopA).toHaveBeenCalledTimes(1);
  expect(startB).toHaveBeenCalledTimes(1);
  choose('A');
  expect(startA).toHaveBeenCalledTimes(2);
});

it('unloads an embedded player when its panel is hidden and returns to the play facade', async () => {
  render(
    <Tabs>
      <Tab title="Video">
        <YouTube id="dQw4w9WgXcQ" title="Example" />
      </Tab>
      <Tab title="Notes">Notes</Tab>
    </Tabs>,
  );
  fireEvent.click(screen.getByRole('button', { name: '播放：Example' }));
  const frame = screen.getByTitle('Example');
  expect(frame.getAttribute('src')).toContain('youtube-nocookie.com');
  choose('Notes');
  expect(frame.getAttribute('src')).toBe('about:blank');
  choose('Video');
  expect(await screen.findByRole('button', { name: '播放：Example' })).toBeTruthy();
  expect(screen.queryByTitle('Example')).toBeNull();
});
