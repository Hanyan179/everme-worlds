// The dedicated export folder is the only filesystem boundary. Never follow
// paths or commands in a manifest, scan subdirectories, or copy site secrets.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { join, parse, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { RecordingInput } from '@everme/api-types';
import { SiteRequestError, type ApiClient } from './api.js';
import { importRecording, planRecording, recordingCapabilities } from './recordings.js';
import { transcribeRecording } from './recordingSpeech.js';

export const recordingUsage =
  'recordings plan|sync|watch DIRECTORY --scope ACCOUNT_ALIAS [--transcripts] [--transcribe]';
const maxAudio = 50 * 1024 * 1024;
const maxText = 1024 * 1024;
const digest = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
type Role = 'audio' | 'text' | 'metadata';
interface Part {
  role: Role;
  name: string;
  size: number;
  stamp: string;
  time: number;
}
interface Batch {
  stem: string;
  parts: Part[];
  signature: string;
}
const signature = (s: { ino: number; dev: number; size: number; mtimeMs: number; ctimeMs: number }) =>
  [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join(':');

async function inventory(folder: string, transcripts: boolean) {
  const groups = new Map<string, Part[]>();
  for (const entry of (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const match = /^(.+)\.(recording\.json|wav|m4a|mp3|aac|flac|ogg|opus|webm|txt|md|srt|vtt)$/i.exec(entry.name);
    if (!match) continue;
    const stem = match[1];
    const role: Role = /^recording/i.test(match[2])
      ? 'metadata'
      : /^(txt|md|srt|vtt)$/i.test(match[2])
        ? 'text'
        : 'audio';
    const st = await lstat(join(folder, entry.name));
    if (!st.isFile()) continue;
    const parts = groups.get(stem) ?? [];
    parts.push({ role, name: entry.name, size: st.size, stamp: signature(st), time: st.mtimeMs });
    groups.set(stem, parts);
  }
  const batches: Batch[] = [];
  for (const [stem, parts] of groups) {
    // Arbitrary notes are never imported from a recording folder by default.
    if (!transcripts && parts.every((p) => p.role === 'text')) continue;
    batches.push({ stem, parts, signature: JSON.stringify(parts) });
  }
  return batches;
}

class FolderProblem extends Error {}
async function readPart(folder: string, part: Part) {
  if (part.size === 0) throw new FolderProblem('empty_file');
  const limit = part.role === 'audio' ? maxAudio : part.role === 'metadata' ? 3 * maxText : maxText;
  if (part.size > limit) throw new FolderProblem('file_too_large');
  const file = await open(
    join(folder, part.name),
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || signature(stat) !== part.stamp)
      throw new FolderProblem('file_changed_or_linked');
    // A writer may still append data. Bound every read by the checked size.
    const bytes = Buffer.alloc(part.size);
    let offset = 0;
    while (offset < part.size) {
      const { bytesRead } = await file.read(bytes, offset, part.size - offset, offset);
      if (!bytesRead) throw new FolderProblem('file_changed');
      offset += bytesRead;
    }
    if (signature(await file.stat()) !== part.stamp) throw new FolderProblem('file_changed');
    return bytes;
  } finally {
    await file.close();
  }
}

async function prepare(folder: string, scope: string, group: Batch) {
  const { parts, stem } = group;
  if (new Set(parts.map((p) => p.role)).size !== parts.length) throw new FolderProblem('ambiguous_pair');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const text = async (part: Part) => decoder.decode(await readPart(folder, part));
  const metadata = parts.find((p) => p.role === 'metadata');
  const audio = parts.find((p) => p.role === 'audio');
  const transcript = parts.find((p) => p.role === 'text');
  const meta = metadata ? JSON.parse(await text(metadata)) : {};
  if (
    !meta ||
    typeof meta !== 'object' ||
    Array.isArray(meta) ||
    Object.keys(meta).some(
      (k) => !['id', 'source_version', 'title', 'recorded_at', 'transcript', 'capture'].includes(k),
    ) ||
    ['id', 'title', 'recorded_at', 'transcript'].some((k) => k in meta && typeof meta[k] !== 'string') ||
    ('source_version' in meta && (!Number.isSafeInteger(meta.source_version) || meta.source_version <= 0))
  )
    throw new FolderProblem('invalid_manifest');
  if (transcript && 'transcript' in meta) throw new FolderProblem('ambiguous_transcript');
  const body = transcript ? await text(transcript) : (meta.transcript ?? null);
  if (!audio && !body?.trim()) throw new FolderProblem('missing_content');
  const bytes = audio ? await readPart(folder, audio) : null;
  // Some exporters preserve timestamps. A later companion file must advance
  // the fallback version even if it has exactly the original file's mtime.
  const latest = Math.floor(Math.max(...parts.map((p) => p.time)));
  const components = (audio ? 1 : 0) + (body ? 2 : 0);
  const input: RecordingInput = {
    capture: meta.capture ?? null,
    scope,
    external_id: meta.id ?? 'file:' + digest(stem.normalize('NFC')),
    source_version: meta.source_version ?? latest * 4 + components,
    title: meta.title ?? stem,
    recorded_at: meta.recorded_at ?? null,
    transcript: body,
    audio_sha256: bytes ? digest(bytes) : null,
  };
  return { input, bytes };
}

function reportError(e: unknown) {
  if (e instanceof SiteRequestError) {
    if (e.code && /^(recording_[a-z_]+|resource_changed|resource_invalid)$/.test(e.code)) return e.code;
    return 'http_' + e.status;
  }
  if (e instanceof FolderProblem) return e.message;
  if (e instanceof SyntaxError) return 'invalid_manifest';
  return 'read_or_connection_failed';
}

export async function recordingFolder(api: ApiClient, args: string[]) {
  const [mode, location, flag, scope, ...options] = args;
  const transcribe = options.includes('--transcribe');
  if (
    !['plan', 'sync', 'watch'].includes(mode) ||
    !location ||
    flag !== '--scope' ||
    !scope ||
    !/^[a-z0-9_.:@-]{1,64}$/i.test(scope) ||
    options.some((option) => !['--transcripts', '--transcribe'].includes(option)) ||
    new Set(options).size !== options.length
  )
    throw Error(recordingUsage);
  const watch = mode === 'watch';
  const capabilities = await recordingCapabilities(api).catch(() => {
    throw Error('Cannot verify the site and owner. No files read.');
  });
  if (!capabilities) throw Error('This site does not support private recording intake. No files read.');
  if (transcribe && capabilities.speech_protocol !== 1)
    throw Error('Upgrade the site for local transcription. No files read.');
  const folder = await realpath(location).catch(() => null);
  const initial = folder && (await lstat(resolve(location)).catch(() => null));
  if (!folder || !initial || !initial.isDirectory() || folder === parse(folder).root)
    throw Error('Select an existing dedicated export folder, not a link or filesystem root.');
  const completed = new Map<string, string>();
  const retry = new Map<string, { signature: string; next: number; delay: number; error: string }>();
  let prior = new Map<string, string>();
  const log = (v: object) => console.log(JSON.stringify(v));
  if (watch) log({ watching: true, private_only: true });
  const checkDirectory = async () => {
    const st = await lstat(folder);
    if (!st.isDirectory() || st.dev !== initial.dev || st.ino !== initial.ino)
      throw new FolderProblem('folder_changed');
  };
  do {
    let failures = 0;
    let batches: Batch[];
    try {
      await checkDirectory();
      batches = await inventory(folder, options.includes('--transcripts'));
    } catch (e) {
      if (!watch || e instanceof FolderProblem)
        throw Error('Export folder changed or unavailable. Check the selected directory.');
      log({ error: 'folder_unavailable' });
      await wait(5000);
      continue;
    }
    const current = new Map(batches.map((group) => [group.stem, group.signature]));
    for (const stem of completed.keys()) if (!current.has(stem)) completed.delete(stem);
    for (const [stem, last] of retry) if (current.get(stem) !== last.signature) retry.delete(stem);
    for (const batch of batches) {
      const last = retry.get(batch.stem);
      if (
        watch &&
        (prior.get(batch.stem) !== batch.signature ||
          completed.get(batch.stem) === batch.signature ||
          (last && Date.now() < last.next))
      )
        continue;
      const ref = digest(batch.stem).slice(0, 12);
      try {
        await checkDirectory();
        const { input, bytes } = await prepare(folder, scope, batch);
        if (input.capture && capabilities.speech_protocol !== 1) throw new FolderProblem('site_upgrade_required');
        if (
          (bytes?.byteLength ?? 0) > capabilities.max_audio_bytes ||
          Buffer.byteLength(input.transcript ?? '') > capabilities.max_transcript_bytes
        )
          throw new FolderProblem('file_too_large');
        const plan = await planRecording(api, input);
        if (mode === 'plan') {
          log({ ref, ...plan });
          continue;
        }
        // A stable match already has a server receipt. Do not transfer media
        // again for a new transcript or after restarting this process.
        const audio = plan.audio_required && bytes ? new Blob([bytes]) : undefined;
        for (const part of batch.parts) {
          const after = await lstat(join(folder, part.name));
          if (!after.isFile() || signature(after) !== part.stamp) throw new FolderProblem('file_changed');
        }
        const result = await importRecording(api, input, plan.revision, audio);
        log({ ref, ...result });
        if (transcribe && !result.analysis && bytes && !input.transcript && result.key) {
          try {
            const speech = await transcribeRecording(api, result.key, result.revision, bytes);
            log({ ref, ...speech });
          } catch (e) {
            if (e instanceof SiteRequestError) throw e;
            throw new FolderProblem('transcription_pending');
          }
        }
        completed.set(batch.stem, batch.signature);
        retry.delete(batch.stem);
      } catch (e) {
        failures++;
        const error = reportError(e);
        if (!watch || last?.error !== error) log({ ref, error });
        if (watch) {
          const delay = Math.min((last?.delay ?? 2500) * 2, 300000);
          retry.set(batch.stem, { signature: batch.signature, error, delay, next: Date.now() + delay });
        }
      }
    }
    if (!watch) {
      log({ examined: batches.length, failed: failures, mode });
      if (failures) process.exitCode = 1;
      return;
    }
    prior = current;
    await wait(3000);
  } while (watch);
}
