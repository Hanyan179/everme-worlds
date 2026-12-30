import { useCallback, useEffect, useRef, useState, useLayoutEffect, type RefObject } from 'react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { localizedPath, useLocale } from '@/hooks/useLocale';
import { scrubTo, walkTo, endCrossing, readCrossing } from '@/store/landscapeWalk';
import {
  portraitHome,
  readHomeScroll,
  reflowHomeScroll,
  type HomeJourney,
  type JournalTurn,
  type HomeReadingStop,
} from '@/lib/homeJourney';

export function useJournalPages(count: number, enabled: boolean, publicVisit: boolean) {
  const navigate = useNavigate();
  const fragment = useRouterState({ select: (s) => s.location.hash });
  const match = enabled && /^memory-(\d+)$/.exec(fragment);
  const requested = match && Number(match[1]) < count ? Number(match[1]) : undefined;
  const [previous, setPrevious] = useState(requested);
  const [page, setPage] = useState<JournalTurn>({ from: requested ?? 0, to: requested ?? 0, started: 0 });
  // Resolve a changed address before laying out the page. An unchanged
  // bookmark must not undo a selection made among the garden stars.
  if (previous !== requested) {
    setPrevious(requested);
    if (requested !== undefined && requested !== page.to) setPage({ from: requested, to: requested, started: 0 });
  }
  const turn = useCallback(
    (index: number, animate = true) => {
      if (index < 0 || index >= count || !Number.isInteger(index)) return;
      const now = performance.now();
      const curl = animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      setPage((old) =>
        old.to === index ? old : { from: curl && old.to < count ? old.to : index, to: index, started: now },
      );
    },
    [count],
  );
  // A page turn replaces this visit's bookmark. Back still returns to the
  // original scene, even after several turns. The garden has its own return.
  const select = (index: number) => {
    turn(index);
    if (!enabled || !publicVisit || index < 0 || index >= count || !Number.isInteger(index)) return;
    const hash = 'memory-' + index;
    if (fragment !== hash)
      void navigate({
        to: '.',
        hash,
        search: true,
        state: true,
        replace: true,
        resetScroll: false,
        hashScrollIntoView: false,
      });
  };
  const selected = page.to < count && page.from < count ? page : undefined;
  return { turn, select, page: enabled && count ? selected : undefined, index: selected?.to ?? 0 };
}

function readingPosition(el: Element, still = false) {
  const rect = (el.querySelector('h1,h2,h3') ?? el).getBoundingClientRect();
  const small = portraitHome(document.documentElement.clientWidth, window.innerHeight);
  const ratio = el.hasAttribute('data-memory-entry') ? 0.63 : el.closest('.desk-interests') ? 0.823 : 0.72;
  const line = window.innerHeight * (small ? ratio : 0.48);
  const middle = window.scrollY + rect.top + rect.height * 0.5;
  // In reduced motion there is no interpolation. Once the heading's
  // dateline has reached the reading line, show its desk or open page.
  // A late line wrap must not put a visitor back in the previous room.
  if (still && (el.id === 'home-present' || el.hasAttribute('data-memory-entry'))) {
    const label = el.querySelector('.ev-about-now-head, .ev-about-step-year');
    if (label) return Math.max(0, window.scrollY + label.getBoundingClientRect().top - line);
  }
  const journal = el.hasAttribute('data-memory-entry');
  const actions = journal
    ? el.parentElement?.querySelector('.journal-tools')
    : el.id === 'home-present' && el.querySelector('.desk-open');
  if (!actions) return Math.max(0, middle - line);
  // A short screen can fit the light dial and album slightly higher up.
  // Keep a long introduction below the monitor even if it still needs a scroll.
  const fit = window.scrollY + actions.getBoundingClientRect().bottom - window.innerHeight + 16;
  const portrait = window.innerHeight > document.documentElement.clientWidth;
  const minLine = journal ? (portrait ? 0.47 : 0.34) : small ? 0.59 : 0.34;
  const highest = middle - window.innerHeight * minLine;
  return Math.max(0, middle - line, Math.min(fit, highest));
}

