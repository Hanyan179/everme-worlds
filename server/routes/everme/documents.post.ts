import { assertBodySize, defineEventHandler, getHeader, readBody, setHeader, setResponseStatus } from 'nitro/h3';
import { ApiClient } from '../../../packages/mcp-server/src/api';
import {
  DocumentInputError,
  importDocument,
  MAX_DOCUMENT_BYTES,
} from '../../../packages/mcp-server/src/import-document';

// /api/* goes directly to Rust. This receiving endpoint also needs the site's MDX compiler.
export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'private, no-store');
  const fail = (status: number, error: string) => {
    setResponseStatus(event, status);
    return { error };
  };
  const authorization = getHeader(event, 'authorization');
  if (!authorization?.startsWith('Bearer ')) return fail(401, '需要站长授权。');
  const baseUrl = process.env.BACKEND_URL || 'http://backend-rs:3002';
  const identity = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!identity.ok)
    return fail(identity.status === 401 || identity.status === 403 ? identity.status : 502, '无法验证站长授权。');
  if (((await identity.json()) as { role?: string }).role !== 'OWNER') return fail(403, '需要站长授权。');

  if (getHeader(event, 'content-type')?.split(';')[0].trim() !== 'application/json') {
    return fail(415, '请以 application/json 提交文档。');
  }
  // One UTF-8 character may arrive as a six-byte JSON escape. importDocument checks the decoded text.
  await assertBodySize(event, 6 * MAX_DOCUMENT_BYTES + 16 * 1024);
  const body = await readBody<Record<string, unknown>>(event);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, '需要包含标题和正文的 JSON 对象。');
  try {
    const api = new ApiClient({ baseUrl, token: authorization.slice(7) });
    const receipt = await importDocument(api, body);
    setResponseStatus(event, receipt.reused ? 200 : 201);
    return receipt;
  } catch (error) {
    if (error instanceof DocumentInputError) return fail(422, error.message);
    return fail(502, '无法确认草稿写入结果。可使用相同标题、格式和正文再次提交。');
  }
});
