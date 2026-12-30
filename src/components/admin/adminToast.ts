import { createElement, type ReactNode } from 'react';
import {
  GlassToaster,
  toast as rawGlassToast,
  type GlassToastData,
} from '@/components/liquid-glass/glass-toast';
import { useAdminT } from '@/i18n/admin-i18n';

export interface AdminToastAction {
  label: ReactNode;
  onClick?: () => unknown;
  onAction?: () => unknown;
  href?: string;
  dismiss?: boolean;
}

export interface AdminToastOptions {
  id?: string;
  description?: ReactNode;
  duration?: number;
  action?: AdminToastAction;
  cancel?: { label: ReactNode; onClick?: () => void; onCancel?: () => void };
  dismissible?: boolean;
}

type CoreToastOptions = Parameters<typeof rawGlassToast>[1];

function toCoreOptions(options?: AdminToastOptions): CoreToastOptions {
  if (!options) return undefined;
  const { action, cancel, ...rest } = options;
  return {
    ...rest,
    ...(action
      ? {
          action: {
            label: action.label,
            href: action.href,
            dismiss: action.dismiss,
            onAction: action.onAction ?? action.onClick,
          },
        }
      : {}),
    ...(cancel
      ? {
          cancel: {
            label: cancel.label,
            onCancel: cancel.onCancel ?? cancel.onClick,
          },
        }
      : {}),
  };
}

function callToast(message: ReactNode, options?: AdminToastOptions): string {
  return rawGlassToast(message, toCoreOptions(options));
}

export const toast = Object.assign(callToast, {
  success: (message: ReactNode, options?: AdminToastOptions) =>
    rawGlassToast.success(message, toCoreOptions(options)),
  error: (message: ReactNode, options?: AdminToastOptions) =>
    rawGlassToast.error(message, toCoreOptions(options)),
  info: (message: ReactNode, options?: AdminToastOptions) =>
    rawGlassToast.info(message, toCoreOptions(options)),
  warning: (message: ReactNode, options?: AdminToastOptions) =>
    rawGlassToast.warning(message, toCoreOptions(options)),
  loading: (message: ReactNode, options?: AdminToastOptions) =>
    rawGlassToast.loading(message, toCoreOptions(options)),
  promise: <Value>(
    promise: Promise<Value> | (() => Promise<Value>),
    messages: {
      loading: ReactNode;
      success?: ReactNode | ((value: Value) => ReactNode);
      error?: ReactNode | ((error: unknown) => ReactNode);
    },
    options?: AdminToastOptions,
  ) => rawGlassToast.promise(promise, messages, toCoreOptions(options)),
  update: (id: string, message: ReactNode, options?: AdminToastOptions) =>
    rawGlassToast.update(id, { title: message, ...toCoreOptions(options) }),
  dismiss: (id?: string) => rawGlassToast.dismiss(id),
});

export type { GlassToastData };

export function AdminToaster() {
  const { t } = useAdminT();
  return createElement(GlassToaster, {
    side: 'top',
    align: 'end',
    labels: { less: t('layout.toast.less'), clear: t('layout.toast.clear') },
    'aria-label': t('layout.toast.region'),
  });
}
