import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Check,
  Clipboard,
  CloudUpload,
  FileClock,
  FileJson,
  Layers,
  LockKeyhole,
  Paintbrush,
  RefreshCw,
  Share2,
  SquareTerminal,
} from 'lucide-react';
import { useAdminT } from '@/i18n/admin-i18n';
import { uploadHistoryQuery } from '@/data/studio';
import { hasCredential } from '@/lib/skillDocument';
import { AdminButton, AdminRowButton, AdminSearchInput, AdminTabs } from './AdminGlass';
import { SceneCount } from './SceneDependencies';
import { AdminSelect } from './AdminFields';
import { SectionHead } from './AdminPage';
import { UploadBadge } from './UploadOrigin';
import AdminLoadError from './AdminLoadError';
import AdminLoading from './AdminLoading';
import AdminPager from './AdminPager';
import { formatWhen } from './adminFormat';
import { toast } from './adminToast';
import './OwnerGuide.css';

const options = [
  {
    id: 'capture',
    icon: CloudUpload,
    image: 'look-sea-rail',
    skill: 'everme-upload',
    tools: ['plan_upload', 'upload_resources', 'get_upload'],
  },
  {
    id: 'reconcile',
    icon: FileClock,
    image: 'look-ink-flight',
    skill: 'everme-upload',
    tools: ['list_uploads', 'get_upload', 'get_scene'],
  },
  { id: 'share_scene', icon: Share2, image: 'look-stars', skill: 'everme-scenes', tools: ['export_scene_template'] },
  {
    id: 'make_it_mine',
    icon: Layers,
    image: 'look-forest',
    skill: 'everme-scenes',
    tools: ['plan_scene_from_template', 'save_scene'],
  },
  {
    id: 'design_world',
    icon: Paintbrush,
    image: 'look-night-drift',
    skill: 'everme-scenes',
    tools: ['get_prompt', 'get_skill'],
  },
] as const;

function CopyAction({ text, label }: { text: string; label: string }) {
  const { t } = useAdminT();
  const [last, setLast] = useState('');
  const copied = text === last;
  return (
    <AdminButton
      variant="primary"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setLast(text);
        } catch {
          toast.error(t('studio.copyError'));
        }
      }}
    >
      {copied ? <Check size={15} aria-hidden /> : <Clipboard size={15} aria-hidden />}
      {copied ? t('studio.copied') : label}
    </AdminButton>
  );
}

