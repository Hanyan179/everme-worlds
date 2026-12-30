// SPDX-License-Identifier: AGPL-3.0-only
import { useState, useEffect, useLayoutEffect, useRef, useImperativeHandle, type Ref, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  Search,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Check,
  ChevronDown,
  TrainFront,
  X,
} from 'lucide-react';
import { localizedPath, useLocale } from '@/hooks/useLocale';
import { EARTH_PLACES, trainHref, type RailDestination, type CollectionEdition, type RailOrigin } from '@/lib/worlds';
import { lookLabel } from '@/scenes/catalog';
import { railStops } from '@/lib/voyage';
import { useScenePreview, type Invitation } from './useScenePreview';
import './RailBoard.css';

const destinations: readonly RailDestination[] = ['valley', 'forest', 'prairie', 'coast', 'alpine', 'home'];
const imageFor = (d: RailDestination) =>
  d === 'home' ? 'arrival-port' : d === 'forest' ? 'look-forest' : EARTH_PLACES[d].scene;

function StationIndex({ cards, select }: { cards: Invitation[]; select: (id: string) => void }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const query = filter.trim().toLocaleLowerCase();
  const visible = cards.filter((row) => row.title.toLocaleLowerCase().includes(query));
  useEffect(() => {
    // Do not immediately cover the list with a phone keyboard.
    if (!window.matchMedia('(pointer: coarse)').matches) inputRef.current?.focus();
  }, []);
  const move = (event: KeyboardEvent<HTMLInputElement | HTMLButtonElement>) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing)
      return;
    const inField = event.target === inputRef.current;
    if (inField && event.key === 'Enter' && visible.length) {
      event.preventDefault();
      select(visible[0].key);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    if (inField && event.key !== 'ArrowDown') return;
    const root = inputRef.current?.closest('.rail-index');
    if (!root) return;
    const list = [...root.querySelectorAll<HTMLButtonElement>('li button')];
    const current = list.indexOf(event.target as HTMLButtonElement);
    const to =
      event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : current + (event.key === 'ArrowDown' ? 1 : -1);
    event.preventDefault();
    if (to < 0) inputRef.current?.focus();
    else list[to]?.focus();
  };
  return (
    <section className="rail-index">
      <div className="rail-filter">
        <Search aria-hidden size={17} />
        <input
          ref={inputRef}
          onKeyDown={move}
          type="search"
          autoComplete="off"
          aria-label={t('worlds.voyage.findTitle')}
          placeholder={t('worlds.voyage.findTitle')}
          value={filter}
          onChange={(event) => setFilter(event.currentTarget.value)}
        />
        <span aria-live="polite" aria-label={t('worlds.voyage.readableCount', { count: visible.length })}>
          {visible.length}
        </span>
      </div>
      <ol>
        {visible.map((row) => (
          <li key={row.key}>
            <button type="button" onKeyDown={move} onClick={() => select(row.key)}>
              <span>{row.title || t('worlds.studio.read')}</span>
              <ChevronRight aria-hidden size={16} />
            </button>
          </li>
        ))}
      </ol>
      {!visible.length && <output>{t('worlds.studio.none')}</output>}
    </section>
  );
}

function TicketReading({
  cards,
  board,
  disabled,
  pick,
  picked,
  find,
}: {
  cards: Invitation[];
  board: (key: string) => void;
  disabled: boolean;
  pick: (key: string) => void;
  picked?: string;
  find: () => void;
}) {
  const { t } = useTranslation();
  const cursor = Math.max(
    0,
    cards.findIndex((row) => row.key === picked),
  );
  const entry = cards[cursor];
  const step = (by: number) => pick(cards[(cursor + by + cards.length) % cards.length].key);
  const count = cards.length;
  const move = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') step(event.key === 'ArrowLeft' ? -1 : 1);
    else if (event.key === 'Home' || event.key === 'End') pick(cards[event.key === 'Home' ? 0 : count - 1].key);
    else return;
    event.preventDefault();
  };
  return (
    <div className="rail-reading">
      {count > 1 && (
        <button type="button" onKeyDown={move} aria-label={t('worlds.previous')} onClick={() => step(-1)}>
          <ChevronLeft size={16} aria-hidden />
        </button>
      )}
      <button
        type="button"
        onKeyDown={move}
        className="ticket-reading"
        disabled={disabled}
        onClick={() => board(entry.key)}
      >
        <BookOpen size={17} aria-hidden />
        <span aria-live="polite" aria-atomic="true">
          <small>
            {t('worlds.voyage.readOnArrival')}
            {count > 1 && (
              <b>
                {cursor + 1} / {count}
              </b>
            )}
          </small>
          <strong title={entry.title}>{entry.title || t('worlds.studio.read')}</strong>
        </span>
      </button>
      {count > 1 && (
        <button type="button" onKeyDown={move} aria-label={t('worlds.next')} onClick={() => step(1)}>
          <ChevronRight size={16} aria-hidden />
        </button>
      )}
      {count > 5 && (
        <button
          type="button"
          onKeyDown={move}
          className="find-ticket"
          aria-label={t('worlds.voyage.findTitle')}
          title={t('worlds.voyage.findTitle')}
          onClick={find}
        >
          <Search aria-hidden size={16} />
        </button>
      )}
    </div>
  );
}

interface TicketProps {
  home: boolean;
  stop?: RailDestination;
  origin?: RailOrigin;
  edition: CollectionEdition;
  board: (reading?: string) => void;
}

