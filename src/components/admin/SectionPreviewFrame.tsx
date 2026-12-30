import { useEffect, useRef, useState } from 'react';
import { useAdminT } from '@/i18n/admin-i18n';
import type { SectionSnapshot } from './sectionPreviewData';

export default function SectionPreviewFrame({ value }: { value: SectionSnapshot }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { t } = useAdminT();
  const [ready, setReady] = useState(0);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.origin === location.origin &&
        event.source === frame.current?.contentWindow &&
        event.data === 'everme-section-ready'
      )
        setReady((n) => n + 1);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  useEffect(() => {
    const child = frame.current?.contentWindow;
    if (!child || !ready) return;
    try {
      if (child.location.pathname === '/preview/section')
        child.postMessage({ type: 'everme-section-preview', value }, location.origin);
    } catch {
      /* The reader followed a link outside the preview. */
    }
  }, [ready, value]);
  const path =
    value.section === 'perspectives'
      ? null
      : value.section === 'products' && value.active
        ? '/products/' + value.active
        : '/' + value.section;
  return (
    <section className="section-preview-frame">
      <p className="adm-form-note">{path ? t('curation.previewPath', { path }) : t('curation.privatePreview')}</p>
      <iframe title={t('curation.preview')} src="/preview/section" ref={frame} />
    </section>
  );
}
