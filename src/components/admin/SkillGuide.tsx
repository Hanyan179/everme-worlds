import { type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, FileText } from 'lucide-react';

import { useAdminT } from '@/i18n/admin-i18n';
import { AdminButton, AdminRowButton } from './AdminGlass';

// Project instructions have a small text vocabulary. Render their headings,
// lists and inline examples as React text. Only an explicitly bundled local
// reference can become an action. Do not run MDX or fetch linked content.
function prose(text: string, files: string[], open: (name: string) => void) {
  const parts: ReactNode[] = [];
  let offset = 0;
  for (const item of text.matchAll(/\x60([^\x60]+)\x60|\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g)) {
    parts.push(text.slice(offset, item.index));
    const [, code, label, path, bold] = item;
    if (code) parts.push(<code key={item.index}>{code}</code>);
    else if (bold) parts.push(<strong key={item.index}>{bold}</strong>);
    else if (files.includes(path))
      parts.push(
        <AdminRowButton key={item.index} className="sl-ref-link" onClick={() => open(path)}>
          {label}
          <FileText size={13} aria-hidden />
        </AdminRowButton>,
      );
    else parts.push(label);
    offset = item.index + item[0].length;
  }
  parts.push(text.slice(offset));
  return parts;
}

export function SkillGuide({
  id,
  text,
  files,
  open,
}: {
  id: string;
  text: string;
  files: string[];
  open: (name: string) => void;
}) {
  const { t } = useAdminT();
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('\x60\x60\x60')) {
      const start = i + 1;
      i++;
      while (i < lines.length && !lines[i].startsWith('\x60\x60\x60')) i++;
      blocks.push(
        <pre key={start} className="sl-source">
          {lines.slice(start, i).join('\n')}
        </pre>,
      );
      continue;
    }
    const head = /^#{1,4}\s+(.+)/.exec(line);
    if (head) {
      blocks.push(<h3 key={i}>{head[1]}</h3>);
      continue;
    }
    const ordered = /^\d+\.\s+/.test(line);
    if (ordered || line.startsWith('- ')) {
      const step = ordered ? /^\d+\.\s+/ : /^-\s+/;
      const List = ordered ? 'ol' : 'ul';
      const items: ReactNode[] = [];
      const start = i;
      do {
        items.push(<li key={i}>{prose(lines[i].trim().replace(step, ''), files, open)}</li>);
        i++;
      } while (i < lines.length && step.test(lines[i].trim()));
      blocks.push(<List key={start}>{items}</List>);
      i--;
    } else blocks.push(<p key={i}>{prose(line, files, open)}</p>);
  }
  const arrow = <ArrowUpRight size={14} aria-hidden />;
  return (
    <article className="sl-guide">
      {id === 'everme-links' && (
        <div className="sl-shortcuts">
          <AdminButton asChild size="sm">
            <Link to="/admin/categories">
              {t('console.taxonomy')}
              {arrow}
            </Link>
          </AdminButton>
          <AdminButton asChild size="sm">
            <Link to="/admin/pages" search={{ tab: 'products' }}>
              {t('nav.projects')}
              {arrow}
            </Link>
          </AdminButton>
          <AdminButton asChild size="sm">
            <Link to="/admin/pages" search={{ tab: 'worlds' }} hash="private-valley">
              {t('profile.worlds.paths.places')}
              {arrow}
            </Link>
          </AdminButton>
        </div>
      )}
      {blocks}
      {files.length > 0 && (
        <div className="sl-ref-list">
          {files.map((name) => (
            <AdminRowButton key={name} className="sl-file-row" onClick={() => open(name)}>
              <FileText size={16} aria-hidden />
              {name}
              <ArrowUpRight size={14} aria-hidden />
            </AdminRowButton>
          ))}
        </div>
      )}
    </article>
  );
}
