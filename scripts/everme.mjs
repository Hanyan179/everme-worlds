#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// A source checkout can be inspected before it has dependencies. Never
// send the installation's credentials to whoever happens to own the port.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const here = (name) => join(root, name);
const site = 'http://127.0.0.1:14998';
const port = Number(new URL(site).port);
const backend = here('.env.backend');
const assistant = here('packages/mcp-server/dist/assistant.js');
const local = here('scripts/local-site.mjs');
const starter = true;
const [action = 'check', arg, ...extra] = process.argv.slice(2);
const help =
  'node scripts/everme.mjs check | start | connect | plugin NEW_DIRECTORY | tools | call TOOL < input.json | mcp | film-cut ID PLAN_REVISION voice|music CURRENT_CUT_REVISION < review.mp4';
const print = (value) => console.log(JSON.stringify(value, null, 2));
const inspect = (cmd, args) => {
  const result = spawnSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    timeout: 12000,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return result.status === 0 ? result.stdout.trim() : null;
};
const checked = (cmd, args, env = process.env) => {
  const child = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env });
  if (child.status !== 0) throw Error('Step failed. Resolve the preceding error before retrying.');
};
const manage = (step) => checked(process.execPath, [local, step]);
const initialized = () => {
  const files = [here('.env'), backend].map((file) => lstatSync(file, { throwIfNoEntry: false }));
  if (files.every((file) => !file)) return false;
  if (!files.every((file) => file?.isFile()))
    throw Error('Restore both original settings files for this installation. Do not regenerate credentials.');
  return true;
};
function privateProfile() {
  const file = lstatSync(backend);
  if (!file.isFile() || (process.getuid && (file.uid !== process.getuid() || (file.mode & 0o077) !== 0)))
    throw Error('Use the original owner-only .env.backend (0600). Never paste credentials into chat.');
}
async function boundHere() {
  const ids = inspect('docker', [
    'ps',
    '--filter',
    'label=com.docker.compose.service=caddy',
    '--filter',
    'publish=' + port,
    '--format',
    '{{.ID}}',
  ]);
  if (ids === null) throw Error('Start the local Docker engine and retry.');
  for (const id of ids.split('\n').filter(Boolean)) {
    const dir = inspect('docker', [
      'inspect',
      '--format',
      '{{index .Config.Labels "com.docker.compose.project.working_dir"}}',
      id,
    ]);
    if (!dir || !existsSync(dir) || realpathSync(dir) !== root) continue;
    const binding = inspect('docker', ['port', id, '80/tcp']);
    if (binding?.split('\n').includes('127.0.0.1:' + port)) return 'here';
  }
  return new Promise((done) => {
    const probe = createServer();
    probe.once('error', () => done('occupied'));
    probe.listen(port, '127.0.0.1', () => probe.close(() => done('free')));
  });
}
async function healthy() {
  try {
    for (const path of ['/api/health', '/', '/admin']) {
      const response = await fetch(site + path, { redirect: 'error', signal: AbortSignal.timeout(9000) });
      await response.body?.cancel();
      if (!response.ok) return false;
    }
    return true;
  } catch {
    return false;
  }
}
function buildClient() {
  if (!existsSync(here('node_modules/.bin/tsc'))) manage('install');
  checked('npm', [
    'exec',
    '--yes',
    '--package=node@26.12.1',
    '--package=pnpm@12.1.0',
    '--',
    'pnpm',
    '--filter',
    '@everme/mcp-server',
    'build',
  ]);
}
async function main() {
  if (action === '--help') return console.log(help);
  if (
    extra.length !== (action === 'film-cut' ? 3 : 0) ||
    !['check', 'start', 'connect', 'plugin', 'tools', 'call', 'mcp', 'film-cut'].includes(action) ||
    ['call', 'plugin', 'film-cut'].includes(action) !== Boolean(arg)
  )
    throw Error(help);
  const configured = initialized();
  const docker = inspect('docker', ['version', '--format', '{{.Server.Version}}']);
  const compose = inspect('docker', ['compose', 'version', '--short']);
  const npm = inspect('npm', ['--version']);
  const binding = docker ? await boundHere() : 'unknown';
  const online = binding === 'here' && (await healthy());
  if (action === 'check') {
    print({
      edition: starter ? 'starter' : 'source',
      site,
      admin: site + '/admin',
      node: process.versions.node,
      npm,
      docker,
      compose,
      configured,
      binding,
      online,
      clientBuilt: existsSync(assistant),
      credentialsChecked: false,
      next:
        !docker || !compose || !npm
          ? 'Install npm and start Docker with Compose.'
          : binding === 'occupied'
            ? 'Choose the installation already serving this port or free it first.'
            : online
              ? 'Open the site. Use connect only for authorized owner maintenance.'
              : binding === 'here'
                ? 'Check this installation with node scripts/local-site.mjs status.'
                : 'node scripts/everme.mjs start',
    });
    return;
  }
  if (!docker || !compose) throw Error('Start Docker with Compose and run check again.');
  if (binding === 'occupied') throw Error('The port belongs to another installation. Nothing changed.');
  if (action === 'start') {
    if (!online) {
      if (binding === 'here') throw Error('This installation is running but not ready. Inspect local-site.mjs status.');
      if (!npm) throw Error('Install Node.js with npm before starting.');
      if (!configured) manage('init');
      manage('validate');
      manage('install');
      manage('build');
      if (!starter) manage('build-backend');
      manage('up');
      if ((await boundHere()) !== 'here' || !(await healthy()))
        throw Error('Could not verify the site, admin and API. Check local-site.mjs status.');
    }
    print({
      site,
      admin: site + '/admin',
      online: true,
      reused: online,
      ownerAccess: 'not requested',
      contentWritten: false,
    });
    return;
  }
  if (!configured || !online) throw Error('Start and verify this checkout first. No owner credentials used.');
  privateProfile();
  if (action === 'connect') buildClient();
  if (!existsSync(assistant)) throw Error('Run node scripts/everme.mjs connect before using the owner client.');
  if (action === 'plugin') {
    checked(process.execPath, [here('scripts/export-everme-codex.mjs'), 'owner', resolve(arg), backend, site]);
    return;
  }
  const env = { ...process.env, KOIMSURAI_API_URL: site, KOIMSURAI_ENV_FILE: backend };
  for (const key of ['KOIMSURAI_ADMIN_TOKEN', 'KOIMSURAI_ADMIN_USERNAME', 'KOIMSURAI_ADMIN_PASSWORD']) delete env[key];
  const command =
    action === 'connect'
      ? ['doctor']
      : action === 'film-cut'
        ? [action, arg, ...extra]
        : action === 'call'
          ? ['call', arg]
          : [action];
  checked(process.execPath, [assistant, ...command], env);
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
