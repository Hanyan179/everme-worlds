import { SkillGuide } from './SkillGuide';
import { useState, useLayoutEffect, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowDownToLine,
  ArrowUpRight,
  ArrowRight,
  Braces,
  Check,
  ChevronRight,
  Compass,
  Copy,
  Ellipsis,
  FileUp,
  Files,
  FileText,
  FolderOpen,
  MessageSquareText,
  MountainSnow,
  Network,
  PenLine,
  Pencil,
  Plug,
  ScrollText,
  Sparkles,
  SquareTerminal,
  Trash2,
  Workflow,
} from 'lucide-react';
import type { SkillDetail, SkillText } from '@everme/api-types';
import { useAdminT, at } from '@/i18n/admin-i18n';
import { skillDocument } from '@/lib/skillDocument';
import { origin, type LibraryItem } from './skillLibraryModel';
import {
  AdminBadge,
  AdminButton,
  AdminDropdownMenu,
  AdminDropdownMenuContent,
  AdminDropdownMenuItem,
  AdminDropdownMenuTrigger,
  AdminRowButton,
} from './AdminGlass';
import { AdminAdaptiveTabs, AdminSelect } from './AdminFields';
import { toast } from './adminToast';

const marks = {
  linking: Network,
  writing: PenLine,
  management: Files,
  scenes: MountainSnow,
  sources: FolderOpen,
  setup: Plug,
  development: Braces,
};
export function SkillMark({ item, large = false }: { item: LibraryItem; large?: boolean }) {
  const { id, topic } = item.profile;
  const Icon = item.style
    ? Sparkles
    : id === 'everme-x-sync'
      ? MessageSquareText
      : id === 'everme-upload'
        ? FileUp
        : marks[topic];
  return (
    <span className="sl-mark" data-topic={topic} data-large={large || undefined} aria-hidden>
      <Icon size={large ? 30 : 18} strokeWidth={large ? 1.7 : 1.85} />
    </span>
  );
}
async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    toast.error(at('skillLibrary.copyFailed'));
    return false;
  }
}
function CopyValue({ value, label, iconOnly = false }: { value: string; label: string; iconOnly?: boolean }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  useLayoutEffect(() => () => window.clearTimeout(timerRef.current), []);
  const { t } = useAdminT();
  return (
    <AdminButton
      size="sm"
      variant="ghost"
      aria-label={label}
      title={label}
      iconOnly={iconOnly}
      onClick={() =>
        void copyText(value).then((done) => {
          if (done) {
            setCopied(true);
            window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => setCopied(false), 1500);
          }
        })
      }
    >
      {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      {!iconOnly && (copied ? t('skillLibrary.copied') : label)}
    </AdminButton>
  );
}

function download(name: string, text: string) {
  const link = document.createElement('a');
  const href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1500);
}

function EntryAction({ item, studio }: { item: LibraryItem; studio?: LibraryItem }) {
  const { t } = useAdminT();
  const key = item.profile.id;
  const arrow = <ArrowUpRight size={15} aria-hidden />;
  if (!item.profile.enabled) return null;
  if (item.style || (key === 'everme-studio' && studio?.style?.enabled))
    return (
      <AdminButton size="sm" variant="primary" asChild>
        <Link to="/admin/posts/create" search={{ style: item.style?.id ?? 'studio' }}>
          {t('skillLibrary.writeWith')}
          {arrow}
        </Link>
      </AdminButton>
    );
  if (key === 'everme-links' || key === 'everme-scenes')
    return (
      <AdminButton size="sm" variant="primary" asChild>
        <Link
          to="/admin/pages"
          search={{ tab: 'worlds' }}
          hash={key === 'everme-links' ? 'private-links' : 'private-valley'}
        >
          {t(key === 'everme-links' ? 'skillLibrary.connectScene' : 'nav.group.scenes')}
          {arrow}
        </Link>
      </AdminButton>
    );
  if (key === 'everme-maintain' || key === 'everme-sources' || key === 'everme-x-sync')
    return (
      <AdminButton size="sm" variant="primary" asChild>
        <Link to="/admin/resources">
          {t('nav.library')}
          {arrow}
        </Link>
      </AdminButton>
    );
  if (key === 'everme-upload' || key === 'everme-studio')
    return (
      <AdminButton size="sm" variant="primary" asChild>
        <Link to="/admin/posts">
          {t('console.documents')}
          {arrow}
        </Link>
      </AdminButton>
    );
  if (key === 'everme-start')
    return (
      <AdminButton size="sm" variant="primary" asChild>
        <Link to="/admin/integrations">
          {t('nav.integrations')}
          {arrow}
        </Link>
      </AdminButton>
    );
  return null;
}

