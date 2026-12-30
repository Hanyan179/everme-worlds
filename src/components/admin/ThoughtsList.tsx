import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from './adminToast';
import type { AdminThoughtListItem, ThoughtSelection } from '@everme/api-types';
import { adminThoughtsListQueryOptions, publishThoughtSelection, type AdminThoughtScope } from '@/data/adminData';
import { useConfirm } from '@/hooks/useConfirm';
import { useAdminT } from '@/i18n/admin-i18n';
import { thoughtLine } from '@/lib/thoughtRef';
import type { Thought } from '@/types/thought';
import ContentOriginBadge from '@/components/common/ContentOriginBadge';
import {
  AdminAlertDialog,
  AdminAlertDialogAction,
  AdminAlertDialogCancel,
  AdminAlertDialogContent,
  AdminAlertDialogDescription,
  AdminAlertDialogFooter,
  AdminAlertDialogHeader,
  AdminAlertDialogTitle,
  AdminButton,
  AdminCheckbox,
  AdminInput,
  AdminTabs,
} from './AdminGlass';
import { AdminSelect } from './AdminFields';
import AdminLoading from './AdminLoading';
import { SectionHead } from './AdminPage';
import { formatWhen } from './adminFormat';

const MAX_SELECTION = 1000;
const PAGE_SIZES = [20, 50, 100];

interface Props {
  recycle?: boolean;
  editingId?: number;
  busy: boolean;
  onEdit: (thought: Thought) => void | Promise<boolean>;
  onChangePublication: (thought: Thought) => Promise<boolean>;
  onRemove: (thought: Thought) => Promise<boolean>;
  onRefresh: () => void;
}

