import type {
  AiCredentialView,
  AiKeyAction,
  AiModel,
  AiProviderView,
  AiProvidersConfig,
  AiProvidersUpdate,
  AiDiscoveredModel,
} from '@/data/aiProviders';

export interface ProviderDraft extends Omit<AiProviderView, 'credential'> {
  credential: AiCredentialView & { action: AiKeyAction; api_key: string };
}
export interface AiDraft extends Omit<AiProvidersConfig, 'providers'> {
  providers: ProviderDraft[];
}

export const MAX_AI_MODELS = 128;

/** Imported models extend the draft; manually edited models and default references remain intact. */
export function importAiModels(
  provider: ProviderDraft,
  candidates: readonly AiDiscoveredModel[],
  selected: readonly string[],
): ProviderDraft {
  const existing = new Set(provider.models.map((model) => model.model_id.trim()));
  const wanted = new Set(selected);
  const models = [...provider.models];
  for (const candidate of candidates) {
    const modelId = candidate.id.trim();
    if (models.length >= MAX_AI_MODELS) break;
    if (!wanted.has(candidate.id) || existing.has(modelId) || !modelId || Array.from(modelId).length > 200) continue;
    existing.add(modelId);
    models.push({
      id: crypto.randomUUID(),
      model_id: modelId,
      name: Array.from(candidate.name.trim() || modelId)
        .slice(0, 120)
        .join(''),
      enabled: true,
    });
  }
  return { ...provider, models };
}

export function aiDraftOf(config: AiProvidersConfig): AiDraft {
  return {
    ...config,
    providers: config.providers.map((provider) => ({
      ...provider,
      models: provider.models.map((model) => ({ ...model })),
      credential: { ...provider.credential, action: provider.credential.has_api_key ? 'keep' : 'clear', api_key: '' },
    })),
  };
}

export const clearCredential = (): ProviderDraft['credential'] => ({
  mode: 'none',
  env_var: null,
  has_api_key: false,
  action: 'clear',
  api_key: '',
});

export function defaultReady(provider: ProviderDraft) {
  return provider.enabled && provider.models.some((model) => model.id === provider.default_model_id && model.enabled);
}

export function normalizeDefaults(draft: AiDraft): AiDraft {
  const providers = draft.providers.map((provider) => ({
    ...provider,
    default_model_id: provider.models.some((model) => model.id === provider.default_model_id && model.enabled)
      ? provider.default_model_id
      : null,
  }));
  return {
    ...draft,
    providers,
    default_provider_id: providers.some(
      (provider) => provider.id === draft.default_provider_id && defaultReady(provider),
    )
      ? draft.default_provider_id
      : null,
  };
}

export function aiUpdateOf(draft: AiDraft): AiProvidersUpdate {
  return {
    expected_revision: draft.revision,
    default_provider_id: draft.default_provider_id,
    providers: draft.providers.map(({ credential, ...provider }) => ({
      ...provider,
      name: provider.name.trim(),
      base_url: provider.base_url.trim(),
      models: provider.models.map((model) => ({
        ...model,
        model_id: model.model_id.trim(),
        name: model.name.trim() || model.model_id.trim(),
      })),
      credential: {
        mode: credential.mode,
        env_var: credential.mode === 'env' ? (credential.env_var?.trim() ?? '') : null,
        action: credential.mode === 'stored' && credential.api_key ? 'replace' : credential.action,
        api_key: credential.mode === 'stored' && credential.api_key ? credential.api_key : null,
      },
    })),
  };
}

const RESERVED_ENV = new Set([
  'AI_CONFIG_ENCRYPTION_KEY',
  'JWT_SECRET',
  'REVALIDATE_SECRET',
  'ADMIN_PASSWORD',
  'DATABASE_URL',
]);

export function aiDraftProblem(draft: AiDraft): { providerId: string; key: string } | null {
  for (const provider of draft.providers) {
    const problem = (key: string) => ({ providerId: provider.id, key });
    if (!provider.name.trim() || Array.from(provider.name.trim()).length > 120) return problem('invalidName');
    if (provider.models.length > MAX_AI_MODELS) return problem('modelLimit');
    try {
      const url = new URL(provider.base_url.trim());
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
        return problem('invalidUrl');
    } catch {
      return problem('invalidUrl');
    }
    if (provider.credential.mode === 'env') {
      const env = provider.credential.env_var?.trim() ?? '';
      if (!/^[A-Z_][A-Z0-9_]{0,127}$/.test(env) || RESERVED_ENV.has(env)) return problem('invalidEnv');
    }
    const modelIds = new Set<string>();
    for (const model of provider.models) {
      const id = model.model_id.trim();
      const name = model.name.trim() || id;
      if (model.capabilities?.length === 0) return problem('invalidCapabilities');
      if (!id || Array.from(id).length > 200 || Array.from(name).length > 120) return problem('invalidModel');
      if (modelIds.has(id)) return problem('duplicateModel');
      modelIds.add(id);
    }
  }
  return null;
}

export function newAiModel(): AiModel {
  return { id: crypto.randomUUID(), model_id: '', name: '', enabled: true };
}
