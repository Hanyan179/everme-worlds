import { AdminRowButton } from './AdminGlass';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { EditProjectFacts, ProjectEvent, ProjectNotebook } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { personalProjectQuery, projectFactsPath, projectRegisterQuery } from '@/data/projectRegister';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminButton, AdminInput, AdminSearchInput, AdminTextarea } from './AdminGlass';
import AdminLoading from './AdminLoading';
import { move, replaceAt, usePageDraft } from './pageDraft';
import { RowActions, SaveBar } from './pageEditorKit';
import './PlaceContents.css';

function Notebook({ id }: { id: string }) {
  const { t } = useAdminT();
  const qc = useQueryClient();
  const options = personalProjectQuery(id);
  const live = useQuery(options);
  const page = usePageDraft(
    options,
    projectFactsPath(id),
    (raw) => raw as ProjectNotebook,
    t('projects.recordSaved'),
    undefined,
    ({ revision, facts }): EditProjectFacts => ({ revision, facts }),
    (draft, saved) => draft.revision === saved.revision && draft.facts.events.every((e) => !!e.fact.trim()),
  );
  const [active, setActive] = useState(0);
  const [filter, setFilter] = useState('');
  if (page.isPending) return <AdminLoading />;
  if (!page.draft) return <p role="alert">{t('projects.readError')}</p>;
  const { facts, name, revision } = page.draft;
  const { events } = facts;
  const update = (patch: Partial<typeof facts>) => page.set({ facts: { ...facts, ...patch } });
  const changeEvent = (i: number, patch: Partial<ProjectEvent>) => update({ events: replaceAt(events, i, patch) });
  const stale = page.dirty && live.data && live.data.revision !== revision;
  const needle = filter.toLocaleLowerCase().trim();
  const rows = events
    .map((event, i) => ({ event, i }))
    .filter(
      ({ event, i }) =>
        !needle ||
        i === active ||
        [event.fact, event.occurred, event.source].some((s) => s.toLocaleLowerCase().includes(needle)),
    );
  const missing = events.some((e) => !e.fact.trim());
  return (
    <div className="adm-form pg-editor">
      <fieldset className="profile-entries private-notes" disabled={page.saving}>
        <div>
          <h2 className="sf-group-h">{name}</h2>
          <p className="adm-meta">{t('projects.recordHint')}</p>
        </div>
        {stale && (
          <p className="adm-form-note" role="alert">
            {t('projects.newVersion')}
          </p>
        )}
        <div className="note-details">
          {(['objective', 'contribution', 'methods', 'result'] as const).map((key) => (
            <label key={key} className="adm-field">
              <span className="adm-caps">{t('projects.' + key)}</span>
              <AdminTextarea
                value={facts[key]}
                maxLength={2000}
                rows={4}
                onChange={(e) => update({ [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="place-curation-tools">
          <h3 className="sf-group-h">
            {t('projects.events')} · {events.length}
          </h3>
          <AdminButton
            size="sm"
            disabled={events.length >= 250}
            onClick={() => {
              setFilter('');
              setActive(events.length);
              update({ events: [...events, { occurred: '', fact: '', source: '' }] });
            }}
          >
            {t('projects.addEvent')}
          </AdminButton>
          {events.length > 6 && (
            <AdminSearchInput
              label={t('projects.search')}
              placeholder={t('projects.search')}
              value={filter}
              onValueChange={(value) => {
                setActive(-1);
                setFilter(value);
              }}
            />
          )}
        </div>
        <p className="adm-meta">{t('projects.eventHint')}</p>
        {missing && (
          <p className="adm-form-note" role="alert">
            {t('projects.missingFact')}
          </p>
        )}
        {rows.map(({ event, i }) => (
          <div key={i} className="record-fact">
            <div className="adm-row">
              <div className="adm-row-main">
                <AdminRowButton
                  type="button"
                  className="adm-title-link"
                  aria-expanded={active === i}
                  onClick={() => setActive(active === i ? -1 : i)}
                >
                  <span>{event.occurred || t('projects.unknownTime')}</span>
                  <b>{event.fact || t('projects.fact')}</b>
                </AdminRowButton>
              </div>
              <RowActions
                index={i}
                length={events.length}
                name={event.fact || t('projects.fact')}
                onMove={(by) => {
                  update({ events: move(events, i, by) });
                  setActive(i + by);
                }}
                onRemove={() => {
                  update({ events: events.filter((_, idx) => idx !== i) });
                  setActive(i === active ? -1 : active > i ? active - 1 : active);
                }}
              />
            </div>
            {active === i && (
              <div className="record-inputs">
                <label className="adm-field">
                  <span className="adm-caps">{t('projects.occurred')}</span>
                  <AdminInput
                    value={event.occurred}
                    maxLength={40}
                    placeholder={t('projects.unknownTime')}
                    onChange={(e) => changeEvent(i, { occurred: e.target.value.trim() })}
                  />
                </label>
                <label className="adm-field">
                  <span className="adm-caps">{t('projects.fact')}</span>
                  <AdminTextarea
                    value={event.fact}
                    maxLength={1000}
                    rows={3}
                    required
                    invalid={!event.fact.trim()}
                    onChange={(e) => changeEvent(i, { fact: e.target.value })}
                  />
                </label>
                <label className="adm-field">
                  <span className="adm-caps">{t('projects.source')}</span>
                  <AdminTextarea
                    value={event.source}
                    maxLength={500}
                    rows={2}
                    onChange={(e) => changeEvent(i, { source: e.target.value })}
                  />
                </label>
              </div>
            )}
          </div>
        ))}
      </fieldset>
      <SaveBar
        dirty={page.dirty}
        saving={page.saving || page.saveState === 'saving'}
        pendingLabel={
          page.saveState ? t(page.saveState === 'failed' ? 'common.autoFailed' : 'common.saving') : undefined
        }
        saveDisabled={missing || !!stale}
        cleanLabel={t('projects.recordClean')}
        onReset={() => {
          setActive(0);
          setFilter('');
          page.reset();
        }}
        onSave={async () => {
          if (missing || stale) return;
          await page.save();
          await Promise.all([
            qc.invalidateQueries({ queryKey: projectRegisterQuery.queryKey }),
            qc.invalidateQueries({ queryKey: ['admin', 'pages', 'places'] }),
          ]);
        }}
      />
    </div>
  );
}

export default function ProjectNotebookEditor({ id }: { id: string }) {
  const { isOwner } = useAuth();
  const { t } = useAdminT();
  return isOwner ? <Notebook id={id} /> : <p role="alert">{t('projects.ownerOnly')}</p>;
}
