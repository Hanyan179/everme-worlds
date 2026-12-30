import type { ApiClient } from './api.js';
import { fetchPost } from './posts.js';
import type { Tool } from './tools.js';
import { validateContent } from './validate.js';

export const MAX_DOCUMENT_BYTES = 512 * 1024;
export class DocumentInputError extends Error {}

export async function importDocument(api: ApiClient, input: Record<string, unknown>) {
  const { content, format = 'markdown' } = input;
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (Object.keys(input).some((field) => !['title', 'content', 'format', 'x_source'].includes(field))) {
    throw new DocumentInputError('上传只接受 title、content、format 和可选的 x_source。');
  }
  if (!title || [...title].length > 300 || typeof content !== 'string' || !content.trim() || content.includes('\0')) {
    throw new DocumentInputError('需要 1–300 字的标题和非空的 UTF-8 文本正文。');
  }
  if (format !== 'markdown' && format !== 'mdx') throw new DocumentInputError('format 仅支持 markdown 或 mdx。');
  if (Buffer.byteLength(content, 'utf8') > MAX_DOCUMENT_BYTES) throw new DocumentInputError('文档上限为 512 KiB。');
  const validation = await validateContent(content, format);
  if (!validation.ok) {
    throw new DocumentInputError(
      validation.errors
        .slice(0, 8)
        .map((e) => [e.line && `第 ${e.line} 行`, e.message, e.fix].filter(Boolean).join(' '))
        .join('\n'),
    );
  }

  const source = input.x_source;
  if (source !== undefined) {
    if (!source || typeof source !== 'object' || Array.isArray(source))
      throw new DocumentInputError('需要有效的 X 原帖资料。');
    const { url, published_at: date, original_id: original } = source as Record<string, unknown>;
    if (
      typeof url !== 'string' ||
      !/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/[1-9][0-9]{0,19}$/.test(url) ||
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d\d:\d\d)$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      (original !== undefined && (typeof original !== 'string' || !/^[1-9][0-9]{0,19}$/.test(original)))
    ) {
      throw new DocumentInputError('请提供 X 原帖地址和带时区的发布时间。');
    }
  }
  const response = await api.request<{ data: { id: number; reused: boolean; sync_result?: string; status?: string } }>(
    'POST',
    '/api/admin/posts/import',
    {
      body: { title, content, format, ...(source ? { x_source: source } : {}) },
    },
  );
  const { id, reused, sync_result: syncResult, status } = response.data;
  const editPath = `/admin/posts/edit/${id}`;
  if (source && reused && syncResult !== 'updated') {
    if (!syncResult || !status) throw new Error('站点尚不支持按 X 原帖编号同步。');
    return {
      id,
      reused,
      sync_result: syncResult,
      status,
      edit_path: ['removed', 'kind_conflict'].includes(syncResult) ? null : editPath,
    };
  }
  const saved = await fetchPost(api, String(id));
  if (saved.title !== title || saved.content !== content || saved.format !== format || saved.status !== 'draft') {
    throw new Error(`条目 ${id} 已接收，读回时内容或状态有变化。请查看 ${editPath}。`);
  }
  return {
    id,
    title,
    format,
    status: 'draft',
    ...(source ? { sync_result: syncResult ?? 'created' } : {}),
    content_revision: saved.content_revision,
    reused,
    edit_path: editPath,
    warnings: validation.warnings.map((warning) => warning.message),
  };
}

export function documentImportTool(api: ApiClient): Tool {
  return {
    name: 'everme_upload_document',
    description:
      '接收 Markdown 或 Everme 已注册组件的 MDX 正文，校验后保存为后台草稿并返回编辑预览路径。相同草稿复用。不会发布或发送邮件。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 300 },
        content: { type: 'string', description: 'UTF-8 正文，上限 512 KiB；文件在调用方读取。' },
        format: { type: 'string', enum: ['markdown', 'mdx'], default: 'markdown' },
        x_source: {
          type: 'object',
          properties: { url: { type: 'string' }, published_at: { type: 'string' }, original_id: { type: 'string' } },
          required: ['url', 'published_at'],
          additionalProperties: false,
          description: '仅用于本人发布的 X 文章。保留原帖、首次发布时间与稳定编号。',
        },
      },
      required: ['title', 'content'],
      additionalProperties: false,
    },
    handler: (args) => importDocument(api, args),
  };
}
