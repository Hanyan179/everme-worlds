import { useState, useEffect, useCallback, type ReactNode } from 'react';
import { clearPrivatePeriod } from '@/store/timeLens';
import { clearTabDrafts } from '@/lib/adminDraftStorage';
import { TOKEN_KEY, readToken } from '@/lib/authToken';
import { AuthContext, PasswordLoginError, shouldClearToken, type User, type AuthProvidersResponse } from './auth';

// 本檔只 export AuthProvider 元件；型別／context／useAuth 在 ./auth。

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [providers, setProviders] = useState<AuthProvidersResponse>({
    google: { enabled: false, clientId: '' },
    github: { enabled: false, clientId: '' },
  });

  // 載入 OAuth 提供者設定
  useEffect(() => {
    const ac = new AbortController();
    fetch('/api/auth/providers', { signal: ac.signal })
      .then((r) => r.json() as Promise<AuthProvidersResponse>)
      .then(setProviders)
      .catch(() => {
        /* 提供者設定載入失敗、或 unmount 中止 — 皆靜默 */
      });
    return () => {
      ac.abort();
    };
  }, []);

  // 恢復 session
  useEffect(() => {
    // A logout or account change in another tab must also close an open private reader.
    let pending: AbortController | undefined;
    const restore = () => {
      pending?.abort();
      const token = readToken();
      const ac = new AbortController();
      pending = ac;
      const requested = token
        ? fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` }, signal: ac.signal, cache: 'no-store' })
        : Promise.resolve(null);
      void requested
        .then(async (response) => {
          if (!response) return null;
          if (response.ok) return (await response.json()) as User;
          if (!ac.signal.aborted && shouldClearToken(response.status) && readToken() === token)
            localStorage.removeItem(TOKEN_KEY);
          return null;
        })
        .then((session) => {
          if (!ac.signal.aborted && session && readToken() === token) setUser(session);
        })
        .catch(() => {
          /* Temporary failures leave the token intact and private pages closed. */
        })
        .finally(() => {
          if (!ac.signal.aborted) setLoading(false);
        });
    };
    const change = () => {
      clearPrivatePeriod();
      setUser(null);
      setLoading(true);
      restore();
    };
    const sync = (event: StorageEvent) => {
      if (event.key === TOKEN_KEY || event.key === null) clearTabDrafts();
      if ((event.key === TOKEN_KEY || event.key === null) && (!event.storageArea || event.storageArea === localStorage))
        change();
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) change();
    };
    restore();
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', restored);
    return () => {
      pending?.abort();
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', restored);
    };
  }, []);

  const loginWithPassword = useCallback(async (username: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      if (res.status === 401) throw new PasswordLoginError('invalidCredentials');
      if (res.status === 429) throw new PasswordLoginError('rateLimited');
      throw new PasswordLoginError('unavailable');
    }
    const data = (await res.json()) as { token?: string };
    if (!data.token) throw new PasswordLoginError('invalidResponse');

    // 密碼登入的 user.role 是舊格式；以 /me 回傳的 OWNER 身分為準，
    // 跟重新整理後恢復 session 使用同一個契約，不在前端自行提升角色。
    const me = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${data.token}` } });
    if (!me.ok) throw new PasswordLoginError('sessionUnavailable');
    const signedInUser = (await me.json()) as User;
    if (signedInUser.role !== 'OWNER' && signedInUser.role !== 'ADMIN') {
      throw new PasswordLoginError('forbidden');
    }
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(signedInUser);
    return signedInUser;
  }, []);

  const loginWithOAuth = useCallback(async (provider: string, code: string, redirectUri: string) => {
    const res = await fetch(`/api/auth/${provider}/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirectUri }),
    });
    if (!res.ok) throw new Error('Login failed');
    const data = (await res.json()) as { token: string; user: User };
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    clearPrivatePeriod();
    clearTabDrafts();
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {
      /* 登出 API 失敗無妨，本地已清 */
    });
  }, []);

  // 產生 OAuth 授權 URL
  const getGoogleAuthUrl = useCallback(
    (redirectUri: string) => {
      const params = new URLSearchParams({
        client_id: providers.google.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        access_type: 'offline',
        prompt: 'consent',
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    },
    [providers],
  );

  const getGitHubAuthUrl = useCallback(
    (redirectUri: string) => {
      const params = new URLSearchParams({
        client_id: providers.github.clientId,
        redirect_uri: redirectUri,
        scope: 'read:user user:email',
      });
      return `https://github.com/login/oauth/authorize?${params.toString()}`;
    },
    [providers],
  );

  return (
    <AuthContext
      value={{
        user,
        loading,
        providers,
        loginWithPassword,
        loginWithOAuth,
        logout,
        getGoogleAuthUrl,
        getGitHubAuthUrl,
        isLoggedIn: !!user,
        isAdmin: !!user && (user.role === 'ADMIN' || user.role === 'OWNER'),
        isOwner: !!user && user.role === 'OWNER',
      }}
    >
      {children}
    </AuthContext>
  );
}
