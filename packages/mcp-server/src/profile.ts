// Dedicated Codex profiles must not fall back to credentials from the current
// directory or the parent process. The sender never imports the site client.
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';

export function siteOrigin(value: string): string {
  let site: URL;
  try {
    site = new URL(value);
  } catch {
    throw Error('Invalid site origin.');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
  if (
    (site.protocol !== 'https:' && !(loopback && site.protocol === 'http:')) ||
    site.username ||
    site.password ||
    site.search ||
    site.hash ||
    site.pathname !== '/'
  )
    throw Error('Use an HTTPS site origin or loopback HTTP. Do not include credentials, paths or query parameters.');
  return site.origin;
}

export function protectedText(file: string): string {
  if (!isAbsolute(file)) throw Error('Provide an absolute profile path.');
  try {
    const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = fstatSync(fd);
      if (
        !stat.isFile() ||
        stat.size > 65536 ||
        (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0))
      )
        throw Error();
      return readFileSync(fd, 'utf8');
    } finally {
      closeSync(fd);
    }
  } catch {
    throw Error('The profile must be a private, owner-readable file (0600), not a symlink.');
  }
}
