import { ClientOnly, createFileRoute } from '@tanstack/react-router';
import { Suspense, lazy, type ReactNode } from 'react';

import AdminLoading from '@/components/admin/AdminLoading';
import { loadAdminI18n } from '@/i18n/admin-i18n';
import { useAuth } from '../../contexts/auth';

// /admin/* 的版面層。整段包在 ClientOnly 裡 → 後台一行都不 SSR、不 prerender
// （私有頁面沒有 SEO 需求，而 monaco 這類重元件也不該進伺服器端渲染路徑）。
//
// 歷史：這裡原本掛的是一個用 react-router 的 island（components/AdminApp.tsx），
// 整包 BrowserRouter + Routes 疊在 TanStack 的 /admin/$ splat 之下。改成真正的
// file route 之後全站只剩一個 router，連結也變成對著 route tree 做型別檢查。
//
// 後台的介面字串（i18n/admin-i18n）跟版面一起等：第一格畫出來就是站長的語言，不會先閃一下繁中。
const AdminLayout = lazy(() =>
  Promise.all([import('../../components/admin/AdminLayout'), loadAdminI18n()]).then(([m]) => m),
);
const AdminPasswordLogin = lazy(() =>
  Promise.all([import('../../components/admin/AdminPasswordLogin'), loadAdminI18n()]).then(([m]) => m),
);

const LoadingFallback = () => <AdminLoading page />;

/**
 * 路由保護：只讓 ADMIN/OWNER 進入後台，其他狀態在目前網址顯示密碼登入。
 *
 * 為什麼是元件而不是 `beforeLoad` + `redirect()`（TanStack 的慣用寫法）：
 * 權限狀態來自 `contexts/auth` 這個 React context，而 `beforeLoad` 在 React 樹之外執行，
 * 拿不到 context。守衛留在元件層，登入成功後保留原本要開的後台頁面。
 */
function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin, loading } = useAuth();
  if (loading) return <LoadingFallback />;
  if (!isAdmin) return <AdminPasswordLogin />;
  return children;
}

export const Route = createFileRoute('/admin')({
  component: () => (
    <ClientOnly fallback={null}>
      <Suspense fallback={<LoadingFallback />}>
        <RequireAdmin>
          <AdminLayout />
        </RequireAdmin>
      </Suspense>
    </ClientOnly>
  ),
});