export function OwnerGuide() {
  const { t } = useAdminT();
  const [current, setCurrent] = useState<string>(options[0].id);
  const active = options.find((v) => v.id === current) ?? options[0];
  const prompt = t('studio.external.prompt.' + active.id);
  const title = (key: string) => t('studio.external.action.' + key);
  return (
    <div className="og-guide">
      <section className="adm-sheet og-list" aria-labelledby="og-id">
        <SectionHead id="og-id">{t('studio.external.scenarios')}</SectionHead>
        <div className="og-mobile">
          <AdminSelect
            value={active.id}
            label={t('studio.external.scenarios')}
            options={options.map((a) => ({ label: title(a.id), value: a.id }))}
            onChange={setCurrent}
          />
        </div>
        <div className="og-choices">
          {options.map(({ id, icon: Icon }) => (
            <AdminRowButton key={id} aria-pressed={active.id === id} onClick={() => setCurrent(id)}>
              <Icon size={17} aria-hidden />
              <span>{title(id)}</span>
            </AdminRowButton>
          ))}
        </div>
        <div className="og-foot">
          <LockKeyhole size={15} aria-hidden />
          <span>{t('studio.external.scope')}</span>
        </div>
      </section>
      <section className="adm-sheet og-work" aria-labelledby="og-title">
        <div className="og-cover" aria-hidden>
          <img key={active.image} src={'/worlds/low-power/' + active.image + '.webp'} alt="" decoding="async" />
        </div>
        <div className="og-inner" key={active.id}>
          <div className="og-line">
            <h2 id="og-title">{title(active.id)}</h2>
            <code className="og-prompt-id">{'everme_' + active.id}</code>
          </div>
          <div className="og-copy">
            <div className="og-line">
              <h3>{t('studio.external.promptLabel')}</h3>
              <CopyAction text={prompt} label={t('studio.external.copyPrompt')} />
            </div>
            <p>{prompt}</p>
          </div>
          <div className="og-tools">
            <h3>{t('studio.external.tools')}</h3>
            <div>
              {active.tools.map((op) => (
                <code key={op}>{'everme_' + op}</code>
              ))}
            </div>
          </div>
          <div className="og-links">
            <AdminButton asChild size="sm">
              <Link to="/admin/skills" search={{ id: active.skill }}>
                {t('studio.external.guideLink')}
                <ArrowUpRight size={14} aria-hidden />
              </Link>
            </AdminButton>
            {active.id === 'reconcile' ? (
              <AdminButton asChild variant="ghost" size="sm">
                <Link to="/admin/integrations" search={{ view: 'uploads' }}>
                  {t('studio.external.uploads')}
                  <ArrowUpRight size={14} aria-hidden />
                </Link>
              </AdminButton>
            ) : (
              <AdminButton asChild variant="ghost" size="sm">
                <Link to="/admin/scenes">
                  {t('studio.title')}
                  <ArrowUpRight size={14} aria-hidden />
                </Link>
              </AdminButton>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export function UploadHistoryPanel() {
  const { t } = useAdminT();
  const [page, setPage] = useState(1);
  const [state, setState] = useState('');
  const [term, setTerm] = useState('');
  const [q, setQ] = useState('');
  const invalid = hasCredential(term) || term.trim().length > 160;
  useEffect(() => {
    if (invalid || term.trim() === q) return;
    const timer = setTimeout(() => {
      setPage(1);
      setQ(term.trim());
    }, 240);
    return () => clearTimeout(timer);
  }, [term, q, invalid]);
  const query = useQuery({ ...uploadHistoryQuery(page, state, q), enabled: !invalid });
  const { items = [], total = 0, page_size = 10, scenes = {} } = query.data ?? {};
  const filtered = !!(state || q);
  return (
    <section className="adm-sheet adm-stack og-receipts" aria-labelledby="og-receipts">
      <SectionHead
        id="og-receipts"
        action={
          <AdminButton size="sm" onClick={() => void query.refetch()} loading={query.isFetching} disabled={invalid}>
            <RefreshCw size={14} aria-hidden />
            {t('tasks.refresh')}
          </AdminButton>
        }
      >
        {query.data ? t('studio.external.total', { count: total }) : t('studio.external.uploads')}
      </SectionHead>
      <div className="og-line">
        <span className="adm-meta">{t('studio.external.receiptNote')}</span>
        <Link className="og-link" to="/admin/resources" search={{ kind: 'recording' }}>
          {t('resources.recording')}
          <ArrowUpRight size={14} aria-hidden />
        </Link>
      </div>
      <div className="og-filters">
        <AdminSearchInput
          fullWidth
          label={t('studio.external.search')}
          placeholder={t('studio.external.search')}
          maxLength={160}
          value={term}
          onValueChange={setTerm}
        />
        <AdminSelect
          label={t('studio.external.state')}
          value={state}
          options={['', 'current', 'edited', 'unavailable'].map((value) => ({
            value,
            label: t(value ? 'studio.external.' + value : 'resources.status'),
          }))}
          onChange={(v) => {
            setPage(1);
            setState(v);
          }}
        />
      </div>
      {invalid ? (
        <p role="alert">{t('skillLibrary.skill_sensitive')}</p>
      ) : query.isPending ? (
        <AdminLoading />
      ) : query.isError ? (
        <AdminLoadError title={t('studio.external.uploads')} busy={query.isFetching} retry={() => query.refetch()} />
      ) : items.length ? (
        <div className="og-records">
          <table className="adm-table" aria-label={t('studio.external.uploads')}>
            <thead>
              <tr>
                {['origin', 'type', 'sourceVersion', 'localVersion', 'state', 'scenes', 'lastUpload', 'entry'].map(
                  (key) => (
                    <th key={key} scope="col">
                      {t(key === 'scenes' ? 'studio.boundScenes' : 'studio.external.' + key)}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.key}>
                  <td aria-label={r.scope + ' / ' + r.external_id}>
                    <strong>
                      <bdi>{r.scope}</bdi>
                    </strong>
                    <small>
                      <bdi>{r.external_id}</bdi>
                    </small>
                  </td>
                  <td data-label={t('studio.external.type')}>{t('resources.' + r.key.split(':')[0])}</td>
                  <td data-label={t('studio.external.sourceVersion')}>{r.source_version}</td>
                  <td data-label={t('studio.external.localVersion')}>
                    {r.revision}
                    {r.current_revision !== null && r.current_revision !== r.revision ? ' → ' + r.current_revision : ''}
                  </td>
                  <td>
                    <UploadBadge state={r.state} />
                  </td>
                  <SceneCount membership name={r.scope + ' / ' + r.external_id} scenes={scenes[r.key]} />
                  <td data-label={t('studio.external.lastUpload')}>
                    <time>{formatWhen(r.received_at, 'yyyy.MM.dd HH:mm')}</time>
                  </td>
                  <td>
                    {r.current_revision === null ? (
                      '—'
                    ) : (
                      <Link
                        className="og-link"
                        aria-label={t('studio.external.openItem', { name: r.external_id })}
                        to="/admin/resources"
                        search={{ item: r.key }}
                      >
                        {t('studio.external.view')}
                        <ArrowUpRight size={14} aria-hidden />
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <AdminPager page={query.data.page} pages={Math.ceil(total / page_size)} onChange={setPage} />
        </div>
      ) : filtered ? (
        <div className="og-empty">
          <h3>{t('studio.external.noResult')}</h3>
          <AdminButton
            size="sm"
            onClick={() => {
              setTerm('');
              setQ('');
              setState('');
              setPage(1);
            }}
          >
            {t('resources.reset')}
          </AdminButton>
        </div>
      ) : (
        <div className="og-empty">
          <FileJson size={30} aria-hidden />
          <h3>{t('studio.external.empty')}</h3>
          <p>{t('studio.external.waiting')}</p>
          <AdminButton asChild size="sm">
            <Link to="/admin/integrations">{t('studio.external.guide')}</Link>
          </AdminButton>
        </div>
      )}
    </section>
  );
}

export function OwnerSetup() {
  const { t } = useAdminT();
  const [standalone, setStandalone] = useState(false);
  const origin = window.location.origin;
  const profile = standalone ? '$HOME/.config/everme/owner.env' : '$PWD/.env.backend';
  const command = 'node scripts/export-everme-codex.mjs owner "$HOME/everme-owner-local" "' + profile + '" ' + origin;
  const install =
    'codex plugin marketplace add "$HOME/everme-owner-local"\ncodex plugin add everme-owner@everme-owner-local\ncodex mcp list';
  return (
    <div className="og-setup" id="owner-tools">
      <section className="adm-sheet adm-stack">
        <SectionHead id="og-install">{t('tasks.ownerGuide')}</SectionHead>
        <AdminTabs
          value={standalone ? 'client' : 'site'}
          onValueChange={(v) => setStandalone(v === 'client')}
          size="sm"
          aria-label={t('studio.external.package')}
          options={[
            { value: 'site', label: t('studio.external.site') },
            { value: 'client', label: t('studio.external.client') },
          ]}
        />
        <p className="adm-form-note">{t(standalone ? 'tasks.ownerNote' : 'studio.external.localNote')}</p>
        <div className="og-step">
          <h3>{t('studio.external.generate')}</h3>
          <code>
            {(standalone ? 'npm ci --omit=dev --ignore-scripts' : 'pnpm --filter @everme/mcp-server build') +
              '\n' +
              command}
          </code>
        </div>
        <div className="og-step">
          <h3>{t('studio.external.install')}</h3>
          <code>{install}</code>
        </div>
      </section>
      <section className="adm-sheet adm-stack">
        <SectionHead id="og-test">{t('studio.external.test')}</SectionHead>
        <div className="og-endpoint">
          <SquareTerminal size={16} aria-hidden />
          <code>{origin}</code>
        </div>
        <p className="adm-form-note">{t('studio.external.testNote')}</p>
        <div className="og-step">
          <code>{t('studio.external.checkPrompt')}</code>
        </div>
        <div className="og-links">
          <CopyAction text={t('studio.external.checkPrompt')} label={t('studio.external.copyPrompt')} />
          <AdminButton asChild size="sm" variant="ghost">
            <Link to="/admin/skills" search={{ id: 'everme-maintain' }}>
              {t('nav.writingSkills')}
              <ArrowUpRight size={14} aria-hidden />
            </Link>
          </AdminButton>
        </div>
      </section>
    </div>
  );
}
