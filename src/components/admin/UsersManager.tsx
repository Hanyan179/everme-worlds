import AdminLoadError from './AdminLoadError';
import { useState } from 'react';
import { ShieldCheck, UserRoundCog, BookOpen, RefreshCw, KeyRound } from 'lucide-react';
import './UsersManager.css';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminUserRow } from '@everme/api-types';
import { toast } from './adminToast';

import { adminUsersQueryOptions } from '@/data/adminData';
import {
  AdminAlertDialog,
  AdminAlertDialogAction,
  AdminAlertDialogCancel,
  AdminAlertDialogContent,
  AdminAlertDialogDescription,
  AdminAlertDialogFooter,
  AdminAlertDialogHeader,
  AdminAlertDialogTitle,
  AdminButton,
  AdminBadge,
  AdminSearchInput,
} from './AdminGlass';
import { useAuth } from '@/contexts/auth';
import { at, useAdminT } from '@/i18n/admin-i18n';
import { apiErrorText } from '@/lib/apiError';
import { jsonAuthHeaders } from '@/lib/authToken';
import { lookup, lookupOr } from '../../lib/tableLookup';
import AdminLoading from './AdminLoading';
import { AdminSelect } from './AdminFields';
import { PageHead } from './AdminPage';
import { formatWhen } from './adminFormat';

// 帳號（2026-10 後台提案的「站」，只有站長看得到）：用 OAuth 登入過的人，一人一列。
// 站長可以把讀者升成管理員、或降回讀者；站長自己與另一位站長不能在這裡改。

// 型別來源＝Rust struct（specta 生成）；原手寫 interface 已與 API 漂移（avatar vs avatar_url、id 型別）
type AdminUser = AdminUserRow;

/** 後端的角色值 → users.role 底下的 key */
const ROLE_KEY: Record<string, string> = { OWNER: 'owner', ADMIN: 'admin', USER: 'reader' };
const roles = [
  ['OWNER', ShieldCheck],
  ['ADMIN', UserRoundCog],
  ['USER', BookOpen],
] as const;
const PROVIDER_LABEL: Record<string, string> = { google: 'Google', github: 'GitHub' };

const roleLabel = (role: string | null) => {
  const key = lookup(ROLE_KEY, role ?? 'USER');
  return key ? at(`users.role.${key}`) : (role ?? at('users.role.reader'));
};

