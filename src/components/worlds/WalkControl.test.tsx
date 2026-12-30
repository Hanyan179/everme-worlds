// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { connections, outdoors } from '@/lib/voyage';
import { createRef } from 'react';
import { upcoming, arrived, bindCollection, updateCollection } from '@/store/landscapeCollection';
import { diveFromRay, readCrossing, reportDepth, watchCrossing, land, walkAt, walkTo } from '@/store/landscapeWalk';
import { WalkControl } from './WalkControl';
import { bindSceneDrag } from '@/scenes/gesture';

const navigate = vi.hoisted(() => vi.fn((_target: { href: string }) => Promise.resolve()));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useRouterState: () => '',
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/useLocale', () => ({
  localizedPath: (s: string) => s,
  useLocale: () => 'zh-CN',
}));
function motion(reduce = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: reduce, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}
let release: () => void;
beforeEach(() => {
  motion();
  release = watchCrossing(vi.fn());
});
afterEach(() => {
  cleanup();
  arrived('look-night-driftpublic');
  release();
  document.documentElement.classList.remove('no-gpu');
  for (const { id } of outdoors) walkTo(id, 0);
  walkTo('look-night-drift', 0);
  walkTo('tidal-inlet', 0);
  navigate.mockClear();
  vi.unstubAllGlobals();
});

function controls() {
  return (index: number, edition: 'public' | 'private' = 'public') => {
    const { id, place } = outdoors[index];
    return (
      <div className="earth-landscape">
        <WalkControl
          key={id}
          scene={id}
          place={place}
          journey={{ home: true, edition, line: connections(id, '', true) }}
        />
      </div>
    );
  };
}
const play = () => screen.getByRole('button', { name: 'worlds.voyage.playSeasons' });
async function finish() {
  const travel = readCrossing();
  if (!travel) throw Error('No live camera crossing');
  act(() => land(travel));
  await waitFor(() => expect(readCrossing()).toBeUndefined());
}
it('plays only on request, pauses at the actual crossing, resumes and stops at the lighthouse', async () => {
  const scene = controls();
  let view = render(scene(0));
  expect(readCrossing()).toBeUndefined();
  fireEvent.click(play());
  expect(readCrossing()).toMatchObject({ from: 'alpine-peaks', to: 'cascade-falls', phase: 1 });
  act(() => reportDepth('alpine-peaks', 1, 0.464));
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.pauseSea' }));
  expect(readCrossing()?.phase).toBeCloseTo(0.464);
  expect(readCrossing()?.settle).toBeUndefined();
  fireEvent.keyDown(window, { key: ' ' });
  for (let i = 1; i < outdoors.length; i++) {
    expect(readCrossing()).toMatchObject({ from: outdoors[i - 1].id, to: outdoors[i].id, phase: 1 });
    await finish();
    view.unmount();
    view = render(scene(i));
    await waitFor(() => expect(walkAt(outdoors[i].id)).toBe(1));
  }
  expect(navigate).toHaveBeenCalledTimes(4);
  expect(readCrossing()).toBeUndefined();
  expect(walkAt('mirror-bay')).toBe(1);
  act(() => reportDepth('mirror-bay', 0.48));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(walkAt('mirror-bay')).toBeCloseTo(0.48);
  fireEvent.keyDown(window, { key: ' ' });
  act(() => reportDepth('mirror-bay', 1));
  expect(document.querySelector('.migration-pause')).toBeNull();
  expect(readCrossing()).toBeUndefined();
});
it('releases a long camera move as soon as the reader scrolls back or changes edition', async () => {
  const scene = controls();
  const view = render(scene(1));
  fireEvent.click(play());
  act(() => reportDepth('cascade-falls', 0.531));
  const host = view.container.firstElementChild;
  if (!host) throw Error('Missing landscape');
  fireEvent.wheel(host, { deltaY: -110 });
  expect(readCrossing()).toBeUndefined();
  expect(walkAt('cascade-falls')).toBeLessThan(0.531);
  expect(walkAt('cascade-falls')).toBeGreaterThan(0.4);
  fireEvent.click(play());
  await finish();
  view.rerender(scene(2, 'private'));
  expect(readCrossing()).toBeUndefined();
  expect(walkAt('prairie-aurora')).toBe(0);
});
it('keeps a manual route without playback on a still screen', () => {
  motion(true);
  const scene = controls();
  const view = render(scene(0));
  expect(screen.queryByRole('button', { name: 'worlds.voyage.playSeasons' })).toBeNull();
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(readCrossing()).toBeUndefined();
  motion();
  document.documentElement.classList.add('no-gpu');
  view.rerender(scene(1));
  expect(screen.queryByRole('button', { name: 'worlds.voyage.playSeasons' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'worlds.next' }));
  expect(view.container.querySelector('picture img')?.getAttribute('src')).toBe('/worlds/low-power/water-lily.webp');
  expect(readCrossing()).toBeUndefined();
  fireEvent.click(screen.getByRole('button', { name: 'worlds.previous' }));
  expect(view.container.querySelector('picture img')).toBeNull();
});