function Connections({ item, items, open }: { item: LibraryItem; items: LibraryItem[]; open: (key: string) => void }) {
  const { t } = useAdminT();
  const p = item.profile;
  const forward = p.related.flatMap((id) => items.filter((r) => r.profile.id === id));
  const incoming = items.filter((r) => r.profile.related.includes(p.id) && !p.related.includes(r.profile.id));
  const list = forward;
  if (!list.length && !incoming.length) return null;
  return (
    <section className="sl-relations">
      <h3>
        <Workflow size={16} aria-hidden />
        {t('skillLibrary.related')} <small>{list.length + incoming.length}</small>
      </h3>
      {list.length > 0 && (
        <div className="sl-flow">
          <div className="sl-root">
            <SkillMark item={item} />
            <span>{p.title}</span>
          </div>
          <svg className="sl-paths" viewBox="0 0 84 100" preserveAspectRatio="none" aria-hidden>
            {list.map((row, i) => {
              const y = ((i + 0.5) * 100) / list.length;
              return (
                <path
                  key={row.profile.id}
                  d={'M0 50 H15 C44 50 38 ' + y + ' 67 ' + y + ' H84'}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                  pathLength="1"
                />
              );
            })}
          </svg>
          <div className="sl-children">
            {list.map((row) => (
              <AdminRowButton key={row.profile.id} className="sl-edge" onClick={() => open(row.profile.id)}>
                <SkillMark item={row} />
                <span>{row.profile.title}</span>
                <small>
                  {t(
                    row.profile.title === t('skillLibrary.topics.' + row.profile.topic)
                      ? 'skillLibrary.' + origin(row)
                      : 'skillLibrary.topics.' + row.profile.topic,
                  )}
                </small>
                <ChevronRight size={15} aria-hidden />
              </AdminRowButton>
            ))}
          </div>
        </div>
      )}
      {incoming.length > 0 && (
        <div className="sl-incoming">
          <small>{t('skillLibrary.incoming')}</small>
          {incoming.map((row) => (
            <AdminRowButton key={row.profile.id} className="sl-reference" onClick={() => open(row.profile.id)}>
              {row.style ? '@' : ''}
              {row.profile.title}
              <ChevronRight size={13} aria-hidden />
            </AdminRowButton>
          ))}
        </div>
      )}
    </section>
  );
}

function Command({ title, text }: { title: string; text: string }) {
  const { t } = useAdminT();
  return (
    <div className="sl-command">
      <div>
        <h3>{title}</h3>
        <CopyValue label={t('skillLibrary.copyCommand')} value={text} iconOnly />
      </div>
      <code>{text}</code>
    </div>
  );
}

function Access({ item }: { item: LibraryItem }) {
  const { t } = useAdminT(),
    p = item.profile;
  const open = p.enabled && p.assistant;
  return (
    <div className="sl-access">
      {item.builtin && (
        <section>
          <h3>
            <SquareTerminal size={17} aria-hidden />
            {t('skillLibrary.sourceAccess')}
          </h3>
          <p>{t('skillLibrary.sourceHelp')}</p>
          <Command title={t('skillLibrary.checkout')} text={'node scripts/everme-skills.mjs read ' + p.id} />
          <Command title={t('skillLibrary.location')} text={'.agents/skills/' + p.id + '/SKILL.md'} />
          {p.id === 'everme-develop' && (
            <>
              <Command
                title={t('skillLibrary.devList')}
                text="node scripts/everme-skills.mjs list --audience developer"
              />
              <Command title={t('skillLibrary.devCheck')} text="node scripts/everme-skills.mjs check" />
              <Command
                title={t('skillLibrary.devExport')}
                text='node scripts/everme-skills.mjs export "../everme-guides"'
              />
            </>
          )}
        </section>
      )}
      <section>
        <h3>
          <Plug size={17} aria-hidden />
          {t('skillLibrary.assistantAccess')}
          <AdminBadge size="sm" tone={open ? 'success' : 'muted'}>
            {t(open ? 'skillLibrary.readable' : 'skillLibrary.private')}
          </AdminBadge>
        </h3>
        <p>{t(open ? 'skillLibrary.readHelp' : 'skillLibrary.privateHelp')}</p>
        {open && (
          <>
            <Command title="everme_list_skills" text={JSON.stringify({ q: p.id })} />
            <Command title="everme_get_skill" text={JSON.stringify({ id: p.id })} />
            {item.files.length > 0 && (
              <Command
                title={t('skillLibrary.reference')}
                text={JSON.stringify({ id: p.id, reference: item.files[0] })}
              />
            )}
            <Link to="/admin/integrations" className="sl-text-link">
              {t('nav.integrations')}
              <ArrowUpRight size={15} aria-hidden />
            </Link>
          </>
        )}
      </section>
      {item.tools.length > 0 && (
        <section>
          <h3>{t('skillLibrary.tools')}</h3>
          <div className="sl-tool-list">
            {item.tools.map((tool) => (
              <code key={tool}>{tool}</code>
            ))}
          </div>
          <p>{t('skillLibrary.toolsNote')}</p>
        </section>
      )}
    </div>
  );
}

