import { useEffect, useState, type FormEvent } from 'react';

import { Label } from '@/components/ui/label';
import { PasswordLoginError, useAuth, type PasswordLoginErrorCode } from '@/contexts/auth';
import { useAdminT } from '@/i18n/admin-i18n';
import { useAdminAppearance } from '@/hooks/useAdminAppearance';
import SystemLogo from '@/components/common/SystemLogo';
import { PRODUCT_BRAND } from '@/lib/productBrand';
import { cn } from '@/lib/utils';
import { AdminButton, AdminGlassCard, AdminGlassInput } from './AdminGlass';
import './AdminTheme.css';
import './AdminPasswordLogin.css';

export default function AdminPasswordLogin() {
  const { resolvedTheme } = useAdminAppearance();
  const { t } = useAdminT();
  const { loginWithPassword, isLoggedIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<PasswordLoginErrorCode | 'network' | 'failed' | null>(null);

  useEffect(() => {
    const body = document.body;
    body.classList.add('admin-mode');
    body.classList.toggle('dark', resolvedTheme === 'dark');
    body.dataset.theme = resolvedTheme;
    return () => {
      body.classList.remove('admin-mode', 'dark');
      delete body.dataset.theme;
    };
  }, [resolvedTheme]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await loginWithPassword(username.trim(), password);
      setPassword('');
    } catch (cause) {
      setError(cause instanceof PasswordLoginError ? cause.code : cause instanceof TypeError ? 'network' : 'failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      className={cn('admin-mode admin-password-login', resolvedTheme === 'dark' && 'dark')}
      data-theme={resolvedTheme}
    >
      <AdminGlassCard elevation="floating" className="admin-password-panel">
        <section aria-labelledby="admin-login-title">
        <header className="admin-password-heading">
          <SystemLogo className="admin-password-logo" />
          <p className="admin-password-eyebrow">{PRODUCT_BRAND.name}</p>
          <p className="admin-password-tagline">{PRODUCT_BRAND.tagline}</p>
          <h1 id="admin-login-title">{t('login.title')}</h1>
          <p>{t('login.description')}</p>
        </header>

        {isLoggedIn && <p className="admin-password-notice">{t('login.noAccess')}</p>}

        <form onSubmit={(event) => void handleSubmit(event)} aria-busy={submitting}>
          <div className="admin-password-field">
            <Label htmlFor="admin-username">{t('login.username')}</Label>
            <AdminGlassInput
              id="admin-username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={username}
              onValueChange={setUsername}
              disabled={submitting}
              aria-describedby={error ? 'admin-login-error' : undefined}
            />
          </div>
          <div className="admin-password-field">
            <Label htmlFor="admin-password">{t('login.password')}</Label>
            <AdminGlassInput
              id="admin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onValueChange={setPassword}
              disabled={submitting}
              aria-describedby={error ? 'admin-login-error' : undefined}
            />
          </div>
          {error && (
            <p id="admin-login-error" className="admin-password-error" role="alert">
              {t(`login.errors.${error}`)}
            </p>
          )}
          <AdminButton
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            className="w-full"
            disabled={!username.trim() || !password}
          >
            {submitting ? t('login.submitting') : t('login.submit')}
          </AdminButton>
        </form>

        <div className="admin-password-back-wrap">
          <AdminButton asChild size="sm" variant="ghost">
            <a className="admin-password-back" href="/">
              {t('login.back')}
            </a>
          </AdminButton>
        </div>
        </section>
      </AdminGlassCard>
    </main>
  );
}
