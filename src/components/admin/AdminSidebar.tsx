import { useLayoutEffect, useState, useRef } from 'react';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { ChevronDown, ChevronsUpDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

import { useAuth } from '@/contexts/auth';
import { useSiteConfig } from '@/data/siteConfig';
import { useBranding } from '@/data/branding';
import { useAdminT } from '@/i18n/admin-i18n';
import SystemLogo from '@/components/common/SystemLogo';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Button } from '@astryxdesign/core/Button';
import { SideNav, SideNavSection, SideNavItem } from '@astryxdesign/core/SideNav';
import { DropdownMenu, type DropdownMenuOption } from '@astryxdesign/core/DropdownMenu';
import { administration, sectionFor, type Section } from './adminNavigation';
import { AdminIcon } from './adminIcons';
import './AdminSidebar.css';

function initialGroups(owner: boolean, selected: (item: Section) => boolean): Record<string, boolean> {
  const groups: Record<string, boolean> = {};
  try {
    const stored: unknown = JSON.parse(localStorage.getItem('personal-admin-nav-groups') ?? '{}');
    if (stored && typeof stored === 'object') {
      for (const { key } of administration(owner)) {
        if (key === 'now') continue;
        const value = (stored as Record<string, unknown>)[key];
        if (typeof value === 'boolean') groups[key] = value;
      }
    }
  } catch {
    /* Storage may be unavailable. */
  }
  for (const group of administration(owner)) {
    if (group.items.some(selected)) groups[group.key] = false;
  }
  return groups;
}

interface Props {
  mobileOpen: boolean;
  collapsed: boolean;
  onToggle: () => void;
  onNavigate: () => void;
  width: number;
  onWidthChange: (width: number) => void;
  isMobile: boolean;
}

function AccountAvatar({ src, name }: { src?: string; name: string }) {
  return <Avatar src={src} name={name} size={32} tooltip={false} aria-hidden="true" />;
}

