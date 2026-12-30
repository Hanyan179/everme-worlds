import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Bell, ChevronRight, CornerDownLeft, Search } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { useAdminT } from '@/i18n/admin-i18n';
import { sceneIndexQuery } from '@/data/studio';
import { skillCatalogQuery } from '@/data/skillLibrary';
import { inboxCounts } from '@/data/taskInbox';
import {
  AdminButton,
  AdminDialog,
  AdminDialogContent,
  AdminDialogDescription,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminSearchInput,
} from './AdminGlass';
import { AdminIcon, AdminIconPreview } from './adminIcons';
import { sectionFor, shortcuts } from './adminNavigation';

function JumpMenu({ owner, close }: { owner: boolean; close: () => void }) {
  const { t } = useAdminT();
  const [term, setTerm] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const normalize = (text: string) => text.toLocaleLowerCase().replaceAll(/\s+/g, '');
  const needle = normalize(term);
  // Only the signed-in owner can search private summaries. The text being
  // typed never leaves this dialog. Instructions load on actual navigation.
  const searchSkills = owner && !!user && needle.length >= 2;
  const catalog = useQuery({ ...skillCatalogQuery(user?.id), enabled: searchSkills, staleTime: 30000 });
  const scenes = useQuery({ ...sceneIndexQuery, enabled: searchSkills, staleTime: 30000 });
  const savedScenes = searchSkills
    ? (scenes.data?.scenes ?? []).filter((s) => normalize(s.name).includes(needle)).slice(0, 8)
    : [];
  const options = shortcuts(owner).filter((option) => {
    const labels = [t(option.label), t('nav.group.' + option.group)];
    if (option.key === 'writingSkills') labels.push(t('skillLibrary.list'), 'Skill');
    return labels.some((label) => normalize(label).includes(needle));
  });
  const skills = searchSkills
    ? (catalog.data?.items ?? [])
        .filter(({ profile, tools }) =>
          [profile.id, profile.title, t('skillLibrary.topics.' + profile.topic), ...tools].some((text) =>
            normalize(text).includes(needle),
          ),
        )
        .map(({ profile }) => ({ id: profile.id, title: profile.title }))
    : [];
  if (searchSkills && normalize(t('skills.catalog')).includes(needle))
    skills.unshift({ id: 'style:studio', title: t('skills.catalog') });
  const handleNavigation = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!listRef.current || e.nativeEvent.isComposing) return;
    const links = Array.from(listRef.current.querySelectorAll('a'));
    const index = links.findIndex((a) => a === document.activeElement);
    if (!links.length) return;
    if (e.key === 'Enter' && index < 0 && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      links[0].click();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? index + 1 : index <= 0 ? links.length - 1 : index - 1;
      links[next % links.length].focus();
    }
  };
  return (
    <AdminDialogContent className="admin-jump">
      <AdminDialogHeader>
        <AdminDialogTitle>{t('console.quick')}</AdminDialogTitle>
        <AdminDialogDescription>{t('console.quickHint')}</AdminDialogDescription>
      </AdminDialogHeader>
      <div className="adm-stack">
        <AdminSearchInput
          fullWidth
          value={term}
          onValueChange={setTerm}
          onKeyDown={handleNavigation}
          placeholder={t('console.searchHint')}
          label={t('console.quick')}
        />
        <div className="adm-jump-results" ref={listRef}>
          {options.map((option) => (
            <Link
              key={option.href + option.label}
              className="adm-jump-link"
              to={option.href}
              onKeyDown={handleNavigation}
              onClick={close}
            >
              {option.symbol ? <AdminIconPreview iconId={option.symbol} /> : <AdminIcon name={option.key} />}
              <span>{t(option.label)}</span>
              <small>{t('nav.group.' + option.group)}</small>
              <CornerDownLeft size={14} aria-hidden />
            </Link>
          ))}
          {savedScenes.map(({ id, name }) => (
            <Link
              key={'scene:' + id}
              className="adm-jump-link"
              to="/admin/scenes"
              search={{ id }}
              onKeyDown={handleNavigation}
              onClick={close}
            >
              <AdminIcon name="worlds" />
              <span>{name}</span>
              <small>{t('studio.title')}</small>
              <CornerDownLeft size={14} aria-hidden />
            </Link>
          ))}
          {skills.map(({ id, title }) => (
            <Link
              key={id}
              className="adm-jump-link"
              to="/admin/skills"
              search={{ id }}
              onKeyDown={handleNavigation}
              onClick={close}
            >
              <AdminIcon name="writingSkills" />
              <span>{title}</span>
              <small>{t('nav.writingSkills')}</small>
              <CornerDownLeft size={14} aria-hidden />
            </Link>
          ))}
          {!options.length && !skills.length && !savedScenes.length && (
            <p className="adm-empty">
              {t(
                searchSkills && (catalog.isFetching || scenes.isFetching)
                  ? 'common.loading'
                  : searchSkills && catalog.isError
                    ? 'skillLibrary.loadError'
                    : 'console.noResults',
              )}
            </p>
          )}
        </div>
      </div>
    </AdminDialogContent>
  );
}
function Actions({ owner, small = false }: { owner: boolean; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const { t } = useAdminT();
  const unread = useQuery({ ...inboxCounts, enabled: owner });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        e.key.toLowerCase() === 'k' &&
        !e.isComposing &&
        !document.querySelector('[role="dialog"],[role="alertdialog"]')
      ) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    <div className="adm-bartools">
      <AdminButton
        type="button"
        size="sm"
        variant="ghost"
        className="adm-quick-trigger"
        aria-label={t('console.quick')}
        aria-keyshortcuts="Meta+k Control+k"
        onClick={() => setOpen(true)}
      >
        <Search size={16} aria-hidden />
        {!small && (
          <>
            <span>{t('console.quick')}</span>
            <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
          </>
        )}
      </AdminButton>
      {owner && (
        <Link
          className="adm-alert-link"
          to="/admin/inbox"
          search={{ filter: 'unread' }}
          aria-label={unread.data ? t('tasks.unreadCount', { count: unread.data }) : t('console.messages')}
          title={t('console.messages')}
        >
          <Bell size={18} aria-hidden />
          {!!unread.data && <b>{unread.data > 99 ? '99+' : unread.data}</b>}
        </Link>
      )}
      {!small && (
        <a className="adm-site-link" href="/" target="_blank" rel="noreferrer">
          {t('sidebar.viewSite')}
          <ArrowUpRight size={15} aria-hidden />
        </a>
      )}
      <AdminDialog open={open} onOpenChange={setOpen}>
        {open && <JumpMenu owner={owner} close={() => setOpen(false)} />}
      </AdminDialog>
    </div>
  );
}

