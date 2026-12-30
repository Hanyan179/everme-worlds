import { SUPPORTED_LOCALES, type Locale } from '@/lib/locales';

const KEY = 'everme:article-translation';
export interface TranslationPreferences {
  automatic: boolean;
  targets: Locale[];
}
export function getTranslationPreferences(): TranslationPreferences {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<
      Record<keyof TranslationPreferences, unknown>
    >;
    const targets: unknown[] = Array.isArray(value.targets) ? value.targets : [];
    return {
      automatic: value.automatic === true,
      targets: SUPPORTED_LOCALES.filter((l) => targets.includes(l)),
    };
  } catch {
    return { automatic: false, targets: [] };
  }
}
export function saveTranslationPreferences(value: TranslationPreferences) {
  localStorage.setItem(KEY, JSON.stringify(value));
}

// Store fingerprints only. A changed target is a manual edit and belongs to the author.
export interface AutomaticVersion {
  source: string;
  fields: Partial<Record<'title' | 'content' | 'excerpt', string>>;
}
export type AutomaticVersions = Partial<Record<string, AutomaticVersion>>;
export function automaticVersions(id: string): AutomaticVersions {
  try {
    const stored = JSON.parse(localStorage.getItem('everme:translated:' + id) ?? '{}') as Record<
      string,
      { source?: unknown; fields?: AutomaticVersion['fields'] | null } | undefined
    > | null;
    const result: AutomaticVersions = {};
    for (const locale of SUPPORTED_LOCALES) {
      const receipt = stored?.[locale];
      if (receipt && typeof receipt.source === 'string' && receipt.fields && typeof receipt.fields === 'object') {
        result[locale] = { source: receipt.source, fields: receipt.fields };
      }
    }
    return result;
  } catch {
    return {};
  }
}
export function rememberAutomaticVersions(id: string, value: AutomaticVersions) {
  try {
    localStorage.setItem('everme:translated:' + id, JSON.stringify(value));
  } catch {
    /* Untracked translations stay protected. */
  }
}
export async function fingerprint(text: string): Promise<string> {
  if (!globalThis.isSecureContext) return '';
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('');
}