it('finishes only the chosen crossing when the reader leaves a tour to stay on the grass', async () => {
  const scene = controls();
  const view = render(scene(1));
  fireEvent.click(play());
  act(() => reportDepth('cascade-falls', 1, 0.81));
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.pauseSea' }));
  expect(readCrossing()?.phase).toBeCloseTo(0.81);
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.stopAt' }));
  expect(readCrossing()).toMatchObject({ from: 'cascade-falls', to: 'prairie-aurora', phase: 1 });
  await finish();
  view.unmount();
  render(scene(2));
  await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  expect(readCrossing()).toBeUndefined();
  expect(walkAt('prairie-aurora')).toBe(0);
  expect(navigate).toHaveBeenCalledTimes(1);
});

it('stops at the displayed position when opening a record midway through a flick', () => {
  const scene = controls();
  const view = render(scene(2));
  const root = view.container.firstElementChild;
  if (!root) throw Error('Missing landscape');
  fireEvent.wheel(root, { deltaY: 1024 });
  expect(walkAt('prairie-aurora')).toBeGreaterThan(0.15);
  act(() => reportDepth('prairie-aurora', 0.084));
  const button = document.createElement('button');
  button.className = 'scene-reading';
  root.append(button);
  fireEvent.focusIn(button);
  expect(walkAt('prairie-aurora')).toBeCloseTo(0.084);
  fireEvent.keyDown(button, { key: 'ArrowRight' });
  expect(readCrossing()).toBeUndefined();
});

function seaLeg(id: 'tidal-inlet' | 'look-night-drift', home = true) {
  return (
    <div className="earth-landscape">
      <div className="landscape-controls">
        <WalkControl
          key={id}
          scene={id}
          place="coast"
          journey={{ home, edition: 'public', line: connections(id, '?via=boat', home) }}
        />
      </div>
    </div>
  );
}
it('keeps keyboard focus on the depth slider when the pod moves past', () => {
  const id = 'look-night-drift';
  walkTo(id, 0.59);
  render(seaLeg(id));
  const depth = screen.getByRole('slider');
  depth.focus();
  const whale = { subject: 'whale' as const, active: false, toggle: vi.fn() };
  act(() => reportDepth(id, 0.59, 0, whale));
  expect(screen.getByRole('button', { name: 'worlds.voyage.besideWhale' })).toBeTruthy();
  expect(document.activeElement).toBe(depth);
  fireEvent.change(depth, { target: { value: '48' } });
  act(() => reportDepth(id, 0.48));
  expect(document.activeElement).toBe(depth);
  fireEvent.change(depth, { target: { value: '59' } });
  act(() => reportDepth(id, 0.59, 0, whale));
  expect(document.activeElement).toBe(depth);
  expect(walkAt(id)).toBeCloseTo(0.59);
  expect(readCrossing()).toBeUndefined();
});

