import { useAuth } from '@/contexts/auth';

/** Public pages hand off to the editor. Only the authenticated editor has the latest working copy and revision. */
export function useThoughtAdmin(id: string) {
  const { isAdmin, isOwner } = useAuth();
  if (isOwner) {
    const item = 'thought:' + id;
    return {
      manage: { to: '/admin/resources', search: { item } } as const,
      edit: { to: '/admin/resources', search: { item, edit: true } } as const,
    };
  }
  if (isAdmin) return { manage: { to: '/admin/thoughts' } as const, edit: null };
  return null;
}
