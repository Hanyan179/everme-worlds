import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { FilmCut, FilmReview, FilmScene } from '@everme/api-types';
import {
  ArrowUpRight,
  Check,
  Download,
  FileVideo,
  LockKeyhole,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { useAdminT } from '@/i18n/admin-i18n';
import { attachFilmCut, filmCutsQuery, filmQuery, filmVideo } from '@/data/studio';
import { sceneNameIn } from '@/lib/evermeWorld';
import {
  AdminBadge,
  AdminButton,
  AdminDialog,
  AdminDialogContent,
  AdminDialogDescription,
  AdminDialogFooter,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminRowButton,
  AdminScrubber,
  AdminTabs,
} from './AdminGlass';
import { AdminSelect } from './AdminFields';
import { FilmBrief, HandoffButton } from './OwnerHandoff';
import { toast } from './adminToast';
import {
  clockLabel,
  closingRepository,
  issueCount,
  locationOf,
  posterFor,
  sourceFor,
  subtitles,
  timings,
  tracks,
  visit,
} from './sceneFilm';

interface Props {
  review: FilmReview;
  scenes: FilmScene[];
  onEdit: () => void;
  refresh: () => Promise<unknown>;
}
function cutKey(c: FilmCut) {
  return c.track + '-' + c.revision;
}
function useVideo(id: string, cut?: FilmCut) {
  const [file, setFile] = useState<{ ref: string; url?: string }>();
  const ref = cut?.sha256;
  useEffect(() => {
    if (!cut) return;
    const abort = new AbortController();
    let url: string | undefined;
    void filmVideo(id, cut, abort.signal)
      .then((blob) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setFile({ ref: cut.sha256, url });
      })
      .catch(() => {
        if (!abort.signal.aborted) setFile({ ref: cut.sha256 });
      });
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
      setFile(undefined);
    };
  }, [id, cut]);
  return ref && file?.ref === ref ? file : undefined;
}