export function MobileActions() {
  const { isOwner } = useAuth();
  return <Actions owner={isOwner} small />;
}

export default function WorkspaceBar({ mobile }: { mobile: boolean }) {
  const { t } = useAdminT();
  const { isOwner } = useAuth();
  const { pathname, searchStr, hash } = useLocation();
  const path = sectionFor(isOwner, pathname, searchStr, hash);
  const linksRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const rail = linksRef.current;
    const active = rail?.querySelector<HTMLElement>('[data-current]');
    if (!rail || !active) return;
    const left = active.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    if (left < 0 || left + active.offsetWidth > rail.clientWidth)
      rail.scrollLeft += left - (rail.clientWidth - active.offsetWidth) / 2;
  }, [path?.child?.href, mobile]);
  return (
    <>
      {!mobile && (
        <div className="adm-workbar">
          <div className="adm-trail">
            <span>{t(path ? 'nav.group.' + path.group.key : 'sidebar.profileMenu')}</span>
            <ChevronRight size={14} aria-hidden />
            <strong>{t(path?.item.label ?? 'sidebar.personalization')}</strong>
          </div>
          <Actions owner={isOwner} />
        </div>
      )}
      {path?.item.children && (
        <nav ref={linksRef} className="adm-subnav" aria-label={t(path.item.label)}>
          {path.item.children.map((link) => (
            <Link
              key={link.href}
              to={link.href}
              className="adm-subnav-link"
              data-current={path.child?.href === link.href || undefined}
              aria-current={path.child?.href === link.href ? 'page' : undefined}
            >
              {link.symbol ? <AdminIconPreview iconId={link.symbol} /> : <AdminIcon name={link.key} />}
              {t(link.label)}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
