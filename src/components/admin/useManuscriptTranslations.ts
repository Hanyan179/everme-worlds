import { useEffect, useRef, useState } from 'react';
import type { TranslatedDraft } from '@everme/api-types';
import type { PostFormInput } from '@/schemas/post';
import { AiConfigurationError } from '@/data/aiProviders';
import {
  automaticVersions,
  fingerprint,
  getTranslationPreferences,
  rememberAutomaticVersions,
  type AutomaticVersions,
} from '@/data/translationPreferences';
import { generateTranslation } from '@/data/manuscriptTranslation';
import { fieldNameFor, type LocalizedField } from '@/data/manuscriptLocales';
import { useAdminT } from '@/i18n/admin-i18n';
import { defaultLocale } from '@/lib/locales';

const fields = [
  ['title', 'title'],
  ['content', 'content'],
  ['summary', 'excerpt'],
] as const;
function version(form: PostFormInput, locale: string): TranslatedDraft {
  const src = form.source_language ?? defaultLocale();
  return {
    title: form[fieldNameFor('title', locale, src)] ?? '',
    content: form[fieldNameFor('content', locale, src)] ?? '',
    excerpt: form[fieldNameFor('summary', locale, src)] ?? '',
  };
}
function signature(form: PostFormInput, target: string) {
  const source = form.source_language ?? defaultLocale();
  return JSON.stringify([source, form.format, version(form, source), version(form, target)]);
}

export function useManuscriptTranslations(
  id: string,
  locale: string,
  read: () => PostFormInput,
  write: (field: LocalizedField, value: string) => void,
) {
  const { t } = useAdminT();
  const [candidate, setCandidate] = useState<{ locale: string; stamp: string; draft: TranslatedDraft } | null>(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const pendingVersionsRef = useRef<AutomaticVersions | null>(null);
  const activeRef = useRef<AbortController | null>(null);
  const manualRunRef = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      activeRef.current?.abort();
      manualRunRef.current?.abort();
    },
    [id],
  );
  const [view, setView] = useState({ id, locale });
  if (view.id !== id || view.locale !== locale) {
    setView({ id, locale });
    setCandidate(null);
    setNotice('');
    setBusy('');
  }
  useEffect(() => () => manualRunRef.current?.abort(), [locale, id]);
  const describe = (cause: unknown, target: string) => {
    const messages: Record<string, string> = {
      ai_translation_unconfigured: 'chat.translationUnconfigured',
      ai_translation_invalid: 'chat.translationInvalid',
      ai_response_invalid: 'chat.translationResponseInvalid',
      ai_chat_incomplete: 'chat.translationIncomplete',
      ai_timeout: 'chat.translationTimeout',
      ai_operation_busy: 'chat.translationBusy',
      ai_rate_limited: 'chat.translationBusy',
    };
    return cause instanceof AiConfigurationError && messages[cause.code]
      ? t(messages[cause.code])
      : t('chat.translationFailed', { language: t('layout.languageName.' + target) });
  };
  async function manual() {
    if (activeRef.current || manualRunRef.current) return;
    const data = read();
    const source = data.source_language ?? defaultLocale();
    if (locale === source) return;
    const controller = new AbortController();
    manualRunRef.current = controller;
    setBusy(locale);
    setNotice('');
    setCandidate(null);
    try {
      const stamp = signature(data, locale);
      const draft = await generateTranslation(
        version(data, source),
        source,
        locale,
        data.format ?? 'markdown',
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (stamp !== signature(read(), locale)) {
        setNotice(t('chat.translationStale'));
        return;
      }
      setCandidate({ locale, stamp, draft });
    } catch (cause) {
      if (!controller.signal.aborted) setNotice(describe(cause, locale));
    } finally {
      if (manualRunRef.current === controller) {
        manualRunRef.current = null;
        if (!controller.signal.aborted) setBusy('');
      }
    }
  }
  function accept() {
    if (!candidate || candidate.locale !== locale) return;
    const data = read();
    if (candidate.stamp !== signature(data, locale)) {
      setNotice(t('chat.translationStale'));
      setCandidate(null);
      return;
    }
    for (const [name, key] of fields)
      write(fieldNameFor(name, locale, data.source_language ?? defaultLocale()), candidate.draft[key]);
    const receipts = automaticVersions(id);
    delete receipts[locale];
    rememberAutomaticVersions(id, receipts);
    setCandidate(null);
    setNotice('');
  }
  async function forPublication(data: PostFormInput): Promise<PostFormInput | null> {
    const { automatic, targets } = getTranslationPreferences();
    pendingVersionsRef.current = null;
    if (!automatic) return data;
    const source = data.source_language ?? defaultLocale();
    const original = version(data, source);
    const expected = automaticVersions(id);
    const initial = JSON.stringify(read());
    const result = { ...data };
    const updated: LocalizedField[] = [];
    manualRunRef.current?.abort();
    manualRunRef.current = null;
    setCandidate(null);
    const controller = new AbortController();
    activeRef.current = controller;
    let target = '';
    setNotice('');
    try {
      const stamp = await fingerprint(JSON.stringify([source, data.format, original]));
      for (target of targets.filter((l) => l !== source)) {
        const prior = expected[target],
          current = version(data, target);
        const wanted: (typeof fields)[number][] = [];
        for (const field of fields) {
          const key = field[1];
          if (!prior?.fields[key] && !current[key].trim() && original[key].trim()) wanted.push(field);
          else if (
            stamp &&
            prior?.source !== stamp &&
            prior?.fields[key] &&
            prior.fields[key] === (await fingerprint(current[key]))
          )
            wanted.push(field);
        }
        if (!wanted.length) continue;
        setBusy(target);
        const translated = await generateTranslation(
          original,
          source,
          target,
          data.format ?? 'markdown',
          controller.signal,
        );
        if (controller.signal.aborted) return null;
        const generated: Partial<Record<keyof TranslatedDraft, string>> = { ...prior?.fields };
        for (const [name, key] of wanted) {
          const field = fieldNameFor(name, target, source);
          result[field] = translated[key];
          generated[key] = await fingerprint(translated[key]);
          updated.push(field);
        }
        expected[target] = { source: stamp, fields: generated };
      }
      if (controller.signal.aborted) return null;
      if (initial !== JSON.stringify(read())) {
        setNotice(t('chat.translationStale'));
        return null;
      }
      for (const field of updated) write(field, result[field] ?? '');
      pendingVersionsRef.current = expected;
      return result;
    } catch (cause) {
      if (!controller.signal.aborted) setNotice(describe(cause, target));
      return null;
    } finally {
      if (activeRef.current === controller) {
        activeRef.current = null;
        if (!controller.signal.aborted) setBusy('');
      }
    }
  }
  function published(postId: string) {
    if (pendingVersionsRef.current) rememberAutomaticVersions(postId, pendingVersionsRef.current);
    pendingVersionsRef.current = null;
  }
  return {
    published,
    manual,
    accept,
    dismiss: () => setCandidate(null),
    proposal: candidate?.locale === locale ? candidate.draft : null,
    busy,
    notice,
    forPublication,
  };
}