export default function FilmScreening({ review, scenes, onEdit, refresh }: Props) {
  const { t, i18n } = useAdminT();
  const client = useQueryClient();
  const { plan } = review;
  const query = useQuery(filmCutsQuery(plan.id));
  const cuts = query.data ?? [];
  const primary = tracks
    .map((track) => cuts.find((c) => c.track === track))
    .find((c) => c?.plan_revision === plan.revision);
  const [mode, setMode] = useState<string>();
  const [history, setHistory] = useState(false);
  const [brief, setBrief] = useState(false);
  const [upload, setUpload] = useState(false);
  const [pending, setPending] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(0);
  const track = mode === undefined ? primary : cuts.find((c) => cutKey(c) === mode);
  const clip = useVideo(plan.id, track);
  const src = clip?.url;
  const videoRef = useRef<HTMLVideoElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { ranges, total } = useMemo(() => timings(plan.shots), [plan]);
  const selected = ranges.find((r) => time < r.end) ?? ranges[ranges.length - 1];
  const { index, shot } = selected;
  const { scene, item, changed, unavailable } = sourceFor(shot, scenes);
  const url = !changed && !unavailable ? visit(shot, scene) : undefined;
  const errors = issueCount(review);
  const versionMismatch = track && track.plan_revision !== plan.revision;
  const mismatch = !!track && (versionMismatch || (duration > 0 && Math.abs(duration - total) > 0.5));
  const previewing = !track;
  const limit = previewing ? total : duration || total;
  const attachCaption = useCallback(
    (el: HTMLTrackElement | null) => {
      if (!el || !track || mismatch || errors) return;
      const text = ranges
        .filter((r) => r.shot.line.trim())
        .map(
          (r) =>
            '00:' +
            clockLabel(r.start) +
            '.000 --> 00:' +
            clockLabel(r.end) +
            '.000\n' +
            r.shot.line.replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
        )
        .join('\n\n');
      if (!text) return;
      const url = URL.createObjectURL(new Blob(['WEBVTT\n\n' + text + '\n'], { type: 'text/vtt' }));
      el.src = url;
      return () => {
        el.removeAttribute('src');
        URL.revokeObjectURL(url);
      };
    },
    [ranges, track, mismatch, errors],
  );
  const advance = useEffectEvent((elapsed: number) => {
    const next = Math.min(total, time + elapsed);
    setTime(next);
    if (next === total) setPlaying(false);
  });
  useEffect(() => {
    const box = listRef.current;
    const row = box?.children[index] as HTMLElement | undefined;
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }, [index]);
  useEffect(() => {
    if (!playing || !previewing) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const elapsed = (now - last) / 1000;
      last = now;
      advance(elapsed);
    }, 80);
    return () => clearInterval(id);
  }, [playing, previewing]);
  function pause() {
    videoRef.current?.pause();
    setPlaying(false);
  }
  function seek(n: number) {
    const next = Math.max(0, Math.min(limit, n));
    if (videoRef.current?.readyState) videoRef.current.currentTime = next;
    setTime(next);
  }
  function choose(value: string) {
    pause();
    setMode(value);
    setFailed(false);
    setDuration(0);
  }
  function toggle() {
    if (playing) {
      pause();
      return;
    }
    if (time >= limit - 0.02) seek(0);
    if (previewing) setPlaying(true);
    else if (videoRef.current) void videoRef.current.play().catch(() => toast.error(t('film.cutError')));
  }
  const subtitle = async () => {
    setPending(true);
    try {
      const latestPlan = await client.fetchQuery(filmQuery(plan.id));
      const text = subtitles(latestPlan, plan);
      if (!text) {
        void refresh();
        throw Error(t('film.conflict'));
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/x-subrip;charset=utf-8' }));
      link.download = 'Everme-' + plan.channel + '-v' + plan.revision + '.srt';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('film.conflict'));
    } finally {
      setPending(false);
    }
  };
  const ready = previewing || (!failed && !!src);
  const repository = closingRepository(plan);
  const key = track ? cutKey(track) : 'story';
  return (
    <section className="adm-sheet cine-detail">
      <header className="cine-line cine-heading">
        <div className="cine-summary">
          <div className="cine-inline">
            <h2>{plan.title}</h2>
            <AdminBadge tone={plan.stage === 'planned' ? 'success' : 'neutral'}>
              {t('film.stages.' + plan.stage)}
            </AdminBadge>
          </div>
          <div className="cine-inline cine-sub">
            <span>{t('film.channels.' + plan.channel)}</span>
            <span>{t('film.goals.' + plan.goal)}</span>
            <span>{t('film.shotCount', { count: ranges.length })}</span>
            <span>{clockLabel(total)}</span>
            {repository && (
              <a className="cine-link" href={repository} target="_blank" rel="noreferrer" title={repository}>
                {t('film.sourceCode')} <ArrowUpRight size={13} aria-hidden />
              </a>
            )}
          </div>
        </div>
        <div className="cine-inline">
          <HandoffButton
            onClick={() => {
              pause();
              setBrief(true);
            }}
          />
          <AdminButton size="sm" onClick={onEdit}>
            <Pencil size={14} />
            {t('film.edit')}
          </AdminButton>
        </div>
      </header>
      {errors > 0 && (
        <p role="alert" className="cine-warning">
          {t('film.issues', { count: errors })}
        </p>
      )}
      {query.isError && (
        <div className="cine-inline cine-warning" role="alert">
          {t('film.cutError')}
          <AdminButton size="sm" onClick={() => void query.refetch()}>
            {t('film.retry')}
          </AdminButton>
        </div>
      )}
      {mismatch && (
        <output className="cine-warning">
          {t(versionMismatch ? 'film.previous' : 'film.lengthMismatch', { version: track?.plan_revision })}
        </output>
      )}
      <div className="cine-player-grid">
        <div className="cine-playback">
          <div className="cine-switch">
            <AdminTabs
              aria-label={t('film.player')}
              size="sm"
              value={key}
              options={[
                { value: 'story', label: t('film.story') },
                ...(primary ? [{ value: cutKey(primary), label: t('film.' + primary.track) }] : []),
                ...(track && track !== primary
                  ? [{ value: key, label: t('film.' + track.track) + ' · ' + track.revision }]
                  : []),
              ]}
              onValueChange={choose}
            />
          </div>
          <div className="cine-monitor">
            {track && src && !failed ? (
              <video
                key={src}
                ref={videoRef}
                src={src}
                controls
                playsInline
                preload="metadata"
                aria-label={t('film.' + track.track)}
                poster={posterFor(plan.shots[0], true)}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (Number.isFinite(v.duration)) {
                    setDuration(v.duration);
                    v.currentTime = Math.min(time, v.duration);
                  }
                }}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onError={() => {
                  setFailed(true);
                  setPlaying(false);
                }}
              >
                <track ref={attachCaption} kind="captions" label={t('film.line')} />
              </video>
            ) : (
              <>
                <img key={posterFor(shot, true)} src={posterFor(shot, true)} alt="" />
                <div className="cine-overlay">
                  <span>{track ? t(clip || failed ? 'film.cutError' : 'film.loading') : t('film.storyLabel')}</span>
                  {!track && <strong key={index}>{shot.line || sceneNameIn(locationOf(shot), i18n.language)}</strong>}
                </div>
              </>
            )}
          </div>
          {previewing && (
            <div className="cine-transport">
              <AdminButton
                iconOnly
                size="sm"
                disabled={!ready}
                variant="primary"
                aria-label={t(playing ? 'film.pause' : 'film.play')}
                onClick={toggle}
              >
                {playing ? <Pause size={14} /> : <Play size={14} />}
              </AdminButton>
              <AdminScrubber
                label={t('film.scrub')}
                max={limit}
                step={0.05}
                disabled={!ready}
                value={Math.min(time, limit)}
                onChange={seek}
              />
              <output>
                {clockLabel(time)} / {clockLabel(limit)}
              </output>
            </div>
          )}
        </div>
        <div className="cine-story">
          <div className="cine-line cine-caption">
            <h3>{t('film.shots')}</h3>
            {!previewing && (
              <output className="cine-time">
                {clockLabel(time)} / {clockLabel(limit)}
              </output>
            )}
            <AdminButton
              size="sm"
              variant="ghost"
              iconOnly
              aria-label={t('film.rewind')}
              onClick={() => {
                pause();
                seek(0);
              }}
            >
              <RotateCcw size={15} />
            </AdminButton>
          </div>
          <div className="cine-shotlist" ref={listRef}>
            {ranges.map((r) => {
              const missing = review.missing.includes(r.index),
                stale = review.changed.includes(r.index);
              return (
                <AdminRowButton
                  key={r.index}
                  className="cine-range"
                  aria-current={r.index === index ? 'step' : undefined}
                  onClick={() => seek(r.start)}
                >
                  <span className="cine-time">{clockLabel(r.start)}</span>
                  <img src={posterFor(r.shot)} alt="" loading="lazy" />
                  <span className="cine-summary">
                    <strong>{r.shot.line || r.shot.direction}</strong>
                    <span className="cine-sub">
                      {t('film.seconds', { count: r.shot.seconds })} ·{' '}
                      {missing || stale ? (
                        <em>{t(missing ? 'film.missing' : 'film.changed')}</em>
                      ) : (
                        sceneNameIn(locationOf(r.shot), i18n.language)
                      )}
                    </span>
                  </span>
                </AdminRowButton>
              );
            })}
          </div>
          <div className="cine-context">
            <div className="cine-line">
              <h3>{t('film.shot', { number: index + 1 })}</h3>
              {url && (
                <a className="cine-link" href={url} target="_blank" rel="noreferrer">
                  {t('studio.enter')}
                  <ArrowUpRight size={13} />
                </a>
              )}
            </div>
            {shot.direction && <p>{shot.direction}</p>}
            {item && (
              <div className="cine-inline">
                <AdminBadge size="sm">{t('film.origins.' + item.origin)}</AdminBadge>
                {item.status !== 'published' || item.modified ? (
                  <LockKeyhole size={13} aria-label={t('film.private')} />
                ) : null}
                <a
                  className="cine-link cine-original"
                  href={'/admin/resources?item=' + encodeURIComponent(item.key)}
                  target="_blank"
                  rel="noreferrer"
                  title={item.title}
                >
                  <span>{item.title || t('film.untitled')}</span>
                  <ArrowUpRight size={13} />
                </a>
              </div>
            )}
            {unavailable && <p className="cine-warning">{t('film.missing')}</p>}
          </div>
        </div>
      </div>
      <footer className="cine-line cine-tools">
        <div className="cine-inline">
          <AdminButton
            size="sm"
            variant="secondary"
            disabled={!!errors || query.isError || query.isPending}
            onClick={() => {
              pause();
              setUpload(true);
            }}
          >
            <Upload size={14} />
            {t('film.attach')}
          </AdminButton>
          {!!cuts.length && (
            <AdminButton size="sm" variant="ghost" onClick={() => setHistory(!history)} aria-expanded={history}>
              <FileVideo size={14} />
              {t('film.versions', { count: cuts.length })}
            </AdminButton>
          )}
        </div>
        <AdminButton
          size="sm"
          loading={pending}
          disabled={!!errors || !plan.shots.some((s) => s.line.trim())}
          onClick={() => void subtitle()}
        >
          <Download size={14} />
          {t('film.export')}
        </AdminButton>
      </footer>
      {history && (
        <div className="cine-history">
          {cuts.map((c) => (
            <AdminRowButton key={cutKey(c)} aria-current={cutKey(c) === key} onClick={() => choose(cutKey(c))}>
              {cutKey(c) === key ? <Check size={15} /> : <FileVideo size={15} />} {t('film.' + c.track)} ·{' '}
              {t('film.cutDetails', { version: c.revision, plan: c.plan_revision, mb: (c.bytes / 1048576).toFixed(1) })}
            </AdminRowButton>
          ))}
        </div>
      )}
      {brief && <FilmBrief id={plan.id} revision={plan.revision} onClose={() => setBrief(false)} />}
      {upload && (
        <Attach
          review={review}
          cuts={cuts}
          close={() => setUpload(false)}
          saved={async (c) => {
            const result = await query.refetch();
            if (result.error || !result.data?.some((v) => cutKey(c) === cutKey(v) && c.sha256 === v.sha256))
              throw Error(t('film.verify'));
            setUpload(false);
            choose(cutKey(c));
            toast.success(t('film.attached'));
          }}
        />
      )}
    </section>
  );
}

