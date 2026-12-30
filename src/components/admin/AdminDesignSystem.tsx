import { useMemo, type ComponentProps, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { LinkProvider } from '@astryxdesign/core/Link';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import { ThemeContext, registerTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import zhCN from '@astryxdesign/core/locales/zh-CN.json';
import zhTW from '@astryxdesign/core/locales/zh-TW.json';
import ja from '@astryxdesign/core/locales/ja-JP.json';
import ko from '@astryxdesign/core/locales/ko-KR.json';
import { useAdminT } from '@/i18n/admin-i18n';
import type { AdminTheme } from '@/hooks/useAdminAppearance';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';

const messages = { 'zh-CN': zhCN, 'zh-TW': zhTW, 'ja-JP': ja, 'ko-KR': ko };
registerTheme(neutralTheme);

/** Preserve SPA navigation, query strings and UnsavedGuard for library links. */
function AdminLink({ href, ...props }: ComponentProps<'a'>) {
  return <Link {...props} to={href} activeOptions={{ exact: true, includeHash: true, includeSearch: true }} />;
}

/** Scoped adapter: Astryx's root Theme writes html[data-theme], owned by the public site. */
export default function AdminDesignSystem({ children, mode }: { children: ReactNode; mode: AdminTheme }) {
  const { i18n } = useAdminT();
  const locale = i18n.language === 'ja' ? 'ja-JP' : i18n.language === 'ko' ? 'ko-KR' : i18n.language;
  const theme = useMemo(() => ({ theme: neutralTheme, mode }), [mode]);
  return (
    <ThemeContext value={theme}>
      <InternationalizationProvider locale={locale} messages={messages}>
        <LinkProvider component={AdminLink}>{children}</LinkProvider>
      </InternationalizationProvider>
    </ThemeContext>
  );
}
