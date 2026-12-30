import { useState } from 'react';
import { number } from './reportMetrics';
import './ReportNumber.css';

// Only the glyphs that actually changed move. The unformatted number is
// available to assistive technology even if the visual label is abbreviated.
export function ReportNumber({ value, display = number(value) }: { value: number; display?: string }) {
  const [frame, setFrame] = useState({ current: display, value, from: '', increasing: true });
  if (frame.current !== display) {
    setFrame({ current: display, from: frame.current, value, increasing: value > frame.value });
  }
  return (
    <span className="report-number" data-down={!frame.increasing || undefined}>
      <span className="sr-only">{number(value)}</span>
      {Array.from(display).map((glyph, i) => {
        const place = display.length - i;
        const old = frame.from.at(-place);
        const rolling = old && old !== glyph && /\d/.test(glyph) && /\d/.test(old);
        return (
          <span aria-hidden key={place} className="report-slot">
            <span key={glyph} data-before={rolling ? old : undefined}>
              {glyph}
            </span>
          </span>
        );
      })}
    </span>
  );
}
