// Shared stdio transport for the full owner client and the smaller scene client.
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  ErrorCode,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { describePrompt, promptMessage, type GuidePrompt } from './prompts.js';
import type { Tool } from './toolSpec.js';

export async function serve(name: string, tools: Tool[], instructions?: string, prompts: readonly GuidePrompt[] = []) {
  const byName = new Map(tools.map((t) => [t.name, t]));

  const capabilities = prompts.length ? { tools: {}, prompts: {} } : { tools: {} };
  const server = new Server({ name, version: '0.1.0' }, { capabilities, instructions });

  if (prompts.length) {
    server.setRequestHandler(ListPromptsRequestSchema, () => ({ prompts: prompts.map(describePrompt) }));
    server.setRequestHandler(GetPromptRequestSchema, ({ params }) => {
      try {
        return promptMessage(prompts, params.name, params.arguments);
      } catch {
        throw new McpError(ErrorCode.InvalidParams, 'Unknown prompt or invalid identifier.');
      }
    });
  }

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const tool = byName.get(req.params.name);
    if (!tool) {
      return { content: [{ type: 'text', text: `未知工具：${req.params.name}` }], isError: true };
    }
    try {
      const result = await tool.handler(req.params.arguments ?? {});
      const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
      return { content: [{ type: 'text', text }] };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { content: [{ type: 'text', text: `錯誤：${msg}` }], isError: true };
    }
  });

  await server.connect(new StdioServerTransport());
}