export function useHomeJourney(
  rootRef: RefObject<HTMLDivElement | null>,
  viewRef: RefObject<HomeJourney | null> | undefined,
  author: string,
  entries: HomeJourney['entries'],
  desk: HomeJourney['desk'],
  enabled: boolean,
  personal: boolean,
  sky: HomeJourney['sky'],
  pageTurn?: HomeJourney['pageTurn'],
) {
  const landedRef = useRef('');
  // Router links can change the fragment with pushState, which does not
  // emit hashchange. Native links inside the room still use that event.
  const route = useRouterState({ select: (s) => s.location.href });
  // A direct visit can reach the URL before the optional journey has loaded.
  // Use the same reading line as the camera. Resizing or refreshing the data
  // afterwards must not drag a reader back to their original stop.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !enabled || !personal) return;
    const align = () => {
      const hash = window.location.hash;
      if (
        !/^#(?:home-(?:present|passage|sunset|outlook|focus|shelf|player|painting)|focus-\d+|memory-\d+|chronicle)$/.test(
          hash,
        )
      ) {
        landedRef.current = '';
        return;
      }
      if (hash === landedRef.current) return;
      const selector =
        hash === '#chronicle' ? '[data-journal] [data-memory-entry]' : hash === '#home-player' ? '#home-shelf' : hash;
      const target = root.querySelector<HTMLElement>(selector);
      if (!target) return;
      const details = target.closest('details');
      if (details) details.open = true;
      landedRef.current = hash;
      if (hash === '#home-shelf' || hash === '#home-player' || hash === '#home-painting')
        window.scrollTo({ top: 0, behavior: 'instant' });
      else if (hash === '#home-outlook') alignOutlook(root);
      else window.scrollTo({ top: Math.ceil(readingPosition(target)) + 2, behavior: 'instant' });
    };
    let frame = 0;
    // A router fragment restoration can still run during the first paint.
    const queue = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(align);
      });
    };
    queue();
    window.addEventListener('hashchange', queue);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('hashchange', queue);
    };
  }, [rootRef, enabled, personal, pageTurn, route]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const elements = Array.from(root.querySelectorAll<HTMLElement>('[data-home-waypoint]'));
    const stills = root.querySelector<HTMLElement>('.ev-home-stills');
    const dial = root.querySelector<HTMLInputElement>('.garden-dial input');
    let sundial: HomeReadingStop[] = [];
    // The range is a second handle on the actual reading position. It
    // never starts a second animation or changes the archive's period.
    const scrubGarden = () => {
      if (!dial || sundial.length !== 3) return;
      const t = (2 * dial.valueAsNumber) / Number(dial.max);
      const i = t < 1 ? 0 : 1;
      const top = sundial[i].at + (sundial[i + 1].at - sundial[i].at) * (t - i);
      window.scrollTo({ top: Math.ceil(top), behavior: 'instant' });
    };
    dial?.addEventListener('input', scrubGarden);
    const year = stills?.querySelector('.ev-home-inscription span');
    const title = stills?.querySelector('.ev-home-inscription strong');
    let printed: number | undefined;
    let stops: HomeReadingStop[] = [];
    let width = window.innerWidth;
    let scroll = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (window.innerWidth !== width) return;
      scroll = window.scrollY;
      const reading = readHomeScroll(stops, scroll);
      if (!reading) return;
      if (desk.seated && (reading.progress < 0.723 || reading.progress > 0.958)) desk.stand?.();
      if (viewRef) {
        if (!viewRef.current) viewRef.current = { ...reading, author, entries, personal, desk, sky, pageTurn };
        else {
          viewRef.current.progress = reading.progress;
          viewRef.current.stop = reading.stop;
        }
      }
      if (stills) {
        const position = reduced.matches ? reading.stop.progress : reading.progress;
        root.style.setProperty('--home-position', position.toFixed(4));
        if (dial && sundial.length === 3) {
          const [start, sunset, dusk] = sundial;
          const first = position < sunset.progress;
          const a = first ? start : sunset,
            b = first ? sunset : dusk;
          const fraction = (position - a.progress) / (b.progress - a.progress);
          const value = Math.min(2, Math.max(0, (first ? 0 : 1) + fraction));
          const steps = reduced.matches ? 1 : 50;
          const key = value < 0.684 ? 'afternoon' : value < 1.462 ? 'sunset' : 'dusk';
          const label = dial.dataset[key] ?? '';
          if (dial.getAttribute('aria-valuetext') !== label) dial.setAttribute('aria-valuetext', label);
          if (Number(dial.max) !== steps * 2) dial.max = String(steps * 2);
          const target = Math.round(steps * value);
          if (dial.valueAsNumber !== target) dial.valueAsNumber = target;
        }
        const index = pageTurn?.to ?? reading.stop.entry ?? (position > 0.7 ? entries.length - 1 : 0);
        const entry = entries.at(index);
        if (year && title && entry && printed !== index) {
          year.textContent = entry.year;
          title.textContent = entry.title || entry.subtitle;
          printed = index;
        }
      }
      const lit = personal && (reduced.matches ? reading.stop.name === 'outlook' : reading.progress >= 0.946);
      if (root.hasAttribute('data-sky') !== lit) root.toggleAttribute('data-sky', lit);
      if (root.dataset.homeChapter !== reading.stop.name) root.dataset.homeChapter = reading.stop.name;
    };
    const measure = () => {
      const previous = stops;
      const bottom = lastReadingLine(root);
      stops = elements.flatMap((el, index) => {
        const y = readingPosition(el, reduced.matches);
        if (personal && el.hasAttribute('data-memory-entry')) {
          // The router may scroll to #chronicle after the room has settled.
          // Its native scroll margin must agree with the camera, including on short screens.
          const top = reduced.matches ? readingPosition(el) : y;
          el.style.setProperty(
            '--journal-offset',
            window.scrollY + el.getBoundingClientRect().top - Math.ceil(top) - 2 + 'px',
          );
        }
        const stop: HomeReadingStop = {
          // Browser fragment navigation snaps scroll offsets to a pixel, even
          // when a fractional line height puts the heading just below that line.
          at: index === 0 ? 0 : Math.max(0, Math.min(bottom, Math.floor(y))),
          progress: Number(el.dataset.homeWaypoint),
          name: el.dataset.homeStation ?? '',
          entry: el.dataset.memoryEntry === undefined ? undefined : Number(el.dataset.memoryEntry),
        };
        // Opening interests is a longer look at the same workbench. Keep
        // the camera there through the last line before it turns to the book.
        if (!personal || el.id !== 'home-present') return [stop];
        const end =
          el.querySelector('.desk-interests[open] li:last-child, .desk-interests:not([open]) summary') ??
          el.querySelector('.desk-open');
        if (!end) return [stop];
        const hold = Math.min(bottom, Math.ceil(readingPosition(end) + innerHeight * 0.071));
        return hold > stop.at ? [stop, { ...stop, at: hold }] : [stop];
      });
      sundial = stops.filter((stop) => ['passage', 'sunset', 'dusk'].includes(stop.name));
      // Ignore height-only changes from the browser toolbar or keyboard.
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        const top = personal ? reflowHomeScroll(previous, stops, scroll) : undefined;
        if (top !== undefined) window.scrollTo({ top, behavior: 'instant' });
      }
      update();
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    const focus = root.querySelector('.desk-interests');
    if (focus) observer?.observe(focus);
    for (const el of elements) observer?.observe(el);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    reduced.addEventListener('change', measure);
    return () => {
      dial?.removeEventListener('input', scrubGarden);
      observer?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      reduced.removeEventListener('change', measure);
      window.cancelAnimationFrame(frame);
      if (viewRef) viewRef.current = null;
      root.removeAttribute('data-sky');
      root.style.removeProperty('--home-position');
      delete root.dataset.homeChapter;
    };
  }, [rootRef, viewRef, author, entries, desk, enabled, personal, sky, pageTurn]);
}