export function RailBoard({ openRef, ...trip }: TicketProps & { openRef: Ref<() => void> }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { stop } = trip;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  function show() {
    if (!buttonRef.current?.closest('[inert]')) setOpen(true);
  }
  useImperativeHandle(openRef, () => show);
  const name = (dest: RailDestination) =>
    dest === 'forest'
      ? lookLabel('look-forest', locale, 'title')
      : dest === 'home'
        ? t('worlds.voyage.city')
        : t('worlds.earthOrbit.places.' + dest + '.short');
  return (
    <>
      <button ref={buttonRef} className="rail-destination" type="button" aria-haspopup="dialog" onClick={show}>
        <TrainFront size={16} aria-hidden />
        <span>{stop ? t('worlds.voyage.toStop', { name: name(stop) }) : t('worlds.voyage.pickStation')}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
      {open && <StationSheet {...trip} name={name} dismiss={() => setOpen(false)} />}
    </>
  );
}

// Each visit gets fresh query observers. A closed ticket retains no
// titles, search term or pointer into a previous list.
function StationSheet({
  stop,
  origin,
  home,
  board,
  edition,
  name,
  dismiss,
}: TicketProps & {
  name: (dest: RailDestination) => string;
  dismiss: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<string>();
  const [finding, setFinding] = useState(false);
  const sheetRef = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (sheet && !sheet.open) sheet.showModal();
  }, []);
  const readings = {
    valley: useScenePreview(railStops.valley, edition, true),
    forest: useScenePreview(railStops.forest, edition, true),
    prairie: useScenePreview(railStops.prairie, edition, true),
    coast: useScenePreview(railStops.coast, edition, true),
    alpine: useScenePreview(railStops.alpine, edition, true),
    home: undefined,
  };
  const choices = stop && readings[stop];
  const selected = choices?.length ? choices : undefined;
  const searching = finding && stop && selected;
  function backToTicket(key?: string) {
    if (key) setPicked(key);
    setFinding(false);
    requestAnimationFrame(() => {
      const sheet = sheetRef.current;
      if (sheet?.open) sheet.querySelector<HTMLButtonElement>(key ? '.ticket-reading' : '.find-ticket')?.focus();
    });
  }
  const subject = (dest: RailDestination) => {
    if (dest === 'home') return t('worlds.voyage.salon');
    if (readings[dest]?.length === 0) return t('worlds.voyage.sceneryOnly');
    if (dest === 'forest') return lookLabel('look-forest', locale, 'carrier');
    if (edition === 'public' && dest === 'alpine') return t('worlds.voyage.looking');
    return t('worlds.carrier.' + dest);
  };
  function close() {
    sheetRef.current?.close();
  }
  function choose(to: RailDestination) {
    if (to === stop || saving) return;
    setPicked(undefined);
    setSaving(true);
    void navigate({
      href: localizedPath(trainHref(origin, edition, to), locale),
      replace: true,
      resetScroll: false,
    }).finally(() => setSaving(false));
  }
  return (
    <dialog
      className="rail-board"
      ref={sheetRef}
      aria-labelledby="rail-select"
      onClose={dismiss}
      onCancel={(event) => {
        if (!searching) return;
        event.preventDefault();
        backToTicket();
      }}
      onKeyDown={(event) => {
        if (searching && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          backToTicket();
        }
      }}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
      }}
    >
      <header>
        {searching && (
          <button type="button" aria-label={t('worlds.voyage.pickStation')} onClick={() => backToTicket()}>
            <ArrowLeft aria-hidden size={17} />
          </button>
        )}
        <div>
          <small>
            <TrainFront size={14} aria-hidden />
            {t('worlds.voyage.train')}
          </small>
          <h2 id="rail-select">{searching ? name(stop) : t('worlds.voyage.stopChoice')}</h2>
        </div>
        <button type="button" aria-label={t('worlds.walk.close')} onClick={close}>
          <X size={18} aria-hidden />
        </button>
      </header>
      {searching ? (
        <StationIndex cards={searching} select={backToTicket} />
      ) : (
        <>
          <div className="rail-stops">
            {destinations
              .filter((d) => d !== 'home' || home)
              .map((dest, i) => (
                <button
                  type="button"
                  key={dest}
                  onClick={() => choose(dest)}
                  aria-pressed={stop === dest}
                  data-season={dest}
                >
                  <img alt="" src={'/worlds/low-power/' + imageFor(dest) + '.webp'} loading="lazy" decoding="async" />
                  <span className="stop-number">0{i + 1}</span>
                  <strong>{name(dest)}</strong>
                  <span className="rail-subject">
                    {subject(dest)}
                    {!!readings[dest]?.length && (
                      <b aria-label={t('worlds.voyage.readableCount', { count: readings[dest]?.length })}>
                        <BookOpen size={12} aria-hidden />
                        {readings[dest]?.length}
                      </b>
                    )}
                  </span>
                  {stop === dest && <Check size={19} aria-hidden />}
                </button>
              ))}
          </div>
          <footer>
            {selected ? (
              <TicketReading
                key={stop}
                cards={selected}
                pick={setPicked}
                picked={picked}
                find={() => setFinding(true)}
                disabled={saving}
                board={(key) => {
                  close();
                  board(key);
                }}
              />
            ) : (
              <p>{t(stop ? 'worlds.voyage.keepRiding' : 'worlds.voyage.unticketed')}</p>
            )}
            <button
              type="button"
              onClick={() => {
                close();
                board();
              }}
              disabled={saving || !stop}
            >
              {stop ? t('worlds.voyage.rideTo', { name: name(stop) }) : t('worlds.voyage.board')}
              <ArrowRight aria-hidden size={17} />
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}
