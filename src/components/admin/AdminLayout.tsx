import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { Menu } from 'lucide-react';
import SystemLogo from '@/components/common/SystemLogo';
import { COHESION } from '@/components/liquid-glass/engine';

import { AdminToaster } from './adminToast';
import { useSiteConfig } from '@/data/siteConfig';
import { AdminGlassControls } from './AdminGlass';
import { useAdminAppearance, ADMIN_ACCENT_HEX } from '@/hooks/useAdminAppearance';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAdminT } from '@/i18n/admin-i18n';
import AdminSidebar from './AdminSidebar';
import { Drawer } from '@astryxdesign/core/Drawer';
import AdminDesignSystem from './AdminDesignSystem';
import './AdminScrollbars.css';
import AdminTooltips from './AdminTooltips';
import './AdminTheme.css';
import './AdminLayout.css';
import WorkspaceBar, { MobileActions } from './WorkspaceBar';
import './WorkspaceBar.css';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const SIDEBAR_KEY = 'personal-admin-sidebar-collapsed';
const MOBILE_QUERY = '(max-width: 768px)';
const isEditorPath = (path: string) => path.startsWith('/admin/posts/edit') || path.startsWith('/admin/posts/create');

function initialCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'true';
  } catch {
    return false;
  }
}

const WIDTH_KEY = 'everme:sidebar-width';
const clampWidth = (value: number) => Math.min(360, Math.max(184, value));
function initialWidth() {
  try {
    const stored = Number(localStorage.getItem(WIDTH_KEY));
    return stored > 0 ? clampWidth(stored) : 228;
  } catch {
    return 228;
  }
}

export default function AdminLayout() {
  const { t } = useAdminT();
  const { name: siteName } = useSiteConfig();
  const { resolvedTheme, accent } = useAdminAppearance();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(initialCollapsed);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const { pathname } = useLocation();
  const editor = isEditorPath(pathname);
  const mobileOpen = isMobile && menuOpen;
  const collapsed = sidebarCollapsed && !isMobile;
  const [width, setWidth] = useState(initialWidth);
  function saveWidth(value: number) {
    setWidth(value);
    try {
      localStorage.setItem(WIDTH_KEY, String(value));
    } catch {
      /* Session preference still applies. */
    }
  }

  useIsomorphicLayoutEffect(() => {
    document.body.classList.add('admin-mode');
    return () => {
      document.body.classList.remove('admin-mode', 'dark');
      delete document.body.dataset.theme;
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    document.body.classList.toggle('dark', resolvedTheme === 'dark');
    document.body.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    // Prevent nearby floating pills/suggestions from WebGL metaball-melting into adjacent groups.
    const prevCohesion = COHESION.on;
    COHESION.on = false;
    return () => {
      COHESION.on = prevCohesion;
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const closeOnDesktop = () => {
      if (!media.matches) setMenuOpen(false);
    };
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('plausible_ignore', 'true');
    } catch {
      /* Optional analytics exclusion. */
    }
  }, []);

  function toggleSidebar() {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, String(next));
    } catch {
      /* Session preference still applies. */
    }
  }
  const closeMenu = () => setMenuOpen(false);
  const sidebar = (
    <AdminSidebar
      mobileOpen={mobileOpen}
      collapsed={collapsed}
      onToggle={toggleSidebar}
      onNavigate={closeMenu}
      width={width}
      onWidthChange={saveWidth}
      isMobile={isMobile}
    />
  );

  return (
    <AdminGlassControls color={ADMIN_ACCENT_HEX[resolvedTheme][accent]}>
      <AdminDesignSystem mode={resolvedTheme}>
        <div
          className={resolvedTheme === 'dark' ? 'admin-layout dark' : 'admin-layout'}
          data-astryx-theme="neutral"
          data-theme={resolvedTheme}
          data-collapsed={collapsed || undefined}
        >
          <AdminToaster />
          <AdminTooltips />
          <div className="adm-frame">
            {isMobile ? (
              <Drawer
                isOpen={mobileOpen}
                onOpenChange={setMenuOpen}
                side="start"
                width="min(320px, 90vw)"
                padding={0}
                label={t('layout.navLabel')}
              >
                {sidebar}
              </Drawer>
            ) : (
              <div className="adm-sidebar-region">{sidebar}</div>
            )}
            <div className="adm-body" data-editor={editor || undefined}>
              <div className="adm-mobilebar">
                <button
                  type="button"
                  className="adm-brand-trigger adm-mobile-trigger"
                  aria-label={t('layout.menu')}
                  title={t('layout.menu')}
                  aria-expanded={mobileOpen}
                  aria-controls="adm-side"
                  onClick={() => setMenuOpen((open) => !open)}
                >
                  <span className="adm-brand-badge adm-mobile-menu-badge">
                    <Menu size={16} aria-hidden="true" />
                  </span>
                </button>
                <Link to="/admin/dashboard" className="adm-mobile-home">
                  <span className="adm-brand-badge">
                    <SystemLogo className="adm-mobile-logo" />
                  </span>
                  <span className="adm-wordmark">{siteName || t('login.site')}</span>
                </Link>
                {isMobile && !editor && <MobileActions />}
              </div>
              <div className="adm-main">
                {!editor && <WorkspaceBar mobile={isMobile} />}
                <Outlet />
              </div>
            </div>
          </div>
        </div>
      </AdminDesignSystem>
    </AdminGlassControls>
  );
}
