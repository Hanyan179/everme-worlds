// SPDX-License-Identifier: AGPL-3.0-only
import type { Ref } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import './FlightControl.css';

// The landscape itself leaves the tab order during a crossing. Keep
// pause on the same side and in reach while the camera changes hands.
export function VoyagePause({
  paused,
  gauge,
  toggle,
  landmark,
  wings = false,
  seasons = false,
}: {
  paused: boolean;
  gauge: Ref<SVGCircleElement>;
  toggle: () => void;
  landmark?: string;
  wings?: boolean;
  seasons?: boolean;
}) {
  const { t } = useTranslation();
  const action = paused
    ? t(wings ? 'worlds.voyage.followWing' : 'worlds.voyage.resumeSea')
    : t(wings ? 'worlds.voyage.pauseWing' : 'worlds.voyage.pauseSea');
  return createPortal(
    <button
      type="button"
      className="migration-pause"
      data-season={seasons || undefined}
      data-ocean={!!landmark || undefined}
      data-stopped={paused || undefined}
      onClick={toggle}
      aria-label={action}
      title={action}
    >
      <span>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle r="17" cx="20" cy="20" pathLength="1" ref={gauge} />
        </svg>
        {paused ? <Play size={13} aria-hidden /> : <Pause size={13} aria-hidden />}
      </span>
      {paused ? action : landmark && <small key={landmark}>{landmark}</small>}
    </button>,
    document.body,
  );
}
