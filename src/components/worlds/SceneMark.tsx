import type { LookId } from '@/scenes/catalog';
import type { CollectionPlace } from '@/lib/worlds';

// A small ink drawing of the object waiting on the other side of a passage.
const marks = {
  valley: (
    <>
      <path d="M6 38q7-3 15 0t16 0 14 0M14 44q4-2 10 0t15 0" />
      <g transform="translate(28 25) rotate(-10)">
        {[0, 72, 144, 216, 288].map((angle) => (
          <path
            key={angle}
            transform={'rotate(' + angle + ')'}
            d="M0-2C-9-9-5-16 0-13 5-16 9-9 0-2Z"
            fill="var(--letter-ground)"
          />
        ))}
        <circle r="2.8" fill="currentColor" />
      </g>
    </>
  ),
  prairie: (
    <>
      <path d="M28 29C8 4 2 8 11 27q2 4 8 3-10 12 0 12 5-1 9-13Zm0 0C44 4 57 6 46 27q-3 5-9 3 9 10 1 12-6 0-10-13ZM27 24q-1-7-5-9m7 10q2-10 6-11M27 25l2 11" />
      <path d="M12 18q10 4 14 10m17-10q-7 3-13 10M18 34l6-3m14 3-6-3" />
    </>
  ),
  coast: (
    <>
      <path d="M6 40q8-3 14 0t14 0 15 0M16 46q7-3 13 0t12 0M15 34l5 4m17 0 5-4H15ZM29 8v26M26 14 15 31h11ZM32 13q9 8 10 18H32Z" />
      <circle cx="15" cy="17" r="4" fill="currentColor" />
    </>
  ),
  alpine: (
    <>
      <path d="M5 29 16 13l6 8m13-2 5-9 12 17M13 32q14-1 15 10Q15 44 13 32Zm30 0Q31 31 28 42q13 2 15-10ZM28 39q-6-10 0-19 7 10 0 19ZM9 45l11-1m16 0 11 1M19 49h18" />
    </>
  ),
  blackhole: (
    <g transform="rotate(-18 28 27)">
      <path d="M16 26a12 12 0 0 1 24 0m-23 4a12 12 0 0 0 22 0M16 24C-34 33 86 33 40 24M12 22a17 17 0 0 1 32-1" />
      <circle cx="45" cy="35" r="1.6" fill="currentColor" />
    </g>
  ),
  comet: (
    <>
      <path d="M13 36 44 9M16 39q13-4 32-24M10 29q7-10 22-17M13 28v16m-8-8h16M36 27v12m-6-6h12" />
      <circle cx="13" cy="36" r="2.3" fill="currentColor" />
    </>
  ),
  saturn: (
    <g transform="rotate(-27 28 27)">
      <path d="M28 27c-4 3-6-1-4-4 7-8 23-2 20 5-4 9-27 14-36 2C3 22 14 12 29 12M28 27c5-4 7 1 3 4-9 7-19 1-18-5 4-11 29-12 35-2 5 8-3 16-16 18" />
      <circle cx="28" cy="27" r="1.8" fill="currentColor" />
    </g>
  ),
} satisfies Record<CollectionPlace, React.ReactNode>;

const scenes: Partial<Record<LookId, React.ReactNode>> = {
  'look-daybreak': (
    <>
      <path d="M4 20Q14 9 28 23Q39 9 52 14Q42 15 34 26L38 28L33 30Q27 35 22 29L17 28L21 26Q13 17 4 20Z" />
      <path d="M8 38Q13 35 21 38T35 38T48 37M18 44Q23 46 28 44T39 44" />
    </>
  ),
  'look-forest': (
    <>
      <path d="M28 46 Q18 38 6 40V18q14-2 22 6 Q37 16 50 18 V40Q35 38 28 46V24 M21 36q-1-11-10-12 0 11 10 12m14-3q2-11 10-10-1 8-10 10m0 0-4 5" />
      <path d="M25 17Q23 7 36 5Q34 15 25 17Z" />
    </>
  ),
  'look-stars': (
    <>
      <path d="M29 6q1 17 16 19-15 1-16 19-1-18-17-19Q28 23 29 6Zm-15 27q0 8 8 9-8 1-8 8-1-7-8-8 7-1 8-9Z" />
      <circle cx="43" cy="11" r="2.3" />
      <circle cx="11" cy="14" r="1.1" />
      <circle cx="47" cy="41" r="1.1" />
    </>
  ),
  'look-sea-rail': (
    <>
      <path d="M14 36V16q0-8 14-8t14 8v20q0 4-4 4H18q-4 0-4-4ZM14 16h28M14 28h28M28 17v10M20 40l-9 9m25-9 9 9M16 45h24M24 12h8" />
      <circle cx="20" cy="34" r="1.7" />
      <circle cx="36" cy="34" r="1.7" />
    </>
  ),
  'look-night-drift': (
    <>
      <path d="M7 25q6-17 19-7 10 8 16 3l4-4q-1-6-9-5 4 5 9 5 1-7 6-9-6 19-17 24-17 8-28-7ZM9 26q6 3 12 2 1 10 10 9l-5-7M9 44q6-3 12 0t12 0 12 0" />
      <circle cx="15" cy="23" r="1" fill="currentColor" />
    </>
  ),
  'look-crosswind': (
    <>
      <path d="M11 8h37l-4 39H7ZM27 8l-8 39M10 24l14-4M23 33l23-5M27 40l6-5 3 2 6-4M12 37l7-7" />
      <circle cx="36" cy="19" r="5" />
    </>
  ),
  'look-ink-flight': (
    <>
      <circle cx="36" cy="12" r="5" />
      <path d="M5 29q16 7 45-2l-8 10H12ZM17 31v-6q1-8 7-8h7q5 0 6 9v4M23 18q6 3 5 13M8 41l9-15M16 44h22M31 48h12" />
    </>
  ),
  'look-side-b': (
    <>
      <circle cx="28" cy="28" r="20" />
      <circle cx="28" cy="28" r="7" />
      <path d="M12 28a16 16 0 0 1 16-16m16 16a16 16 0 0 1-16 16m-12-16a12 12 0 0 1 12-12m12 12a12 12 0 0 1-12 12" />
      <circle cx="28" cy="28" r="1.1" fill="currentColor" />
    </>
  ),
};

export function SceneMark({ place, look }: { place: CollectionPlace; look?: LookId }) {
  return (
    <svg
      viewBox="0 0 56 56"
      className="scene-mark"
      data-mark={look ?? place}
      width="54"
      height="54"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {(look && scenes[look]) ?? marks[place]}
    </svg>
  );
}