export default function AdminSidebar({
  mobileOpen,
  collapsed,
  onToggle,
  onNavigate,
  width,
  onWidthChange,
  isMobile,
}: Props) {
  const { t } = useAdminT();
  const { name: siteName } = useSiteConfig();
  const branding = useBranding();
  const { pathname, searchStr, hash } = useLocation();
  const navigate = useNavigate();
  const { user, isOwner, logout } = useAuth();
  const brandButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef(false);
  const brandAction = isMobile ? t('layout.closeMenu') : collapsed ? t('sidebar.expand') : t('sidebar.collapse');
  useLayoutEffect(() => {
    // Wait for the new accessible name before announcing the surviving control.
    if (collapsed && returnFocusRef.current) brandButtonRef.current?.focus({ preventScroll: true });
    returnFocusRef.current = false;
  }, [collapsed]);
  const active = sectionFor(isOwner, pathname, searchStr, hash);
  const selected = (item: Section) => item.href === active?.item.href;
  const [closedGroups, setClosedGroups] = useState(() => initialGroups(isOwner, selected));
  const name = user?.displayName ?? user?.name ?? t('layout.owner');
  const avatarUrl = branding.avatar_url ?? user?.avatar_url ?? user?.avatar;

  const [toggledAt, setToggledAt] = useState('');
  const current = pathname + searchStr + hash;
  function toggleGroup(key: string) {
    setToggledAt(current);
    const next = { ...closedGroups, [key]: !closedGroups[key] || (active?.group.key === key && toggledAt !== current) };
    setClosedGroups(next);
    try {
      localStorage.setItem('personal-admin-nav-groups', JSON.stringify(next));
    } catch {
      /* The current session still works without persistent storage. */
    }
  }

  const accountItems: DropdownMenuOption[] = [
    {
      label: t('sidebar.personalization'),
      href: '/admin/preferences',
      icon: <AdminIcon name="personalization" />,
      onClick: onNavigate,
    },
    ...(isOwner
      ? [
          {
            label: t('sidebar.accounts'),
            href: '/admin/users',
            icon: <AdminIcon name="accounts" />,
            onClick: onNavigate,
          },
        ]
      : []),
    { type: 'divider' },
    { label: t('sidebar.viewSite'), href: '/', icon: <AdminIcon name="viewSite" />, onClick: onNavigate },
    { type: 'divider' },
    {
      label: t('layout.logout'),
      icon: <AdminIcon name="logout" />,
      onClick: () => {
        logout();
        void navigate({ to: '/' });
      },
    },
  ];

  return (
    <SideNav
      id="adm-side"
      aria-label={t('layout.navLabel')}
      className="adm-side"
      data-open={mobileOpen ? 'true' : undefined}
      data-collapsed={collapsed ? 'true' : undefined}
      resizable={isMobile ? false : { defaultWidth: width, minWidth: 184, maxWidth: 360, onWidthChange }}
      collapsible={{ isCollapsed: collapsed, onCollapsedChange: onToggle, hasButton: false }}
      header={
        <header className="adm-brand">
          <button
            type="button"
            className="adm-brand-trigger"
            ref={brandButtonRef}
            data-tip={brandAction}
            data-tip-side="right"
            aria-label={brandAction}
            aria-expanded={!collapsed}
            aria-controls="adm-side"
            onClick={isMobile ? onNavigate : onToggle}
          >
            <span className="adm-brand-badge">
              <SystemLogo className="adm-system-logo" />
            </span>
            {collapsed && (
              <span className="adm-nav-toggle" aria-hidden>
                <PanelLeftOpen size={17} />
              </span>
            )}
          </button>
          {!collapsed && (
            <Link to="/admin/dashboard" className="adm-wordmark" onClick={onNavigate}>
              {siteName || t('login.site')}
            </Link>
          )}
          {!collapsed && !isMobile && (
            <Button
              label={t('console.toggle')}
              size="sm"
              variant="ghost"
              isIconOnly
              className="adm-rail-toggle"
              aria-controls="adm-side"
              aria-expanded
              icon={<PanelLeftClose size={17} aria-hidden />}
              onClick={() => {
                returnFocusRef.current = true;
                onToggle();
              }}
            />
          )}
        </header>
      }
      footer={
        <DropdownMenu
          presentation="popover"
          placement={collapsed ? 'end' : 'above'}
          alignment={collapsed ? 'end' : 'start'}
          menuWidth={256}
          header={
            <div className="adm-account-summary">
              <AccountAvatar src={avatarUrl} name={name} />
              <div className="adm-account-copy">
                <p className="adm-account-name">{name}</p>
                <span className="adm-account-detail">
                  {user?.email ?? t(isOwner ? 'layout.owner' : 'layout.admin')}
                </span>
              </div>
            </div>
          }
          renderTrigger={(props) => (
            <button
              {...props}
              type="button"
              className="adm-profile"
              aria-label={`${name} · ${t('sidebar.profileMenu')}`}
            >
              <AccountAvatar src={avatarUrl} name={name} />
              {!collapsed && (
                <>
                  <span className="adm-profile-copy">
                    <span className="adm-profile-name">{name}</span>
                    <span className="adm-profile-role">{t(isOwner ? 'layout.owner' : 'layout.admin')}</span>
                  </span>
                  <ChevronsUpDown className="adm-profile-chevron" aria-hidden="true" />
                </>
              )}
            </button>
          )}
          items={accountItems}
        />
      }
    >
      {administration(isOwner).map((group) => {
        const { items } = group;
        const pages = items.map((entry) => (
          <SideNavItem
            key={entry.href}
            label={t(entry.label)}
            href={entry.href}
            icon={<AdminIcon name={entry.key} className="adm-nav-icon" />}
            isSelected={selected(entry)}
            onClick={onNavigate}
          />
        ));
        // Astryx owns the collapsed group's flyout and keyboard interactions.
        if (collapsed)
          return (
            <SideNavItem
              key={group.key}
              className="adm-category-trigger"
              label={t(`nav.group.${group.key}`)}
              icon={<AdminIcon name={group.icon} className="adm-nav-icon" />}
              isSelected={items.some(selected)}
            >
              {pages}
            </SideNavItem>
          );
        const expanded = !closedGroups[group.key] || (active?.group.key === group.key && toggledAt !== current);
        return (
          <SideNavSection
            key={group.key}
            title={t(`nav.group.${group.key}`)}
            isHeaderHidden={group.key === 'now'}
            endContent={
              group.key !== 'now' ? (
                <Button
                  label={t(`nav.group.${group.key}`)}
                  variant="ghost"
                  size="sm"
                  isIconOnly
                  icon={<ChevronDown size={14} className={expanded ? undefined : 'adm-group-closed'} />}
                  aria-expanded={expanded}
                  aria-controls={`adm-group-${group.key}`}
                  onClick={() => toggleGroup(group.key)}
                />
              ) : undefined
            }
          >
            <div id={`adm-group-${group.key}`} hidden={!expanded}>
              {pages}
            </div>
          </SideNavSection>
        );
      })}
    </SideNav>
  );
}
