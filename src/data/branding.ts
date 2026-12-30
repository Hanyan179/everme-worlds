import { queryOptions, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/auth';
import { apiUrl } from '@/lib/api';
import { authHeaders } from '@/lib/authToken';
import type { BrandingConfig, PublicBranding } from '@everme/api-types';
export type { BrandingConfig, PublicBranding } from '@everme/api-types';

export const DEFAULT_BRANDING: PublicBranding = {
  revision: 0,
  avatar_url: null,
  logo_url: null,
  favicon_url: null,
};

export const brandingQueryOptions = queryOptions({
  queryKey: ['site', 'branding'],
  queryFn: async (): Promise<PublicBranding> => {
    const response = await fetch(apiUrl('/api/site/branding'));
    if (!response.ok) throw new Error('Unable to load branding');
    return response.json() as Promise<PublicBranding>;
  },
  staleTime: 60_000,
});

export const adminBrandingQueryOptions = queryOptions({
  queryKey: ['admin', 'branding'],
  queryFn: async (): Promise<BrandingConfig> => {
    const response = await fetch('/api/admin/site/branding', { headers: authHeaders() });
    if (!response.ok) throw new Error('Unable to load branding settings');
    return response.json() as Promise<BrandingConfig>;
  },
  staleTime: 60_000,
});

export function useBranding(): PublicBranding {
  return useQuery(brandingQueryOptions).data ?? DEFAULT_BRANDING;
}

export function useAdminBranding() {
  const { isAdmin } = useAuth();
  return useQuery({ ...adminBrandingQueryOptions, enabled: isAdmin });
}

/** A custom favicon is independently configurable; otherwise use the system logo. */
export function faviconLinks(branding?: PublicBranding) {
  const image = branding?.favicon_url ?? branding?.logo_url;
  return image
    ? [
        { rel: 'icon', href: image },
        { rel: 'apple-touch-icon', href: image },
      ]
    : [
        { rel: 'icon', type: 'image/png', sizes: '96x96', href: '/favicon-96.png' },
        { rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ];
}
