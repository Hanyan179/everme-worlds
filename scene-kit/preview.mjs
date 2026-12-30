// SPDX-License-Identifier: AGPL-3.0-only
import { build } from 'vite';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
export async function previewHtml(source = root) {
  const dir = join(source, 'scene-kit/preview');
  const result = await build({
    root: dir,
    configFile: false,
    resolve: { alias: [{ find: /^three$/, replacement: fileURLToPath(import.meta.resolve('three')) }] },
    logLevel: 'error',
    publicDir: false,
    envDir: false,
    build: {
      write: false,
      minify: true,
      sourcemap: false,
      lib: { entry: join(dir, 'app.ts'), name: 'EvermePreview', formats: ['iife'] },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  const chunks = bundle.output.filter((c) => c.type === 'chunk');
  if (chunks.length !== 1 || bundle.output.length !== 1)
    throw Error('Preview must be a single local bundle with procedural assets.');
  const [html, styles, license] = await Promise.all([
    readFile(join(dir, 'index.html'), 'utf8'),
    readFile(join(dir, 'style.css'), 'utf8'),
    readFile(resolve(root, 'node_modules/three/LICENSE'), 'utf8'),
  ]);
  const script = (
    'try{' +
    chunks[0].code +
    '\n}catch(error){document.getElementById("failure").hidden=false;document.getElementById("overlay").hidden=true;console.error(error)}'
  ).replace(/<\/script/gi, '<\\/script');
  const sha = createHash('sha256').update(script).digest('base64');
  const csp =
    "default-src 'none'; base-uri 'none'; connect-src 'none'; script-src 'sha256-" +
    sha +
    "'; style-src 'unsafe-inline'; img-src data:; form-action 'none'";
  return html
    .replace('<head>', '<head>\n  <meta http-equiv="Content-Security-Policy" content="' + csp + '">')
    .replace('/*__STYLES__*/', () => styles)
    .replace('/*__APP__*/', () => script)
    .replace(
      '</body>',
      () =>
        '<script type="text/plain" id="notices">Everme Scene Kit · AGPL-3.0-only · Three.js\n' +
        license +
        '</script></body>',
    );
}
export async function preview(port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error('Choose a local port between 1024 and 65535.');
  const html = await previewHtml();
  // Serve only the compiled example. No source-tree or filesystem access from HTTP.
  const server = createServer((req, res) => {
    const url = URL.parse(req.url, 'http://127.0.0.1');
    if (!url) {
      res.writeHead(400);
      res.end();
      return;
    }
    if (url.pathname !== '/' || !['HEAD', 'GET'].includes(req.method)) {
      res.writeHead(url.pathname === '/favicon.ico' ? 204 : 404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : html);
  });
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', done);
  });
  console.log('Everme · http://127.0.0.1:' + port + '/ · Ctrl+C to stop');
}