function FileReader({
  files,
  selected,
  setSelected,
}: {
  files: { name: string; content: string }[];
  selected: string;
  setSelected: (value: string) => void;
}) {
  const { t } = useAdminT();
  const active = files.find((f) => f.name === selected) ?? files[0];
  return (
    <div className="sl-files">
      <div className="sl-filebar">
        {files.length > 1 ? (
          <div className="sl-file-choice">
            <AdminSelect
              size="sm"
              label={t('skillLibrary.files')}
              value={active.name}
              onChange={setSelected}
              options={files.map((f) => ({ value: f.name, label: f.name }))}
            />
          </div>
        ) : (
          <span>
            <FileText size={16} aria-hidden />
            {active.name}
          </span>
        )}
        <div className="sl-actions">
          <CopyValue key={active.name} label={t('skillLibrary.copyFile')} value={active.content} iconOnly />
          <AdminButton
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t('skillLibrary.download')}
            title={t('skillLibrary.download')}
            onClick={() => download(active.name.split('/').at(-1) ?? 'SKILL.md', active.content)}
          >
            <ArrowDownToLine size={16} aria-hidden />
          </AdminButton>
        </div>
      </div>
      <pre key={active.name} className="sl-source" aria-label={active.name}>
        {active.content}
      </pre>
    </div>
  );
}

