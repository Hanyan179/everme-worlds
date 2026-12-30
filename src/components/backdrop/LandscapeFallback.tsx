import { useId } from 'react';
import type { LandscapePlace } from '@/lib/worlds';

// Low-detail horizons for first paint and devices without WebGL. Each occupies the same frame as its 3D terrain.
const horizons = {
  prairie: {
    sky: '#446c8c', horizon: '#c0d2ce', far: '#66847b', near: '#697b4e', foot: '#304d39',
    ridge: 'M0 344 Q130 283 249 322 T462 287 Q555 249 620 296 T799 280 Q901 213 1009 280 T1200 270',
    foreground: 'M0 399 C156 362 245 331 394 355 S633 415 793 355 S1002 303 1200 353',
  },
  valley: {
    sky: '#547f95', horizon: '#b8ccc0', far: '#587a75', near: '#385e51', foot: '#203e38',
    ridge: 'M0 191 L112 231 187 214 276 287 353 260 478 339 590 313 675 362 816 274 906 301 1072 203 1200 172',
    foreground: 'M0 230 Q166 271 326 374 T614 448 Q725 464 852 357 T1200 234',
  },
  alpine: {
    sky: '#465c79', horizon: '#c3d3df', far: '#8999ae', near: '#6b7f94', foot: '#30495f',
    ridge: 'M0 316 L114 275 190 297 312 229 424 290 588 164 684 239 781 207 913 285 1050 223 1200 295',
    foreground: 'M0 404 L170 315 259 331 391 249 436 294 481 278 620 383 773 282 837 306 998 190 1092 261 1200 240',
  },
  coast: {
    sky: '#557e9c', horizon: '#c3d8db', far: '#738f98', near: '#628f9c', foot: '#244c66',
    ridge: 'M0 365 Q92 353 148 319 T310 345 Q348 367 397 367 L716 368 Q781 348 838 353 T936 347 Q1052 298 1117 327 T1200 323',
    foreground: 'M0 369 Q305 366 560 370 T1200 370',
  },
} satisfies Record<LandscapePlace, Record<'sky' | 'horizon' | 'far' | 'near' | 'foot' | 'ridge' | 'foreground', string>>;

const grass = Array.from({ length: 300 }, (_, i) => {
  const x = (i * 433) % 1200, y = 411 + ((i * 89) % 248);
  const height = Math.round(4 + (y - 411) * .055 + 3 * Math.sin(i));
  return `M${x} ${y}q3 -${height} 10 -${height + 2}q-5 5 -7 ${height + 2}z`;
}).join('');

export function LandscapeFallback({ place }: { place: LandscapePlace }) {
  const id = useId(), h = horizons[place];
  return (
    <svg className="landscape-fallback" viewBox="0 0 1200 650" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id + 'sky'} x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor={h.sky} /><stop offset="58%" stopColor={h.horizon} /><stop offset="1" stopColor={h.far} />
        </linearGradient>
        <linearGradient id={id + 'ground'} x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor={h.near} /><stop offset="1" stopColor={h.foot} />
        </linearGradient>
      </defs>
      <path d="M0 0h1200v650H0z" fill={`url(#${id}sky)`} />
      <path d={h.ridge + ' V650 H0Z'} fill={h.far} />
      <path d={h.foreground + ' V650 H0Z'} fill={`url(#${id}ground)`} />
      {place === 'prairie' && <path d={grass} fill="#a9b479" opacity=".6" />}
      {place === 'alpine' && <path d="M326 284l65-35 45 45-34-16-11 9-9-13z M925 241l73-51 66 54-59-26-18 13-13-9z" fill="#d6e1e4" />}
      {place === 'valley' && <path d="M632 453q75 21-18 48t56 60q76 29-11 89h-117q123-55 72-75-116-49-27-76t45-46z" fill="#88afa5" opacity=".8" />}
      {place === 'coast' && <path d="M92 427q122-4 221 0m72-15q100-3 184 0m66 62q94-4 188 0m-670 97q95-4 158-1m429-54q186-3 294 2" fill="none" stroke="#bacfd0" strokeOpacity=".55" strokeWidth="2" />}
    </svg>
  );
}
