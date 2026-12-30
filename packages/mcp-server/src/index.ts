#!/usr/bin/env node
// Stdout belongs to the MCP protocol. Send diagnostics to stderr only.
import { ApiClient } from './api.js';
import { apiConnection } from './credentials.js';
import { makeTools } from './tools.js';
import { serve } from './serve.js';

const api = new ApiClient(apiConnection('http://127.0.0.1:14998'));
serve('everme-admin', makeTools(api))
  .then(() => {
    console.error('[everme-mcp] 已就緒（stdio）');
  })
  .catch((error) => {
    console.error('[everme-mcp] 啟動失敗', error);
    process.exit(1);
  });
