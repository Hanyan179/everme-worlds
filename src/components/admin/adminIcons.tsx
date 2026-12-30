import type { LucideProps } from 'lucide-react';
import { useAdminBranding } from '@/data/branding';
import {
  ADMIN_ICON_DEFAULTS,
  ADMIN_ICON_OPTIONS,
  resolveIconId,
  type AdminIconId,
  type AdminIconKey,
} from './adminIconRegistry';
export type { AdminIconKey } from './adminIconRegistry';

export function AdminIconPreview({ iconId, ...props }: LucideProps & { iconId: AdminIconId }) {
  const Icon = ADMIN_ICON_OPTIONS[iconId];
  return <Icon size={17} strokeWidth={1.6} aria-hidden="true" {...props} />;
}

export function AdminIcon({ name, ...props }: LucideProps & { name: AdminIconKey }) {
  const { data } = useAdminBranding();
  const iconId = resolveIconId(data?.navigation_icons[name], ADMIN_ICON_DEFAULTS[name]);
  return <AdminIconPreview iconId={iconId} {...props} />;
}
