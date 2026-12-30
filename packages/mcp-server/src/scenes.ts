#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
import { ApiClient } from './api.js';
import { apiConnection } from './credentials.js';
import { notebookTools } from './projectNotes.js';
import { placeTools } from './places.js';
import { serve } from './serve.js';
import { designPrompt } from './prompts.js';

async function main() {
  const target = process.env.KOIMSURAI_API_URL;
  if (
    !target ||
    (!process.env.KOIMSURAI_ADMIN_TOKEN &&
      !(process.env.KOIMSURAI_ADMIN_USERNAME && process.env.KOIMSURAI_ADMIN_PASSWORD))
  )
    throw Error('Configure this installation and owner credentials through the process environment.');
  const api = new ApiClient(apiConnection(target));
  await serve('everme-scenes', [...placeTools(api), ...notebookTools(api)], undefined, [designPrompt]);
}
main().catch(() => {
  console.error('Everme scene client could not start. Check the target, credentials and setup.');
  process.exitCode = 1;
});