it('shows one distinct view at each stop without graphics acceleration', () => {
  document.documentElement.classList.add('no-gpu');
  const view = render(seaLeg('look-night-drift'));
  const depth = screen.getByRole('slider');
  for (const [value, name] of [
    [14, ''],
    [31, 'reef-light'],
    [59, 'star-whale'],
    [89, 'sea-depth'],
    [52, 'star-whale'],
    [0, ''],
  ] as const) {
    fireEvent.change(depth, { target: { value: String(value) } });
    const images = view.container.querySelectorAll('picture img');
    expect(images).toHaveLength(name ? 1 : 0);
    if (name) expect(images[0]?.getAttribute('src')).toBe('/worlds/low-power/' + name + '.webp');
  }
});

it('follows the ray, lets the viewer stop among the bells, and still docks after pausing the ascent', async () => {
  const view = render(seaLeg('tidal-inlet'));
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.seaAdventure' }));
  expect(readCrossing()).toBeUndefined();
  act(() => reportDepth('tidal-inlet', 0.99));
  await waitFor(() => expect(readCrossing()?.to).toBe('look-night-drift'));
  await finish();
  view.rerender(seaLeg('look-night-drift'));
  await waitFor(() => expect(walkAt('look-night-drift')).toBe(1));
  act(() => reportDepth('look-night-drift', 0.873));
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.pauseSea' }));
  expect(walkAt('look-night-drift')).toBeCloseTo(0.873);
  expect(readCrossing()).toBeUndefined();
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.resumeSea' }));
  act(() => reportDepth('look-night-drift', 0.99));
  await waitFor(() => expect(readCrossing()?.to).toBe('hearth-ridge'));
  act(() => reportDepth('look-night-drift', 1, 0.348));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(readCrossing()?.phase).toBeCloseTo(0.348);
  expect(readCrossing()?.settle).toBeUndefined();
  fireEvent.keyDown(window, { key: ' ' });
  expect(readCrossing()?.phase).toBe(1);
  await finish();
  expect(navigate).toHaveBeenLastCalledWith({ href: '/?view=harbor' });
  expect(navigate).toHaveBeenCalledTimes(2);
});
it('keeps a manual undersea visit still and cancels navigation on reversing before the boat', async () => {
  render(seaLeg('look-night-drift'));
  await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  expect(walkAt('look-night-drift')).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.continueSea' }));
  act(() => reportDepth('look-night-drift', 0.988));
  fireEvent.keyDown(window, { key: 'ArrowUp' });
  await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  expect(readCrossing()).toBeUndefined();
  expect(walkAt('look-night-drift')).toBeLessThan(0.988);
  expect(navigate).not.toHaveBeenCalled();
});

it('retraces an interrupted ascent to the bells before requesting the inlet', () => {
  const sea = 'look-night-drift';
  walkTo(sea, 1);
  render(seaLeg(sea));
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  act(() => reportDepth(sea, 1, 0.31));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(readCrossing()?.phase).toBeCloseTo(0.31);
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(readCrossing()).toBeUndefined();
  expect(walkAt(sea)).toBeCloseTo(0.89);
  expect(navigate).not.toHaveBeenCalled();
  act(() => reportDepth(sea, 0.89));
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(readCrossing()).toMatchObject({ from: sea, to: 'tidal-inlet', reverse: true });
});

it('transfers only the selected reference at the waterline, including a pause and resume', async () => {
  const dive = createRef<(forward: boolean, reading?: string) => boolean>();
  render(
    <WalkControl
      scene="tidal-inlet"
      place="coast"
      flightRef={dive}
      journey={{ home: true, edition: 'public', line: connections('tidal-inlet', '?via=boat', true) }}
    />,
  );
  act(() => {
    dive.current?.(true, 'thought:33');
  });
  expect(readCrossing()?.to).toBe('look-night-drift');
  act(() => reportDepth('tidal-inlet', 1, 0.31));
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.pauseSea' }));
  expect(upcoming('look-night-driftpublic')).toBeUndefined();
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.resumeSea' }));
  await finish();
  expect(upcoming('look-night-driftpublic')).toBe('thought:33');
  expect(upcoming('look-night-driftprivate')).toBeUndefined();
  expect(navigate).toHaveBeenCalledWith({ href: '/worlds/earth?place=coast&look=look-night-drift&via=boat' });
});

