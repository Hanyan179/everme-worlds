import {
  lazy,
  Suspense,
  useImperativeHandle,
  type Ref,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';
import { driftingEntries, whaleGroups } from '@/scenes/reading';
import type { ScenePick } from '@/scenes/scene';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  GitBranch,
  ChevronLeft,
  ChevronRight,
  List,
  Search,
  X,
} from 'lucide-react';
import { visitId, rememberVisit } from '@/store/landscapeWalk';
import { useLocale } from '@/hooks/useLocale';
import type {SceneDetail,WorldCard} from '@everme/api-types';
import { trialCards, trialKey, trialLinks } from '@/lib/sceneTrial';
import { useAuth } from '@/contexts/auth';
import { useWorldScene } from '@/contexts/worldScene';
import { OpticalGlassSurface } from './OpticalGlassSurface';
import { MonthTicket } from './MonthTicket';
import { SceneMark } from './SceneMark';
import { looks, lookLabel, type LookId } from '@/scenes/catalog';
import { notebookHref, personalProjectQuery } from '@/data/projectRegister';
import { useReadingPlan } from '@/data/readingPlan';
import { focusKey, sameRoom, type ReadingPlan, type ReadingRoom } from '@/lib/scenicReading';
import { usePublicScenery, useSceneMoment, visitorKey, type VisitorCard } from './usePublicScenery';
import { placeDraftQuery, visibleLinksQuery } from '@/data/worlds';
import { LocaleLink } from '@/i18n/locale-link';
import {
  collectionScene,
  landscapeHref,
  trialLink,
  isCollectionPlace,
  type CollectionPlace,
  type CollectionEdition,
} from '@/lib/worlds';
import { bindCollection, updateCollection, guideTo, guidedPath, upcoming, arrived } from '@/store/landscapeCollection';
import {
  openingLines,
  destinationMotifs,
  pathsFrom, isWorldReference, readingCard,
  referenceId,
  stopKey,
  readingGroups,
  placementCapacity,
  excerpt,
} from '@/lib/landscapeCollection';
import { createPortal } from 'react-dom';
import { previewLine } from './useScenePreview';
import { ReadingBar } from './ReadingBar';
import { ReadingBody } from './ReadingBody';
import './LandscapeObject.css';
import './SceneReading.css';

interface EditionProps {
  studio?:SceneDetail;
  sample?: number;
  look?: LookId;
  place: CollectionPlace;
  edition: CollectionEdition;
  quiet: boolean;
  /** Pick a listening entry on the surface. Open it only after swimming through the waterline. */
  onDive?: (reading: string) => void;
  /** Follow a whale's section from its index down to the bells. */
  onSwim?: () => boolean;
  onReadAlong?: () => boolean;
  readHere?: Ref<(key: string) => void>;
}
const phone = '(max-width: 767px), (max-aspect-ratio: 47/50), (max-height: 565px)';
const portrait = () => (typeof matchMedia === 'undefined' ? false : matchMedia(phone).matches);
function watchViewport(update: () => void) {
  if (typeof matchMedia === 'undefined') return () => undefined;
  const query = matchMedia(phone);
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}

const PublicReading = lazy(() => import('./PublicReading'));
const SceneMoment = lazy(() => import('./SceneMoment'));
const PrivateReading = lazy(() => import('./PrivateReading'));
// Keep positions in this tab only. Neither URLs nor history state carry source IDs, private text or titles.
const bookmarks = new Map<string, string>();
const scrollByVisit = new Map<string, Map<string, number>>();
const visits = new Map<string, { key: string; inGroup: boolean }>();
function ReadSource({
  card,
  place,
  edition,
  look,
}: {
  card: VisitorCard;
  place: CollectionPlace;
  edition: CollectionEdition;
  look?: LookId;
}) {
  const { t } = useTranslation();
  const ref = card.reference;
  const external = ref.kind === 'resource' && /^https?:\/\//i.test(card.url);
  const admin = edition === 'private' && (ref.kind === 'product' || card.url.startsWith('/admin/'));
  const original =
    ref.kind === 'product'
      ? 'worlds.voyage.visitProject'
      : card.section?.startsWith('memory-')
        ? 'worlds.voyage.toPage'
        : card.section?.startsWith('focus-') || card.section === 'home-present'
          ? 'worlds.voyage.glance'
          : 'worlds.studio.read';
  const label = (
    <>
      {t(
        card.month
          ? 'worlds.voyage.monthView'
          : external
            ? 'worlds.visitResource'
            : admin
              ? 'worlds.studio.source'
              : original,
      )}
      <ArrowUpRight size={15} aria-hidden />
    </>
  );
  if (external || admin)
    return (
      <a
        className="collection-source"
        href={admin && ref.kind === 'product' ? notebookHref(ref.id) : card.url}
        target="_blank"
        rel="noreferrer"
      >
        {label}
      </a>
    );
  const [base, hash] = card.url.split('#');
  const query =
    (base.includes('?') ? '&' : '?') +
    'via=' +
    place +
    (ref.kind === 'product' ? '&space=comet' : '') +
    (look ? '&fromLook=' + look : '') +
    (edition === 'private' ? '&edition=private' : '');
  const href =
    ref.kind === 'resource'
      ? '/library?via=' + place + '#resource-' + encodeURIComponent(ref.id)
      : base + query + (hash ? '#' + hash : '');
  return (
    <LocaleLink className="collection-source" to={href} title={t(original)} state={{ fromScenery: true }}>
      {label}
    </LocaleLink>
  );
}

