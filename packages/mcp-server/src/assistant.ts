#!/usr/bin/env node
import { parseEnv } from 'node:util';
import { protectedText, siteOrigin } from './profile.js';
import { ApiClient } from './api.js';
import { apiConnection } from './credentials.js';
import { maintenanceTools, instructions } from './maintenance.js';
import { serve } from './serve.js';
import { ownerPrompts } from './prompts.js';
import { recordingFolder, recordingUsage } from './recordingFolder.js';
import { attachReview } from './films.js';

async function main() {
  const [command = 'mcp', name] = process.argv.slice(2);
  if (command === 'codex') {
    // Never inherit the parent CLI's account or site. The local plugin points
    // only to a protected settings file, outside the plugin and its cache.
    if (!name) throw Error('Set an explicit owner profile for the Codex plugin.');
    const api = new ApiClient(() => {
      const env = parseEnv(protectedText(name));
      const baseUrl = siteOrigin(process.argv[4] || env.KOIMSURAI_API_URL || '');
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseUrl).hostname);
      if ((!local || env.KOIMSURAI_API_URL) && siteOrigin(env.KOIMSURAI_API_URL || '') !== baseUrl)
        throw Error('The owner profile does not match the requested site.');
      const token = env.KOIMSURAI_ADMIN_TOKEN;
      const username = env.ADMIN_USERNAME,
        password = env.ADMIN_PASSWORD;
      if (!token && !(local && username && password))
        throw Error('Use an owner token or a private local login profile.');
      return token ? { baseUrl, token } : { baseUrl, username, password };
    });
    return serve('everme-owner', maintenanceTools(api), instructions, ownerPrompts);
  }
  if (command === '--help' || (command === 'recordings' && (!name || name === '--help'))) {
    console.log(
      'Everme • mcp | doctor | tools | call TOOL < input.json | film-cut ID PLAN_REVISION voice|music CURRENT_CUT_REVISION < review.mp4 | ' +
        recordingUsage +
        '. Set KOIMSURAI_API_URL and credentials in the process environment.',
    );
    return;
  }
  if (!['mcp', 'doctor', 'tools', 'call', 'recordings', 'film-cut'].includes(command))
    throw Error('Expected mcp, doctor, tools, recordings, film-cut or call TOOL.');
  const site = process.env.KOIMSURAI_API_URL;
  if (!site && command !== 'tools') throw Error('Set KOIMSURAI_API_URL to your Everme site first.');
  // Do not silently use credentials found in an unrelated working directory.
  const config = apiConnection(site || 'http://127.0.0.1', '');
  if (command !== 'tools' && !config.token && !(config.username && config.password))
    throw Error(
      'Configure the site owner login in a protected environment file (KOIMSURAI_ENV_FILE) or provide a site token.',
    );
  const api = new ApiClient(config);
  if (command === 'film-cut') {
    console.log(JSON.stringify(await attachReview(api, process.argv.slice(3), process.stdin), null, 2));
    return;
  }
  if (command === 'recordings') return recordingFolder(api, process.argv.slice(3));
  const tools = maintenanceTools(api);
  if (command === 'mcp') return serve('everme-maintain', tools, instructions, ownerPrompts);
  if (command === 'tools') {
    console.log(
      JSON.stringify(
        tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        null,
        2,
      ),
    );
    return;
  }
  const tool = tools.find((t) => t.name === (command === 'doctor' ? 'everme_get_started' : name));
  if (!tool) throw Error('Unknown tool. Run tools to inspect this version.');
  let args = {};
  if (command === 'call') {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 12 * 1024 * 1024) throw Error('JSON too large.');
      chunks.push(chunk);
    }
    try {
      args = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    } catch {
      throw Error('Expected one JSON object on stdin.');
    }
  }
  console.log(JSON.stringify(await tool.handler(args), null, 2));
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'Everme connection failed.');
  process.exitCode = 1;
});
