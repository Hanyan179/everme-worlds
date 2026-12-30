// SPDX-License-Identifier: AGPL-3.0-only
import { writeFile } from 'node:fs/promises';
import { previewHtml } from './preview.mjs';
await writeFile(new URL('../preview.html', import.meta.url), await previewHtml());
console.log('Built preview.html');
