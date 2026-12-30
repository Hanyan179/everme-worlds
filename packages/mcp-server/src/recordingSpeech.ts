// Optional local worker. This module only runs on the trusted owner's computer.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ResourceDetail, ResourceItem, SpeechSubmission } from '@everme/api-types';
import type { ApiClient } from './api.js';

type Recognition = Omit<SpeechSubmission, 'revision' | 'audio_sha256'>;

export function recognizeLocally(audio: Uint8Array): Promise<Recognition> {
  const root = resolve(process.env.EVERME_ASR_HOME || join(homedir(), '.local', 'share', 'everme', 'voice'));
  const program = join(root, 'runtime', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const script = fileURLToPath(new URL('../asr/recognize.py', import.meta.url));
  return new Promise((ok, fail) => {
    const child = spawn(program, ['-I', '-B', script], {
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
      timeout: 45 * 60 * 1000,
      env: { EVERME_ASR_HOME: root, ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}) },
    });
    const chunks: Buffer[] = [];
    let count = 0;
    const failure = () =>
      fail(Error('Local recognition failed. Check asr/setup.py and the audio file. The original is retained.'));
    child.on('error', failure);
    child.stdin.on('error', failure);
    child.stdout.on('data', (b: Buffer) => {
      count += b.length;
      if (count > 3 * 1024 * 1024) {
        child.kill();
        failure();
        return;
      }
      chunks.push(b);
    });
    child.once('close', (code) => {
      if (code !== 0) return failure();
      try {
        const { engine, duration_ms, quality, segments } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!Array.isArray(segments) || !Number.isInteger(duration_ms) || !engine) return failure();
        ok({ engine, duration_ms, quality, segments });
      } catch {
        failure();
      }
    });
    child.stdin.end(audio);
  });
}

export async function transcribeRecording(api: ApiClient, key: string, revision: number, local?: Uint8Array) {
  const id = /^recording:([1-9]\d*)$/.exec(key)?.[1];
  if (!id) throw Error('Select a recording.');
  const read = () => api.request<ResourceDetail>('GET', '/api/admin/resources/' + encodeURIComponent(key));
  const { item, recording } = await read();
  if (item.key !== key || item.status !== 'draft' || !recording?.audio_sha256)
    throw Error('Private recording audio unavailable.');
  if (recording.transcript || recording.speech) {
    return { key, revision: item.revision, recognition: recording.transcript ? 'source' : 'existing', verified: true };
  }
  if (revision !== item.revision) throw Error('Recording changed. Read it again.');
  const audio = local ?? (await api.recordingAudio(id));
  if (createHash('sha256').update(audio).digest('hex') !== recording.audio_sha256)
    throw Error('Recording digest mismatch.');
  const result = await recognizeLocally(audio);
  const body: SpeechSubmission = { ...result, revision, audio_sha256: recording.audio_sha256 };
  const saved = await api.request<ResourceItem>('POST', '/api/admin/recordings/' + id + '/speech', { body });
  const after = await read();
  const speech = after.recording?.speech;
  if (
    saved.key !== key ||
    saved.revision !== after.item.revision ||
    after.item.status !== 'draft' ||
    !speech ||
    speech.engine !== result.engine ||
    speech.duration_ms !== result.duration_ms ||
    speech.quality !== result.quality ||
    after.recording?.audio_sha256 !== recording.audio_sha256 ||
    result.segments.some((s) => !speech.raw_vtt.includes('\n' + s.text + '\n'))
  )
    throw Error('Recording changed during local transcription. Read the existing item.');
  return {
    key,
    revision: saved.revision,
    recognition: 'processed',
    quality: speech.quality,
    segments: result.segments.length,
    verified: true,
  };
}
