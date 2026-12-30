import { useState } from 'react';
import { useBranding } from '@/data/branding';
import { EVERME_MARK_PATHS } from '@/lib/evermeMark';

/** The starter mark follows the UI color; uploaded logos retain their own colors. */
export default function SystemLogo({ className, src }: { className?: string; src?: string | null }) {
  const branding = useBranding();
  const url = src === undefined ? branding.logo_url : src;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (url && url !== failedUrl) {
    return <img className={className} src={url} alt="" onError={() => setFailedUrl(url)} />;
  }
  return (
    <svg
      data-system-logo="default"
      className={className}
      viewBox="180 50 940 940"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {EVERME_MARK_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
