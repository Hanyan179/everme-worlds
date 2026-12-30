// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';
import { BookOpen, ChevronRight } from 'lucide-react';
import { LocaleLink } from '@/i18n/locale-link';
import { useTranslation } from 'react-i18next';
import type { ReadingRoom } from '@/lib/scenicReading';
import { useScenePreview } from './useScenePreview';

// The station name remains an ordinary link. Only the title chooses a
// reading. Leave the link usable while loading and on failure.
export function RoutePreview({
  room,
  fallback,
  current,
  close,
  read,
  to,
  children,
}: {
  room: ReadingRoom;
  fallback: string;
  current: boolean;
  close: () => void;
  read: (room: ReadingRoom, key: string) => void;
  to: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const entries = useScenePreview(room, 'public', true);
  const lead = entries?.[0];
  const link = (
    <LocaleLink
      className="route-stop"
      to={to}
      data-for={room.place}
      onClick={close}
      aria-current={current ? 'page' : undefined}
    >
      {children}
      {!lead && <small>{entries ? t('worlds.voyage.sceneryOnly') : fallback}</small>}
    </LocaleLink>
  );
  if (!lead) return link;
  const label = lead.title || fallback;
  return (
    <div className="route-with-reading">
      {link}
      <button
        className="route-preview"
        type="button"
        title={label}
        onClick={() => {
          close();
          read(room, lead.key);
        }}
      >
        <BookOpen size={14} aria-hidden />
        <b aria-label={t('worlds.voyage.readableCount', { count: entries.length })}>{entries.length}</b>
        <em>{label}</em>
        <ChevronRight size={14} aria-hidden />
      </button>
    </div>
  );
}
