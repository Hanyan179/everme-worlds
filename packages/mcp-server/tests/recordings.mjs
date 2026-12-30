// Real CLI, MCP, HTTP and SQLite. Invoked only by the disposable maintenance fixture.
import { strict as assert } from 'node:assert';
import { spawnSync, spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm, symlink, rename, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';
import { once } from 'node:events';

function wave() {
  const b = Buffer.alloc(44 + 16000);
  b.write('RIFF');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(b.length - 44, 40);
  for (let i = 0; i < 8000; i++) b.writeInt16LE(Math.round(700 * Math.sin((i * Math.PI) / 10)), 44 + 2 * i);
  return b;
}

export async function checkRecordings({ run, server, origin, token }) {
  const env = { KOIMSURAI_API_URL: origin, KOIMSURAI_ADMIN_TOKEN: token };
  const root = await mkdtemp(join(tmpdir(), 'everme-synthetic-recordings-'));
  const folder = join(root, 'exports');
  const list = () => run('everme_list_resources', { kind: 'recording' });
  const args = (mode) => [server, 'recordings', mode, folder, '--scope', 'watch-fixture'];
  const noSensitiveOutput = (text) =>
    assert.doesNotMatch(text, /private-name|secret-transcript|Bearer |KOIMSURAI_|\.wav|\.txt|[\\/]exports[\\/]/);
  const cli = (mode, exit = 0, more = []) => {
    const result = spawnSync(process.execPath, [...args(mode), ...more], { env, encoding: 'utf8', timeout: 30000 });
    noSensitiveOutput(result.stdout + result.stderr);
    assert.equal(result.status, exit, result.stdout + result.stderr);
    return result.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  };
  let watch;
  try {
    await mkdir(folder);
    await writeFile(join(root, 'elsewhere.txt'), 'unrelated');
    await writeFile(join(folder, 'ignored.txt'), 'unrelated');
    await mkdir(join(folder, 'nested'));
    await writeFile(join(folder, 'nested', 'private-name.wav'), wave());
    if (process.platform !== 'win32') await symlink(join(root, 'elsewhere.txt'), join(folder, 'linked.wav'));
    assert.equal(cli('sync')[0].examined, 0);
    const source = {
      scope: 'transcriber',
      external_id: 'memo-1',
      source_version: 1,
      title: 'Private record',
      transcript: 'secret-transcript',
    };
    await run('everme_plan_recording', { ...source, path: '/not-an-allowed-field' }, true);
    const plan = await run('everme_plan_recording', source);
    assert.equal(plan.revision, 0);
    assert.equal((await list()).total, 0);
    const receipt = await run('everme_import_recording', { ...source, expected_revision: plan.revision });
    assert.equal(receipt.verified, true);
    assert.equal((await run('everme_import_recording', { ...source, expected_revision: 0 })).action, 'unchanged');
    const key = receipt.key;
    const summary = await run('everme_get_resource', { key });
    assert.equal(summary.reference, null);
    assert(!Object.hasOwn(summary, 'recording'));
    await run('everme_update_draft', { key, revision: 1, content: 'unexpected' }, true);
    const saved = await run('everme_annotate_recording', {
      key,
      revision: 1,
      title: 'My title',
      notes: 'My notes',
      tags: ['audio', 'coast'],
    });
    await run('everme_annotate_recording', { key, revision: 1, notes: 'stale' }, true);
    await run('everme_import_recording', { ...source, transcript: 'changed', expected_revision: saved.revision }, true);
    await run('everme_import_recording', {
      ...source,
      transcript: 'corrected',
      source_version: 2,
      expected_revision: saved.revision,
    });
    const read = await run('everme_get_resource', { key, include_content: true });
    assert.equal(read.title, 'My title');
    assert.equal(read.recording.transcript, 'corrected');
    assert.equal(read.recording.notes, 'My notes');
    assert.equal(
      (await run('everme_list_resources', { kind: 'recording', tags: ['coast', 'audio'], tag_mode: 'all' })).total,
      1,
    );
    const file = join(folder, 'private-name');
    await writeFile(file + '.wav', wave());
    const exportTime = new Date('2026-01-01T12:00:00Z');
    await utimes(file + '.wav', exportTime, exportTime);
    assert.equal(cli('plan')[0].audio_required, true);
    assert.equal((await list()).total, 1);
    const first = cli('sync')[0];
    assert(first.committed && first.verified);
    assert.equal(cli('sync')[0].action, 'unchanged');
    const bytes = await fetch(origin + '/api/admin/recordings/' + first.key.split(':')[1] + '/audio', {
      headers: { authorization: 'Bearer ' + token },
    });
    assert(bytes.ok);
    assert.equal(bytes.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(Buffer.from(await bytes.arrayBuffer()), wave());
    await run('everme_transcribe_recording', { key: first.key, revision: first.revision, path: 'untrusted.wav' }, true);
    let audioRevision = first.revision;
    if (process.env.EVERME_TEST_ASR_HOME) {
      const decoded = await run('everme_transcribe_recording', { key: first.key, revision: audioRevision });
      assert.equal(decoded.recognition, 'processed');
      assert.equal(decoded.quality, 'no_speech');
      assert.equal(decoded.segments, 0);
      audioRevision = decoded.revision;
      assert.equal(
        (await run('everme_transcribe_recording', { key: first.key, revision: audioRevision })).recognition,
        'existing',
      );
    }

    let out = '';
    watch = spawn(process.execPath, args('watch'), { env, stdio: ['ignore', 'pipe', 'pipe'] });
    watch.stdout.on('data', (chunk) => {
      out += chunk;
    });
    watch.stderr.on('data', (chunk) => {
      out += chunk;
    });
    const waitFor = async (match) => {
      for (let i = 0; i < 100 && !out.includes(match); i++) {
        assert.equal(watch.exitCode, null);
        await pause(200);
      }
      noSensitiveOutput(out);
      assert(out.includes(match), out);
    };
    await waitFor('"unchanged"');
    await writeFile(file + '.txt.tmp', 'secret-transcript');
    await utimes(file + '.txt.tmp', exportTime, exportTime);
    await rename(file + '.txt.tmp', file + '.txt');
    await waitFor('"update"');
    const updated = await run('everme_get_resource', { key: first.key, include_content: true });
    assert.equal(updated.recording.transcript, 'secret-transcript');
    assert.equal(updated.revision, audioRevision + 1);
    assert.equal(
      (await run('everme_transcribe_recording', { key: first.key, revision: updated.revision })).recognition,
      'source',
    );
    await writeFile(
      join(folder, 'second.recording.json'),
      JSON.stringify({ id: 'from-export', title: 'Second', source_version: 1, transcript: 'One more note' }),
    );
    await waitFor('"create"');
    const closed = once(watch, 'exit');
    watch.kill('SIGTERM');
    await closed;
    watch = undefined;
    assert.equal((await list()).total, 3);
    assert.equal(cli('sync').filter((r) => r.action === 'unchanged').length, 2);
    await writeFile(file + '.md', 'different transcription');
    assert(cli('sync', 1).some((v) => v.error === 'ambiguous_pair'));
    await rm(file + '.md');
    await rm(file + '.txt');
    await rm(file + '.wav');
    await writeFile(join(folder, 'unsafe.recording.json'), JSON.stringify({ path: '../elsewhere.txt' }));
    assert(cli('sync', 1).some((v) => v.error === 'invalid_manifest'));
    assert.equal((await list()).total, 3);
    await rm(join(folder, 'unsafe.recording.json'));
    assert.equal(cli('sync', 0, ['--transcripts']).filter((v) => v.action === 'create').length, 1);
    assert.equal((await list()).total, 4);
    console.log('PASS recordings: live folder, late transcript, private bytes, notes, version checks and restart');
  } finally {
    watch?.kill('SIGTERM');
    await rm(root, { recursive: true, force: true });
  }
}
