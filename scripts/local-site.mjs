// SPDX-License-Identifier: AGPL-3.0-only
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, existsSync, lstatSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const action = process.argv[2] ?? 'status';
const file = (name) => join(root, name);
const run = (cmd, args, env = process.env) => {
  const child = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
};
const create = (name, entries) => {
  if (existsSync(file(name))) {
    console.log('Leaving existing ' + name + ' unchanged.');
    return;
  }
  writeFileSync(file(name), entries.join('\n') + '\n', { mode: 0o600, flag: 'wx' });
  console.log('Created ' + name + '.');
};
const regular = (name) => existsSync(file(name)) && lstatSync(file(name)).isFile();
const commands = {
  'build-backend': ['build', 'backend-rs'],
  up: ['up', '-d', '--build', '--wait', 'caddy'],
  restart: ['up', '-d', '--no-deps', '--build', '--force-recreate', '--wait', 'frontend'],
  stop: ['stop'],
  status: ['ps'],
  validate: ['config', '--quiet'],
};
if (action === 'init') {
  if (regular('.env') && !regular('.env.backend'))
    throw Error('Restore the deployment secrets for this instance before using its database.');
  create('.env', [
    'EVERME_INSTANCE=everme-local-' + randomBytes(7).toString('hex'),
    'TZ=Asia/Shanghai',
    'SITE_URL=http://127.0.0.1:14998',
    'VITE_SENTRY_DSN=',
    'VITE_PLAUSIBLE_SCRIPT=',
  ]);
  create('.env.backend', [
    'JWT_SECRET=' + randomBytes(48).toString('hex'),
    'AI_CONFIG_ENCRYPTION_KEY=' + randomBytes(32).toString('base64'),
    'ADMIN_USERNAME=owner',
    'ADMIN_PASSWORD=' + randomBytes(32).toString('base64url'),
    'OWNER_EMAIL=',
    'SITE_DISABLED_PAGES=collection,log,messages,photos,friends,colophon',
    'GEOIP_DOWNLOAD=0',
    'ENABLE_BAHAMUT_SYNC=0',
    'ENABLE_SIMKL_SYNC=0',
    'ENABLE_TW_ISBN_SYNC=0',
  ]);
} else if (['install', 'build', 'test', 'typecheck'].includes(action)) {
  const args =
    action === 'install'
      ? ['install', '--frozen-lockfile']
      : action === 'typecheck'
        ? ['exec', 'tsc', '--noEmit']
        : [action];
  run('npm', ['exec', '--yes', '--package=node@26.12.1', '--package=pnpm@12.1.0', '--', 'pnpm', ...args]);
} else if (Object.hasOwn(commands, action)) {
  if (!regular('.env') || !regular('.env.backend'))
    throw Error('Initialize this installation with node scripts/local-site.mjs init.');
  const id = /^EVERME_INSTANCE=(everme-local-[a-f0-9]{14})$/m.exec(readFileSync(file('.env'), 'utf8'))?.[1];
  if (!id) throw Error('Expected the local instance identifier from init.');
  if (['up', 'restart'].includes(action) && !regular('.output/nitro.json'))
    throw Error('Build from this source with node scripts/local-site.mjs build.');
  const env = { ...process.env, EVERME_INSTANCE: id };
  run('docker', ['compose', '--project-name', id, '-f', 'docker-compose.yml', ...commands[action]], env);
  if (action === 'up' || action === 'restart') console.log('Everme · http://127.0.0.1:14998/');
} else throw Error('Use init, install, typecheck, test, build, build-backend, validate, up, status, restart or stop.');
