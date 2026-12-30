import { queryOptions, useQuery } from '@tanstack/react-query';
import type {
  AiServicesConfig,
  AiServicesUpdate,
  AiServiceCheckRequest,
  AiServiceCheckResponse,
} from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { AiConfigurationError } from './aiProviders';
export const aiServicesQueryOptions = queryOptions({
  queryKey: ['admin', 'ai-services'],
  queryFn: async (): Promise<AiServicesConfig> => {
    const response = await fetch('/api/admin/ai/services', { headers: authHeaders() });
    if (!response.ok) throw new Error('Unable to load AI services');
    return response.json() as Promise<AiServicesConfig>;
  },
  staleTime: 0,
});
export function useAiServices() {
  const { isOwner } = useAuth();
  return useQuery({ ...aiServicesQueryOptions, enabled: isOwner });
}
export async function saveAiServices(value: AiServicesUpdate): Promise<AiServicesConfig> {
  const response = await fetch('/api/admin/ai/services', {
    method: 'PUT',
    headers: jsonAuthHeaders(),
    body: JSON.stringify(value),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { code?: string } | null;
    throw new AiConfigurationError(response.status, error?.code ?? 'saveFailed');
  }
  return response.json() as Promise<AiServicesConfig>;
}

export async function checkAiService(value: AiServiceCheckRequest): Promise<AiServiceCheckResponse> {
  const response = await fetch('/api/admin/ai/services/check', {
    method: 'POST',
    headers: jsonAuthHeaders(),
    body: JSON.stringify(value),
    redirect: 'error',
    signal: AbortSignal.timeout(190000),
  });
  const data = (await response.json().catch(() => null)) as AiServiceCheckResponse | null;
  if (!response.ok) throw new AiConfigurationError(response.status, data?.code ?? 'checkFailed');
  const result = data;
  if (
    !result ||
    result.purpose !== value.purpose ||
    result.revision !== value.expected_revision ||
    result.provider_revision !== value.expected_provider_revision
  )
    throw new AiConfigurationError(409, 'ai_services_conflict');
  if (!['ok', 'error'].includes(result.status)) throw new AiConfigurationError(502, 'ai_response_invalid');
  return result;
}
