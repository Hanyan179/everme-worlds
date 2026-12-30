import { useState, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AiServiceBinding, AiModelCapability, AiServiceCheckResponse } from '@everme/api-types';
import { useConfirm } from '@/hooks/useConfirm';
import UnsavedGuard from './UnsavedGuard';
import { useAuth } from '@/contexts/auth';
import { AiConfigurationError, aiProvidersQueryOptions, operationErrorKey, useAiProviders } from '@/data/aiProviders';
import { aiServicesQueryOptions, checkAiService, saveAiServices, useAiServices } from '@/data/aiServices';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminBadge, AdminButton, AdminSwitch } from './AdminGlass';
import { AdminSelect } from './AdminFields';
import { AdminIcon } from './adminIcons';
import { PageHead } from './AdminPage';
import AdminLoading from './AdminLoading';
import { useAutoSave } from './useAutoSave';
import './AiSettings.css';

const CAPABILITY: Record<AiServiceBinding['purpose'], AiModelCapability> = {
  basic: 'text',
  title_summary: 'text',
  document_translation: 'text',
  image_generation: 'image_generation',
};

export default function AiServiceSettings() {
  const { t } = useAdminT();
  const { isOwner, loading } = useAuth();
  const query = useAiServices();
  const providers = useAiProviders();
  const client = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const [checking, setChecking] = useState<AiServiceBinding['purpose'] | null>(null);
  const [checks, setChecks] = useState<Partial<Record<AiServiceBinding['purpose'], AiServiceCheckResponse>>>({});
  const [reloading, setReloading] = useState(false);
  const [edited, setEdited] = useState<AiServiceBinding[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const revisionRef = useRef<{ revision: number; provider_revision: number } | null>(null);
  const original = query.data?.services.map((item) => item.binding);
  const bindings = edited ?? original;
  const dirty = edited !== null && JSON.stringify(edited) !== JSON.stringify(original);
  const mismatch = !!query.data && !!providers.data && query.data.provider_revision !== providers.data.revision;
  const locked = conflict || reloading || saving || !!checking || mismatch;
  function patch(next: AiServiceBinding) {
    if (locked) return;
    setChecks({});
    if (query.data && !revisionRef.current)
      revisionRef.current = { revision: query.data.revision, provider_revision: query.data.provider_revision };
    setEdited(bindings?.map((b) => (b.purpose === next.purpose ? next : b)) ?? null);
    setError(null);
  }
  async function reload() {
    setReloading(true);
    const results = await Promise.all([query.refetch(), providers.refetch()]);
    setReloading(false);
    if (results.some((result) => result.isError)) {
      setError(t('services.loadFailed'));
      return;
    }
    revisionRef.current = null;
    setChecks({});
    setEdited(null);
    setError(null);
    setConflict(false);
  }
  const autosave = useAutoSave(
    edited,
    async (input, current, manual) => {
      const base = revisionRef.current;
      if (!base || conflict) return false;
      if (manual) setSaving(true);
      setError(null);
      try {
        const saved = await saveAiServices({
          expected_revision: base.revision,
          expected_provider_revision: base.provider_revision,
          bindings: input,
        });
        client.setQueryData(aiServicesQueryOptions.queryKey, saved);
        void client.invalidateQueries({ queryKey: aiProvidersQueryOptions.queryKey });
        revisionRef.current = current()
          ? null
          : { revision: saved.revision, provider_revision: saved.provider_revision };
        if (current()) setEdited(null);
        return true;
      } catch (cause) {
        const stale = cause instanceof AiConfigurationError && cause.status === 409;
        setConflict(stale);
        setError(
          t(
            stale
              ? 'services.conflict'
              : cause instanceof AiConfigurationError && cause.code === 'ai_service_model_unavailable'
                ? 'services.invalidModel'
                : 'services.saveFailed',
          ),
        );
        return false;
      } finally {
        if (manual) setSaving(false);
      }
    },
    { delay: 500, enabled: !conflict && !mismatch },
  );
  const pending = dirty || autosave.state === 'saving' || autosave.state === 'waiting';
  async function runCheck(binding: AiServiceBinding) {
    if (!query.data || locked || pending || !binding.enabled) return;
    const { purpose } = binding;
    const { revision, provider_revision } = query.data;
    if (
      !(await confirm({
        title: t('services.checkNamed', { name: t('services.purposes.' + purpose + '.title') }),
        description: t(purpose === 'image_generation' ? 'services.imageCost' : 'services.textCost'),
        confirmLabel: t('services.runCheck'),
        cancelLabel: t('tasks.cancel'),
      }))
    )
      return;
    setChecking(purpose);
    setChecks((before) => ({ ...before, [purpose]: undefined }));
    try {
      const result = await checkAiService({
        purpose,
        expected_revision: revision,
        expected_provider_revision: provider_revision,
      });
      setChecks((before) => ({ ...before, [purpose]: result }));
    } catch (cause) {
      if (cause instanceof AiConfigurationError && cause.status === 409) {
        setError(t('ai.resultOutdated'));
        setConflict(true);
      } else {
        setChecks((before) => ({
          ...before,
          [purpose]: {
            purpose,
            revision,
            provider_revision,
            status: 'error',
            code: cause instanceof AiConfigurationError ? cause.code : null,
            latency_ms: 0,
          },
        }));
      }
    } finally {
      setChecking(null);
    }
  }
  if (loading) return <AdminLoading page />;
  if (!isOwner)
    return (
      <div className="adm-page">
        <p role="alert">{t('ai.ownerOnly')}</p>
      </div>
    );
  return (
    <div className="adm-page adm-ai-page">
      <PageHead
        title={t('services.title')}
        latin="AI services"
        icon={<AdminIcon name="aiServices" />}
        meta={t('services.description')}
        actions={
          <AdminButton asChild>
            <Link to="/admin/ai">{t('services.providersLink')}</Link>
          </AdminButton>
        }
      />
      <p className="adm-ai-note">{t('services.scope')}</p>
      {confirmDialog}
      {!bindings || !providers.data ? (
        query.isPending || providers.isPending ? (
          <AdminLoading />
        ) : (
          <div role="alert">
            <p>{t('services.loadFailed')}</p>
            <AdminButton onClick={() => void reload()}>{t('ai.reload')}</AdminButton>
          </div>
        )
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (dirty && !locked) void autosave.flush(true);
          }}
        >
          {(error !== null || (mismatch && !providers.isFetching)) && (
            <div role="alert" className="adm-ai-notice">
              <p>{error ?? t('services.conflict')}</p>
              {(conflict || mismatch) && (
                <AdminButton type="button" loading={reloading} onClick={() => void reload()}>
                  {t(dirty ? 'ai.reloadLatest' : 'ai.reload')}
                </AdminButton>
              )}
            </div>
          )}
          {!providers.data.providers.some((p) => p.enabled && p.models.some((m) => m.enabled)) && (
            <div className="adm-ai-notice">
              <p>{t('services.noModels')}</p>
            </div>
          )}
          <div className="adm-service-grid">
            {bindings.map((binding) => {
              const eligible = providers.data.providers
                .filter(
                  (p) =>
                    p.enabled &&
                    (binding.purpose !== 'image_generation' ||
                      ['openai_chat', 'openai_responses', 'google_gemini'].includes(p.protocol)),
                )
                .flatMap((p) =>
                  p.models
                    .filter(
                      (m) =>
                        m.enabled &&
                        (m.capabilities ?? ['text']).includes(CAPABILITY[binding.purpose]) &&
                        (binding.purpose !== 'basic' || !m.capabilities?.includes('image_generation')),
                    )
                    .map((m) => ({ value: `${p.id}/${m.id}`, label: `${m.name || m.model_id} · ${p.name}` })),
                );
              const selected =
                binding.provider_id && binding.model_id ? `${binding.provider_id}/${binding.model_id}` : '';
              const saved = query.data?.services.find((item) => item.binding.purpose === binding.purpose);
              const available =
                eligible.some((m) => m.value === selected) && (edited !== null || saved?.available === true);
              const checked = checks[binding.purpose];
              const result =
                checked &&
                !mismatch &&
                !conflict &&
                !pending &&
                checked.revision === query.data?.revision &&
                checked.provider_revision === providers.data.revision
                  ? checked
                  : undefined;
              const state = !selected
                ? 'unassigned'
                : !available
                  ? 'unavailable'
                  : !binding.enabled
                    ? 'paused'
                    : pending
                      ? 'pending'
                      : result?.status === 'ok'
                        ? 'passed'
                        : result?.status === 'error'
                          ? 'failed'
                          : 'configured';
              const field = `service-model-${binding.purpose}`;
              const title = t(`services.purposes.${binding.purpose}.title`);
              return (
                <section className="adm-panel adm-service" aria-label={title} key={binding.purpose}>
                  <div className="adm-panel-heading">
                    <div>
                      <h2>{title}</h2>
                      <p className="adm-ai-hint">{t(`services.purposes.${binding.purpose}.description`)}</p>
                    </div>
                    <AdminSwitch
                      aria-label={t('services.enableNamed', { name: title })}
                      checked={binding.enabled}
                      disabled={locked || (!binding.enabled && !available)}
                      onCheckedChange={(enabled) => patch({ ...binding, enabled })}
                    />
                  </div>
                  <AdminSelect
                    id={field}
                    label={t('services.modelNamed', { name: title })}
                    value={selected}
                    disabled={locked || (!selected && !eligible.length)}
                    onChange={(value) => {
                      const [provider_id, model_id] = value.split('/');
                      patch({
                        ...binding,
                        provider_id: provider_id || null,
                        model_id: model_id || null,
                        enabled: Boolean(value),
                      });
                    }}
                    options={[
                      { value: '', label: t('services.unassigned') },
                      ...(selected && !available && !eligible.some((model) => model.value === selected)
                        ? [{ value: selected, label: t('services.unavailable'), disabled: true }]
                        : []),
                      ...eligible,
                    ]}
                  />
                  <div className="adm-service-state">
                    <output aria-live="polite">
                      <AdminBadge
                        size="sm"
                        tone={
                          state === 'passed'
                            ? 'success'
                            : state === 'failed' || state === 'unavailable'
                              ? 'warning'
                              : state === 'configured'
                                ? 'signal'
                                : 'muted'
                        }
                      >
                        {t('services.' + state)}
                      </AdminBadge>
                      {result?.latency_ms ? (
                        <span className="adm-meta">{t('services.elapsed', { ms: result.latency_ms })}</span>
                      ) : null}
                    </output>
                    <AdminButton
                      size="sm"
                      type="button"
                      aria-label={t('services.checkNamed', { name: title })}
                      loading={checking === binding.purpose}
                      disabled={locked || pending || !binding.enabled || !available}
                      onClick={() => void runCheck(binding)}
                    >
                      {t(checking === binding.purpose ? 'ai.checkingConnection' : 'services.runCheck')}
                    </AdminButton>
                  </div>
                  {selected && !available && <p className="adm-ai-hint">{t('services.unavailableHint')}</p>}
                  {!selected &&
                    !eligible.length &&
                    providers.data.providers.some((p) => p.enabled && p.models.some((m) => m.enabled)) && (
                      <p className="adm-ai-hint">
                        {t('services.missingCapability', {
                          capability: t('ai.capabilities.' + CAPABILITY[binding.purpose]),
                        })}
                      </p>
                    )}
                  {result?.status === 'error' && (
                    <p role="alert" className="adm-ai-hint">
                      {t(operationErrorKey(result.code))}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
          <UnsavedGuard dirty={dirty && (conflict || mismatch)} />
          <div className="adm-ai-actions" data-dirty={dirty || undefined}>
            <output className="adm-ai-hint">
              {t(
                error
                  ? 'common.autoFailed'
                  : dirty
                    ? 'common.saving'
                    : autosave.state === 'saved'
                      ? 'common.autoSaved'
                      : 'ai.savedStatus',
              )}
            </output>
            <div>
              <AdminButton
                disabled={!dirty || locked || autosave.state === 'saving'}
                onClick={() => {
                  autosave.discard();
                  revisionRef.current = null;
                  setEdited(null);
                  setError(null);
                }}
              >
                {t('ai.reset')}
              </AdminButton>
              <AdminButton
                type="submit"
                variant="primary"
                loading={saving}
                disabled={!dirty || locked || autosave.state === 'saving'}
              >
                {t(saving ? 'ai.saving' : 'ai.save')}
              </AdminButton>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