export function LandscapeObject(props: EditionProps) {
  const { isOwner } = useAuth();
  if (props.edition === 'private' && !isOwner) return null;
  if(props.edition==='private'&&props.studio) return <NamedCollection {...props} studio={props.studio}/>;
  if (props.sample !== undefined && props.edition === 'private') return <Samples {...props} amount={props.sample} />;
  return props.edition === 'private' ? <PersonalScene {...props} /> : <PublishedScene {...props} />;
}

function NamedCollection({ studio, ...props }: EditionProps & { studio: SceneDetail }) {
  const cards = useMemo(() => studio.items.map(readingCard), [studio.items]);
  // Only the authenticated owner's reader mounts this component. The optional
  // link index must never replace the studio selection or block its reader.
  const canLink = cards.some((card) => isWorldReference(card.reference));
  const index = useReadingPlan(canLink);
  return (
    <Collection
      key={'studio/' + studio.scene.id}
      {...props}
      studio={studio}
      cards={cards}
      indexName={studio.scene.name}
      plan={canLink && !index.isError ? index.data : undefined}
    />
  );
}
function Samples({ amount, ...props }: EditionProps & { amount: number }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const carrier = props.look ? lookLabel(props.look, locale, 'carrier') : t('worlds.carrier.' + props.place);
  const line = t('worlds.trial.lines.' + props.place);
  const inventory = useMemo(() => {
    const rows = trialCards(carrier, line);
    if (props.look !== 'look-night-drift') return rows;
    // The signed-in trial uses numbered examples only. No fallback
    // content is supplied to a visitor, a real selection or the feed.
    return rows.map((card, i) =>
      i < 7
        ? {
            ...card,
            title: t('worlds.trial.seaExamples.' + i + '.title'),
            summary: t('worlds.trial.seaExamples.' + i + '.body'),
          }
        : card,
    );
  }, [carrier, line, props.look, t]);
  const cards = useMemo(() => inventory.slice(0, amount), [inventory, amount]);
  return <Collection {...props} cards={cards} />;
}

