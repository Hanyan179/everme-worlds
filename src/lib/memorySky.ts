import { readingGroups } from '@/scenes/reading';

/** Relative to the last camera pose. Leave the lower half of a phone clear for the dedication. */
type Point = readonly [number, number];
export type SkyFrame = 'wide' | 'square' | 'handset' | 'short';
export interface SkyMark {
  index: number;
  x: number;
  y: number;
}
export interface SkyBridge {
  marks: readonly SkyMark[];
  total: number;
  hot: number;
  move?: (index: number, x: number, y: number) => void;
}

const tracks: Record<SkyFrame, readonly (readonly Point[])[]> = {
  wide: [
    [[0.697, 0.378]],
    [
      [0.586, 0.446],
      [0.788, 0.314],
    ],
    [
      [0.56, 0.446],
      [0.704, 0.293],
      [0.851, 0.369],
    ],
    [
      [0.55, 0.453],
      [0.671, 0.33],
      [0.799, 0.418],
      [0.88, 0.246],
    ],
    [
      [0.545, 0.397],
      [0.626, 0.249],
      [0.717, 0.348],
      [0.793, 0.51],
      [0.89, 0.373],
    ],
    [
      [0.539, 0.423],
      [0.608, 0.267],
      [0.693, 0.352],
      [0.751, 0.512],
      [0.846, 0.392],
      [0.899, 0.234],
    ],
  ],
  square: [
    [[0.696, 0.384]],
    [
      [0.588, 0.436],
      [0.799, 0.303],
    ],
    [
      [0.554, 0.437],
      [0.694, 0.272],
      [0.85, 0.357],
    ],
    [
      [0.55, 0.38],
      [0.655, 0.232],
      [0.747, 0.446],
      [0.87, 0.315],
    ],
  ],
  handset: [
    [[0.5, 0.271]],
    [
      [0.298, 0.347],
      [0.703, 0.215],
    ],
    [
      [0.19, 0.333],
      [0.511, 0.185],
      [0.805, 0.304],
    ],
    [
      [0.18, 0.321],
      [0.396, 0.176],
      [0.59, 0.325],
      [0.805, 0.236],
    ],
  ],
  short: [
    [[0.713, 0.4]],
    [
      [0.557, 0.472],
      [0.843, 0.311],
    ],
    [
      [0.545, 0.409],
      [0.716, 0.274],
      [0.874, 0.501],
    ],
  ],
};

export function skyFrame(width: number, height: number): SkyFrame {
  if (height <= 510 && width >= 510) return 'short';
  if (width < 768) return 'handset';
  return width >= 1100 && height >= 650 ? 'wide' : 'square';
}

export function skyLayout(total: number, cursor: number, frame: SkyFrame) {
  const shapes = tracks[frame];
  const groups = readingGroups(total, shapes.length);
  const selected = Math.max(0, Math.min(total - 1, cursor));
  const page = Math.max(
    0,
    groups.findIndex(({ start, end }) => selected >= start && selected < end),
  );
  const { start, end } = groups[page] ?? { start: 0, end: 0 };
  const marks: SkyMark[] = (shapes[end - start - 1] ?? []).map(([x, y], slot) => ({ index: slot + start, x, y }));
  return { groups, page, marks, start, end };
}
