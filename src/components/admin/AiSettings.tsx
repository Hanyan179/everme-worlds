import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from './adminToast';
import { Link } from '@tanstack/react-router';
import { AdminIcon } from './adminIcons';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { AI_PROTOCOLS, AI_PROVIDER_PRESETS } from '@/data/aiProviderPresets';
import type { AiProtocol } from '@everme/api-types';
import {
  AiConfigurationError,
  AI_CONFIG_ERRORS,
  operationErrorKey,
  aiProvidersQueryOptions,
  saveAiProviders,
  discoverAiModels,
  checkAiProvider,
  useAiProviders,
  type AiCredentialMode,
  type AiProvidersConfig,
  type AiProviderView,
  type AiProviderModelsResponse,
  type AiProviderCheckResponse,
  type AiDiscoveredModel,
} from '@/data/aiProviders';
import { useAdminT } from '@/i18n/admin-i18n';
import AdminLoading from './AdminLoading';
import { AdminSelect } from './AdminFields';
import { PageHead } from './AdminPage';
import { useAutoSave } from './useAutoSave';
import { aiServicesQueryOptions } from '@/data/aiServices';
import UnsavedGuard from './UnsavedGuard';
import { AdminInput, AdminBadge, AdminButton, AdminCheckbox, AdminSearchInput, AdminSwitch } from './AdminGlass';
import AiProviderIcon from './AiProviderIcon';
import {
  aiDraftOf,
  aiDraftProblem,
  aiUpdateOf,
  clearCredential,
  newAiModel,
  normalizeDefaults,
  importAiModels,
  MAX_AI_MODELS,
  type AiDraft,
  type ProviderDraft,
} from './aiProviderDraft';
import './AiSettings.css';

const CREDENTIAL_MODES: AiCredentialMode[] = ['none', 'env', 'stored'];
type ProviderCheckRecord = Omit<AiProviderCheckResponse, 'latency_ms' | 'server_local'> & {
  checkedAt: string;
  latency_ms?: number;
  server_local?: boolean;
};
const checkLabel = (result?: Pick<AiProviderCheckResponse, 'status' | 'code' | 'mode'>) =>
  !result
    ? 'ai.notChecked'
    : result.code === 'ai_check_inconclusive'
      ? 'ai.checkInconclusive'
      : result.status === 'error'
        ? 'ai.checkFailed'
        : result.mode === 'model'
          ? 'ai.modelCallable'
          : 'ai.interfaceReachable';

