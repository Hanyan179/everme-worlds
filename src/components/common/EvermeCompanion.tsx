import { useId, type CSSProperties } from 'react';

export type CompanionState = 'idle' | 'attentive' | 'welcome' | 'loading' | 'thinking' | 'success' | 'empty' | 'error';
export type CompanionMaterial = 'silver' | 'mist' | 'white';
export type CompanionPose = 'embrace' | 'curious' | 'hello' | 'gather' | 'leap' | 'sleep' | 'orbit';
export interface EvermeCompanionProps {
  state?: CompanionState;
  pose?: CompanionPose;
  material?: CompanionMaterial;
  size?: number;
  animated?: boolean;
  decorative?: boolean;
  label?: string;
  className?: string;
  style?: CSSProperties;
}

/** A small orbital dial. The loading state uses the same two paths as the header. */
export default function EvermeCompanion({
  state = 'idle',
  pose,
  material = 'mist',
  size = 72,
  animated = true,
  decorative = true,
  label,
  className,
  style,
}: EvermeCompanionProps) {
  const id = useId().replaceAll(':', '');
  const busy = state === 'loading' || state === 'thinking';
  const spin = animated && pose !== 'sleep';
  const surface = material === 'silver' ? '#7a8faa' : material === 'white' ? '#c9d2dc' : '#95bbcc';
  return (
    <span
      className={className}
      style={{ display: 'inline-block', width: size, height: size, flexShrink: 0, verticalAlign: 'middle', ...style }}
      aria-hidden={decorative || undefined}
      role={decorative ? undefined : busy ? 'status' : 'img'}
      aria-label={decorative ? undefined : (label ?? pose ?? state)}
    >
      <svg viewBox="0 0 96 96" width={size} height={size} fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={id} cx=".23" cy=".26" r=".82">
            <stop stopColor="#fff" />
            <stop offset=".58" stopColor={surface} />
            <stop offset="1" stopColor="#394e70" />
          </radialGradient>
        </defs>
        <g transform={pose === 'hello' ? 'rotate(-16 48 48)' : 'rotate(-26 48 48)'}>
          <ellipse cx="48" cy="48" rx="42" ry="15" stroke="currentColor" strokeOpacity=".68" strokeWidth="1.5" />
          <circle cx="48" cy="48" r="25" fill={'url(#' + id + ')'} />
          <path d="M6 48C6 67 90 67 90 48" stroke="#e3f7ff" strokeWidth="2" />
          <circle r="4.5" fill={state === 'error' ? '#ff9d75' : '#ffe3a5'} cx="88" cy="42" />
          {spin && (
            <circle
              className="ev-orbit-visitor"
              r="3.5"
              cx="46"
              cy="64"
              fill="#effbff"
              style={{ transformOrigin: '48px 48px' }}
            />
          )}
        </g>
      </svg>
    </span>
  );
}