interface Props {
  item: LibraryItem;
  detail?: SkillDetail;
  items: LibraryItem[];
  open: (id: string) => void;
  edit: () => void;
  clone: (entry: SkillText) => void;
  createStyle: (instructions: string) => void;
  remove: () => void;
  locked: boolean;
}
type Panel = 'overview' | 'guide' | 'files' | 'access';
export function SkillReading({ item, detail, items, open, edit, clone, createStyle, remove, locked }: Props) {
  const { t } = useAdminT();
  const [panel, setPanel] = useState<Panel>('overview');
  const tabsRef = useRef<HTMLDivElement>(null);
  // Jumping from a reference at the bottom of a long mobile guide should
  // reveal the file toolbar and the first line, not the old scroll offset.
  useLayoutEffect(() => {
    const tabs = tabsRef.current;
    if (tabs && tabs.getBoundingClientRect().top < 56) tabs.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [panel]);
  const p = item.profile;
  const body = item.style?.instructions ?? detail?.instructions ?? '';
  const guide = { profile: p, instructions: body };
  const file = item.style
    ? { name: 'instructions.md', content: body }
    : { name: 'SKILL.md', content: skillDocument(guide) };
  const files = [file, ...(detail?.resources ?? [])];
  const [selectedFile, setSelectedFile] = useState(file.name);
  const openFile = (name: string) => {
    setSelectedFile(name);
    setPanel('files');
  };
  const studio = items.find((r) => r.style?.id === 'studio');
  const copyTitle = t('skillLibrary.copyExample');
  return (
    <>
      <header className="sl-heading" data-topic={p.topic}>
        <div className="sl-identity">
          <SkillMark item={item} large />
          <div className="sl-lead">
            <div>
              <h2>
                {item.style ? '@' : ''}
                {p.title}
              </h2>
              <AdminBadge size="sm" tone={p.enabled ? 'neutral' : 'warning'}>
                {t('skillLibrary.' + (p.enabled ? origin(item) : 'disabled'))}
              </AdminBadge>
            </div>
            {item.style ? (
              <small>{p.description}</small>
            ) : (
              <div className="sl-code">
                <code>{p.id}</code>
                <CopyValue iconOnly label={t('skillLibrary.copyId')} value={p.id} />
              </div>
            )}
          </div>
        </div>
        <div className="sl-actions">
          <EntryAction item={item} studio={studio} />
          {!item.builtin && (
            <AdminButton size="sm" onClick={edit} disabled={locked}>
              <Pencil size={14} aria-hidden />
              {t('skillLibrary.edit')}
            </AdminButton>
          )}
          <AdminDropdownMenu>
            <AdminDropdownMenuTrigger asChild>
              <AdminButton size="sm" iconOnly aria-label={t('skillLibrary.more')}>
                <Ellipsis size={17} aria-hidden />
              </AdminButton>
            </AdminDropdownMenuTrigger>
            <AdminDropdownMenuContent align="end">
              {!item.style && (
                <AdminDropdownMenuItem disabled={locked} onSelect={() => clone(guide)}>
                  <Files size={15} />
                  {t('skillLibrary.fork')}
                </AdminDropdownMenuItem>
              )}
              {(!!item.style || p.topic === 'writing') && (
                <AdminDropdownMenuItem disabled={locked} onSelect={() => createStyle(body)}>
                  <PenLine size={15} />
                  {t('skillLibrary.asStyle')}
                </AdminDropdownMenuItem>
              )}
              <AdminDropdownMenuItem onSelect={() => download(file.name, file.content)}>
                <ArrowDownToLine size={15} />
                {t('skillLibrary.download')} {file.name}
              </AdminDropdownMenuItem>
              {!item.builtin && item.style?.id !== 'studio' && (
                <AdminDropdownMenuItem disabled={locked} onSelect={remove}>
                  <Trash2 size={15} />
                  {t('common.delete')}
                </AdminDropdownMenuItem>
              )}
            </AdminDropdownMenuContent>
          </AdminDropdownMenu>
        </div>
      </header>
      <div className="sl-pane-tabs" ref={tabsRef}>
        <AdminAdaptiveTabs<Panel>
          size="sm"
          label={t('skillLibrary.section')}
          value={panel}
          onChange={setPanel}
          options={[
            { value: 'overview', label: t('skillLibrary.overview') },
            ...(item.builtin ? [{ value: 'guide' as const, label: t('skillLibrary.guide') }] : []),
            {
              value: 'files',
              label: t(item.style ? 'skills.instructions' : 'skillLibrary.files'),
              count: item.style ? 0 : files.length,
            },
            ...(!item.style ? [{ value: 'access' as const, label: t('skillLibrary.access') }] : []),
          ]}
        />
      </div>
      <div className="sl-article" key={panel}>
        {panel === 'files' ? (
          <FileReader files={files} selected={selectedFile} setSelected={setSelectedFile} />
        ) : panel === 'guide' && item.builtin ? (
          <SkillGuide id={p.id} text={body} files={item.files} open={openFile} />
        ) : panel === 'access' ? (
          <Access item={item} />
        ) : (
          <>
            <div className="sl-properties">
              <span>
                <Compass size={15} aria-hidden />
                {t('skillLibrary.topics.' + p.topic)}
              </span>
              <span>{t('skillLibrary.roles.' + p.audience)}</span>
              <span>
                <span className="sl-light" data-on={(p.assistant && p.enabled) || undefined} />
                {t(p.assistant && p.enabled ? 'skillLibrary.readable' : 'skillLibrary.private')}
              </span>
            </div>
            {!item.style && <p className="sl-introduction">{p.description}</p>}
            {(p.input || p.output) && (
              <dl className="sl-io">
                {p.input && (
                  <div>
                    <dt>
                      <FolderOpen size={16} aria-hidden />
                      {t('skillLibrary.input')}
                    </dt>
                    <dd>{p.input}</dd>
                  </div>
                )}
                {p.input && p.output && (
                  <div className="sl-arrow" aria-hidden>
                    <dt>
                      <ArrowRight size={16} />
                    </dt>
                    <dd />
                  </div>
                )}
                {p.output && (
                  <div>
                    <dt>
                      <Check size={16} aria-hidden />
                      {t('skillLibrary.output')}
                    </dt>
                    <dd>{p.output}</dd>
                  </div>
                )}
              </dl>
            )}
            {(p.example || item.style) && (
              <div className="sl-example">
                <div>
                  <h3>
                    <MessageSquareText size={16} aria-hidden />
                    {t(item.style ? 'skillLibrary.stylePreview' : 'skillLibrary.example')}
                  </h3>
                  <CopyValue value={p.example || body} label={item.style ? t('skillLibrary.copyFile') : copyTitle} />
                </div>
                <p className={item.style ? 'sl-style-preview' : undefined}>{p.example || body}</p>
                {item.style && (
                  <AdminRowButton className="sl-ref-link" onClick={() => openFile(file.name)}>
                    {t('skills.instructions')} <ChevronRight size={14} aria-hidden />
                  </AdminRowButton>
                )}
              </div>
            )}
            {!item.builtin && !item.style && (
              <section className="sl-plain">
                <h3>
                  <ScrollText size={16} aria-hidden />
                  {t('skillLibrary.instructions')}
                </h3>
                <p>{body}</p>
              </section>
            )}
            <Connections item={item} items={items} open={open} />
          </>
        )}
      </div>
    </>
  );
}
