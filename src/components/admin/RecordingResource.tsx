import { recordingCaptions } from '@/lib/recordingCaptions';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Play } from 'lucide-react';
import type { Recording, ResourceItem } from '@everme/api-types';
import { recordingAudio, saveRecording } from '@/data/resources';
import { adminTagsQueryOptions } from '@/data/adminData';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminButton, AdminInput, AdminTextarea, AdminRowButton, AdminTabs } from './AdminGlass';
import { PageHead } from './AdminPage';
import { ResourceCategoryField } from './ResourceCategoryField';
import { ContentTagPicker } from './ContentTagPicker';
import { useAutoSave } from './useAutoSave';
import RecordingAnalysis from './RecordingAnalysis';

interface RecordingProps {
  item: ResourceItem;
  recording: Recording;
}

function formatTime(value: number) {
  const seconds = Math.floor(value);
  const fields = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) fields.unshift(Math.floor(seconds / 3600));
  return fields.map((v) => v.toString().padStart(2, '0')).join(':');
}

function RecordingContents({ item, recording, editing }: RecordingProps & { editing?: boolean }) {
  const { t } = useAdminT();
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const captionsRef = useRef<HTMLTrackElement>(null);
  const playAllowed = !!recording.audio_mime && item.status !== 'trashed';
  const { speech, capture, analysis } = recording;
  const dialogue = analysis?.result;
  const turns = dialogue?.segments;
  const hasTurns = !!turns?.length && playAllowed;
  const [selected, setSelected] = useState<'dialogue' | 'source' | 'clean' | 'machine' | null>(null);
  const mode = selected ?? (hasTurns ? 'dialogue' : recording.transcript ? 'source' : 'clean');
  const transcript =
    mode === 'dialogue'
      ? null
      : mode === 'source'
        ? recording.transcript
        : speech?.quality === 'no_speech'
          ? null
          : mode === 'machine'
            ? speech?.raw_vtt
            : speech?.cleaned_vtt;
  const [timed, setTimed] = useState<{ text: string; cues: VTTCue[] }>();
  const [cue, setCue] = useState<number>();
  useEffect(() => {
    // Only timed exports have a synchronized track. Keep plain text verbatim.
    const text = transcript?.trimStart();
    if (!text || !playAllowed) return;
    const vtt = recordingCaptions(text);
    const element = captionsRef.current;
    if (!vtt || !element) return;
    const track = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    const onLoad = () => {
      setTimed({ text, cues: Array.from(element.track.cues ?? []) as VTTCue[] });
    };
    element.addEventListener('load', onLoad);
    element.track.mode = 'hidden';
    element.src = track;
    return () => {
      element.removeEventListener('load', onLoad);
      element.removeAttribute('src');
      URL.revokeObjectURL(track);
    };
  }, [playAllowed, transcript]);
  const playerRef = useRef<HTMLAudioElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef('');
  useEffect(
    () => () => {
      requestRef.current?.abort();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    },
    [],
  );
  const cues =
    mode === 'dialogue' && hasTurns
      ? turns.map((s, i) => ({
          id: String(i),
          text: s.text,
          startTime: s.start_ms / 1000,
          endTime: s.end_ms / 1000,
          turn: s,
        }))
      : playAllowed && timed && timed.text === transcript?.trimStart()
        ? timed.cues
        : [];
  // The browser parses WebVTT for us. After a lazy audio load, some players
  // leave track.activeCues at the previous position until another cue starts.
  const follow = (time: number) => {
    let low = 0;
    let high = cues.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (cues[mid].startTime <= time) low = mid + 1;
      else high = mid;
    }
    const line = low > 0 ? cues[low - 1] : undefined;
    setCue(line && time < line.endTime ? line.startTime : undefined);
  };
  const playFrom = (at: number) => {
    const player = playerRef.current;
    if (!player) return;
    player.currentTime = at;
    follow(at);
    void player.play().catch(() => {
      /* Some browsers require tapping the native play button. */
    });
  };
  const listen = async (at = 0) => {
    if (objectUrlRef.current) {
      playFrom(at);
      return;
    }
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError(false);
    try {
      const blob = await recordingAudio(item.id, controller.signal);
      if (controller.signal.aborted) return;
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = URL.createObjectURL(blob);
      setUrl(objectUrlRef.current);
      if (playerRef.current) {
        playerRef.current.src = objectUrlRef.current;
        playFrom(at);
      }
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };
  const extension =
    recording.audio_mime === 'audio/mp4'
      ? 'm4a'
      : recording.audio_mime === 'audio/mpeg'
        ? 'mp3'
        : (recording.audio_mime?.split('/')[1] ?? 'audio');
  return (
    <>
      {playAllowed && (
        <div className="res-audio">
          {!url && (
            <AdminButton onClick={() => void listen()} loading={loading} disabled={loading}>
              <Play size={16} />
              {t('resources.listen')}
            </AdminButton>
          )}
          <audio
            ref={playerRef}
            aria-label={item.title}
            aria-details="recording-transcript"
            controls
            hidden={!url}
            onSeeked={(e) => follow(e.currentTarget.currentTime)}
            onTimeUpdate={(e) => follow(e.currentTarget.currentTime)}
            onError={() => setError(true)}
          >
            <track ref={captionsRef} kind="captions" label={t('resources.transcript')} />
          </audio>
          {url && (
            <a className="adm-title-link" href={url} download={'recording-' + item.id + '.' + extension}>
              <Download size={16} />
              {t('resources.downloadRecording')}
            </a>
          )}
          <span className="adm-meta">
            {(recording.audio_bytes ?? 0) < 1048576
              ? Math.ceil((recording.audio_bytes ?? 0) / 1024) + ' KB'
              : ((recording.audio_bytes ?? 0) / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 }) +
                ' MB'}
          </span>
          {error && <span role="alert">{t(url ? 'resources.playError' : 'resources.audioError')}</span>}
        </div>
      )}
      {playAllowed && !!capture?.marks_ms.length && (
        <div className="res-audio">
          <span className="adm-meta">{t('resources.voiceMarks')}</span>
          {capture.marks_ms.map((ms) => (
            <AdminButton size="sm" key={ms} disabled={loading} onClick={() => void listen(ms / 1000)}>
              <Play size={13} />
              {formatTime(ms / 1000)}
            </AdminButton>
          ))}
        </div>
      )}
      {!editing && recording.notes && (
        <>
          <h3>{t('resources.recordingNotes')}</h3>
          <p>{recording.notes}</p>
        </>
      )}
      {!editing && item.status !== 'trashed' && <RecordingAnalysis item={item} recording={recording} />}
      {hasTurns || (speech && speech.quality !== 'no_speech') ? (
        <div className="res-audio">
          <AdminTabs
            size="sm"
            aria-label={t('resources.transcript')}
            value={mode}
            onValueChange={setSelected}
            options={[
              ...(hasTurns ? [{ value: 'dialogue' as const, label: t('resources.speakerView') }] : []),
              ...(recording.transcript ? [{ value: 'source' as const, label: t('resources.transcript') }] : []),
              ...(speech && speech.quality !== 'no_speech'
                ? [
                    { value: 'clean' as const, label: t('resources.voiceClean') },
                    { value: 'machine' as const, label: t('resources.voiceOriginal') },
                  ]
                : []),
            ]}
          />
          <span className="adm-meta">
            {t(mode === 'dialogue' ? 'resources.inferredRoles' : 'resources.voiceLocal')}
            {speech?.quality === 'quiet'
              ? ' · ' + t('resources.voiceQuiet')
              : speech?.quality === 'clipping'
                ? ' · ' + t('resources.voiceClipping')
                : ''}
          </span>
        </div>
      ) : (
        <h3>{t('resources.transcript')}</h3>
      )}
      {cues.length > 0 ? (
        <ol className="res-transcript" id="recording-transcript">
          {cues.map((line) => (
            <li key={JSON.stringify([line.startTime, line.endTime, line.id, line.text])}>
              <AdminRowButton
                className="res-cue"
                aria-current={line.startTime === cue ? 'time' : undefined}
                onClick={() => void listen(line.startTime)}
                disabled={loading}
              >
                <span className="adm-meta">{formatTime(line.startTime)}</span>
                <span dir="auto">
                  {'turn' in line && (
                    <span
                      className="res-voice-label"
                      data-owner={line.turn.speaker === analysis?.owner_number || undefined}
                    >
                      {line.turn.overlap
                        ? t('resources.overlap')
                        : !line.turn.speaker
                          ? t('resources.unknownVoice')
                          : line.turn.speaker === analysis?.owner_number
                            ? t('resources.possibleOwner')
                            : t('resources.voiceNumber', { number: line.turn.speaker })}
                      {!!line.turn.speaker &&
                        ' · ' +
                          t(
                            'resources.speakerRole.' +
                              (dialogue?.speakers?.find((p) => p.number === line.turn.speaker)?.role ?? 'unknown'),
                          )}
                    </span>
                  )}
                  {line.text}
                </span>
              </AdminRowButton>
            </li>
          ))}
        </ol>
      ) : (
        <p id="recording-transcript" dir="auto" className={transcript ? undefined : 'adm-meta'}>
          {transcript ?? t(speech?.quality === 'no_speech' ? 'resources.voiceSilent' : 'resources.waitTranscript')}
        </p>
      )}
    </>
  );
}

