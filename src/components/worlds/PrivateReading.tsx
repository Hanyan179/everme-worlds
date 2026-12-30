import { recordingCaptions } from '@/lib/recordingCaptions';
import { lazy, useEffect, useState, Suspense, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ReadingCard } from '@/lib/landscapeCollection';
import { useAuth } from '@/contexts/auth';
import { personalProjectQuery } from '@/data/projectRegister';
import { adminPostDetailQueryOptions } from '@/data/adminData';
import { resourceDetail, recordingAudio } from '@/data/resources';
import { referenceId } from '@/lib/landscapeCollection';
import { thoughtCard } from '@/lib/thoughtRef';
import { privateImageUrl } from '@/data/manuscriptImages';
import { ManuscriptImage } from '@/components/admin/ManuscriptImage';
import './ReadingKeepsake.css';
import { ProjectEvidence } from './ProjectEvidence';
const Preview = lazy(() => import('@/components/admin/PostPreview').then((m) => ({ default: m.PostPreview })));

function ReadingStatus({ error = false }: { error?: boolean }) {
  const { t } = useTranslation();
  return <p role={error ? 'alert' : 'status'}>{t(error ? 'worlds.error' : 'worlds.loading')}</p>;
}
function OriginalDocument({ id }: { id: number }) {
  const query = useQuery({
    ...adminPostDetailQueryOptions(id),
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });
  if (query.isPending) return <ReadingStatus />;
  if (query.isError) return <ReadingStatus error />;
  return (
    <Suspense fallback={<ReadingStatus />}>
      <Preview content={query.data.content} format={query.data.format ?? 'markdown'} />
    </Suspense>
  );
}
function OriginalProject({ id, positions }: { id: string; positions: Map<string, number> }) {
  const { t } = useTranslation();
  const { data: record, isPending, isError } = useQuery(personalProjectQuery(id));
  const data = record?.facts;
  if (isPending) return <ReadingStatus />;
  if (isError || !data) return <ReadingStatus error />;
  return (
    <>
      {(['objective', 'contribution', 'methods', 'result'] as const).map(
        (field) =>
          data[field] && (
            <section key={field}>
              <h3>{t('worlds.story.' + field)}</h3>
              <p>{data[field]}</p>
            </section>
          ),
      )}
      {!!data.events.length && <ProjectEvidence events={data.events} id={id} positions={positions} />}
    </>
  );
}
function SceneAudio({ id, transcript }: { id: string; transcript?: string }) {
  const captionsRef = useRef<HTMLTrackElement>(null);
  const { t } = useTranslation();
  const [active, setActive] = useState(false);
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let url = '';
    void recordingAudio(id, controller.signal)
      .then((audio) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(audio);
        setSrc(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setActive(false);
        }
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [active, id]);
  useEffect(() => {
    const el = captionsRef.current;
    const content = transcript ? recordingCaptions(transcript) : null;
    if (!src || !el || !content) return;
    const track = URL.createObjectURL(new Blob([content], { type: 'text/vtt' }));
    el.src = track;
    return () => {
      el.removeAttribute('src');
      URL.revokeObjectURL(track);
    };
  }, [src, transcript]);
  if (src)
    return (
      <audio
        controls
        src={src}
        aria-label={t('worlds.studio.audio')}
        aria-details={transcript ? 'scene-transcript' : undefined}
      >
        <track kind="captions" ref={captionsRef} label={t('worlds.studio.transcript')} />
      </audio>
    );
  return (
    <button type="button" disabled={active} className="studio-audio" onClick={() => setActive(true)}>
      {t(active ? 'worlds.loading' : failed ? 'worlds.retry' : 'worlds.studio.audio')}
    </button>
  );
}
function OriginalEntry({ card }: { card: ReadingCard }) {
  const { t } = useTranslation();
  const { data, isPending, isError } = useQuery(resourceDetail(referenceId(card.reference)));
  if (isPending) return <ReadingStatus />;
  if (isError || data.item.status === 'trashed') return <ReadingStatus error />;
  if (data.item.kind === 'image') {
    if (!privateImageUrl(data.item.url)) return <ReadingStatus error />;
    return <ManuscriptImage src={data.item.url} alt={data.item.title} />;
  }
  if (data.recording) {
    const { audio_bytes, transcript, speech, notes } = data.recording;
    const text = [transcript, speech?.cleaned_vtt, speech?.raw_vtt].find((value) => value?.trim())?.trim();
    return (
      <>
        {!!audio_bytes && <SceneAudio id={data.item.id} transcript={text} />}
        {notes && (
          <section>
            <h3>{t('worlds.studio.notes')}</h3>
            <p className="personal-quote">{notes}</p>
          </section>
        )}
        {text && (
          <section>
            <h3>{t('worlds.studio.transcript')}</h3>
            <p id="scene-transcript" className="personal-quote">
              {text}
            </p>
          </section>
        )}
        {!text && !notes && !audio_bytes && <p>{t('worlds.studio.pending')}</p>}
      </>
    );
  }
  if (data.thought) {
    const item = thoughtCard(data.thought);
    const music = item?.kind === 'track' || item?.kind === 'playlist';
    const book = item?.kind === 'book';
    return (
      <>
        {item && (
          <figure className="reading-keepsake" data-kind={music ? 'music' : book ? 'book' : 'text'}>
            {music && (
              <div aria-hidden className="vinyl-sleeve">
                <i />
                <b />
              </div>
            )}
            {book && (
              <div aria-hidden className="cloth-cover">
                {Array.from(item.title)[0]}
              </div>
            )}
            <figcaption>
              <small>
                {[item.kind ? t('thinking.kind.' + item.kind) : null, ...item.facts].filter(Boolean).join(' · ')}
              </small>
              {item.title && <h2>{item.title}</h2>}
              {item.href && (
                <a href={item.href} target="_blank" rel="noreferrer">
                  {t('worlds.visitResource')} ↗
                </a>
              )}
              {item.links?.map((link) => (
                <a key={link.url} href={link.url} target="_blank" rel="noreferrer">
                  {link.title} ↗
                </a>
              ))}
            </figcaption>
          </figure>
        )}
        {data.thought.content && <p className="personal-quote">{data.thought.content}</p>}
        {data.thought.images
          ?.filter((pic) => privateImageUrl(pic.url))
          .map((pic) => (
            <ManuscriptImage key={pic.url} src={pic.url} alt={pic.alt ?? ''} loading="lazy" />
          ))}
      </>
    );
  }
  if (data.entry) {
    const { note, author, url } = data.entry;
    return (
      <>
        {author && <small>{author}</small>}
        <p>{note}</p>
        {/^https?:\/\//i.test(url) && (
          <a href={url} target="_blank" rel="noreferrer">
            {t('worlds.visitResource')}
          </a>
        )}
      </>
    );
  }
  return <ReadingStatus error />;
}
// This memory belongs to one mounted collection. Closing a page releases its data,
// and leaving the scene drops even the numeric reading positions.
function useReadingPosition(id: string, positions: Map<string, number>) {
  const pageRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const body = pageRef.current;
    const paper = body?.closest('dialog');
    if (!body || !paper) return;
    const line = paper.querySelector('header');
    let restore = positions.get(id) ?? 0;
    let distance = 0;
    let frame = 0;
    const show = () => {
      const ratio = distance > 0 ? Math.min(1, Math.max(0, paper.scrollTop / distance)) : 0;
      line?.style.setProperty('--page-progress', String(ratio));
    };
    const measure = () => {
      frame = 0;
      if (!paper.open) return;
      distance = paper.scrollHeight - paper.clientHeight;
      // The MDX preview and images may arrive after the first layout.
      if (restore > 0 && distance >= restore - 1) {
        paper.scrollTop = restore;
        restore = 0;
      }
      show();
    };
    const remember = () => {
      if (!paper.open) return;
      if (paper.scrollTop > 0) restore = 0;
      if (!restore) positions.set(id, Math.max(0, paper.scrollTop));
      show();
    };
    // Layout can change several times as the initial placeholder gives way to
    // a typeset document. Never scroll a parent from a child resize callback.
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(body);
    window.addEventListener('resize', schedule);
    measure();
    paper.addEventListener('scroll', remember, { passive: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      paper.removeEventListener('scroll', remember);
      line?.style.removeProperty('--page-progress');
    };
  }, [id, positions]);
  return pageRef;
}

interface ReadingProps {
  card: ReadingCard;
  positions: Map<string, number>;
  children?: ReactNode;
}

export default function PrivateReading(props: ReadingProps) {
  const { isOwner } = useAuth();
  return isOwner ? <ReadingPage {...props} /> : null;
}

function ReadingPage({ card, positions, children }: ReadingProps) {
  const pageRef = useReadingPosition(referenceId(card.reference), positions);
  const { reference: ref } = card;
  return (
    <article className="personal-page" ref={pageRef}>
      {ref.kind !== 'thought' && <h2>{card.title}</h2>}
      {ref.kind === 'document' ? (
        <OriginalDocument id={ref.id} />
      ) : ref.kind === 'product' ? (
        <OriginalProject id={ref.id} positions={positions} />
      ) : (
        <OriginalEntry card={card} />
      )}
      {children}
    </article>
  );
}
