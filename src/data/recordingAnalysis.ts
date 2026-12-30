import { queryOptions } from '@tanstack/react-query';
import type { AnalyzeRecording, EnrollVoice, ForgetVoice, RecordingAnalysis, VoiceProfile } from '@everme/api-types';
import { at } from '@/i18n/admin-i18n';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';

const endpoint = '/api/admin/recordings';
export const referenceQuery = queryOptions({
  queryKey: ['admin', 'voiceprint'],
  gcTime: 0,
  retry: false,
  queryFn: async ({ signal }): Promise<VoiceProfile> => {
    const r = await fetch(endpoint + '/voiceprint', { headers: authHeaders(), signal, cache: 'no-store' });
    if (!r.ok) throw Error(at('profile.readError'));
    return r.json();
  },
});
async function change<T>(
  path: string,
  method: 'POST' | 'DELETE',
  input: AnalyzeRecording | EnrollVoice | ForgetVoice,
): Promise<T> {
  const response = await fetch(endpoint + path, {
    method,
    headers: jsonAuthHeaders(),
    body: JSON.stringify(input),
    redirect: 'error',
    cache: 'no-store',
  });
  if (!response.ok)
    throw Error(
      at(
        response.status === 409
          ? 'resources.conflict'
          : response.status === 422
            ? 'resources.enrollInvalid'
            : response.status === 503
              ? 'resources.analysisOffline'
              : 'resources.saveError',
      ),
    );
  return response.json();
}
export const analyzeRecording = (id: string, revision: number) =>
  change<RecordingAnalysis>('/' + encodeURIComponent(id) + '/analyze', 'POST', { revision });
export const enrollReference = (id: string, revision: number, profile_revision: number) =>
  change<VoiceProfile>('/' + encodeURIComponent(id) + '/voiceprint', 'POST', {
    revision,
    profile_revision,
    confirm_self: true,
  });
export const forgetReference = (profile_revision: number) =>
  change<VoiceProfile>('/voiceprint', 'DELETE', { profile_revision });