export default function AiSettings() {
  const { t } = useAdminT();
  const { isOwner, loading } = useAuth();
  const query = useAiProviders();
  const queryClient = useQueryClient();
  const [edited, setEdited] = useState<AiDraft | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [removed, setRemoved] = useState<{ provider: ProviderDraft; index: number; wasDefault: boolean }[]>([]);
  const [saving, setSaving] = useState(false);
  const [changedId, setChangedId] = useState<string | null>(null);
  const [undo, setUndo] = useState<AiDraft | null>(null);
  const savedRevisionRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const [reloading, setReloading] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [operation, setOperation] = useState<'models' | 'check' | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<AiProviderModelsResponse | null>(null);
  const [checks, setChecks] = useState<Record<string, ProviderCheckRecord>>({});
  const returnRef = useRef<{ id: string; top: number } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const wasEditingRef = useRef(false);
  const operationEpochRef = useRef(0);
  const original = query.data ? aiDraftOf(query.data) : null;
  const draft = edited ?? original;
  const dirty = edited !== null && JSON.stringify(edited) !== JSON.stringify(original);
  const busy = saving || reloading || operation !== null;
  const selected = draft?.providers.find((provider) => provider.id === selectedId);
  const savedProvider = query.data?.providers.find((provider) => provider.id === selectedId);
  useLayoutEffect(() => {
    if (selectedId && editorRef.current) {
      wasEditingRef.current = true;
      editorRef.current.querySelector<HTMLElement>('.adm-ai-back')?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (wasEditingRef.current) {
      wasEditingRef.current = false;
      const previous = returnRef.current;
      returnRef.current = null;
      const card =
        previous &&
        Array.from(document.querySelectorAll<HTMLElement>('.adm-ai-provider-card')).find(
          (item) => item.dataset.provider === previous.id,
        );
      if (previous) window.scrollTo({ top: previous.top, behavior: 'instant' });
      const target =
        card?.querySelector<HTMLElement>('.adm-ai-configure') ??
        document.querySelector<HTMLElement>('.adm-ai-page .adm-head-actions button.adm-glass-btn-primary');
      target?.focus({ preventScroll: true });
      if (target && 'scrollIntoView' in target) target.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedId]);
  useEffect(
    () => () => {
      operationEpochRef.current += 1;
    },
    [],
  );

  function invalidateOperation(clearChecks = false) {
    operationEpochRef.current += 1;
    setOperation(null);
    setCatalog(null);
    setOperationError(null);
    if (clearChecks) setChecks({});
  }

  function openProvider(id: string | null) {
    if (id) returnRef.current = { id, top: window.scrollY };
    invalidateOperation();
    setSelectedId(id);
  }

  function change(next: AiDraft) {
    invalidateOperation(true);
    const normalized = normalizeDefaults(next);
    if (
      !inFlightRef.current &&
      original?.default_provider_id &&
      !normalized.default_provider_id &&
      JSON.stringify(normalized.providers) === JSON.stringify(original.providers)
    ) {
      normalized.default_provider_id = original.default_provider_id;
    }
    setEdited(!inFlightRef.current && JSON.stringify(normalized) === JSON.stringify(original) ? null : normalized);
    setError(null);
  }

  function addProvider(presetId?: string) {
    if (!draft) return;
    const preset = AI_PROVIDER_PRESETS.find((item) => item.id === presetId);
    const provider: ProviderDraft = {
      id: crypto.randomUUID(),
      preset_id: preset?.id ?? 'custom',
      name: preset && preset.id !== 'custom' ? preset.name : t('ai.newProvider', { index: draft.providers.length + 1 }),
      protocol: preset?.protocol ?? 'openai_chat',
      base_url: preset?.base_url ?? '',
      enabled: true,
      credential: clearCredential(),
      models: [],
      default_model_id: null,
    };
    change({ ...draft, providers: [...draft.providers, provider] });
    setSelectedId(provider.id);
  }

  function updateProvider(provider: ProviderDraft) {
    setChangedId(provider.id);
    if (draft)
      change({ ...draft, providers: draft.providers.map((item) => (item.id === provider.id ? provider : item)) });
  }

  function removeProvider() {
    if (!draft || !selected) return;
    setRemoved([
      ...removed,
      {
        provider: selected,
        index: draft.providers.findIndex((provider) => provider.id === selected.id),
        wasDefault: draft.default_provider_id === selected.id,
      },
    ]);
    change({ ...draft, providers: draft.providers.filter((provider) => provider.id !== selected.id) });
    setSelectedId(null);
  }

  function undoRemove(id: string) {
    if (!draft) return;
    const entry = removed.find((item) => item.provider.id === id);
    if (!entry) return;
    const providers = [...draft.providers];
    providers.splice(entry.index, 0, entry.provider);
    change({
      ...draft,
      providers,
      default_provider_id: entry.wasDefault && !draft.default_provider_id ? id : draft.default_provider_id,
    });
    setRemoved(removed.filter((item) => item.provider.id !== id));
    setSelectedId(id);
  }

  function reset() {
    savedRevisionRef.current = null;
    setChangedId(null);
    setUndo(null);
    invalidateOperation(true);
    setEdited(null);
    setRemoved([]);
    setConflict(false);
    setError(null);
  }

  async function reload() {
    invalidateOperation(true);
    setReloading(true);
    const result = await query.refetch();
    if (result.data && !result.isError) reset();
    else setError(t('ai.loadFailed'));
    setReloading(false);
  }

  // Credential edits, destructive actions and incomplete configurations need explicit review.
  const protectedEdit =
    !!edited &&
    (removed.length > 0 ||
      edited.providers.some((p) => {
        const prev = original?.providers.find((v) => v.id === p.id);
        return (
          !!p.credential.api_key ||
          (prev &&
            (p.credential.mode !== prev.credential.mode ||
              p.credential.env_var !== prev.credential.env_var ||
              p.credential.action !== prev.credential.action ||
              p.base_url !== prev.base_url ||
              p.protocol !== prev.protocol ||
              prev.models.some((m) => !p.models.some((n) => n.id === m.id))))
        );
      }));
  const automatic = !conflict && !protectedEdit && !!edited && !aiDraftProblem(edited);
  const autosave = useAutoSave(
    edited,
    async (input, current, manual) => {
      if (conflict) return false;
      const problem = aiDraftProblem(input);
      if (problem) {
        if (manual) setSelectedId(problem.providerId);
        setError(t('ai.validation.' + problem.key));
        return false;
      }
      inFlightRef.current = true;
      if (manual) setSaving(true);
      setError(null);
      try {
        const payload = aiUpdateOf(input);
        payload.expected_revision = savedRevisionRef.current ?? input.revision;
        const saved = await saveAiProviders(payload);
        savedRevisionRef.current = saved.revision;
        queryClient.setQueryData(aiProvidersQueryOptions.queryKey, saved);
        void queryClient.invalidateQueries({ queryKey: aiServicesQueryOptions.queryKey });
        if (current()) {
          setEdited(null);
          setRemoved([]);
          savedRevisionRef.current = null;
          setUndo(!manual && original ? { ...original, revision: saved.revision } : null);
        }
        if (manual) toast.success(t('ai.saved'));
        return true;
      } catch (cause) {
        if (cause instanceof AiConfigurationError && cause.status === 409) setConflict(true);
        else
          setError(
            t(
              cause instanceof AiConfigurationError && AI_CONFIG_ERRORS.has(cause.code)
                ? 'ai.errors.' + cause.code
                : 'ai.saveFailed',
            ),
          );
        return false;
      } finally {
        inFlightRef.current = false;
        if (manual) setSaving(false);
      }
    },
    { enabled: automatic, delay: selected ? 1000 : 400 },
  );
  const writing = autosave.state === 'saving';
  const status =
    conflict || error
      ? t('common.autoFailed')
      : writing || automatic
        ? t('common.saving')
        : dirty
          ? t('ai.unsaved')
          : autosave.state === 'saved'
            ? t('common.autoSaved')
            : t('ai.savedStatus');
  const canUndo = !!undo && undo.revision === original?.revision;
  function undoLastChange() {
    if (dirty) reset();
    else if (undo && canUndo) {
      setUndo(null);
      change(undo);
    }
  }

  async function runOperation(kind: 'models' | 'check', modelId: string | null = null) {
    if (!selected || !savedProvider || !query.data || dirty || conflict || busy || !selected.enabled) return;
    const id = savedProvider.id;
    const revision = query.data.revision;
    const epoch = ++operationEpochRef.current;
    setOperation(kind);
    setOperationError(null);
    if (kind === 'check')
      setChecks((previous) => {
        const next = { ...previous };
        delete next[id];
        return next;
      });
    const current = (result: { provider_id: string; revision: number }) => {
      const valid =
        operationEpochRef.current === epoch &&
        result.provider_id === id &&
        result.revision === revision &&
        queryClient.getQueryData<AiProvidersConfig>(aiProvidersQueryOptions.queryKey)?.revision === revision;
      if (!valid && operationEpochRef.current === epoch) setOperationError(t('ai.resultOutdated'));
      return valid;
    };
    try {
      if (kind === 'models') {
        const result = await discoverAiModels(id, revision);
        if (current(result)) setCatalog(result);
      } else {
        const result = await checkAiProvider(id, revision, modelId);
        if (current(result)) {
          if (result.model_id !== modelId || result.mode !== (modelId ? 'model' : 'catalog')) {
            setOperationError(t('ai.resultOutdated'));
          } else setChecks((previous) => ({ ...previous, [id]: { ...result, checkedAt: new Date().toISOString() } }));
        }
      }
    } catch (cause) {
      if (!current({ provider_id: id, revision })) return;
      if (cause instanceof AiConfigurationError && cause.status === 409) setConflict(true);
      else if (kind === 'check')
        setChecks((previous) => ({
          ...previous,
          [id]: {
            provider_id: id,
            revision,
            mode: modelId ? 'model' : 'catalog',
            model_id: modelId,
            model: savedProvider.models.find((model) => model.id === modelId)?.model_id ?? null,
            status: 'error',
            code: cause instanceof AiConfigurationError ? cause.code : 'operationFailed',
            checkedAt: new Date().toISOString(),
          },
        }));
      else setOperationError(t(operationErrorKey(cause instanceof AiConfigurationError ? cause.code : null)));
    } finally {
      if (operationEpochRef.current === epoch) setOperation(null);
    }
  }

  if (loading) return <AdminLoading page />;
  if (!isOwner)
    return (
      <div className="adm-page">
        <PageHead title={t('ai.title')} latin="AI" />
        <p role="alert">{t('ai.ownerOnly')}</p>
      </div>
    );

  return (
    <div className="adm-page adm-ai-page">
      <PageHead
        title={t('ai.title')}
        latin="AI"
        icon={<AdminIcon name="aiSettings" />}
        meta={t('ai.description')}
        actions={
          draft && (
            <>
              {!selected && (
                <AdminSearchInput
                  label={t('ai.searchProviders')}
                  value={search}
                  onValueChange={setSearch}
                  placeholder={t('ai.searchProviders')}
                  className="adm-ai-search"
                />
              )}
              <AdminButton asChild>
                <Link to="/admin/ai-services">{t('ai.servicesLink')}</Link>
              </AdminButton>
              <AdminButton variant="primary" disabled={busy} onClick={() => addProvider()}>
                {t('ai.addProvider')}
              </AdminButton>
            </>
          )
        }
      />
      {!draft ? (
        query.isPending ? (
          <AdminLoading />
        ) : (
          <div role="alert" className="adm-ai-notice">
            <p>{t('ai.loadFailed')}</p>
            <AdminButton disabled={busy} onClick={() => void reload()}>
              {t('ai.reload')}
            </AdminButton>
          </div>
        )
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void autosave.flush(true);
          }}
        >
          {error && (
            <p role="alert" className="adm-ai-notice">
              {error}
            </p>
          )}
          {conflict && (
            <div role="alert" className="adm-ai-notice">
              <p>{t('ai.conflict')}</p>
              <AdminButton disabled={busy} onClick={() => void reload()}>
                {t('ai.reloadLatest')}
              </AdminButton>
            </div>
          )}

          {removed.map(({ provider }) => (
            <div className="adm-ai-removed" key={provider.id}>
              <span>{t('ai.removedProvider', { name: provider.name })}</span>
              <AdminButton size="sm" disabled={busy} onClick={() => undoRemove(provider.id)}>
                {t('ai.undoDelete')}
              </AdminButton>
            </div>
          ))}
          {selected ? (
            <div className="adm-ai-editor" ref={editorRef}>
              <AdminButton
                className="adm-ai-back"
                iconPosition="start"
                icon={<ArrowLeft aria-hidden="true" />}
                disabled={saving || reloading}
                onClick={() => openProvider(null)}
              >
                {t('ai.backToProviders')}
              </AdminButton>
              <div className="adm-ai-editor-heading">
                <h2>{selected.name || t('ai.unnamedProvider')}</h2>
                <AdminButton size="sm" variant="destructive" disabled={busy} onClick={removeProvider}>
                  {t('ai.deleteProvider')}
                </AdminButton>
              </div>
              <ProviderEditor key={selected.id} provider={selected} onChange={updateProvider} disabled={busy} />
              <ProviderServices
                key={`${selected.id}-${draft.revision}`}
                provider={selected}
                savedProvider={savedProvider}
                blocked={
                  conflict
                    ? t('ai.reloadBeforeOperation')
                    : dirty || !savedProvider
                      ? t('ai.saveBeforeOperation')
                      : !selected.enabled
                        ? t('ai.enableBeforeOperation')
                        : null
                }
                busy={busy}
                operation={operation}
                error={operationError}
                result={!dirty && checks[selected.id]?.revision === draft.revision ? checks[selected.id] : undefined}
                catalog={catalog?.provider_id === selected.id && catalog.revision === draft.revision ? catalog : null}
                onDiscover={() => void runOperation('models')}
                onCheck={(modelId) => void runOperation('check', modelId)}
                onScopeChange={() => setOperationError(null)}
                onImport={(ids) => {
                  if (catalog?.provider_id === selected.id && catalog.revision === draft.revision)
                    updateProvider(importAiModels(selected, catalog.models, ids));
                }}
              />
            </div>
          ) : (
            <ProviderOverview
              onUndo={!dirty && canUndo && !busy && !writing ? undoLastChange : undefined}
              onRetry={error && automatic && !busy && !writing ? () => void autosave.flush() : undefined}
              status={status}
              changedId={changedId}
              failed={!!error || conflict}
              providers={draft.providers}
              defaultProviderId={draft.default_provider_id}
              search={search}
              onOpen={openProvider}
              onAdd={addProvider}
              onChange={updateProvider}
              disabled={busy}
              checks={dirty ? {} : checks}
              revision={draft.revision}
            />
          )}
          <div className="adm-ai-actions" data-dirty={(dirty && (!automatic || !!error)) || undefined}>
            <output className="adm-ai-hint">{status}</output>
            <div>
              <AdminButton disabled={(!dirty && !canUndo) || busy || writing} onClick={undoLastChange}>
                {t('ai.reset')}
              </AdminButton>
              <AdminButton
                type="submit"
                variant="primary"
                loading={saving}
                disabled={!dirty || busy || conflict || writing}
              >
                {t(saving ? 'ai.saving' : 'ai.save')}
              </AdminButton>
            </div>
          </div>
          <UnsavedGuard dirty={dirty && !automatic && !writing} />
        </form>
      )}
    </div>
  );
}

