import { useImperativeHandle, type Ref, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownUp, ChevronLeft, ChevronRight, ScanEye } from 'lucide-react';
import type { WorldStop } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { useLocaleNavigate } from '@/hooks/useLocale';
import { type CollectionEdition, isCollectionPlace, landscapeHref } from '@/lib/worlds';
import { referenceId, stopKey } from '@/lib/landscapeCollection';
import { guideTo } from '@/store/landscapeCollection';
import { AdminSelect } from './AdminFields';
import {
  AdminButton,
  AdminInput,
  AdminDialog,
  AdminDialogContent,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminDialogDescription,
  AdminDialogFooter,
} from './AdminGlass';
import { RowActions } from './pageEditorKit';

const pageSize = 24;
// A one-time ordinal lets the editor return from a rehearsal. Never persist the source or its title.
const lastVisit = new Map<string, { position: number; time: number }>();
interface Row {
  key: string;
  i: number;
  label: string;
  start?: WorldStop;
  next?: WorldStop;
}
export interface SceneOrderHandle {
  reveal: (key: string) => void;
}
interface Props<T extends Row> {
  ref?: Ref<SceneOrderHandle>;
  id: string;
  rows: T[];
  total: number;
  revision: number;
  edition: CollectionEdition;
  dirty: boolean;
  preview: boolean;
  locate?: (key: string) => void;
  reorder: (from: number, to: number) => void;
  remove: (row: T) => void;
  children: (row: T, move: (to: number) => void) => ReactNode;
}
export default function SceneOrder<T extends Row>({
  ref,
  id,
  rows,
  total,
  revision,
  edition,
  dirty,
  preview,
  locate,
  reorder,
  remove,
  children,
}: Props<T>) {
  const { t } = useAdminT();
  const navigate = useLocaleNavigate();
  const listRef = useRef<HTMLOListElement>(null);
  const [returnTo] = useState(() => {
    const prior = lastVisit.get(id);
    return prior && Date.now() - prior.time < 1800000 ? prior.position : -1;
  });
  const [ordinal, setOrdinal] = useState(returnTo);
  const [marked, setMarked] = useState('');
  useImperativeHandle(
    ref,
    () => ({
      reveal(key) {
        setMarked(key);
        const row = rows.find((r) => r.key === key);
        if (!row) return;
        setOrdinal(row.i);
        // Keep the editor's scroll position while revealing a selected object in its own list.
        requestAnimationFrame(() => {
          const list = listRef.current;
          const item = list?.querySelector<HTMLElement>(`[data-order="${row.i + 1}"]`);
          if (!list || !item) return;
          const outer = list.getBoundingClientRect(),
            inner = item.getBoundingClientRect();
          if (inner.top < outer.top) list.scrollTop += inner.top - outer.top;
          else if (inner.bottom > outer.bottom) list.scrollTop += inner.bottom - outer.bottom;
        });
      },
    }),
    [rows],
  );
  const [target, setTarget] = useState<{ key: string; revision: number; i: number } | null>(null);
  const [value, setValue] = useState('');
  const ordered = target && rows.find((r) => r.key === target.key);
  const stale = target && (!ordered || target.revision !== revision || target.i !== ordered.i);
  const destination = Number(value) - 1;
  const valid =
    !!ordered &&
    !stale &&
    Number.isSafeInteger(destination) &&
    destination >= 0 &&
    destination < total &&
    destination !== ordered.i;
  const pageCount = Math.ceil(rows.length / pageSize);
  const offset = Math.max(
    0,
    rows.findIndex((r) => r.i === ordinal),
  );
  const page = Math.floor(offset / pageSize);
  const current = rows.slice(page * pageSize, (page + 1) * pageSize);
  const seek = (to: number) => {
    if (to < 0 || to >= pageCount) return;
    const row = rows[to * pageSize];
    setOrdinal(row.i);
    listRef.current?.scrollTo({ top: 0 });
  };
  const focus = (i: number) => {
    const node = listRef.current?.querySelector<HTMLElement>('[data-order="' + (i + 1) + '"]');
    if (!node) return;
    node.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    node.querySelector<HTMLElement>('.scene-position, .scene-rehearse')?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (returnTo < 0) return;
    lastVisit.delete(id);
    focus(returnTo);
  }, [returnTo, id]);
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= total) return;
    reorder(from, to);
    setOrdinal(to);
    requestAnimationFrame(() => focus(to));
  };
  const visit = ({ start, next, i }: T) => {
    if (!start || !isCollectionPlace(start.scene) || dirty) return;
    lastVisit.clear();
    lastVisit.set(id, { position: i, time: Date.now() });
    guideTo(start.scene + edition, referenceId(start.reference), next ? stopKey(next) : undefined);
    void navigate(landscapeHref(start.scene, edition));
  };
  return (
    <>
      {pageCount > 1 && (
        <div className="curation-pages">
          <AdminButton
            size="sm"
            variant="ghost"
            iconOnly
            disabled={page === 0}
            aria-label={t('profile.worlds.rank.previous')}
            onClick={() => seek(page - 1)}
          >
            <ChevronLeft size={15} />
          </AdminButton>
          <AdminSelect
            label={t('profile.worlds.rank.range')}
            value={String(page)}
            onChange={(p) => seek(Number(p))}
            options={Array.from({ length: pageCount }, (_, i) => ({
              value: String(i),
              label: i * pageSize + 1 + '–' + Math.min(rows.length, (i + 1) * pageSize) + ' / ' + rows.length,
            }))}
          />
          <AdminButton
            size="sm"
            variant="ghost"
            iconOnly
            disabled={page === pageCount - 1}
            aria-label={t('profile.worlds.rank.next')}
            onClick={() => seek(page + 1)}
          >
            <ChevronRight size={15} />
          </AdminButton>
        </div>
      )}
      <ol ref={listRef} className="place-curation-list">
        {current.map((row) => {
          const { i, key, label } = row;
          const index = String(i + 1).padStart(2, '0');
          return (
            <li
              key={key}
              className="adm-row"
              data-order={i + 1}
              aria-current={locate && marked === key ? true : undefined}
            >
              {!preview && total > 1 ? (
                <AdminButton
                  variant="ghost"
                  size="sm"
                  className="scene-position"
                  title={t('profile.worlds.rank.move')}
                  aria-label={t('profile.worlds.rank.move') + ' · ' + index + ' · ' + label}
                  onClick={() => {
                    setTarget({ key, revision, i });
                    setValue(String(i + 1));
                  }}
                >
                  <span className="place-row-index">{index}</span>
                  <ArrowDownUp size={13} aria-hidden />
                </AdminButton>
              ) : (
                <span className="adm-meta place-row-index">{index}</span>
              )}
              {children(row, (to) => move(i, to))}
              {(locate !== undefined || !dirty) && row.start && (
                <AdminButton
                  size="sm"
                  variant="ghost"
                  className="scene-rehearse"
                  title={t(locate ? 'profile.worlds.layout.locate' : 'profile.worlds.rank.view')}
                  aria-label={t(locate ? 'profile.worlds.layout.locate' : 'profile.worlds.rank.view') + ' · ' + label}
                  onClick={() => (locate ? locate(row.key) : visit(row))}
                >
                  <ScanEye size={15} aria-hidden />
                  {t(locate ? 'profile.worlds.layout.short' : 'profile.worlds.rank.short')}
                </AdminButton>
              )}
              {!preview && (
                <RowActions
                  name={label}
                  index={i}
                  length={total}
                  onMove={(by) => move(i, i + by)}
                  onRemove={() => remove(row)}
                />
              )}
            </li>
          );
        })}
      </ol>
      <AdminDialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
      >
        <AdminDialogContent size="sm">
          <AdminDialogHeader>
            <AdminDialogTitle>{t('profile.worlds.rank.move')}</AdminDialogTitle>
            <AdminDialogDescription>{ordered?.label ?? t('profile.unavailable')}</AdminDialogDescription>
          </AdminDialogHeader>
          <form
            className="curation-position"
            onSubmit={(e) => {
              e.preventDefault();
              if (!valid) return;
              setTarget(null);
              move(ordered.i, destination);
            }}
          >
            <label className="adm-field">
              <span className="adm-caps">{t('profile.worlds.rank.to', { count: total })}</span>
              <AdminInput
                type="number"
                min={1}
                max={total}
                step={1}
                inputMode="numeric"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onFocus={(e) => e.target.select()}
              />
            </label>
            {stale && (
              <p className="adm-meta" role="alert">
                {t('profile.worlds.paths.stale')}
              </p>
            )}
            <AdminDialogFooter>
              <AdminButton type="button" variant="ghost" onClick={() => setTarget(null)}>
                {t('profile.worlds.cancel')}
              </AdminButton>
              <AdminButton variant="primary" type="submit" disabled={!valid}>
                {t('profile.worlds.rank.apply')}
              </AdminButton>
            </AdminDialogFooter>
          </form>
        </AdminDialogContent>
      </AdminDialog>
    </>
  );
}
