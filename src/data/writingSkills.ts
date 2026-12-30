import { queryOptions } from '@tanstack/react-query';
import type { WritingSkills, WritingSkillsUpdate, AiProvidersConfig, WritingModelChoice } from '@everme/api-types';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { AiConfigurationError } from './aiProviders';

export const writingSkillsQuery = queryOptions({
  queryKey: ['admin', 'writing-skills'],
  queryFn: async ({ signal }): Promise<WritingSkills> => {
    const response = await fetch('/api/admin/writing-skills', { headers: authHeaders(), signal });
    if (!response.ok) throw new AiConfigurationError(response.status, 'writing_skills_load');
    return response.json() as Promise<WritingSkills>;
  },
});
export async function saveWritingSkills(input: WritingSkillsUpdate): Promise<WritingSkills> {
  const response = await fetch('/api/admin/writing-skills', {
    method: 'PUT',
    headers: jsonAuthHeaders(),
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new AiConfigurationError(response.status, 'writing_skills_save');
  return response.json() as Promise<WritingSkills>;
}
export function writingModels(config: AiProvidersConfig | undefined) {
  return (config?.providers ?? [])
    .filter((p) => p.enabled)
    .flatMap((p) =>
      p.models
        .filter(
          (m) =>
            m.enabled && (m.capabilities ?? ['text']).includes('text') && !m.capabilities?.includes('image_generation'),
        )
        .map((m) => {
          const choice: WritingModelChoice = { provider_id: p.id, model_id: m.id };
          return {
            modelName: m.name || m.model_id,
            providerName: p.name,
            providerId: p.id,
            presetId: p.preset_id,
            value: JSON.stringify([p.id, m.id]),
            label: p.name + ' · ' + (m.name || m.model_id),
            choice,
            isDefault: config?.default_provider_id === p.id && p.default_model_id === m.id,
          };
        }),
    );
}
