import { useState } from 'react';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminSelect } from './AdminFields';
import {
  AdminDialog,
  AdminDialogHeader,
  AdminDialogContent,
  AdminDialogDescription,
  AdminDialogTitle,
  AdminDialogFooter,
  AdminInput,
  AdminButton,
} from './AdminGlass';
import type { Candidate } from './thoughtCandidates';

const kinds = ['track', 'playlist', 'book'] as const;
function text(v: unknown) {
  return typeof v === 'string' ? v : '';
}
function validUrl(v: string) {
  if (!v) return true;
  if (!/^https?:\/\//i.test(v)) return false;
  try {
    const url = new URL(v);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

export default function ThoughtAttachment({
  source,
  apply,
  close,
}: {
  source?: Record<string, unknown> | null;
  apply: (record: Candidate) => void;
  close: () => void;
}) {
  const { t } = useAdminT();
  const prior = source?.source === 'direct' ? source : undefined;
  const [kind, setKind] = useState<(typeof kinds)[number]>(() => kinds.find((k) => k === prior?.kind) ?? 'track');
  const [title, setTitle] = useState(() => text(prior?.title));
  const [creator, setCreator] = useState(() => text(prior?.creator));
  const [url, setUrl] = useState(() => text(prior?.url));
  const [progress, setProgress] = useState(() => text(prior?.progress));
  const link = url.trim();
  const valid = validUrl(link);
  const attach = () => {
    if (!title.trim() || !valid) return;
    const json = {
      source: 'direct',
      kind,
      title: title.trim(),
      ...(creator.trim() ? { creator: creator.trim() } : {}),
      ...(link ? { url: link } : {}),
      ...(kind === 'book' && progress.trim() ? { progress: progress.trim() } : {}),
    };
    apply({
      title: json.title,
      key: '',
      kind,
      cover: null,
      when: null,
      facts: [],
      ref: { type: 'media', ...(link ? { url: link } : {}), json },
    });
    close();
  };
  return (
    <AdminDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <AdminDialogContent size="sm">
        <AdminDialogHeader>
          <AdminDialogTitle>{t('thoughts.manual.title')}</AdminDialogTitle>
          <AdminDialogDescription>{t('thoughts.manual.description')}</AdminDialogDescription>
        </AdminDialogHeader>
        <form
          className="adm-form adm-th-manual"
          onSubmit={(evt) => {
            evt.preventDefault();
            attach();
          }}
        >
          <AdminSelect
            showLabel
            label={t('thoughts.manual.type')}
            value={kind}
            options={kinds.map((k) => ({ value: k, label: t('thoughts.kind.' + k) }))}
            onChange={(v) => {
              const next = kinds.find((k) => k === v);
              if (next) setKind(next);
            }}
          />
          <label className="adm-field">
            <span className="adm-caps">{t('thoughts.manual.name')}</span>
            <AdminInput required maxLength={180} value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
          </label>
          <label className="adm-field">
            <span className="adm-caps">
              {t(kind === 'track' ? 'thoughts.manual.artist' : 'thoughts.manual.creator')}
            </span>
            <AdminInput maxLength={180} value={creator} onChange={(e) => setCreator(e.currentTarget.value)} />
          </label>
          {kind === 'book' && (
            <label className="adm-field">
              <span className="adm-caps">{t('thoughts.manual.progress')}</span>
              <AdminInput maxLength={40} value={progress} onChange={(e) => setProgress(e.currentTarget.value)} />
            </label>
          )}
          <label className="adm-field">
            <span className="adm-caps">{t('thoughts.manual.url')}</span>
            <AdminInput
              type="url"
              maxLength={2048}
              value={url}
              placeholder="https://"
              invalid={!valid}
              onChange={(e) => setUrl(e.currentTarget.value)}
            />
            {!valid && (
              <span role="alert" className="adm-meta">
                {t('thoughts.manual.invalid')}
              </span>
            )}
          </label>
          <AdminDialogFooter>
            <AdminButton variant="ghost" type="button" onClick={close}>
              {t('thoughts.cancel')}
            </AdminButton>
            <AdminButton variant="primary" type="submit" disabled={!title.trim() || !valid}>
              {t('thoughts.manual.attach')}
            </AdminButton>
          </AdminDialogFooter>
        </form>
      </AdminDialogContent>
    </AdminDialog>
  );
}
