import { queryOptions } from '@tanstack/react-query';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import type { SkillCatalog, SkillDetail, SkillWrite } from '@everme/api-types';

const base = '/api/admin/skills';
export class SkillError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function request<T>(
  path: string,
  method: 'GET' | 'PUT' | 'POST' | 'DELETE',
  signal?: AbortSignal,
  input?: SkillWrite,
): Promise<T> {
  const response = await fetch(base + path, {
    method,
    headers: input ? jsonAuthHeaders() : authHeaders(),
    signal,
    ...(input ? { body: JSON.stringify(input) } : {}),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { code?: string } | null;
    throw new SkillError(response.status, data?.code ?? 'skill_error');
  }
  return response.json() as Promise<T>;
}

export const skillCatalogQuery = (owner?: number | string) =>
  queryOptions({
    queryKey: ['admin', 'skill-library', owner, 'list'],
    queryFn: ({ signal }) => request<SkillCatalog>('', 'GET', signal),
    retry: false,
    gcTime: 0,
  });

export const skillDetailQuery = (owner: number | string | undefined, id: string, revision: number) =>
  queryOptions({
    queryKey: ['admin', 'skill-library', owner, id, revision],
    queryFn: ({ signal }) => request<SkillDetail>('/' + encodeURIComponent(id), 'GET', signal),
    retry: false,
    gcTime: 0,
  });
export function writeSkill(data: SkillWrite, create: boolean) {
  return request<SkillCatalog>(
    create ? '' : '/' + encodeURIComponent(data.skill.profile.id),
    create ? 'POST' : 'PUT',
    undefined,
    data,
  );
}
export function removeSkill(id: string, revision: number) {
  return request<SkillCatalog>('/' + encodeURIComponent(id) + '?expected_revision=' + revision, 'DELETE');
}
