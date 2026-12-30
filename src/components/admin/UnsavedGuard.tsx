import { useBlocker } from '@tanstack/react-router';

import {
  AdminAlertDialog,
  AdminAlertDialogAction,
  AdminAlertDialogCancel,
  AdminAlertDialogContent,
  AdminAlertDialogDescription,
  AdminAlertDialogFooter,
  AdminAlertDialogHeader,
  AdminAlertDialogTitle,
} from './AdminGlass';
import { useAdminT } from '@/i18n/admin-i18n';

// 改了還沒存就要離開這一頁時先問一次：換到後台別頁、按上一頁、關分頁或重新整理。
// 只看路徑：同一頁裡換 ?tab= 不算離開（「頁面」的草稿留在 PagesManager，切回來還在）。

export default function UnsavedGuard({
  dirty,
  includeSearch = false,
  anyNavigation = false,
}: {
  dirty: boolean | (() => boolean);
  includeSearch?: boolean;
  anyNavigation?: boolean;
}) {
  const { t } = useAdminT();
  // A successful async save can navigate before React commits another render.
  // Editors can supply a current snapshot check instead of a stale render flag.
  const hasChanges = () => (typeof dirty === 'function' ? dirty() : dirty);
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      (current.pathname !== next.pathname ||
        anyNavigation ||
        (includeSearch && JSON.stringify(current.search) !== JSON.stringify(next.search))) &&
      hasChanges(),
    // 關分頁、重新整理只能交給瀏覽器自己的那個對話框
    enableBeforeUnload: hasChanges,
    withResolver: true,
  });

  return (
    <AdminAlertDialog
      open={blocker.status === 'blocked'}
      onOpenChange={(open, details) => {
        if (!open && details.returnValue !== 'leave') blocker.reset?.();
      }}
    >
      <AdminAlertDialogContent>
        <AdminAlertDialogHeader>
          <AdminAlertDialogTitle>{t('common.unsaved.title')}</AdminAlertDialogTitle>
          <AdminAlertDialogDescription>{t('common.unsaved.desc')}</AdminAlertDialogDescription>
        </AdminAlertDialogHeader>
        <AdminAlertDialogFooter>
          <AdminAlertDialogCancel onClick={() => blocker.reset?.()}>{t('common.unsaved.stay')}</AdminAlertDialogCancel>
          <AdminAlertDialogAction variant="destructive" value="leave" onClick={() => blocker.proceed?.()}>
            {t('common.unsaved.leave')}
          </AdminAlertDialogAction>
        </AdminAlertDialogFooter>
      </AdminAlertDialogContent>
    </AdminAlertDialog>
  );
}