export function RecordingPreview({ item, recording }: RecordingProps) {
  const { t } = useAdminT();
  return (
    <>
      <div className="adm-meta">
        {[
          recording.capture
            ? (({ watch: 'Apple Watch', phone: 'iPhone', mac: 'Mac' } as Record<string, string>)[
                recording.capture.device
              ] ?? recording.scope)
            : recording.scope,
          recording.capture && t('resources.voicePart', { part: recording.capture.part }),
          recording.recorded_at && new Date(recording.recorded_at).toLocaleString(),
          recording.custom_title && recording.source_title,
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      <RecordingContents key={item.key} item={item} recording={recording} />
    </>
  );
}

export function RecordingEditor({ item, recording, back }: RecordingProps & { back: (changed?: boolean) => void }) {
  const { t } = useAdminT();
  const cache = useQueryClient();
  const tagData = useQuery(adminTagsQueryOptions);
  const revisionRef = useRef(item.revision);
  const [values, setValues] = useState({
    title: recording.custom_title ?? '',
    notes: recording.notes,
    tags: item.tags,
    category: item.category,
  });
  const baseRef = useRef(values);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const change = (next: Partial<typeof values>) => {
    setValues((v) => ({ ...v, ...next }));
    setDirty(true);
    setError('');
  };
  const pending = useMemo(() => (dirty ? values : null), [dirty, values]);
  const autosave = useAutoSave(
    pending,
    async (snapshot, current) => {
      setError('');
      try {
        const saved = await saveRecording(
          item.id,
          {
            ...snapshot,
            title: snapshot.title.trim(),
            revision: revisionRef.current,
          },
          baseRef.current,
        );
        baseRef.current = {
          title: snapshot.title.trim(),
          notes: snapshot.notes,
          tags: saved.tags,
          category: saved.category,
        };
        const added = saved.tags.filter((name) => !snapshot.tags.includes(name));
        if (added.length) setValues((previous) => ({ ...previous, tags: [...new Set([...previous.tags, ...added])] }));
        revisionRef.current = saved.revision;
        if (current()) setDirty(false);
        void cache.invalidateQueries({ queryKey: ['admin', 'studio'] });
        void cache.invalidateQueries({ queryKey: ['admin', 'resources', 'inventory'] });
        void cache.invalidateQueries({ queryKey: ['admin', 'resources', 'list'] });
        void cache.invalidateQueries({ queryKey: ['admin', 'resources', 'detail', item.key] });
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : t('resources.saveError'));
        return false;
      }
    },
    { includeSearch: true },
  );
  const busy = autosave.state === 'saving';
  const finish = async () => {
    if (await autosave.flush(true)) back(true);
  };
  return (
    <form
      className="res-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void finish();
      }}
    >
      <PageHead
        title={t('resources.recording')}
        latin=""
        meta={recording.source_title}
        actions={
          <>
            <output className="adm-meta" aria-live="polite">
              {error
                ? t('common.autoFailed')
                : busy || dirty
                  ? t('common.saving')
                  : autosave.state === 'saved'
                    ? t('common.autoSaved')
                    : ''}
            </output>
            <AdminButton type="submit" variant="primary" loading={busy}>
              {t(error ? 'common.retryAuto' : 'common.done')}
            </AdminButton>
          </>
        }
      />
      {error && (
        <div role="alert" className="adm-row">
          <span>{error}</span>
          <AdminButton
            size="sm"
            onClick={() => {
              if (autosave.discard()) back(true);
            }}
          >
            {t('resources.discardRecording')}
          </AdminButton>
        </div>
      )}
      <label>
        {t('resources.title')}
        <AdminInput
          maxLength={180}
          placeholder={recording.source_title}
          value={values.title}
          onChange={(e) => change({ title: e.target.value })}
        />
      </label>
      <label>
        {t('resources.recordingNotes')}
        <AdminTextarea
          rows={6}
          value={values.notes}
          placeholder={t('resources.notesHint')}
          onChange={(e) => change({ notes: e.target.value })}
        />
      </label>
      <ResourceCategoryField value={values.category} onChange={(category) => change({ category })} />
      <div className="adm-field">
        <span className="adm-caps">{t('editor.side.tags')}</span>
        <ContentTagPicker
          options={(tagData.data ?? []).map(({ name }) => ({ label: name, value: name }))}
          selected={values.tags.map((name) => ({ label: name, value: name }))}
          onChange={(tags) => change({ tags: tags.map((tag) => tag.value) })}
          disabled={!tagData.data}
        />
        {tagData.isError && <p role="alert">{t('profile.readError')}</p>}
      </div>
      <section className="res-preview">
        <RecordingContents item={item} recording={recording} editing />
      </section>
    </form>
  );
}