it('does not reopen an abandoned choice when the visitor dives with the animal instead', async () => {
  const dive = createRef<(forward: boolean, reading?: string) => boolean>();
  render(
    <div className="earth-landscape">
      <WalkControl
        scene="tidal-inlet"
        place="coast"
        flightRef={dive}
        journey={{ home: true, edition: 'public', line: connections('tidal-inlet', '?via=boat', true) }}
      />
    </div>,
  );
  act(() => {
    dive.current?.(true, 'thought:33');
    reportDepth('tidal-inlet', 0.81);
  });
  fireEvent.keyDown(window, { key: 'ArrowUp' });
  expect(readCrossing()).toBeUndefined();
  act(() => diveFromRay());
  await finish();
  expect(upcoming('look-night-driftpublic')).toBeUndefined();
  expect(navigate).toHaveBeenCalledTimes(1);
});

it('holds at the first group carrying real records only once before sailing home', async () => {
  const unbind = bindCollection('look-night-drift', vi.fn());
  try {
    updateCollection('look-night-drift', {
      start: 0,
      count: 2,
      total: 2,
      focus: -1,
      hover: -1,
      chapter: 0,
      chapters: 1,
    });
    render(seaLeg('look-night-drift'));
    fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.continueSea' }));
    act(() => reportDepth('look-night-drift', 0.824));
    await waitFor(() => expect(walkAt('look-night-drift')).toBe(0.824));
    fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.resumeSea' }));
    act(() => reportDepth('look-night-drift', 0.843));
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    expect(walkAt('look-night-drift')).toBe(1);
    act(() => reportDepth('look-night-drift', 0.99));
    await waitFor(() => expect(readCrossing()?.to).toBe('hearth-ridge'));
  } finally {
    unbind();
  }
});

it('holds a seasonal reading at the rendered pose and resumes the same crossing', async () => {
  const offer = vi.fn<(value?: { pause: () => boolean }) => void>();
  render(
    <div className="earth-landscape">
      <WalkControl
        scene="prairie-aurora"
        place="prairie"
        onReadAlong={offer}
        journey={{ home: true, edition: 'public', line: connections('prairie-aurora', '', true) }}
      />
    </div>,
  );
  fireEvent.click(play());
  expect(offer).not.toHaveBeenCalled();
  act(() => reportDepth('prairie-aurora', 0.326));
  const invitation = offer.mock.calls.at(-1)?.[0];
  expect(invitation).toBeDefined();
  act(() => {
    expect(invitation?.pause()).toBe(true);
  });
  expect(walkAt('prairie-aurora')).toBeCloseTo(0.326);
  expect(readCrossing()).toBeUndefined();
  expect(offer.mock.calls.at(-1)).toEqual([]);
  const page = document.createElement('article');
  page.className = 'scene-reading';
  document.querySelector('.earth-landscape')?.append(page);
  fireEvent.focusIn(page);
  page.remove();
  fireEvent.click(screen.getByRole('button', { name: 'worlds.voyage.followWing' }));
  expect(readCrossing()).toMatchObject({ from: 'prairie-aurora', to: 'look-daybreak', phase: 1 });
  act(() => reportDepth('prairie-aurora', 1, 0.17));
  expect(offer.mock.calls.at(-1)).toEqual([]);
  await finish();
  expect(navigate).toHaveBeenCalledTimes(1);
});

it('does not turn a touch on a moving animal into a second tap on a newly revealed entry', () => {
  const host = document.createElement('section');
  const row = document.createElement('button');
  const read = vi.fn();
  row.addEventListener('click', read);
  host.setPointerCapture = vi.fn();
  row.setPointerCapture = vi.fn();
  const release = bindSceneDrag(
    host,
    (target) => (target === row ? row : host),
    vi.fn(),
    () => host.append(row),
  );
  const touch = { pointerId: 4, pointerType: 'touch', isPrimary: true, button: 0 };
  try {
    fireEvent.pointerDown(host, touch);
    fireEvent.pointerUp(host, touch);
    expect(host.contains(row)).toBe(true);
    fireEvent.click(row, { detail: 1 });
    expect(read).not.toHaveBeenCalled();
    fireEvent.pointerDown(row, touch);
    fireEvent.pointerUp(row, touch);
    fireEvent.click(row, { detail: 1 });
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    release();
  }
});