/** Scroll to the same line that turns the page, even if an entry is taller than the viewport. */
export function useMemoryReturn(root: RefObject<HTMLElement | null>, turnTo?: (index: number) => void) {
  const [returnIndex, setReturnIndex] = useState(-1);
  const frameRef = useRef(0);
  const scroll = (target: HTMLElement, finish: () => void) => {
    cancelAnimationFrame(frameRef.current);
    const top =
      target.id === 'home-outlook' && root.current
        ? lastReadingLine(root.current)
        : Math.ceil(readingPosition(target)) + 2;
    const distance = Math.abs(scrollY - top);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // At very long distances a fast sweep over hundreds of intervening chapters is hard to follow.
    const skip = distance > innerHeight * 7;
    const move = () => {
      window.scrollTo({ top, behavior: reduce || skip ? 'instant' : 'smooth' });
      finish();
    };
    const box = root.current;
    if (!reduce && skip && box) {
      const dim = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 190, easing: 'ease-in' });
      dim.onfinish = () => {
        if (!box.isConnected) return;
        move();
        box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 430, easing: 'ease-out' });
      };
    } else move();
  };
  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);
  const book = (index: number) => {
    setReturnIndex(index);
    turnTo?.(index);
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      const target = root.current?.querySelector<HTMLElement>('[data-memory-entry="' + index + '"]');
      if (target) scroll(target, () => target.focus({ preventScroll: true }));
    });
  };
  const sky = () => {
    const box = root.current,
      target = box?.querySelector<HTMLElement>('#home-outlook');
    if (!target || !box) return;
    scroll(target, () => {
      const until = performance.now() + 2200;
      const focus = () => {
        if (box.hasAttribute('data-sky')) {
          const star = box.querySelector<HTMLButtonElement>('[data-star-index="' + returnIndex + '"]');
          (star ?? target).focus({ preventScroll: true });
        } else if (performance.now() < until) frameRef.current = requestAnimationFrame(focus);
      };
      frameRef.current = requestAnimationFrame(focus);
    });
  };
  return { book, sky, returnIndex };
}

/** Keep the sky aligned even when the optional date chart changes
 * the footer height. Never scroll into the following comet on a toggle. */