export function ThoughtsList({
  recycle = false,
  editingId,
  busy,
  onEdit,
  onChangePublication,
  onRemove,
  onRefresh,
}: Props) {
  const { confirm, confirmDialog } = useConfirm();
  const { t } = useAdminT();
  const [scope, setScope] = useState<AdminThoughtScope>('draft');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState(() => new Map<number, number>());
  const [confirmation, setConfirmation] = useState<ThoughtSelection[] | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Thought | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState('');
  const headingRef = useRef<HTMLElement>(null);
  const publishButtonRef = useRef<HTMLButtonElement>(null);
  const list = useQuery(adminThoughtsListQueryOptions(scope, page, pageSize));
  const currentPage = list.isPlaceholderData ? undefined : list.data?.page;
  const thoughts = list.data?.thoughts ?? [];
  const total = list.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const selectable = thoughts.filter((item) => item.id !== editingId);
  const checked = selectable.filter((item) => selected.has(item.id)).length;
  const locked = busy || publishing;
  const rowsLocked = locked || list.isPlaceholderData;

  function toggle(items: AdminThoughtListItem[], add: boolean) {
    const next = new Map(selected);
    for (const item of items) {
      if (add) {
        // Keep the revision reviewed when first selected, even after refetching a page.
        if (!next.has(item.id)) next.set(item.id, item.revision);
      } else {
        next.delete(item.id);
      }
    }
    if (next.size > MAX_SELECTION) {
      setNotice(t('thoughts.batch.limit', { count: MAX_SELECTION }));
      return;
    }
    setSelected(next);
    setNotice('');
  }

  function changeScope(value: AdminThoughtScope) {
    if (scope === value) return;
    setScope(value);
    setPage(1);
    setSelected(new Map());
    setNotice('');
  }

  async function publishOne(item: AdminThoughtListItem) {
    if (await onChangePublication(item)) toggle([item], false);
  }

  async function publishBatch() {
    if (!confirmation || locked) return;
    setPublishing(true);
    try {
      const outcome = await publishThoughtSelection({ items: confirmation }, confirm);
      if (outcome.kind === 'cancelled') return;
      if (outcome.kind === 'changed') {
        setSelected((previous) => {
          const next = new Map(previous);
          outcome.ids.forEach((id) => next.delete(id));
          return next;
        });
        setNotice(t('thoughts.batch.changed', { count: outcome.ids.length }));
      } else {
        setSelected(new Map());
        setNotice('');
        const { published, already_published: already } = outcome.result;
        toast.success(
          t('thoughts.batch.success', { count: published }) +
            (already ? ' ' + t('thoughts.batch.already', { count: already }) : ''),
        );
      }
      onRefresh();
    } catch {
      setNotice(t('thoughts.batch.failed'));
    } finally {
      setConfirmation(null);
      setPublishing(false);
    }
  }

  function navigate(next: number, fromBottom = false) {
    setPage(next);
    if (fromBottom) {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView({ block: 'start' });
    }
  }

  return (
    <section ref={headingRef} tabIndex={-1} aria-labelledby="th-list-h" className="adm-th-library">
      {confirmDialog}
      <SectionHead id="th-list-h">{t('thoughts.listHead')}</SectionHead>
      <AdminTabs
        aria-label={t('thoughts.listHead')}
        size="sm"
        value={scope}
        onValueChange={(value) => {
          if (!locked) changeScope(value);
        }}
        options={[
          { value: 'draft', label: t('thoughts.private') },
          { value: 'published', label: t('thoughts.public') },
        ]}
      />
      {list.data && (
        <div className="adm-th-list-controls">
          <span className="adm-meta">{t('thoughts.batch.total', { count: total })}</span>
          <AdminSelect
            size="sm"
            label={t('thoughts.batch.pageSize')}
            value={String(pageSize)}
            options={PAGE_SIZES.map((n) => ({ value: String(n), label: t('thoughts.batch.perPage', { count: n }) }))}
            disabled={locked}
            onChange={(value) => {
              setPageSize(Number(value));
              setPage(1);
            }}
          />
          {lastPage > 1 && <PageControls page={currentPage ?? page} last={lastPage} disabled={locked} go={navigate} />}
        </div>
      )}
      {scope === 'draft' && (thoughts.length > 0 || selected.size > 0) && (
        <div className="adm-th-batch-bar">
          <label className="adm-th-check-label">
            <AdminCheckbox
              checked={selectable.length > 0 && checked === selectable.length}
              indeterminate={checked > 0 && checked < selectable.length}
              disabled={rowsLocked || selectable.length === 0}
              onCheckedChange={(next) => toggle(selectable, next)}
            />
            {t('thoughts.batch.selectPage')}
          </label>
          <output className="adm-meta">{t('thoughts.batch.selected', { count: selected.size })}</output>
          {selected.size > 0 && (
            <AdminButton
              size="sm"
              disabled={locked}
              onClick={() => {
                setSelected(new Map());
                setNotice('');
              }}
            >
              {t('thoughts.batch.clear')}
            </AdminButton>
          )}
          <AdminButton
            variant="primary"
            size="sm"
            ref={publishButtonRef}
            disabled={rowsLocked || selected.size === 0}
            onClick={() => setConfirmation(Array.from(selected, ([id, revision]) => ({ id, revision })))}
          >
            {t('thoughts.batch.publish')}
          </AdminButton>
        </div>
      )}
      {notice && (
        <p className="adm-form-note" role="alert">
          {notice}
        </p>
      )}
      {list.isError ? (
        <div className="adm-th-list-controls" role="alert">
          {t('thoughts.batch.loadFailed')}
          <AdminButton onClick={() => void list.refetch()}>{t('thoughts.batch.retry')}</AdminButton>
        </div>
      ) : list.isPending ? (
        <AdminLoading label={t('thoughts.loadingThoughts')} />
      ) : thoughts.length === 0 ? (
        <p className="adm-empty">{t('thoughts.empty')}</p>
      ) : (
        <ul className="adm-th-list" aria-busy={list.isPlaceholderData}>
          {thoughts.map((th) => {
            const line = thoughtLine(th);
            return (
              <li
                id={`update-${th.id}`}
                key={th.id}
                className="adm-row"
                data-editing={editingId === th.id || undefined}
                data-selected={selected.has(th.id) || undefined}
              >
                {scope === 'draft' && (
                  <span className="adm-th-row-check">
                    <AdminCheckbox
                      size="sm"
                      checked={selected.has(th.id)}
                      aria-label={t('thoughts.batch.selectRow', { title: line })}
                      disabled={rowsLocked || editingId === th.id}
                      onCheckedChange={(checked) => toggle([th], checked)}
                    />
                  </span>
                )}
                <span className="adm-row-main">
                  <span className="adm-row-title">{line}</span>
                  <span className="adm-meta adm-th-row-details">
                    {th.content_origin && (
                      <ContentOriginBadge
                        origin={th.content_origin}
                        label={t(`origin.platform.${th.content_origin.platform}`)}
                      />
                    )}
                    <span>
                      {[
                        formatWhen(th.created_at, 'MM.dd'),
                        th.category,
                        ...th.tags.map((tag) => `#${tag}`),
                        `♡ ${th.likes}`,
                        th.comment_count ? t('thoughts.rowComments', { count: th.comment_count }) : null,
                        th.edited ? t('thoughts.edited') : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </span>
                <span className="adm-row-actions">
                  <AdminButton
                    size="sm"
                    disabled={rowsLocked || editingId === th.id}
                    onClick={() => void publishOne(th)}
                  >
                    {t(th.status === 'published' ? 'thoughts.withdraw' : 'thoughts.publish')}
                  </AdminButton>
                  {th.status === 'published' && (
                    <AdminButton asChild size="sm" variant="ghost" iconOnly>
                      <a
                        href={`/thinking/${th.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t('thoughts.viewOnSite', { title: line })}
                      >
                        ↗
                      </a>
                    </AdminButton>
                  )}
                  <AdminButton
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={t('thoughts.editRow', { title: line })}
                    disabled={rowsLocked}
                    onClick={() => {
                      void Promise.resolve(onEdit(th)).then((opened) => {
                        if (opened !== false) toggle([th], false);
                      });
                    }}
                  >
                    {t('thoughts.editShort')}
                  </AdminButton>
                  <AdminButton
                    type="button"
                    size="sm"
                    variant="destructive"
                    aria-label={t(recycle ? 'thoughts.trashRow' : 'thoughts.deleteRow', { title: line })}
                    disabled={rowsLocked || editingId === th.id}
                    onClick={() => setDeleteTarget(th)}
                  >
                    {t(recycle ? 'thoughts.trashShort' : 'thoughts.deleteShort')}
                  </AdminButton>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {lastPage > 1 && list.data && (
        <div className="adm-th-list-footer">
          <PageControls
            page={currentPage ?? page}
            last={lastPage}
            disabled={locked}
            go={(next) => navigate(next, true)}
          />
        </div>
      )}
      <AdminAlertDialog
        open={!!confirmation}
        onOpenChange={(open) => {
          if (!open && !publishing) setConfirmation(null);
        }}
      >
        <AdminAlertDialogContent
          finalFocus={() => {
            const target = publishButtonRef.current;
            if (target && !target.disabled) return target;
            return headingRef.current ?? undefined;
          }}
        >
          <AdminAlertDialogHeader>
            <AdminAlertDialogTitle>
              {t('thoughts.batch.confirm', { count: confirmation?.length ?? 0 })}
            </AdminAlertDialogTitle>
            <AdminAlertDialogDescription>{t('thoughts.batch.visibility')}</AdminAlertDialogDescription>
          </AdminAlertDialogHeader>
          <AdminAlertDialogFooter>
            <AdminAlertDialogCancel disabled={publishing}>{t('thoughts.cancel')}</AdminAlertDialogCancel>
            <AdminAlertDialogAction disabled={locked} action={publishBatch}>
              {t(publishing ? 'thoughts.batch.publishing' : 'thoughts.batch.action')}
            </AdminAlertDialogAction>
          </AdminAlertDialogFooter>
        </AdminAlertDialogContent>
      </AdminAlertDialog>
      <AdminAlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AdminAlertDialogContent>
          <AdminAlertDialogHeader>
            <AdminAlertDialogTitle>
              {t(recycle ? 'thoughts.trashTitle' : 'thoughts.confirmTitle')}
            </AdminAlertDialogTitle>
            <AdminAlertDialogDescription>
              {t(recycle ? 'thoughts.trashBody' : 'thoughts.confirmBody', {
                title: deleteTarget ? thoughtLine(deleteTarget) : '',
              })}
            </AdminAlertDialogDescription>
          </AdminAlertDialogHeader>
          <AdminAlertDialogFooter>
            <AdminAlertDialogCancel>{t('thoughts.keep')}</AdminAlertDialogCancel>
            <AdminAlertDialogAction
              variant="destructive"
              action={async () => {
                const target = deleteTarget;
                if (!target) return;
                const removed = await onRemove(target);
                if (removed)
                  setSelected((previous) => {
                    const next = new Map(previous);
                    next.delete(target.id);
                    return next;
                  });
              }}
            >
              {t(recycle ? 'resources.trash' : 'thoughts.confirmDelete')}
            </AdminAlertDialogAction>
          </AdminAlertDialogFooter>
        </AdminAlertDialogContent>
      </AdminAlertDialog>
    </section>
  );
}

function PageControls({
  page,
  last,
  go,
  disabled,
}: {
  page: number;
  last: number;
  go: (page: number) => void;
  disabled: boolean;
}) {
  const { t } = useAdminT();
  function jump(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = Number(new FormData(event.currentTarget).get('page'));
    if (Number.isInteger(number) && number >= 1 && number <= last) go(number);
  }
  return (
    <form className="adm-th-pager" onSubmit={jump} aria-label={t('thoughts.batch.paging')}>
      <AdminButton
        size="sm"
        iconOnly
        aria-label={t('thoughts.batch.previous')}
        disabled={disabled || page <= 1}
        onClick={() => go(page - 1)}
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </AdminButton>
      <AdminInput
        size="sm"
        key={page}
        type="number"
        name="page"
        min={1}
        max={last}
        step={1}
        required
        inputMode="numeric"
        defaultValue={page}
        disabled={disabled}
        aria-label={t('thoughts.batch.jump')}
      />
      <span className="adm-meta" aria-label={t('thoughts.batch.pageOf', { page, last })}>
        / {last}
      </span>
      <AdminButton type="submit" size="sm" disabled={disabled}>
        {t('thoughts.batch.go')}
      </AdminButton>
      <AdminButton
        size="sm"
        iconOnly
        aria-label={t('thoughts.batch.next')}
        disabled={disabled || page >= last}
        onClick={() => go(page + 1)}
      >
        <ChevronRight size={16} aria-hidden="true" />
      </AdminButton>
    </form>
  );
}