function Unavailable({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="scene-retry" onClick={retry}>
      {t('worlds.retry')}
    </button>
  );
}
function PublishedScene(props: EditionProps) {
  const { cards, failed, indexName, older } = usePublicScenery(props);
  if (failed) return <Unavailable retry={() => void failed.refetch()} />;
  return <Collection key={focusKey(props, 'public')} {...props} cards={cards} indexName={indexName} older={older} />;
}
function PersonalScene(props: EditionProps) {
  const index = useReadingPlan(true);
  const { place, look } = props;
  const picks = useMemo(() => index.data?.items({ place, look }) ?? [], [index.data, place, look]);
  const places = useMemo(() => [...new Set(picks.map((row) => row.source))], [picks]);
  const sources = useQueries({ queries: places.map((place) => placeDraftQuery(place, 'private')) });
  const failed = sources.find((result) => result.isError);
  if (index.isError || failed) return <Unavailable retry={() => void (failed ?? index).refetch()} />;
  if (!index.data || sources.some((result) => result.isPending)) return null;
  const resolved = new Map(
    sources.flatMap((result, i) =>
      (result.data?.resolved ?? []).map((card) => [places[i] + '/' + referenceId(card.reference), card] as const),
    ),
  );
  const cards = picks.flatMap((pick) => resolved.get(pick.source + '/' + referenceId(pick.entry.reference)) ?? []);
  return <Collection key={focusKey(props, 'private')} {...props} cards={cards} plan={index.data} />;
}
function Collection({
  studio,
  place,
  edition,
  quiet,
  cards,
  look,
  sample,
  plan,
  indexName,
  older,
  onDive,
  onSwim,
  onReadAlong,
  readHere,
}: EditionProps & { cards: VisitorCard[]; plan?: ReadingPlan; indexName?: string; older?: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const surface = !!onDive;
  const id = surface ? 'tidal-inlet' : collectionScene(place, look);
  const trial = sample !== undefined;
  const memoryKey = studio?'studio/'+studio.scene.id:trial ? trialKey(place) : focusKey({ place, look }, edition);
  const narrow = useSyncExternalStore(watchViewport, portrait, () => false);
  const limit = surface ? 1 : (look ? looks[look] : placementCapacity[place])[narrow ? 'portrait' : 'wide'];
  const count = cards.length;
  const [target, setTarget] = useState(() => bookmarks.get(memoryKey));
  const visit = visitId(memoryKey);
  const [rehearsal] = useState(() => guidedPath(memoryKey));
  const [chosen, setChosen] = useState<string | null>(() => {
    if (surface) return null;
    return upcoming(memoryKey) ?? visits.get(visit)?.key ?? null;
  });
  const [expanded, setExpanded] = useState(false);
  const letterRef = useRef<HTMLDialogElement>(null);
  const [positions] = useState(
    () => (edition === 'public' ? scrollByVisit.get(visit) : undefined) ?? new Map<string, number>(),
  );
  useLayoutEffect(() => {
    if (edition === 'public') rememberVisit(scrollByVisit, visit, positions);
  }, [edition, visit, positions]);
  const { setReadingInPlace } = useWorldScene();
  const branchesRef = useRef<HTMLDialogElement>(null);
  const letterOpenerRef = useRef<HTMLButtonElement>(null);
  const linkQuery = useQuery({
    ...visibleLinksQuery(edition, place),
    enabled: !studio && !trial && !plan && count > 0,
  });
  const examples = useMemo(
    () => (trial ? trialLinks(place, cards.filter((c):c is WorldCard=>isWorldReference(c.reference)), t('worlds.trial.continue')) : undefined),
    [trial, place, cards, t],
  );
  const connections = studio ? plan?.paths : trial ? examples : (plan?.paths ?? linkQuery.data);
  const linksUnavailable = !studio && !trial && !plan && linkQuery.isError;
  const [hover, setHover] = useState(-1);
  const [filter, setFilter] = useState('');
  const [catalogOpen, setCatalogOpen] = useState<false | 'index' | 'whale'>(false);
  const diving = id === 'look-night-drift';
  const pods = useMemo(() => (diving ? whaleGroups(count) : []), [diving, count]);
  const [pod, setPod] = useState(-1);
  const [followPod, setFollowPod] = useState(() => diving && !upcoming(memoryKey) && !!visits.get(visit)?.inGroup);
  const scope = pod >= 0 ? pods.at(pod) : undefined;
  // A direct tap lists this whale's entries. Only longer lists need
  // search. Switching groups stays in the full catalogue.
  const whaleList = catalogOpen === 'whale' && !!scope;
  const searchable = whaleList ? scope.end - scope.start > 6 : count > 5;
  const podLabel = (i: number) => t(i ? 'worlds.voyage.calf' : 'worlds.voyage.mother');
  const pinsRef = useRef(new Map<number | string, HTMLButtonElement>());
  const modalRef = useRef<HTMLDialogElement>(null);
  const focusRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const restoreSlotRef = useRef<number | string | null>(null);
  const whaleOpenerRef = useRef(false);
  const selected = chosen ? cards.findIndex((c) => visitorKey(c) === chosen) : -1;
  // A publish, withdrawal or resize can move an item to another group.
  // Resolve its reference every time. Never apply a remembered ordinal to new data.
  const cursor = selected >= 0 ? selected : Math.max(0, target ? cards.findIndex((c) => visitorKey(c) === target) : 0);
  const activePod = pods.findIndex((range) => cursor >= range.start && cursor < range.end);
  const section = followPod && pods.length > 1 ? pods[activePod] : undefined;
  const first = section?.start ?? 0;
  const visibleCards = section ? cards.slice(first, section.end) : cards;
  const size = visibleCards.length;
  const offsetBy = (index: number, by: number) => first + ((index - first + by + size) % size);
  const groups = useMemo(() => {
    if (!section) return readingGroups(count, limit);
    return readingGroups(section.end - section.start, limit).map(({ start, end }) => ({
      start: start + section.start,
      end: end + section.start,
    }));
  }, [count, limit, section]);
  const group = Math.max(
    0,
    groups.findIndex((g) => cursor >= g.start && cursor < g.end),
  );
  const { start, end } = groups[group] ?? { start: 0, end: 0 };
  const further = diving ? driftingEntries(count, start, end - start, section) : [];
  const motifs = useMemo(
    () =>
      destinationMotifs(
        place,
        cards.slice(start, end),
        linksUnavailable ? [] : (connections ?? []),
        plan ? (key) => plan.linkScene(key, { place, look }, !!studio) : undefined,
      ),
    [place, look, plan, studio, cards, start, end, connections, linksUnavailable],
  );
  const selectedCard = cards.at(selected >= 0 ? selected : count);
  const moment = !trial && edition === 'public' && selectedCard?.reference.kind === 'thought' && !selectedCard.month;
  const entry = useSceneMoment(moment ? selectedCard : undefined);
  const expandable = !trial && (edition === 'private' || moment || selectedCard?.reference.kind === 'document');
  // When a resolved selection disappears, discard its open state. A
  // later re-publication should not reopen the withdrawn entry by itself.
  const [resolved, setResolved] = useState(false);
  if (resolved !== (selected >= 0)) {
    setResolved(selected >= 0);
    if (resolved && chosen) {
      setChosen(null);
      setExpanded(false);
      setFollowPod(false);
    }
  }
  useLayoutEffect(() => {
    if (catalogOpen === 'whale' && !scope) modalRef.current?.close();
  }, [catalogOpen, scope]);
  if (!count && catalogOpen) {
    setCatalogOpen(false);
    setFilter('');
    setPod(-1);
  }
  const letterOpen = expanded && !!selectedCard;
  const reading = !trial && letterOpen;
  useEffect(() => {
    if (!reading) return;
    setReadingInPlace(true);
    return () => setReadingInPlace(false);
  }, [reading, setReadingInPlace]);
  const projectId =
    edition === 'private' && selectedCard?.reference.kind === 'product' && (place === 'prairie' || place === 'comet')
      ? selectedCard.reference.id
      : '';
  const source = useQuery({ ...personalProjectQuery(projectId), enabled: Boolean(projectId) });
  const paper = look === 'look-crosswind';
  const NoteSurface = paper ? 'div' : OpticalGlassSurface;
  const tone = place === 'coast' || place === 'blackhole' ? 'coral' : 'silver';
  const aspect = place === 'prairie' ? 'objective' : 'result';
  const note = projectId && !source.isError ? source.data?.facts[aspect].trim() : undefined;
  const current = selectedCard?.month
    ? { title: selectedCard.title, body: selectedCard.summary }
    : selectedCard
      ? excerpt(selectedCard)
      : null;
  const body = note ? openingLines(note) : current?.body;
  const paths =
    selectedCard && !(trial && diving) && isWorldReference(selectedCard.reference) && connections && !linksUnavailable
      ? pathsFrom(connections, {
          scene: plan?.linkScene(referenceId(selectedCard.reference), { place, look }, !!studio) ?? place,
          reference: selectedCard.reference,
        })
      : [];
  // The selected branch is brought forward for this visit only. Its stored order stays intact.
  if (chosen === rehearsal?.key) {
    const next = plan?.endpoint(rehearsal.next) ?? rehearsal.next;
    const branch = paths.findIndex((p) => stopKey(p.next) === next);
    if (branch > 0) paths.unshift(...paths.splice(branch, 1));
  }
  useLayoutEffect(() => {
    if (surface) return;
    arrived(memoryKey);
    if (!count && chosen) return;
    rememberVisit(visits, visit, selected >= 0 && chosen ? { key: chosen, inGroup: !!section } : null);
    if (selected >= 0 && chosen) bookmarks.set(memoryKey, chosen);
  }, [chosen, count, visit, selected, memoryKey, surface, section]);
  const catalogRows = useMemo(() => {
    const q = searchable ? filter.toLocaleLowerCase().trim() : '';
    return cards
      .map((c, i) => ({ c, i }))
      .filter(({ i }) => !scope || (i >= scope.start && i < scope.end))
      .filter(
        ({ c }) =>
          !q ||
          [
            c.title,
            c.summary,
            trial ? t('worlds.trial.sample') : (c.label ?? t('worlds.kinds.' + c.reference.kind)),
          ].some((txt) => txt.toLocaleLowerCase().includes(q)),
      );
  }, [cards, filter, t, trial, scope, searchable]);
  const point = (i: number) => {
    if (!cards[i]) return;
    const key = visitorKey(cards[i]);
    setTarget(key);
    bookmarks.set(memoryKey, key);
  };
  const choose = (i: number) => {
    const card = cards.at(i);
    if (!card || i < 0) return;
    point(i);
    if (onDive) {
      if (modalRef.current?.open) modalRef.current.close();
      onDive(visitorKey(card));
      return;
    }
    if (scope && catalogOpen) setFollowPod(true);
    if (selected < 0) whaleOpenerRef.current = whaleList;
    setChosen(visitorKey(card));
    setHover(-1);
    if (expanded && selected < 0) setExpanded(false);
    if (modalRef.current?.open) modalRef.current.close();
  };
  const browse = (index: number) => {
    if (selected >= 0) return;
    point(index);
    setHover(index);
  };
  const restoreToBarRef = useRef(!!chosen);
  useImperativeHandle(readHere, () => (key: string) => {
    const index = cards.findIndex((card) => visitorKey(card) === key);
    if (index < 0) return;
    restoreToBarRef.current = true;
    choose(index);
  });
  useLayoutEffect(() => {
    const slot = restoreSlotRef.current;
    if (slot === null || selected >= 0) return;
    restoreSlotRef.current = null;
    if (document.querySelector('dialog[open]')) return;
    const pin = pinsRef.current.get(slot);
    const button =
      !restoreToBarRef.current && pin?.offsetParent && getComputedStyle(pin).visibility === 'visible'
        ? pin
        : openRef.current;
    restoreToBarRef.current = false;
    button?.focus({ preventScroll: true });
  }, [selected]);
  const close = () => {
    const card = focusRef.current?.closest('.scene-reading');
    // Return focus to a moving object only once its label is visible.
    // Switching record, room or edition supersedes a pending dismissal.
    const finish = () => {
      if (card && !card.isConnected) return;
      if (selected >= 0) point(selected);
      restoreSlotRef.current = whaleOpenerRef.current ? 'group' + activePod : selected - start;
      if (whaleOpenerRef.current) restoreToBarRef.current = false;
      whaleOpenerRef.current = false;
      setChosen(null);
    };
    if (
      !card?.animate ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('no-gpu')
    )
      return finish();
    if (card.hasAttribute('inert')) return;
    card.setAttribute('inert', '');
    const portrait = matchMedia('(max-aspect-ratio: 47/50)').matches;
    const fade = card.animate([{ opacity: 0, translate: portrait ? '0 14px' : '-11px 3px', scale: 0.981 }], {
      duration: 236,
      easing: 'ease-in',
      fill: 'forwards',
    });
    void fade.finished.then(finish, finish);
  };
  const switchPod = (index: number) => {
    const range = index >= 0 ? pods.at(index) : undefined;
    setFilter('');
    setPod(range ? index : -1);
    if (!range) setFollowPod(false);
    if (range && selected < 0 && (cursor < range.start || cursor >= range.end)) point(range.start);
    const list = modalRef.current?.querySelector('.collection-sheet-list');
    if (list) list.scrollTop = 0;
  };
  const openPod = (index: number) => {
    const range = index >= 0 ? pods.at(index) : undefined;
    if (!range || quiet || selected >= 0 || document.querySelector('dialog[open]')) return;
    setHover(-1);
    if (range.end - range.start === 1) {
      setFollowPod(true);
      choose(range.start);
      whaleOpenerRef.current = true;
      return;
    }
    switchPod(index);
    setCatalogOpen('whale');
    modalRef.current?.showModal();
  };
  const fromScene = useEffectEvent((pick: ScenePick) => {
    if (quiet || selected >= 0 || document.querySelector('dialog[open]')) return;
    if (pick.kind === 'group') openPod(pick.index);
    else {
      restoreToBarRef.current = true;
      choose(pick.index);
    }
  });
  const showCatalog = () => {
    setPod(section ? activePod : -1);
    if (count === 1) {
      choose(0);
      return;
    }
    if (selected < 0) restoreToBarRef.current = true;
    // Keep useful searches when returning to the same reading. If the
    // visitor moved outside those results, show their new position instead.
    if (filter && (count <= 5 || !catalogRows.some((row) => row.i === cursor))) setFilter('');
    setCatalogOpen('index');
    modalRef.current?.showModal();
  };
  useLayoutEffect(() => {
    const sheet = modalRef.current;
    if (!catalogOpen || !sheet?.open) return;
    const search = sheet.querySelector('input');
    if (catalogOpen === 'whale') {
      const item =
        sheet.querySelector<HTMLElement>('.collection-row[aria-current="true"]') ??
        sheet.querySelector<HTMLElement>('.collection-row');
      item?.focus({ preventScroll: true });
    } else if (search && !portrait()) {
      search.focus({ preventScroll: true });
      search.select();
    }
    sheet.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [catalogOpen]);
  useLayoutEffect(
    () =>
      bindCollection(id, (points) => {
        if (!points.length) {
          for (const node of pinsRef.current.values()) node.style.visibility = 'hidden';
          return;
        }
        // The foreground always has a slot. Off-page entries only
        // materialise in the deeper part of a dive.
        for (const [key, node] of pinsRef.current) {
          if (typeof key === 'string' && !points.some((p) => p.pick && p.pick.kind + p.pick.index === key))
            node.style.visibility = 'hidden';
        }
        for (const p of points) {
          const node = pinsRef.current.get(p.pick ? p.pick.kind + p.pick.index : p.slot);
          if (!node) continue;
          const group = p.pick?.kind === 'group';
          const calf = group && p.pick?.index === 1;
          const compact = innerWidth < 735 || innerWidth / innerHeight < 0.94;
          const x = p.x * innerWidth + (calf && !compact ? Math.min(146, innerWidth * 0.106) : 0);
          const y = p.y * innerHeight + (calf ? (compact && innerHeight > 510 ? -47 : 23) : 0);
          const margin = group ? 47 : 12;
          const visible =
            x >= margin && y > (group ? 81 : 56) && x < innerWidth - margin && y < innerHeight - 43 && p.opacity > 0.45;
          const edge = x < innerWidth * 0.23 ? 'left' : x > innerWidth * 0.77 ? 'right' : 'middle';
          if (node.dataset.edge !== edge) node.dataset.edge = edge;
          node.style.visibility = visible ? 'visible' : 'hidden';
          if (!visible) continue;
          node.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,-50%)';
          const ceiling = id === 'look-daybreak' ? innerHeight * 0.21 : 54;
          const radius = Math.min(ceiling, Math.max(22, p.radius));
          node.style.setProperty('--touch-size', Math.round(radius * 2) + 'px');
        }
      }),
    [id],
  );
  const groupFocus = whaleList ? pod : diving && selected >= 0 ? activePod : undefined;
  const focusedSlot = whaleList || selected >= 0 ? cursor - start : -1;
  useLayoutEffect(() => {
    updateCollection(
      id,
      {
        start,
        count: end - start,
        total: count,
        focus: focusedSlot,
        hover: quiet || catalogOpen || hover < start || hover >= end ? -1 : hover - start,
        chapter: group,
        chapters: groups.length,
        section,
        groupFocus,
        motifs,
      },
      fromScene,
    );
  }, [
    id,
    start,
    end,
    count,
    focusedSlot,
    hover,
    group,
    groups.length,
    quiet,
    catalogOpen,
    motifs,
    section,
    groupFocus,
  ]);
  useEffect(() => {
    if (!selectedCard || quiet || catalogOpen || letterOpen) return;
    const button = focusRef.current;
    const controls = button?.closest<HTMLElement>('.landscape-controls');
    const sheet = button?.closest('.scene-reading');
    if (!button || !sheet) return;
    // During a crossing the controls are inert. The article may have
    // arrived first. Focus it when it is usable, preserving focus inside.
    const focus = () => {
      if (!controls?.inert && !sheet.contains(document.activeElement)) button.focus({ preventScroll: true });
    };
    focus();
    if (!controls) return;
    const observer = new MutationObserver(focus);
    observer.observe(controls, { attributes: true, attributeFilter: ['inert'] });
    return () => observer.disconnect();
  }, [selectedCard, quiet, catalogOpen, letterOpen]);
  useEffect(() => {
    if (!count || quiet || letterOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        document.querySelector('dialog[open],[role="dialog"][data-state="open"]') ||
        document.querySelector('.landscape-controls[inert], .scene-reading[inert]')
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest('input,textarea,select,video,audio,[contenteditable=true],[role=slider],.snav') &&
        !(e.key === 'Escape' && e.target.matches('.train-scrub'))
      )
        return;
      if (e.key === 'Escape' && selected >= 0) {
        e.preventDefault();
        close();
        return;
      }
      if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        showCatalog();
        return;
      }
      if (selected >= 0 && ['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
        const content = focusRef.current?.closest('.scene-reading')?.querySelector<HTMLElement>('.note-body');
        if (content && !content.contains(document.activeElement)) {
          e.preventDefault();
          const shift = e.key.startsWith('Page') ? content.clientHeight * 0.84 : 46;
          content.scrollTop =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? content.scrollHeight
                : content.scrollTop + (e.key.endsWith('Up') ? -shift : shift);
        }
        return;
      }
      if (selected >= 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        choose(offsetBy(selected, e.key === 'ArrowRight' ? 1 : -1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!count) return null;
  const name = surface
    ? t('worlds.voyage.diveToRead')
    : (indexName ?? (look ? lookLabel(look, locale, 'carrier') : t('worlds.carrier.' + place)));
  const outside = (event: React.PointerEvent<HTMLDialogElement>) => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      event.currentTarget.close();
  };
  const renderPath = ({ next, back, caption }: (typeof paths)[number], onPaper = false) => {
    const dest = next.scene;
    if (!isCollectionPlace(dest)) return null;
    const ref = referenceId(next.reference);
    // Public picks for people and references share their historical
    // keys with the clock. A linked object belongs to the stars or the
    // library, even on a fresh visit with no in-tab cue.
    const localIndex = cards.findIndex((c) => visitorKey(c) === ref);
    const sibling = studio && localIndex >= 0 ? cards[localIndex] : undefined;
    const local = dest === place && localIndex >= 0;
    const where: ReadingRoom =
      (sibling ? { place, look } : plan?.route(ref, { place: dest })) ??
      (trial
        ? { place: dest }
        : local
          ? { place, look }
          : dest === 'saturn'
            ? { place: 'saturn', look: 'look-stars' }
            : dest === 'blackhole'
              ? { place: 'valley', look: 'look-forest' }
              : { place: dest });
    const destination = where.look ? lookLabel(where.look, locale, 'title') : t('worlds.places.' + where.place);
    const label = sibling
      ? t('worlds.studio.select', {
          index: localIndex + 1,
          title: previewLine(sibling.title, t('worlds.kinds.' + sibling.reference.kind)),
        })
      : t(back ? 'worlds.studio.backTo' : 'worlds.studio.goTo', { name: destination });
    const content = (
      <>
        {onPaper && <SceneMark place={where.place} look={where.look} />}
        <small>
          {back ? <ArrowLeft size={14} aria-hidden /> : <ArrowRight size={14} aria-hidden />}
          {label}
        </small>
        <span>{caption}</span>
      </>
    );
    if (localIndex >= 0 && (sameRoom(where, { place, look }) || (trial && dest === place)))
      return (
        <button
          type="button"
          key={stopKey(next)}
          onClick={() => {
            branchesRef.current?.close();
            if (letterRef.current?.open) letterRef.current.close();
            choose(localIndex);
          }}
        >
          {content}
        </button>
      );
    return (
      <LocaleLink
        key={stopKey(next)}
        {...(trial ? trialLink(dest, sample) : { to: landscapeHref(where.place, edition, where.look) })}
        onClick={(e) => {
          if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          branchesRef.current?.close();
          if (letterRef.current?.open) letterRef.current.close();
          guideTo(trial ? trialKey(dest) : focusKey(where, edition), ref);
        }}
      >
        {content}
      </LocaleLink>
    );
  };
  return (
    <div className="collection" inert={quiet} data-active={!!current} data-count={count} data-chapter={group}>
      <div className="collection-targets" inert={!!current}>
        {pods.map((range, index) => (
          <button
            key={'group' + range.start}
            type="button"
            className="collection-target whale-sections"
            data-whale={index}
            aria-haspopup={range.end - range.start > 1 ? 'dialog' : undefined}
            aria-label={
              t('worlds.voyage.openWhale', { name: podLabel(index), amount: range.end - range.start }) +
              ' · ' +
              cards[range.start].title
            }
            ref={(el) => {
              if (el) pinsRef.current.set('group' + index, el);
              else pinsRef.current.delete('group' + index);
            }}
            onClick={() => openPod(index)}
          >
            <span>
              <BookOpen size={13} aria-hidden />
              <b>{podLabel(index)}</b>
              <em>{cards[range.start].title}</em>
              {range.end - range.start > 1 && <small>{range.end - range.start}</small>}
            </span>
          </button>
        ))}
        {[...cards.slice(start, end).map((_, i) => start + i), ...further].map((index, position) => {
          const card = cards[index];
          const near = index >= start && index < end;
          const slot = near ? index - start : 'entry' + index;
          return (
            <button
              type="button"
              key={visitorKey(card)}
              data-slot={near ? slot : undefined}
              data-drift={!near ? index : undefined}
              data-rest={diving && position < 7 ? position : undefined}
              data-color={diving ? index % 5 : undefined}
              ref={(el) => {
                if (el) pinsRef.current.set(slot, el);
                else pinsRef.current.delete(slot);
              }}
              aria-label={t('worlds.studio.select', { index: index + 1, title: card.title })}
              aria-pressed={index === selected}
              className="collection-target"
              data-inspecting={hover === index || undefined}
              onKeyDown={(e) => {
                if (
                  e.altKey ||
                  e.ctrlKey ||
                  e.metaKey ||
                  e.defaultPrevented ||
                  (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')
                )
                  return;
                e.preventDefault();
                openRef.current?.focus({ preventScroll: true });
                browse(offsetBy(index, e.key === 'ArrowRight' ? 1 : -1));
              }}
              onPointerMove={(event) => {
                // A flying subject passing under a resting cursor must not
                // open a caption. Wait for intentional movement over it.
                if (event.pointerType !== 'touch' && !event.buttons && (event.movementX || event.movementY)) {
                  if (near) browse(index);
                  else setHover(index);
                }
              }}
              onPointerLeave={() => setHover(-1)}
              onFocus={(event) => {
                if (event.currentTarget.matches(':focus-visible')) {
                  if (near) browse(index);
                  else setHover(index);
                }
              }}
              onBlur={() => setHover(-1)}
              onClick={() => {
                restoreToBarRef.current = !near;
                choose(index);
              }}
            >
              <span className="cue-light" aria-hidden />
              {selected < 0 && (
                <span className="cue-caption" aria-hidden>
                  {card.title}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {onReadAlong &&
        !current &&
        !quiet &&
        !catalogOpen &&
        createPortal(
          <button
            type="button"
            className="season-reading"
            onClick={() => {
              if (!onReadAlong()) return;
              restoreToBarRef.current = true;
              choose(cursor);
            }}
          >
            <BookOpen size={18} strokeWidth={1.6} aria-hidden />
            <span>
              <small>
                {t('worlds.voyage.pauseToRead')} · {name}
              </small>
              <strong>{previewLine(cards[cursor].title, cards[cursor].label ?? name)}</strong>
            </span>
          </button>,
          document.body,
        )}
      {!current && (
        <ReadingBar
          name={diving ? podLabel(activePod) : name}
          cards={visibleCards}
          hasIndex={count > 1}
          cursor={cursor - first}
          openRef={openRef}
          point={(i) => point(first + i)}
          inspect={(i) => setHover(i < 0 ? -1 : first + i)}
          catalog={showCatalog}
          read={(i) => {
            restoreToBarRef.current = true;
            choose(first + i);
          }}
        />
      )}
      {current && selectedCard && (
        <article className="scene-reading" aria-label={selectedCard.title} data-kind={selectedCard.reference.kind}>
          <NoteSurface
            {...(paper
              ? { className: 'scene-note dw-root' }
              : { className: 'scene-note', radius: 24, enterWave: true, clickRefract: false, tone })}
          >
            <div className="scene-note-content">
              <div className="collection-meta">
                <span className="sr-only" aria-live="polite">
                  {selectedCard.title}
                </span>
                <SceneMark place={place} look={look} />
                <span>
                  {diving && podLabel(activePod) + ' · '}
                  {selectedCard.label ??
                    t(
                      trial
                        ? 'worlds.trial.sample'
                        : note
                          ? 'worlds.story.' + aspect
                          : 'worlds.kinds.' + selectedCard.reference.kind,
                    )}{' '}
                  {size > 1 && (
                    <small>
                      {String(selected - first + 1).padStart(2, '0')} / {String(size).padStart(2, '0')}
                    </small>
                  )}
                </span>
                {count > 1 && (
                  <button
                    className="open-edition-list"
                    type="button"
                    aria-label={t('worlds.voyage.index')}
                    aria-haspopup="dialog"
                    onClick={showCatalog}
                  >
                    <List size={17} />
                  </button>
                )}
                <button type="button" ref={focusRef} onClick={close} aria-label={t('worlds.walk.close')}>
                  <X size={17} />
                </button>
              </div>
              <ReadingBody
                turn={size > 1 ? (direction) => choose(offsetBy(selected, direction)) : undefined}
                key={visitorKey(selectedCard)}
                position={'note/' + visitorKey(selectedCard)}
                label={selectedCard.title}
                positions={positions}
              >
                {current.title && <h2>{current.title}</h2>}
                {moment ? (
                  <Suspense fallback={<output>{t('worlds.loading')}</output>}>
                    <SceneMoment entry={entry} />
                  </Suspense>
                ) : (
                  body && (
                    <p className={current.title ? '' : 'collection-phrase'}>
                      {selectedCard.section && !selectedCard.month ? selectedCard.summary : body}
                    </p>
                  )
                )}
                {selectedCard.month && <MonthTicket month={selectedCard.month} />}
                {paths.length > 0 && (
                  <div className="collection-route">
                    <nav className="collection-paths" aria-label={t('worlds.studio.paths')}>
                      {renderPath(paths[0])}
                    </nav>
                    {paths.length > 1 && (
                      <button
                        className="collection-branches"
                        type="button"
                        aria-haspopup="dialog"
                        title={t('worlds.studio.paths')}
                        aria-label={t('worlds.studio.paths') + ' · ' + paths.length}
                        onClick={() => branchesRef.current?.showModal()}
                      >
                        <GitBranch size={15} />
                        {paths.length}
                      </button>
                    )}
                  </div>
                )}
              </ReadingBody>
              <footer>
                {trial ? (
                  <span className="trial-note">{t('worlds.trial.isolated')}</span>
                ) : expandable ? (
                  <button
                    type="button"
                    ref={letterOpenerRef}
                    className="collection-source"
                    aria-haspopup="dialog"
                    onClick={() => {
                      setExpanded(true);
                      if (edition === 'private') letterRef.current?.showModal();
                    }}
                  >
                    <BookOpen size={16} />
                    {t(moment ? 'worlds.voyage.paperOn' : 'worlds.studio.more')}
                  </button>
                ) : (
                  <ReadSource place={place} look={look} edition={edition} card={selectedCard} />
                )}
                {expandable && edition === 'public' && (
                  <ReadSource place={place} look={look} edition={edition} card={selectedCard} />
                )}
                {size > 1 && (
                  <div>
                    <button
                      type="button"
                      aria-label={t('worlds.previous')}
                      title={openingLines(cards[offsetBy(selected, -1)].title)}
                      onClick={() => choose(offsetBy(selected, -1))}
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <button
                      type="button"
                      aria-label={t('worlds.next')}
                      title={openingLines(cards[offsetBy(selected, 1)].title)}
                      onClick={() => choose(offsetBy(selected, 1))}
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                )}
              </footer>
            </div>
          </NoteSurface>
        </article>
      )}
      {reading && edition === 'public' && (
        <Suspense fallback={<output className="scene-retry">{t('worlds.loading')}</output>}>
          <PublicReading
            entry={entry}
            name={name}
            cards={visibleCards}
            cursor={selected - first}
            positions={positions}
            close={() => setExpanded(false)}
            read={(index) => choose(first + index)}
            source={<ReadSource place={place} look={look} edition={edition} card={selectedCard} />}
          />
        </Suspense>
      )}
      {!trial && edition === 'private' && selectedCard && (
        <dialog
          className="personal-letter scene-paper"
          onPointerDown={outside}
          ref={letterRef}
          aria-label={t('worlds.studio.studioTitle')}
          onClose={() => {
            setExpanded(false);
            letterOpenerRef.current?.focus({ preventScroll: true });
          }}
        >
          <header>
            <button type="button" onClick={() => letterRef.current?.close()}>
              <ArrowLeft size={16} />
              {t('worlds.studio.return')}
            </button>
            <div className="letter-context">
              <SceneMark place={place} look={look} />
              <span>{name}</span>
            </div>
            <ReadSource place={place} look={look} edition={edition} card={selectedCard} />
          </header>
          {letterOpen && (
            <Suspense fallback={<output>{t('worlds.loading')}</output>}>
              <PrivateReading key={visitorKey(selectedCard)} card={selectedCard} positions={positions}>
                {!!paths.length && (
                  <footer className="personal-onward">
                    <h3>{t('worlds.studio.paths')}</h3>
                    <nav aria-label={t('worlds.studio.paths')}>
                      {paths.slice(0, 2).map((path) => renderPath(path, true))}
                    </nav>
                    {paths.length > 2 && (
                      <button type="button" aria-haspopup="dialog" onClick={() => branchesRef.current?.showModal()}>
                        <GitBranch size={15} aria-hidden />
                        {t('worlds.studio.paths')} · {paths.length}
                      </button>
                    )}
                  </footer>
                )}
              </PrivateReading>
            </Suspense>
          )}
        </dialog>
      )}
      {paths.length > 1 && (
        <dialog
          className="collection-sheet related-sheet"
          onPointerDown={outside}
          ref={branchesRef}
          aria-labelledby="collection-branches-title"
        >
          <header>
            <h2 id="collection-branches-title">
              {t('worlds.studio.paths')} <small>{paths.length}</small>
            </h2>
            <button type="button" aria-label={t('worlds.walk.close')} onClick={() => branchesRef.current?.close()}>
              <X size={18} />
            </button>
          </header>
          <nav className="collection-paths">{paths.map((path) => renderPath(path, true))}</nav>
        </dialog>
      )}
      <dialog
        ref={modalRef}
        aria-labelledby="collection-heading"
        className="collection-sheet index-sheet"
        data-whale-list={whaleList || undefined}
        onPointerDown={outside}
        onClose={() => {
          setCatalogOpen(false);
          if (pod >= 0) {
            setPod(-1);
            setFilter('');
          }
        }}
      >
        <header>
          <h2 id="collection-heading">
            <span>{whaleList ? podLabel(pod) : name}</span>
            <small aria-live="polite">
              {searchable && filter.trim() ? catalogRows.length + ' / ' : ''}
              {scope ? scope.end - scope.start : count}
            </small>
          </h2>
          <button type="button" aria-label={t('worlds.walk.close')} onClick={() => modalRef.current?.close()}>
            <X size={19} />
          </button>
        </header>
        {!whaleList && pods.length > 1 && (
          <fieldset className="pod-filter" aria-label={t('worlds.voyage.whaleIndex')}>
            <button type="button" aria-pressed={!scope} onClick={() => switchPod(-1)}>
              {t('worlds.voyage.allEntries')}
            </button>
            {pods.map((range, i) => (
              <button key={range.start} type="button" aria-pressed={pod === i} onClick={() => switchPod(i)}>
                {podLabel(i)} <small>{range.end - range.start}</small>
              </button>
            ))}
          </fieldset>
        )}
        {searchable && (
          <label className="collection-find">
            <Search size={16} />
            <input
              type="search"
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter' && catalogRows.length) {
                  e.preventDefault();
                  choose(catalogRows[0].i);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  modalRef.current?.querySelector<HTMLButtonElement>('.collection-row')?.focus();
                }
              }}
              placeholder={t('worlds.studio.search')}
              aria-label={t('worlds.studio.search')}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                const list = modalRef.current?.querySelector('.collection-sheet-list');
                if (list) list.scrollTop = 0;
              }}
            />
          </label>
        )}
        <div className="collection-sheet-list">
          {catalogOpen &&
            catalogRows.map(({ c, i }) => (
              <button
                type="button"
                key={visitorKey(c)}
                className="collection-row"
                onKeyDown={(e) => {
                  const el = e.target;
                  if (!(el instanceof HTMLButtonElement)) return;
                  const next =
                    e.key === 'ArrowUp'
                      ? el.previousElementSibling
                      : e.key === 'ArrowDown'
                        ? el.nextElementSibling
                        : null;
                  if (next instanceof HTMLElement) {
                    e.preventDefault();
                    next.focus();
                  } else if (e.key === 'ArrowUp') modalRef.current?.querySelector('input')?.focus();
                }}
                aria-current={i === cursor ? 'true' : undefined}
                onClick={() => choose(i)}
              >
                {whaleList ? (
                  <>
                    <span className="whale-entry">
                      <strong>{c.title}</strong>
                      {c.summary && c.summary !== c.title && <small>{openingLines(c.summary)}</small>}
                    </span>
                    {!trial && <small>{c.label ?? t('worlds.kinds.' + c.reference.kind)}</small>}
                    <ChevronRight size={16} aria-hidden />
                  </>
                ) : (
                  <>
                    <small>{String(i + 1).padStart(2, '0')}</small>
                    <span>{c.title}</span>
                    <small>
                      {c.label && !c.title.includes(c.label)
                        ? c.label
                        : t(trial ? 'worlds.trial.sample' : 'worlds.kinds.' + c.reference.kind)}
                    </small>
                  </>
                )}
              </button>
            ))}
          {!catalogRows.length && <p>{t('worlds.studio.none')}</p>}
          {older && !scope && (
            <LocaleLink className="collection-earlier" to={older}>
              {t('worlds.voyage.older')}
              <ArrowUpRight size={15} />
            </LocaleLink>
          )}
        </div>
        {onSwim && scope && selected < 0 && (!searchable || !filter.trim()) && (
          <button
            className="follow-school"
            type="button"
            onClick={() => {
              modalRef.current?.close();
              openRef.current?.focus({ preventScroll: true });
              if (!onSwim()) return;
              if (cursor < scope.start || cursor >= scope.end) point(scope.start);
              setFollowPod(true);
            }}
          >
            {t('worlds.voyage.swimWith', { amount: scope.end - scope.start })}
            <ArrowRight size={16} aria-hidden />
          </button>
        )}
      </dialog>
    </div>
  );
}