function ProviderOverview({
  onUndo,
  onRetry,
  status,
  changedId,
  failed,
  providers,
  defaultProviderId,
  search,
  onOpen,
  onAdd,
  onChange,
  disabled,
  checks,
  revision,
}: {
  onUndo?: () => void;
  onRetry?: () => void;
  status: string;
  changedId: string | null;
  failed: boolean;
  providers: ProviderDraft[];
  defaultProviderId: string | null;
  search: string;
  onOpen: (id: string) => void;
  onAdd: (presetId: string) => void;
  onChange: (provider: ProviderDraft) => void;
  disabled: boolean;
  checks: Record<string, ProviderCheckRecord>;
  revision: number;
}) {
  const { t, i18n } = useAdminT();
  const [allPresets,setAllPresets]=useState(false);
  const compactCount=6;
  const enabledCount = providers.filter((p) => p.enabled).length;
  const term = search.trim().toLocaleLowerCase();
  const matches = (...values: string[]) => values.some((value) => value.toLocaleLowerCase().includes(term));
  const filtered = providers.filter((provider) => {
    const preset = AI_PROVIDER_PRESETS.find((item) => item.id === provider.preset_id);
    return matches(
      provider.name,
      preset?.name ?? provider.preset_id,
      provider.base_url,
      t(`ai.protocols.${provider.protocol}`),
    );
  });
  const configured = new Set(providers.map((provider) => provider.preset_id));
  const available = AI_PROVIDER_PRESETS.filter(
    (preset) =>
      !configured.has(preset.id) &&
      matches(preset.name, preset.id, preset.base_url, t(`ai.protocols.${preset.protocol}`)),
  );
  return (
    <div className="adm-ai-overview">
      {providers.length === 0 && <p className="adm-ai-hint">{t('ai.emptyProviders')}</p>}
      {providers.length > 0 && filtered.length === 0 && <p className="adm-ai-hint">{t('ai.noConfiguredMatches')}</p>}
      {filtered.length > 0 && (
        <section className="adm-ai-card-section" aria-label={t('ai.configuredProviders')}>
          <h2>
            {t('ai.configuredProviders')}
            <span className="adm-meta">{providers.length}</span>
            <span className="adm-ai-summary">
              {t('ai.enabledProviders')} {enabledCount} · {t('ai.disabledProviders')} {providers.length - enabledCount}
            </span>
          </h2>
          <div className="adm-ai-card-grid">
            {filtered.map((provider) => {
              const preset = AI_PROVIDER_PRESETS.find((item) => item.id === provider.preset_id);
              const name = provider.name || t('ai.unnamedProvider');
              const lastCheck = checks[provider.id]?.revision === revision ? checks[provider.id] : undefined;
              return (
                <article
                  className="adm-ai-provider-card"
                  data-provider={provider.id}
                  data-enabled={provider.enabled}
                  aria-label={name}
                  key={provider.id}
                >
                  <div className="adm-ai-card-heading">
                    <AiProviderIcon presetId={provider.preset_id} label={preset?.name ?? provider.preset_id} />
                    <div>
                      <h3>{name}</h3>
                      <span className="adm-ai-hint">
                        {[
                          preset?.name !== name ? preset?.name : null,
                          t(`ai.providerKinds.${preset?.kind ?? 'custom'}`),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    {provider.id === defaultProviderId && (
                      <AdminBadge size="sm" tone="signal">
                        {t('ai.defaultTag')}
                      </AdminBadge>
                    )}
                  </div>
                  <div className="adm-ai-card-meta">
                    <span>{t(`ai.protocols.${provider.protocol}`)}</span>
                    <span>{t('ai.modelCount', { count: provider.models.length })}</span>
                  </div>
                  <span className="adm-ai-endpoint">{provider.base_url || t('ai.noAddress')}</span>
                  <div className="adm-ai-card-status">
                    <AdminBadge
                      size="sm"
                      tone={lastCheck?.status === 'ok' ? 'success' : lastCheck?.status === 'error' ? 'danger' : 'muted'}
                    >
                      {t(checkLabel(lastCheck))}
                      {lastCheck?.model ? ` · ${lastCheck.model}` : ''}
                    </AdminBadge>
                    {changedId === provider.id && (
                      <>
                        <output key={status} className="adm-ai-card-feedback" data-failed={failed || undefined}>
                          {status}
                        </output>
                        {(onUndo ?? onRetry) && (
                          <AdminButton
                            size="sm"
                            variant="ghost"
                            onClick={onRetry ?? onUndo}
                            aria-label={t(onRetry ? 'common.retryAuto' : 'common.undoAuto') + ' ' + name}
                          >
                            {t(onRetry ? 'common.retryAuto' : 'common.undoAuto')}
                          </AdminButton>
                        )}
                      </>
                    )}
                  </div>
                  {lastCheck && (
                    <time className="adm-ai-hint" dateTime={lastCheck.checkedAt}>
                      {t('ai.checkedAt', { time: new Date(lastCheck.checkedAt).toLocaleString(i18n.language) })}
                    </time>
                  )}
                  <div className="adm-ai-card-actions">
                    <AdminButton
                      size="sm"
                      disabled={disabled}
                      className="adm-ai-configure"
                      aria-label={t('ai.configureNamed', { name })}
                      onClick={() => onOpen(provider.id)}
                    >
                      {t('ai.configure')}
                    </AdminButton>

                    <label className="adm-ai-card-toggle">
                      <span>{t(provider.enabled ? 'ai.enabled' : 'ai.disabled')}</span>
                      <AdminSwitch
                        checked={provider.enabled}
                        disabled={disabled}
                        aria-label={t('ai.toggleProvider', { name })}
                        onCheckedChange={(value) => {
                          onChange({ ...provider, enabled: value });
                        }}
                      />
                    </label>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
      <section className="adm-ai-card-section" aria-label={t('ai.availablePresets')}>
        <div className="adm-ai-catalog-heading">
          <h2>{t('ai.availablePresets')}<span className="adm-meta">{available.length}</span></h2>
          {!term && available.length>compactCount&&<AdminButton size="sm" aria-expanded={allPresets} aria-controls="adm-ai-presets" onClick={()=>setAllPresets(value=>!value)}>{allPresets?t('ai.hidePresets'):t('ai.showPresets',{count:available.length})}</AdminButton>}
        </div>
        <p className="adm-ai-hint">{t('ai.availablePresetsHint')}</p>
        {available.length === 0 ? (
          <p className="adm-ai-hint">{t('ai.noPresetMatches')}</p>
        ) : (
          <div id="adm-ai-presets" className="adm-ai-card-grid">
            {(allPresets||term?available:available.slice(0,compactCount)).map((preset) => (
              <article className="adm-ai-provider-card adm-ai-preset-card" aria-label={preset.name} key={preset.id}>
                <div className="adm-ai-card-heading">
                  <AiProviderIcon presetId={preset.id} label={preset.name} />
                  <div>
                    <h3>{preset.name}</h3>
                    <span className="adm-ai-hint">{t(`ai.providerKinds.${preset.kind}`)}</span>
                  </div>
                </div>
                <div className="adm-ai-card-meta">
                  <span>{t(`ai.protocols.${preset.protocol}`)}</span>
                </div>
                <span className="adm-ai-endpoint">{preset.base_url || t('ai.customAddress')}</span>
                <AdminButton
                  size="sm"
                  disabled={disabled}
                  aria-label={t('ai.addPreset', { name: preset.name })}
                  onClick={() => onAdd(preset.id)}
                >
                  {t('ai.add')}
                </AdminButton>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ProviderServices({
  provider,
  savedProvider,
  blocked,
  busy,
  operation,
  error,
  result,
  catalog,
  onDiscover,
  onCheck,
  onScopeChange,
  onImport,
}: {
  provider: ProviderDraft;
  savedProvider: AiProviderView | undefined;
  blocked: string | null;
  busy: boolean;
  operation: 'models' | 'check' | null;
  error: string | null;
  result: ProviderCheckRecord | undefined;
  catalog: AiProviderModelsResponse | null;
  onDiscover: () => void;
  onCheck: (modelId: string | null) => void;
  onScopeChange: () => void;
  onImport: (ids: string[]) => void;
}) {
  const { t, i18n } = useAdminT();
  const [modelId, setModelId] = useState('');
  const currentResult = result?.model_id === (modelId || null) ? result : undefined;
  return (
    <section className="adm-ai-services" aria-label={t('ai.servicesTitle')}>
      <h3>{t('ai.servicesTitle')}</h3>
      <p className="adm-ai-hint">{t('ai.operationsHint')}</p>
      {blocked && (
        <p id="ai-operation-reason" className="adm-ai-hint">
          {blocked}
        </p>
      )}
      <div className="adm-ai-operation-actions">
        <AdminButton
          loading={operation === 'models'}
          disabled={busy || Boolean(blocked)}
          aria-describedby={blocked ? 'ai-operation-reason' : undefined}
          onClick={onDiscover}
        >
          {t(operation === 'models' ? 'ai.discoveringModels' : 'ai.discoverModels')}
        </AdminButton>
        <div className="adm-ai-field">
          <label htmlFor="ai-probe-model">{t('ai.probeModel')}</label>
          <AdminSelect
            id="ai-probe-model"
            label={t('ai.probeModel')}
            value={modelId}
            disabled={busy || Boolean(blocked)}
            onChange={(value) => {
              setModelId(value);
              onScopeChange();
            }}
            aria-describedby="ai-probe-cost"
            options={[
              { value: '', label: t('ai.catalogOnly') },
              ...(savedProvider?.models ?? [])
                .filter((model) => model.enabled)
                .map((model) => ({ value: model.id, label: model.name || model.model_id })),
            ]}
          />
        </div>
        <AdminButton
          loading={operation === 'check'}
          disabled={busy || Boolean(blocked)}
          aria-describedby={blocked ? 'ai-operation-reason ai-probe-cost' : 'ai-probe-cost'}
          onClick={() => onCheck(modelId || null)}
        >
          {t(operation === 'check' ? 'ai.checkingConnection' : 'ai.checkConnection')}
        </AdminButton>
      </div>
      <p id="ai-probe-cost" className="adm-ai-hint">
        {t('ai.probeCost')}
      </p>
      {error && (
        <p role="alert" className="adm-ai-notice">
          {error}
        </p>
      )}
      <output aria-label={t('ai.checkResult')} className="adm-ai-check-result">
        <strong>{t(operation === 'check' ? 'ai.checkingConnection' : checkLabel(currentResult))}</strong>
        {currentResult && (
          <>
            {currentResult.model && <span>{t('ai.checkedModel', { model: currentResult.model })}</span>}
            {currentResult.status === 'error' && <span>{t(operationErrorKey(currentResult.code))}</span>}
            <span className="adm-ai-hint">
              {t(currentResult.mode === 'model' ? 'ai.modelCheckScope' : 'ai.catalogCheckScope')}
            </span>
            <time className="adm-ai-hint" dateTime={currentResult.checkedAt}>
              {t('ai.checkedAt', { time: new Date(currentResult.checkedAt).toLocaleString(i18n.language) })}
            </time>
            {currentResult.latency_ms !== undefined && (
              <span className="adm-ai-hint">{t('ai.checkLatency', { duration: currentResult.latency_ms })}</span>
            )}
            {currentResult.server_local && <span className="adm-ai-hint">{t('ai.serverLocalResult')}</span>}
          </>
        )}
      </output>
      {catalog && (
        <DiscoveredModels
          key={`${catalog.provider_id}-${catalog.revision}-${catalog.latency_ms}`}
          catalog={catalog}
          provider={provider}
          disabled={busy}
          onImport={onImport}
        />
      )}
    </section>
  );
}

function DiscoveredModels({
  catalog,
  provider,
  disabled,
  onImport,
}: {
  catalog: AiProviderModelsResponse;
  provider: ProviderDraft;
  disabled: boolean;
  onImport: (ids: string[]) => void;
}) {
  const { t } = useAdminT();
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const existing = new Set(provider.models.map((model) => model.model_id.trim()));
  const remaining = Math.max(0, MAX_AI_MODELS - provider.models.length);
  const candidates = Array.from(new Map(catalog.models.map((model) => [model.id.trim(), model])).values());
  const query = filter.trim().toLocaleLowerCase();
  const displayed = candidates.filter((model) => `${model.id} ${model.name}`.toLocaleLowerCase().includes(query));
  const valid = (model: AiDiscoveredModel) => model.id.trim().length > 0 && Array.from(model.id.trim()).length <= 200;
  return (
    <section className="adm-ai-discovered" aria-label={t('ai.discoveredModels')}>
      <h4>{t('ai.discoveredCount', { count: candidates.length })}</h4>
      <p className="adm-ai-hint">{t('ai.importDraftHint')}</p>
      {catalog.truncated && <p className="adm-ai-notice">{t('ai.partialModels')}</p>}
      {catalog.server_local && <p className="adm-ai-hint">{t('ai.serverLocalResult')}</p>}
      <p className="adm-ai-hint">{t('ai.importCapacity', { remaining, limit: MAX_AI_MODELS })}</p>
      {candidates.length === 0 ? (
        <p className="adm-ai-hint">{t('ai.emptyDiscovered')}</p>
      ) : (
        <>
          <AdminSearchInput
            fullWidth
            label={t('ai.searchModels')}
            value={filter}
            onValueChange={setFilter}
            placeholder={t('ai.searchModels')}
          />
          <div className="adm-ai-model-results">
            {displayed.map((model) => {
              const duplicate = existing.has(model.id.trim());
              const checked = selected.includes(model.id);
              return (
                <label className="adm-ai-import-row" key={model.id}>
                  <AdminCheckbox
                    checked={checked || duplicate}
                    aria-label={t('ai.importModelNamed', { name: model.id })}
                    disabled={disabled || duplicate || !valid(model) || (!checked && selected.length >= remaining)}
                    onCheckedChange={(next) =>
                      setSelected(next ? [...selected, model.id] : selected.filter((id) => id !== model.id))
                    }
                  />
                  <span>
                    <strong>{model.name || model.id}</strong>
                    <span className="adm-ai-hint">{model.id}</span>
                  </span>
                  {duplicate && <span className="adm-ai-hint">{t('ai.modelAlreadyAdded')}</span>}
                  {!valid(model) && <span className="adm-ai-hint">{t('ai.modelNotImportable')}</span>}
                </label>
              );
            })}
            {displayed.length === 0 && <p className="adm-ai-hint">{t('ai.noModelMatches')}</p>}
          </div>
          <AdminButton
            disabled={disabled || selected.length === 0 || selected.length > remaining}
            onClick={() => onImport(selected)}
          >
            {t('ai.importSelected', { count: selected.length })}
          </AdminButton>
        </>
      )}
    </section>
  );
}

function ProviderEditor({
  provider,
  onChange,
  disabled,
}: {
  provider: ProviderDraft;
  onChange: (value: ProviderDraft) => void;
  disabled: boolean;
}) {
  const { t } = useAdminT();
  const preset = AI_PROVIDER_PRESETS.find((item) => item.id === provider.preset_id);
  const localEndpoint = (() => {
    try {
      const host = new URL(provider.base_url).hostname;
      return host === 'localhost' || host === 'host.docker.internal' || host === '[::1]' || host.startsWith('127.');
    } catch {
      return false;
    }
  })();
  const credential = provider.credential;
  const patch = (values: Partial<ProviderDraft>) => onChange({ ...provider, ...values });

  function changePreset(id: string) {
    const next = AI_PROVIDER_PRESETS.find((item) => item.id === id);
    if (next) patch({ preset_id: id, protocol: next.protocol, base_url: next.base_url, credential: clearCredential() });
  }

  function changeMode(mode: AiCredentialMode) {
    patch({ credential: { ...clearCredential(), mode, env_var: mode === 'env' ? (preset?.api_key_env ?? '') : null } });
  }

  return (
    <fieldset disabled={disabled} className="adm-ai-editor-fields">
      <legend className="sr-only">{t('ai.providerDetails')}</legend>
      <div className="adm-ai-fields">
        <label className="adm-ai-field">
          <span>{t('ai.providerName')}</span>
          <AdminInput
            value={provider.name}
            maxLength={120}
            required
            onChange={(event) => patch({ name: event.target.value })}
          />
        </label>
        <label className="adm-ai-check">
          <AdminCheckbox
            size="sm"
            aria-label={t('ai.providerEnabled')}
            checked={provider.enabled}
            onCheckedChange={(checked) => patch({ enabled: checked })}
          />
          <span>{t('ai.providerEnabled')}</span>
        </label>
        <div className="adm-ai-field">
          <label htmlFor="ai-provider-preset">{t('ai.preset')}</label>
          <AdminSelect
            id="ai-provider-preset"
            label={t('ai.preset')}
            value={provider.preset_id}
            disabled={disabled}
            onChange={changePreset}
            options={[
              ...(!preset ? [{ value: provider.preset_id, label: provider.preset_id }] : []),
              ...AI_PROVIDER_PRESETS.map((item) => ({ value: item.id, label: item.name })),
            ]}
          />
        </div>
        <div className="adm-ai-field">
          <label htmlFor="ai-provider-protocol">{t('ai.protocol')}</label>
          <AdminSelect
            id="ai-provider-protocol"
            label={t('ai.protocol')}
            value={provider.protocol}
            disabled={disabled}
            onChange={(value) => patch({ protocol: value as AiProtocol, credential: clearCredential() })}
            options={AI_PROTOCOLS.map((protocol) => ({ value: protocol, label: t(`ai.protocols.${protocol}`) }))}
          />
        </div>
        <label className="adm-ai-field adm-ai-wide">
          <span>{t('ai.baseUrl')}</span>
          <AdminInput
            type="url"
            value={provider.base_url}
            autoComplete="off"
            required
            onChange={(event) => patch({ base_url: event.target.value, credential: clearCredential() })}
          />
        </label>
      </div>
      <p className="adm-ai-hint">
        {t('ai.connectionChangeHint')}
        {preset?.docs_url && (
          <>
            {' '}
            <a href={preset.docs_url} target="_blank" rel="noreferrer">
              {t('ai.providerDocs')}
            </a>
          </>
        )}
      </p>
      {(preset?.kind === 'local' || localEndpoint) && <p className="adm-ai-hint">{t('ai.serverPerspective')}</p>}

      <fieldset className="adm-ai-section">
        <legend>{t('ai.credentials')}</legend>
        <div className="adm-ai-field">
          <label htmlFor="ai-credential-mode">{t('ai.credentialMode')}</label>
          <AdminSelect
            id="ai-credential-mode"
            label={t('ai.credentialMode')}
            value={credential.mode}
            disabled={disabled}
            onChange={(value) => changeMode(value as AiCredentialMode)}
            options={CREDENTIAL_MODES.map((mode) => ({ value: mode, label: t(`ai.modes.${mode}`) }))}
          />
        </div>
        {credential.mode === 'none' && <p className="adm-ai-hint">{t('ai.noneHint')}</p>}
        {credential.mode === 'env' && (
          <>
            <label className="adm-ai-field">
              <span>{t('ai.envName')}</span>
              <AdminInput
                value={credential.env_var ?? ''}
                maxLength={128}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => patch({ credential: { ...credential, env_var: event.target.value } })}
              />
            </label>
            <p className="adm-ai-hint">{t('ai.envHint')}</p>
          </>
        )}
        {credential.mode === 'stored' && (
          <>
            <label className="adm-ai-field">
              <span>{t('ai.apiKey')}</span>
              <AdminInput
                key={provider.id}
                type="password"
                autoComplete="new-password"
                value={credential.api_key}
                placeholder={t(credential.has_api_key ? 'ai.keepKeyPlaceholder' : 'ai.newKeyPlaceholder')}
                onChange={(event) =>
                  patch({
                    credential: {
                      ...credential,
                      api_key: event.target.value,
                      action: event.target.value ? 'replace' : credential.has_api_key ? 'keep' : 'clear',
                    },
                  })
                }
              />
            </label>
            <p className="adm-ai-hint">
              {t(credential.has_api_key ? 'ai.keyConfigured' : 'ai.keyMissing')} {t('ai.keyHint')}
            </p>
            {credential.has_api_key && (
              <AdminButton size="sm" onClick={() => patch({ credential: clearCredential() })}>
                {t('ai.clearKey')}
              </AdminButton>
            )}
          </>
        )}
      </fieldset>

      <fieldset className="adm-ai-section">
        <legend>{t('ai.models')}</legend>
        <p className="adm-ai-hint">{t('ai.modelsHint')}</p>
        {provider.models.length === 0 && <p className="adm-ai-hint">{t('ai.emptyModels')}</p>}
        {provider.models.map((model, index) => (
          <div className="adm-ai-model" key={model.id}>
            <div className="adm-ai-model-heading">
              <h3>{t('ai.modelItem', { index: index + 1 })}</h3>
              <AdminButton
                size="sm"
                aria-label={t('ai.removeModelNamed', { name: model.name || model.model_id || index + 1 })}
                onClick={() => patch({ models: provider.models.filter((item) => item.id !== model.id) })}
              >
                {t('ai.removeModel')}
              </AdminButton>
            </div>
            <div className="adm-ai-fields">
              <label className="adm-ai-field">
                <span>{t('ai.modelId')}</span>
                <AdminInput
                  value={model.model_id}
                  maxLength={200}
                  required
                  onChange={(event) =>
                    patch({
                      models: provider.models.map((item) =>
                        item.id === model.id ? { ...item, model_id: event.target.value } : item,
                      ),
                    })
                  }
                />
              </label>
              <label className="adm-ai-field">
                <span>{t('ai.modelName')}</span>
                <AdminInput
                  value={model.name}
                  maxLength={120}
                  placeholder={t('ai.modelNamePlaceholder')}
                  onChange={(event) =>
                    patch({
                      models: provider.models.map((item) =>
                        item.id === model.id ? { ...item, name: event.target.value } : item,
                      ),
                    })
                  }
                />
              </label>
            </div>
            <fieldset className="adm-ai-capabilities">
              <legend>{t('ai.capabilitiesTitle')}</legend>
              {(['text', 'image_generation'] as const).map((capability) => (
                <label className="adm-ai-check" key={capability}>
                  <AdminCheckbox
                    size="sm"
                    aria-label={t(`ai.capabilities.${capability}`)}
                    checked={(model.capabilities ?? ['text']).includes(capability)}
                    onCheckedChange={(checked) => {
                      const current = model.capabilities ?? ['text'];
                      const capabilities = checked
                        ? [...current, capability]
                        : current.filter((value) => value !== capability);
                      patch({
                        models: provider.models.map((item) =>
                          item.id === model.id ? { ...item, capabilities } : item,
                        ),
                      });
                    }}
                  />
                  <span>{t(`ai.capabilities.${capability}`)}</span>
                </label>
              ))}
            </fieldset>
            <label className="adm-ai-check">
              <AdminCheckbox
                size="sm"
                aria-label={t('ai.modelEnabled')}
                checked={model.enabled}
                onCheckedChange={(checked) =>
                  patch({
                    models: provider.models.map((item) =>
                      item.id === model.id ? { ...item, enabled: checked } : item,
                    ),
                  })
                }
              />
              <span>{t('ai.modelEnabled')}</span>
            </label>
          </div>
        ))}
        <AdminButton
          size="sm"
          disabled={provider.models.length >= MAX_AI_MODELS}
          onClick={() => patch({ models: [...provider.models, newAiModel()] })}
        >
          {t('ai.addModel')}
        </AdminButton>
      </fieldset>
    </fieldset>
  );
}
