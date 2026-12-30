import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, ChevronLeft, Copy, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { FilmPlan, FilmScene, FilmShot } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { useConfirm } from '@/hooks/useConfirm';
import { filmBoardQuery, filmQuery, newSceneId, previewFilm, saveFilm } from '@/data/studio';
import { sceneNameIn } from '@/lib/evermeWorld';
import { AdminButton, AdminInput, AdminRowButton, AdminTextarea } from './AdminGlass';
import { AdminSelect } from './AdminFields';
import { PageHead } from './AdminPage';
import { toast } from './adminToast';
import UnsavedGuard from './UnsavedGuard';
import {
  backdrops,
  channels,
  clockLabel,
  goals,
  invalidShot,
  issueCount,
  landscapeShot,
  locationOf,
  posterFor,
  problem,
  samePlan,
  sourceFor,
  stages,
  timings,
  withSource,
} from './sceneFilm';

interface Props {
  initial: FilmPlan;
  scenes: FilmScene[];
  onCancel: () => void;
  onSaved: (id: string) => void;
  refresh: () => Promise<unknown>;
  refreshing: boolean;
}
export default function FilmEditor({ initial, scenes, onCancel, onSaved, refresh, refreshing }: Props) {
  const { t, i18n } = useAdminT();
  const client = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const [plan, setPlan] = useState(initial);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [stale, setStale] = useState(false);
  const leavingRef = useRef(false);
  const shots = plan.shots;
  const shot = shots[index];
  const { ranges, total } = timings(shots);
  const dirty = !samePlan(plan, initial);
  const check = sourceFor(shot, scenes);
  const { item, scene, changed, unavailable } = check;
  const checks = shots.map((sh) => sourceFor(sh, scenes));
  const broken = checks.findIndex((c) => c.changed || c.unavailable);
  const canAdd = total < 300 && shots.length < 36;
  const update = (next: Partial<FilmPlan>) => {
    setPlan((p) => ({ ...p, ...next }));
    setErr('');
  };
  const patch = (next: Partial<FilmShot>) =>
    update({ shots: shots.map((r, i) => (i === index ? { ...r, ...next } : r)) });
  function move(delta: number) {
    const target = index + delta;
    if (!shots[target]) return;
    const next = shots.slice();
    next.splice(index, 1);
    next.splice(target, 0, shot);
    update({ shots: next });
    setIndex(target);
  }
  function add(copy: boolean) {
    const inserted = copy ? { ...shot } : landscapeShot(shot);
    inserted.seconds = Math.min(inserted.seconds, 300 - total);
    update({ shots: [...shots.slice(0, index + 1), inserted, ...shots.slice(index + 1)] });
    setIndex(index + 1);
  }
  const remove = async () => {
    if (
      shots.length < 2 ||
      !(await confirm({
        title: t('film.deleteTitle', { number: index + 1 }),
        confirmLabel: t('film.delete'),
        danger: true,
      }))
    )
      return;
    update({ shots: shots.filter((_, i) => i !== index) });
    setIndex(Math.min(index, shots.length - 2));
  };
  const back = async () => {
    if (
      !dirty ||
      (await confirm({
        title: t('common.unsaved.title'),
        description: t('common.unsaved.desc'),
        confirmLabel: t('common.unsaved.leave'),
        cancelLabel: t('common.unsaved.stay'),
        danger: true,
      }))
    )
      onCancel();
  };
  const save = async () => {
    if (busy) return;
    const invalid = problem(plan);
    if (invalid) {
      if (invalid === 'shotError') setIndex(shots.findIndex(invalidShot));
      setErr(t('film.' + invalid));
      return;
    }
    if (broken >= 0) {
      setIndex(broken);
      setErr(t('film.recheck'));
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const input = { ...plan, title: plan.title.trim() };
      const candidate = await previewFilm(input);
      if (issueCount(candidate) || !samePlan(candidate.plan, input)) {
        void refresh();
        throw Error(t('film.conflict'));
      }
      const saved = await saveFilm(candidate.plan);
      const confirmed = await client.fetchQuery(filmQuery(input.id));
      if (
        issueCount(confirmed) ||
        !samePlan(saved.plan, confirmed.plan) ||
        !samePlan({ ...input, revision: saved.plan.revision }, saved.plan)
      ) {
        throw Error(t('film.verify'));
      }
      const board = await client.fetchQuery(filmBoardQuery);
      const next = board.films.find((row) => row.plan.id === input.id);
      if (!next || issueCount(next) || !samePlan(next.plan, confirmed.plan)) throw Error(t('film.verify'));
      leavingRef.current = true;
      toast.success(t('film.saved'));
      onSaved(confirmed.plan.id);
    } catch (e) {
      const message = e instanceof Error ? e.message : t('film.verify');
      setErr(message);
      if (message === t('film.conflict') || message === t('film.verify')) {
        void refresh();
        setStale(plan.revision > 0);
      }
    } finally {
      setBusy(false);
    }
  };
  const choices = (group: string, words: string[]) =>
    words.map((value) => ({ value, label: t('film.' + group + '.' + value) }));
  const problemKey = problem(plan);
  return (
    <div className="adm-page cine">
      <UnsavedGuard includeSearch dirty={() => !leavingRef.current && (dirty || busy)} />
      {confirmDialog}
      <PageHead
        title={t(plan.revision ? 'film.edit' : 'film.new')}
        latin=""
        meta={t('studio.onlyMe')}
        actions={
          <>
            <AdminButton variant="ghost" disabled={busy} onClick={() => void back()}>
              <ChevronLeft size={15} />
              {t('taxonomy.cancel')}
            </AdminButton>
            <AdminButton
              variant="primary"
              loading={busy}
              disabled={!dirty || busy || refreshing}
              onClick={() => void save()}
            >
              <Check size={15} />
              {t('film.save')}
            </AdminButton>
          </>
        }
      />
      {err && (
        <div role="alert" className="cine-warning cine-line">
          <span>{err}</span>
          {stale && (
            <AdminButton
              size="sm"
              onClick={() => {
                setStale(false);
                update({
                  id: newSceneId(),
                  revision: 0,
                  stage: 'draft',
                  title: Array.from(t('film.duplicateTitle', { name: plan.title }))
                    .slice(0, 96)
                    .join(''),
                });
              }}
            >
              {t('film.saveCopy')}
            </AdminButton>
          )}
        </div>
      )}
      <fieldset disabled={busy} className="cine-fields">
        <div className="adm-sheet cine-meta">
          <label className="cine-label">
            {t('film.name')}
            <AdminInput maxLength={96} value={plan.title} onChange={(e) => update({ title: e.target.value })} />
          </label>
          <AdminSelect
            disabled={busy}
            label={t('film.channel')}
            showLabel
            options={choices('channels', channels)}
            value={plan.channel}
            onChange={(channel) => update({ channel })}
          />
          <AdminSelect
            disabled={busy}
            label={t('film.goal')}
            showLabel
            options={choices('goals', goals)}
            value={plan.goal}
            onChange={(goal) => update({ goal })}
          />
          <AdminSelect
            disabled={busy}
            label={t('film.stage')}
            showLabel
            options={choices('stages', stages)}
            value={plan.stage}
            onChange={(stage) => update({ stage })}
          />
        </div>
        <div className="cine-edit">
          <aside className="adm-sheet cine-edit-list">
            <div className="cine-line">
              <h2>{t('film.shots')}</h2>
              <span className="cine-time">
                {shots.length} / 36 · {clockLabel(total)} / 05:00
              </span>
            </div>
            <div className="cine-edit-rows">
              {ranges.map(({ index: i, shot: s, start }) => (
                <AdminRowButton
                  key={i}
                  aria-current={index === i ? 'step' : undefined}
                  className="cine-range"
                  onClick={() => setIndex(i)}
                >
                  <span className="cine-time">{clockLabel(start)}</span>
                  <img alt="" src={posterFor(s)} />
                  <span className="cine-summary">
                    <strong>{s.line || s.direction || t('film.shot', { number: i + 1 })}</strong>
                    <span className="cine-sub">
                      {t('film.seconds', { count: s.seconds })} ·{' '}
                      {checks[i].unavailable || checks[i].changed ? (
                        <em>{t('studio.check')}</em>
                      ) : (
                        sceneNameIn(locationOf(s), i18n.language)
                      )}
                    </span>
                  </span>
                </AdminRowButton>
              ))}
            </div>
            <div className="cine-inline">
              <AdminButton size="sm" disabled={!canAdd} onClick={() => add(false)}>
                <Plus size={14} />
                {t('film.add')}
              </AdminButton>
              <AdminButton size="sm" disabled={!canAdd} onClick={() => add(true)}>
                <Copy size={14} />
                {t('film.copy')}
              </AdminButton>
            </div>
          </aside>
          <section className="adm-sheet cine-form">
            <div className="cine-line">
              <h2>{t('film.shot', { number: index + 1 })}</h2>
              <div className="cine-inline">
                <AdminButton
                  iconOnly
                  size="sm"
                  disabled={index === 0}
                  title={t('film.up')}
                  aria-label={t('film.up')}
                  onClick={() => move(-1)}
                >
                  <ArrowUp size={15} />
                </AdminButton>
                <AdminButton
                  iconOnly
                  size="sm"
                  disabled={index === shots.length - 1}
                  title={t('film.down')}
                  aria-label={t('film.down')}
                  onClick={() => move(1)}
                >
                  <ArrowDown size={15} />
                </AdminButton>
                <AdminButton
                  iconOnly
                  size="sm"
                  disabled={shots.length === 1}
                  title={t('film.delete')}
                  aria-label={t('film.delete')}
                  onClick={() => void remove()}
                >
                  <Trash2 size={15} />
                </AdminButton>
              </div>
            </div>
            <div className="cine-setup">
              <img alt="" src={posterFor(shot, true)} />
              <div className="cine-inputs">
                <AdminSelect
                  showLabel
                  label={t('film.capture')}
                  disabled={busy}
                  value={shot.scene_id}
                  options={[
                    { value: '', label: t('film.landscape') },
                    ...(shot.scene_id && !scene
                      ? [{ value: shot.scene_id, label: t('film.missing'), disabled: true }]
                      : []),
                    ...scenes.map((s) => ({ value: s.id, label: s.name, disabled: !s.sources.length })),
                  ]}
                  onChange={(value) => {
                    if (!value) {
                      patch({ scene_id: '', key: '', scene_revision: 0, revision: 0 });
                      return;
                    }
                    const s = scenes.find((z) => z.id === value);
                    if (s?.sources[0]) patch(withSource(shot, s, s.sources[0]));
                  }}
                />
                {shot.scene_id ? (
                  <AdminSelect
                    disabled={busy || !scene}
                    label={t('film.material')}
                    showLabel
                    value={shot.key}
                    options={[
                      ...(!item ? [{ value: shot.key, label: t('film.missing'), disabled: true }] : []),
                      ...(scene?.sources ?? []).map((r) => ({ value: r.key, label: r.title || t('film.untitled') })),
                    ]}
                    onChange={(key) => {
                      const next = scene?.sources.find((r) => r.key === key);
                      if (scene && next) patch(withSource(shot, scene, next));
                    }}
                  />
                ) : (
                  <AdminSelect
                    label={t('film.scene')}
                    showLabel
                    disabled={busy}
                    value={locationOf(shot)}
                    options={backdrops.map((b) => ({
                      value: locationOf(b),
                      label: sceneNameIn(locationOf(b), i18n.language),
                    }))}
                    onChange={(value) => {
                      const next = backdrops.find((b) => locationOf(b) === value);
                      if (next) patch(next);
                    }}
                  />
                )}
                <div className="cine-line">
                  <span className="cine-sub">
                    {item
                      ? t('film.origins.' + item.origin) +
                        ' · ' +
                        (item.modified || item.status !== 'published' ? t('film.private') : t('film.published'))
                      : t('film.landscape')}
                  </span>
                  <AdminButton variant="ghost" size="sm" loading={refreshing} onClick={() => void refresh()}>
                    <RefreshCw size={14} />
                    {t('film.refresh')}
                  </AdminButton>
                </div>
              </div>
            </div>
            {(unavailable || changed) && (
              <div className="cine-warning cine-line" role="alert">
                <span>{t(unavailable ? 'film.missing' : 'film.changed')}</span>
                {item && scene && (
                  <AdminButton size="sm" onClick={() => patch(withSource(shot, scene, item))}>
                    {t('film.rebind')}
                  </AdminButton>
                )}
              </div>
            )}
            <div className="cine-dialogue">
              <label className="cine-label">
                {t('film.duration')}
                <AdminInput
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  value={shot.seconds || ''}
                  onChange={(e) => patch({ seconds: Number(e.target.value) })}
                />
              </label>
              <label className="cine-label">
                {t('film.line')}
                <AdminInput maxLength={120} value={shot.line} onChange={(e) => patch({ line: e.target.value })} />
              </label>
            </div>
            <label className="cine-label">
              {t('film.direction')}
              <AdminTextarea
                rows={3}
                maxLength={300}
                value={shot.direction}
                onChange={(e) => patch({ direction: e.target.value.replace(/[\r\n]+/g, ' ') })}
              />
            </label>
            <div className="cine-line cine-sub">
              <span>{dirty && problemKey ? t('film.' + problemKey) : t('film.subtitleHint')}</span>
              {broken >= 0 && (
                <AdminButton size="sm" onClick={() => setIndex(broken)}>
                  {t('film.reviewShot', { number: broken + 1 })}
                </AdminButton>
              )}
            </div>
          </section>
        </div>
      </fieldset>
    </div>
  );
}
