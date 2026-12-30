import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { FilmPlan, FilmReview, FilmScene, FilmSource } from '@everme/api-types';
import { ArrowUpRight, Clapperboard, GitFork, LockKeyhole, Plus, RefreshCw } from 'lucide-react';
import { sceneNameIn } from '@/lib/evermeWorld';
import { useAuth } from '@/contexts/auth';
import { filmBoardQuery } from '@/data/studio';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminBadge, AdminButton, AdminRowButton, AdminSearchInput, AdminTabs } from './AdminGlass';
import { AdminSelect } from './AdminFields';
import { PageHead } from './AdminPage';
import AdminLoading from './AdminLoading';
import AdminLoadError from './AdminLoadError';
import FilmEditor from './FilmEditor';
import FilmScreening from './FilmScreening';
import { FilmSourceMap } from './FilmSourceMap';
import {
  clockLabel,
  draft,
  issueCount,
  landscapeShot,
  locationOf,
  origins,
  posterFor,
  sourceGroups,
  timings,
  withSource,
} from './sceneFilm';
import { sceneHref } from './sceneDraft';
import './SceneFilms.css';

interface Props {
  id?: string;
  view?: 'sources';
}

export default function SceneFilms({ id, view }: Props) {
  const { user, isOwner, loading } = useAuth();
  const { t } = useAdminT();
  if (loading) return <AdminLoading page />;
  if (!isOwner || !user)
    return (
      <div className="adm-page" role="alert">
        {t('projects.ownerOnly')}
      </div>
    );
  return <Board key={[user.id, id, view].join('/')} id={id} view={view} />;
}
function Board({ id, view }: Props) {
  const { t } = useAdminT();
  const navigate = useNavigate();
  const query = useQuery(filmBoardQuery);
  const [editing, setEditing] = useState<FilmPlan>();
  const data = query.data;
  const bank = useMemo(() => sourceGroups(data?.scenes ?? []), [data?.scenes]);
  const refresh = () => query.refetch();
  const go = (target?: string, tab?: 'sources') =>
    void navigate({ to: '/admin/scene-films', search: { id: target, view: tab } });
  if (query.isPending) return <AdminLoading page />;
  if (!data || (query.isError && !editing))
    return <AdminLoadError title={t('film.title')} retry={refresh} busy={query.isFetching} />;
  const { films, scenes } = data;
  const current = id ? films.find((f) => f.plan.id === id) : films[0];
  if (editing)
    return (
      <FilmEditor
        initial={editing}
        scenes={scenes}
        onCancel={() => setEditing(undefined)}
        refresh={refresh}
        refreshing={query.isFetching}
        onSaved={(key) => {
          setEditing(undefined);
          go(key);
        }}
      />
    );
  const create = () => setEditing(draft());
  return (
    <div className="adm-page cine">
      <PageHead
        title={t('film.title')}
        latin=""
        meta={
          <span className="cine-inline">
            <LockKeyhole size={13} aria-hidden />
            {t('studio.onlyMe')}
          </span>
        }
        actions={
          <>
            <AdminTabs
              size="sm"
              aria-label={t('film.title')}
              value={view ?? 'films'}
              options={[
                { value: 'films', label: t('film.queue', { count: films.length }) },
                { value: 'sources', label: t('film.library', { count: bank.length }) },
              ]}
              onValueChange={(k) => go(id, k === 'sources' ? 'sources' : undefined)}
            />
            <AdminButton
              iconOnly
              title={t('film.refresh')}
              aria-label={t('film.refresh')}
              loading={query.isFetching}
              onClick={() => void refresh()}
            >
              <RefreshCw size={16} />
            </AdminButton>
            <AdminButton variant="primary" onClick={create}>
              <Plus size={16} />
              {t('film.new')}
            </AdminButton>
          </>
        }
      />
      {view === 'sources' ? (
        <SourceList
          bank={bank}
          scenes={scenes}
          onCreate={(source, choices) =>
            setEditing({ ...draft(), shots: choices.map((s) => withSource(landscapeShot(s), s, source)) })
          }
        />
      ) : !films.length ? (
        <section className="adm-sheet cine-empty">
          <Clapperboard size={28} aria-hidden />
          <h2>{t('film.empty')}</h2>
          <div className="cine-inline">
            <AdminButton onClick={() => go(undefined, 'sources')}>{t('film.fromSource')}</AdminButton>
            <AdminButton variant="primary" onClick={create}>
              {t('film.fromScene')}
            </AdminButton>
          </div>
        </section>
      ) : (
        <div className="cine-work">
          <Queue films={films} active={current?.plan.id} choose={go} />
          {current ? (
            <FilmScreening
              key={current.plan.id + ':' + current.plan.revision}
              review={current}
              scenes={scenes}
              onEdit={() => setEditing(current.plan)}
              refresh={refresh}
            />
          ) : (
            <section className="adm-sheet cine-empty" role="alert">
              <p>{t('film.unavailable')}</p>
              <AdminButton onClick={() => go()}>{t('film.back')}</AdminButton>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function Queue({ films, active, choose }: { films: FilmReview[]; active?: string; choose: (id: string) => void }) {
  const { t } = useAdminT();
  const [filter, setFilter] = useState('');
  const visible = films.filter(({ plan }) =>
    [plan.title, t('film.channels.' + plan.channel), t('film.stages.' + plan.stage)]
      .join(' ')
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  return (
    <aside className="adm-sheet cine-queue" aria-label={t('film.planList')}>
      <div className="cine-fold">
        <AdminSelect
          label={t('film.planList')}
          value={active ?? ''}
          options={films.map(({ plan }) => ({ value: plan.id, label: plan.title }))}
          onChange={choose}
        />
      </div>
      <div className="cine-catalog">
        <AdminSearchInput
          fullWidth
          size="sm"
          label={t('film.find')}
          placeholder={t('film.find')}
          value={filter}
          onValueChange={setFilter}
        />
        <div className="cine-catalog-list">
          {!visible.length && <p className="adm-empty">{t('film.none')}</p>}
          {visible.map((f) => {
            const p = f.plan,
              issue = issueCount(f) > 0;
            return (
              <AdminRowButton
                key={p.id}
                className="cine-choice"
                onClick={() => choose(p.id)}
                aria-current={active === p.id ? 'true' : undefined}
              >
                <img src={posterFor(p.shots[0])} alt="" loading="lazy" />
                <span className="cine-summary">
                  <strong>{p.title}</strong>
                  <span className="cine-sub">
                    {t('film.channels.' + p.channel)} · {clockLabel(timings(p.shots).total)}
                  </span>
                  <span className="cine-state" data-state={issue ? 'warning' : p.stage}>
                    {t(issue ? 'studio.check' : 'film.stages.' + p.stage)}
                  </span>
                </span>
              </AdminRowButton>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

function SourceList({
  bank,
  scenes,
  onCreate,
}: {
  bank: ReturnType<typeof sourceGroups>;
  scenes: FilmScene[];
  onCreate: (r: FilmSource, choices: FilmScene[]) => void;
}) {
  const { t, i18n } = useAdminT();
  const [expanded, setExpanded] = useState('');
  const [origin, setOrigin] = useState('');
  const [scene, setScene] = useState('');
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(24);
  const matched = bank.filter(
    (row) =>
      (!scene || row.scenes.some((s) => s.id === scene)) &&
      [row.source.title, ...row.scenes.map((s) => s.name)].join(' ').toLowerCase().includes(text.trim().toLowerCase()),
  );
  const rows = matched.filter(({ source }) => !origin || origin === source.origin);
  const filters = origins.filter((k) => k === origin || bank.some((r) => r.source.origin === k));
  return (
    <section className="adm-sheet cine-bank">
      <div className="cine-filters">
        <AdminSearchInput
          fullWidth
          value={text}
          onValueChange={setText}
          label={t('film.findSource')}
          placeholder={t('film.findSource')}
        />
        <AdminSelect
          value={origin}
          onChange={setOrigin}
          label={t('film.origin')}
          options={[
            { value: '', label: t('film.everyOrigin') + ' · ' + matched.length },
            ...filters.map((value) => ({
              value,
              label: t('film.origins.' + value) + ' · ' + matched.filter((r) => r.source.origin === value).length,
            })),
          ]}
        />
        <AdminSelect
          value={scene}
          onChange={setScene}
          label={t('film.scene')}
          options={[{ value: '', label: t('studio.all') }, ...scenes.map((s) => ({ value: s.id, label: s.name }))]}
        />
      </div>
      <div className="cine-source-row cine-tablehead" aria-hidden>
        <span>{t('film.material')}</span>
        <span>{t('film.origin')}</span>
        <span>{t('film.scene')}</span>
        <span>{t('film.visibility')}</span>
      </div>
      {!rows.length && <p className="adm-empty">{t('film.noSource')}</p>}
      {rows.slice(0, limit).map((row) => {
        const source = row.source,
          visible = scene ? row.scenes.filter((s) => s.id === scene) : row.scenes,
          title = source.title || t('film.untitled'),
          href = '/admin/resources?item=' + encodeURIComponent(source.key),
          open = expanded === source.key,
          mapId = 'cine-scene-map-' + source.key,
          heading = t('film.placements', { count: row.scenes.length });
        return (
          <div className="cine-source-row" key={source.key}>
            <a className="cine-source-title" href={href} target="_blank" rel="noreferrer">
              <img loading="lazy" src={posterFor(visible[0])} alt="" />
              <strong>{title}</strong>
              <ArrowUpRight size={14} />
            </a>
            <span>{t('film.origins.' + source.origin)}</span>
            <div className="cine-sources">
              {visible.map((s) => (
                <a key={s.id} href={sceneHref(s)} target="_blank" rel="noreferrer">
                  {s.name}
                </a>
              ))}
            </div>
            <span>
              <AdminBadge size="sm" tone={source.status === 'published' && !source.modified ? 'success' : 'neutral'}>
                {t('film.' + (source.modified ? 'modified' : source.status === 'published' ? 'published' : 'private'))}
              </AdminBadge>
            </span>
            <div className="cine-from">
              {row.scenes.length > 1 ? (
                <AdminButton
                  size="sm"
                  aria-expanded={open}
                  aria-controls={open ? mapId : undefined}
                  aria-label={heading + ' · ' + title}
                  onClick={() => setExpanded(open ? '' : source.key)}
                >
                  <GitFork size={14} aria-hidden />
                  {heading}
                </AdminButton>
              ) : (
                <AdminButton size="sm" onClick={() => onCreate(source, visible)}>
                  <Plus size={14} />
                  {t('film.use')}
                </AdminButton>
              )}
            </div>
            {open && row.scenes.length > 1 && (
              <FilmSourceMap
                id={mapId}
                heading={heading}
                original={{
                  href,
                  title,
                  label:
                    t('film.material') +
                    ' · ' +
                    t('film.origins.' + source.origin) +
                    ' · ' +
                    t('film.sourceRevision', { version: source.revision }),
                }}
                items={row.scenes.map((s) => ({
                  id: s.id,
                  name: s.name,
                  href: sceneHref(s),
                  poster: posterFor(s),
                  look: sceneNameIn(locationOf(s), i18n.language),
                  action: (
                    <AdminButton
                      size="sm"
                      aria-label={t('film.use') + ' · ' + s.name}
                      onClick={() => onCreate(source, [s])}
                    >
                      <Plus size={14} />
                      {t('film.use')}
                    </AdminButton>
                  ),
                }))}
                actions={
                  row.scenes.length <= 36 && (
                    <AdminButton size="sm" variant="primary" onClick={() => onCreate(source, row.scenes)}>
                      <Clapperboard size={15} />
                      {t('film.createAll', { count: row.scenes.length })}
                    </AdminButton>
                  )
                }
              />
            )}
          </div>
        );
      })}
      {limit < rows.length && <AdminButton onClick={() => setLimit((x) => x + 24)}>{t('film.more')}</AdminButton>}
    </section>
  );
}