export default function UsersManager() {
  const { t } = useAdminT();
  const { user: currentUser, isOwner } = useAuth();
  const queryClient = useQueryClient();
  const primaryQuery = useQuery(adminUsersQueryOptions);
  const { data: users = [], isPending } = primaryQuery;
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [change, setChange] = useState<{ user: AdminUser; role: string } | null>(null);

  const invalidateUsers = () => queryClient.invalidateQueries({ queryKey: adminUsersQueryOptions.queryKey });

  const handleRoleChange = async () => {
    if (!change) return;
    const { user: target, role } = change;
    try {
      const res = await fetch(`/api/admin/users/${target.id}/role`, {
        method: 'PUT',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ role }),
      });
      if (res.ok) {
        toast.success(t('users.roleChanged', { name: target.display_name ?? '', role: roleLabel(role) }));
        void invalidateUsers();
      } else {
        const data: unknown = await res.json().catch(() => ({}));
        toast.error(apiErrorText(data, at, 'errors', t('users.roleChangeFailed')));
      }
    } catch {
      toast.error(t('users.roleChangeFailed'));
    } finally {
      setChange(null);
    }
  };

  const q = search.trim().toLowerCase();
  const shown = users.filter((u) => {
    if (roleFilter && (u.role ?? 'USER') !== roleFilter) return false;
    return !q || [u.display_name, u.email, u.provider].some((s) => (s ?? '').toLowerCase().includes(q));
  });
  const sessionProvider = currentUser?.provider;
  const local = sessionProvider === 'admin';
  const present = (...values: (string | null | undefined)[]) => values.find((v) => v?.trim()) ?? '—';
  const providerName = (provider: string | null | undefined) =>
    lookupOr(PROVIDER_LABEL, provider ?? '', present(provider));

  const failed = [primaryQuery].find((query) => query.isError);
  if (failed) return <AdminLoadError title={t('nav.users')} busy={failed.isFetching} retry={() => failed.refetch()} />;
  return (
    <div className="adm-page adm-access">
      <PageHead
        title={t('nav.users')}
        latin=""
        meta={t('users.summary')}
        actions={
          <AdminButton
            icon={<RefreshCw size={16} />}
            onClick={() => void invalidateUsers()}
            disabled={primaryQuery.isFetching}
          >
            {t('users.refresh')}
          </AdminButton>
        }
      />
      {currentUser && (
        <section className="adm-sheet access-session" aria-label={t('users.session')}>
          <div className="access-user">
            <span className="access-icon">
              <KeyRound size={20} aria-hidden />
            </span>
            <div>
              <span>{t('users.session')}</span>
              <strong>{present(currentUser.displayName, currentUser.name, currentUser.login, t('users.you'))}</strong>
            </div>
          </div>
          <dl>
            <div>
              <dt>{t('users.col.provider')}</dt>
              <dd>{local ? t('users.local') : providerName(sessionProvider)}</dd>
            </div>
            <div>
              <dt>{t('users.col.role')}</dt>
              <dd>
                <AdminBadge tone="success">{roleLabel(currentUser.role)}</AdminBadge>
              </dd>
            </div>
          </dl>
        </section>
      )}
      <section aria-label={t('users.permission')} className="access-roles">
        {roles.map(([code, Icon]) => (
          <div className="adm-sheet" key={code} data-role={code}>
            <h2>
              <Icon aria-hidden size={18} />
              {roleLabel(code)}
            </h2>
            <p>{t('users.scope.' + code)}</p>
          </div>
        ))}
      </section>
      <section className="adm-sheet access-directory" aria-label={t('users.listLabel')}>
        <div className="access-heading">
          <h2>
            {t('users.directory')} {!isPending && <AdminBadge size="sm">{users.length}</AdminBadge>}
          </h2>
          {users.length > 0 && (
            <div className="access-filters">
              <AdminSearchInput
                fullWidth
                label={t('users.searchLabel')}
                value={search}
                onValueChange={setSearch}
                placeholder={t('users.searchPlaceholder')}
              />
              <AdminSelect
                label={t('users.filterRole')}
                value={roleFilter}
                onChange={setRoleFilter}
                options={[
                  { value: '', label: t('users.allRoles') },
                  ...roles.map(([code]) => ({ value: code, label: roleLabel(code) })),
                ]}
              />
            </div>
          )}
        </div>
        {isPending ? (
          <AdminLoading />
        ) : shown.length === 0 ? (
          <output className="access-empty">{users.length ? t('users.noMatch') : t('users.empty')}</output>
        ) : (
          <div className="access-scroll">
            <table className="adm-table adm-stack-table">
              <thead>
                <tr>
                  <th scope="col">{t('users.col.name')}</th>
                  <th scope="col">{t('users.col.email')}</th>
                  <th scope="col">{t('users.col.provider')}</th>
                  <th scope="col">{t('users.col.role')}</th>
                  <th scope="col">{t('users.col.joined')}</th>
                  {isOwner && <th scope="col">{t('users.col.changeRole')}</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => {
                  const isSelf = currentUser !== null && !local && String(currentUser.id) === String(u.id);
                  const editable = isOwner && !isSelf && u.role !== 'OWNER';
                  return (
                    <tr key={u.id}>
                      <td className="adm-cell-title">
                        <span className="adm-user">
                          {u.avatar_url ? (
                            <img className="adm-avatar" src={u.avatar_url} alt="" />
                          ) : (
                            <span className="access-avatar" aria-hidden="true">
                              {Array.from(present(u.display_name, u.provider))[0]}
                            </span>
                          )}
                          <span className="adm-cell-name">
                            {present(u.display_name)}
                            {isSelf && <span className="adm-meta"> · {t('users.you')}</span>}
                          </span>
                        </span>
                      </td>
                      <td className="adm-account-email">
                        <span className="adm-meta">{present(u.email)}</span>
                      </td>
                      <td>
                        <span className="adm-cell-text">{providerName(u.provider)}</span>
                      </td>
                      <td>
                        <AdminBadge tone={u.role === 'OWNER' ? 'success' : u.role === 'ADMIN' ? 'signal' : 'neutral'}>
                          {roleLabel(u.role)}
                        </AdminBadge>
                      </td>
                      <td>
                        <span className="adm-meta">{formatWhen(u.created_at, 'yyyy.MM.dd') || '—'}</span>
                      </td>
                      {isOwner && (
                        <td>
                          {editable ? (
                            <div className="adm-role-choice">
                              <AdminSelect
                                label={t('users.roleSelectLabel', { name: u.display_name ?? t('users.someone') })}
                                value={u.role ?? 'USER'}
                                onChange={(role) => {
                                  if (role !== u.role) setChange({ user: u, role });
                                }}
                                options={[
                                  { value: 'USER', label: t('users.role.reader') },
                                  { value: 'ADMIN', label: t('users.role.admin') },
                                ]}
                              />
                            </div>
                          ) : (
                            <span className="adm-meta">{t('users.readOnly')}</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {users.length > 0 && <p className="adm-form-note">{t('users.hint')}</p>}
      </section>

      <AdminAlertDialog
        open={change !== null}
        onOpenChange={(open) => {
          if (!open) setChange(null);
        }}
      >
        <AdminAlertDialogContent>
          <AdminAlertDialogHeader>
            <AdminAlertDialogTitle>{t('users.confirmTitle')}</AdminAlertDialogTitle>
            <AdminAlertDialogDescription>
              {t(change?.role === 'ADMIN' ? 'users.confirmDescAdmin' : 'users.confirmDesc', {
                name: change?.user.display_name ?? '',
                from: roleLabel(change?.user.role ?? null),
                to: roleLabel(change?.role ?? null),
              })}
            </AdminAlertDialogDescription>
          </AdminAlertDialogHeader>
          <AdminAlertDialogFooter>
            <AdminAlertDialogCancel>{t('users.cancel')}</AdminAlertDialogCancel>
            <AdminAlertDialogAction action={handleRoleChange}>{t('users.confirm')}</AdminAlertDialogAction>
          </AdminAlertDialogFooter>
        </AdminAlertDialogContent>
      </AdminAlertDialog>
    </div>
  );
}
