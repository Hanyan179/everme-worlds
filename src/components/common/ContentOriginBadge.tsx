import type { ContentOrigin } from '@everme/api-types';
import { originIcons } from './contentOrigins';

export default function ContentOriginBadge({ origin, label }: { origin?: ContentOrigin | null; label: string }) {
  if (!origin) return null;
  const Icon = originIcons[origin.platform];
  const logoIsName = origin.platform === 'x';
  const content = (
    <>
      <Icon className="origin-icon" aria-hidden="true" />
      <span className={logoIsName ? 'sr-only' : undefined}>{label}</span>
    </>
  );
  return origin.show_url && origin.url ? (
    <a
      className="content-origin"
      title={logoIsName ? label : undefined}
      href={origin.url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {content}
    </a>
  ) : (
    <span className="content-origin" title={logoIsName ? label : undefined}>
      {content}
    </span>
  );
}