function Attach({
  review,
  cuts,
  close,
  saved,
}: {
  review: FilmReview;
  cuts: FilmCut[];
  close: () => void;
  saved: (cut: FilmCut) => Promise<void>;
}) {
  const { t } = useAdminT();
  const [track, setTrack] = useState(tracks[0]);
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const revision = cuts.find((c) => c.track === track)?.revision ?? 0;
  const send = async () => {
    if (busy || !file) return;
    setError('');
    setBusy(true);
    try {
      const result = await attachFilmCut(review.plan, track, revision, file);
      await saved(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('film.cutError'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AdminDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <AdminDialogContent>
        <AdminDialogHeader>
          <AdminDialogTitle>{t('film.attach')}</AdminDialogTitle>
          <AdminDialogDescription>{t('film.attachHint', { version: review.plan.revision })}</AdminDialogDescription>
        </AdminDialogHeader>
        <AdminSelect
          label={t('film.track')}
          showLabel
          disabled={busy}
          options={tracks.map((value) => ({ value, label: t('film.' + value) }))}
          value={track}
          onChange={setTrack}
        />
        <input
          aria-label={t('film.pickCut')}
          disabled={busy}
          type="file"
          accept="video/mp4,.mp4"
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            setError('');
          }}
        />
        {error && <p role="alert">{error}</p>}
        <AdminDialogFooter>
          <AdminButton disabled={busy} variant="ghost" onClick={close}>
            {t('taxonomy.cancel')}
          </AdminButton>
          <AdminButton loading={busy} disabled={!file} variant="primary" onClick={() => void send()}>
            {t('film.confirmAttach')}
          </AdminButton>
        </AdminDialogFooter>
      </AdminDialogContent>
    </AdminDialog>
  );
}