export function alignOutlook(root: HTMLElement) {
  if (root.isConnected) window.scrollTo({ top: lastReadingLine(root), behavior: 'instant' });
}
function lastReadingLine(root: HTMLElement) {
  const tail = root.querySelector<HTMLElement>('.home-departure');
  return Math.max(0, document.documentElement.scrollHeight - innerHeight - (tail?.offsetHeight ?? 0));
}

/** Let the document keep its native scroll, momentum and fragment navigation.
 * Only movement past the final reading line dissolves the sky into the comet. */
export function useHomeDeparture(
  root: RefObject<HTMLDivElement | null>,
  active: boolean,
  destination: string,
  sky: string,
) {
  const navigate = useNavigate();
  const locale = useLocale();
  useEffect(() => {
    const el = root.current;
    const tail = el?.querySelector<HTMLElement>('.home-departure');
    if (!active || !el || !tail) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let pending = false,
      interactive = false;
    const begin = () => {
      interactive = true;
    };
    // The document scrolls normally from the first line onwards. Only an
    // outward gesture at its top moves the camera back over the terrace.
    const retreat = (pixels: number) => {
      if (scrollY > 1 || pending || document.querySelector('.snav.is-menu,.snav.is-more,dialog[open]')) return false;
      const crossing = readCrossing();
      const phase = crossing?.from === 'hearth-ridge' && crossing.reverse ? crossing.phase : 0;
      if (!phase && pixels >= 0) return false;
      const amount = Math.max(0, Math.min(1, phase - pixels / 1840));
      if (!amount) {
        endCrossing('hearth-ridge');
        return true;
      }
      const arrive = () => {
        pending = true;
        walkTo('orbital-cosmos', 0.624);
        void navigate({ href: localizedPath(sky, locale) }).finally(() => {
          pending = false;
          endCrossing('hearth-ridge');
        });
      };
      if (reduced.matches || document.documentElement.classList.contains('no-gpu')) {
        if (pixels < 0) arrive();
      } else scrubTo('hearth-ridge', 'orbital-cosmos', true, amount, arrive);
      return true;
    };
    const control = (node: EventTarget | null) =>
      node instanceof Element &&
      !!node.closest('button,a,input,textarea,select,[role="dialog"],[contenteditable="true"]');
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.defaultPrevented || control(event.target) || !event.deltaY) return;
      if (retreat(event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? innerHeight : 1)))
        event.preventDefault();
    };
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || control(e.target)) return;
      const k = e.key;
      if (k === 'Escape' && readCrossing()?.reverse) {
        endCrossing('hearth-ridge');
        return;
      }
      if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'PageUp' || k === 'PageDown' || k === ' ') {
        const pixels = (k.startsWith('Arrow') ? 274 : 863) * (k.endsWith('Up') || e.shiftKey ? -1 : 1);
        if (retreat(pixels)) e.preventDefault();
      }
    };
    let touchY: number | undefined;
    const down = (e: TouchEvent) => {
      touchY = !control(e.target) && e.touches.length === 1 && scrollY <= 1 ? e.touches[0].clientY : undefined;
    };
    const drag = (e: TouchEvent) => {
      if (touchY === undefined || e.touches.length !== 1 || e.defaultPrevented) return;
      const y = e.touches[0].clientY;
      if (e.cancelable && retreat(((touchY - y) * 1570) / innerHeight)) e.preventDefault();
      touchY = y;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', drag, { passive: false });
    window.addEventListener('keydown', key);
    const update = () => {
      if (pending || !interactive || !tail.offsetHeight) return;
      const phase = Math.max(0, Math.min(1, (scrollY - lastReadingLine(el)) / tail.offsetHeight));
      el.style.setProperty('--depart', String(phase));
      if (!phase) {
        if (scrollY > 1 || !readCrossing()?.reverse) endCrossing('hearth-ridge');
        return;
      }
      const arrive = () => {
        pending = true;
        walkTo('workshop-orbit', 0);
        void navigate({ href: localizedPath(destination, locale) }).finally(() => {
          pending = false;
          endCrossing('hearth-ridge');
        });
      };
      const end = phase >= 1 - 1.1 / tail.offsetHeight;
      if (!reduced.matches) scrubTo('hearth-ridge', 'workshop-orbit', false, end ? 1 : phase, arrive);
      else if (end) arrive();
    };
    window.addEventListener('scroll', update, { passive: true });
    const input = new AbortController();
    for (const action of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
      window.addEventListener(action, begin, { passive: true, signal: input.signal });
    return () => {
      input.abort();
      window.removeEventListener('scroll', update);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', drag);
      window.removeEventListener('keydown', key);
      endCrossing('hearth-ridge');
      el.style.removeProperty('--depart');
    };
  }, [root, active, destination, sky, locale, navigate]);
}
