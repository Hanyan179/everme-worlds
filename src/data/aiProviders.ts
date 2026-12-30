import { queryOptions, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/auth';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import type {
  AiProvidersConfig,
  AiProvidersUpdate,
  AiProviderModelsResponse,
  AiProviderCheckResponse,
} from '@everme/api-types';
export type {
  AiModel,
  AiCredentialMode,
  AiKeyAction,
  AiCredentialView,
  AiCredentialUpdate,
  AiProviderView,
  AiProvidersConfig,
  AiProviderUpdate,
  AiProvidersUpdate,
  AiDiscoveredModel,
  AiProviderModelsResponse,
  AiProviderCheckResponse,
} from '@everme/api-types';

const ENDPOINT = '/api/admin/ai/providers';

export const aiProvidersQueryOptions = queryOptions({
  queryKey: ['admin', 'ai-providers'],
  queryFn: async (): Promise<AiProvidersConfig> => {
    const response = await fetch(ENDPOINT, { headers: authHeaders() });
    if (!response.ok) throw new Error('Unable to load AI configuration');
    return response.json() as Promise<AiProvidersConfig>;
  },
  staleTime: 60_000,
});

export function useAiProviders() {
  const { isOwner } = useAuth();
  return useQuery({ ...aiProvidersQueryOptions, enabled: isOwner });
}

export class AiConfigurationError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export async function saveAiProviders(value: AiProvidersUpdate): Promise<AiProvidersConfig> {
  const response = await fetch(ENDPOINT, { method: 'PUT', headers: jsonAuthHeaders(), body: JSON.stringify(value) });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const code =
      body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : 'saveFailed';
    throw new AiConfigurationError(response.status, code);
  }
  return response.json() as Promise<AiProvidersConfig>;
}

async function providerOperation<T>(providerId: string, action: 'models' | 'check', value: object): Promise<T> {
  const response = await fetch(`${ENDPOINT}/${encodeURIComponent(providerId)}/${action}`, {
    method: 'POST',
    headers: jsonAuthHeaders(),
    body: JSON.stringify(value),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const code =
      body && typeof body === 'object' && 'code' in body && typeof body.code === 'string'
        ? body.code
        : 'operationFailed';
    throw new AiConfigurationError(response.status, code);
  }
  return response.json() as Promise<T>;
}

export function discoverAiModels(providerId: string, revision: number): Promise<AiProviderModelsResponse> {
  return providerOperation(providerId, 'models', { expected_revision: revision });
}

export function checkAiProvider(
  providerId: string,
  revision: number,
  modelId: string | null,
): Promise<AiProviderCheckResponse> {
  return providerOperation(providerId, 'check', { expected_revision: revision, model_id: modelId });
}

export const AI_CONFIG_ERRORS = new Set([
  'ai_config_invalid',
  'ai_config_body_invalid',
  'ai_key_rebind_required',
  'ai_credential_invalid',
  'ai_encryption_unavailable',
]);
const OPERATION_CODES = new Set([
  ...AI_CONFIG_ERRORS,
  'ai_operation_body_invalid',
  'ai_provider_not_found',
  'ai_provider_disabled',
  'ai_model_not_found',
  'ai_env_reference_blocked',
  'ai_credential_missing',
  'ai_target_blocked',
  'ai_operation_busy',
  'ai_timeout',
  'ai_dns_failed',
  'ai_dns_proxy_failed',
  'ai_connection_failed',
  'ai_redirect_blocked',
  'ai_auth_failed',
  'ai_rate_limited',
  'ai_upstream_rejected',
  'ai_upstream_unavailable',
  'ai_response_invalid',
  'ai_response_too_large',
  'ai_check_inconclusive',
]);
export const operationErrorKey = (code: string | null) =>
  code && OPERATION_CODES.has(code) ? `ai.errors.${code}` : 'ai.operationFailed';
