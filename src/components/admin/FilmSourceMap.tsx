import type { ReactNode } from 'react';
import { ArrowUpRight, FileText, GitFork } from 'lucide-react';
import './FilmSourceMap.css';

// This view receives only the title and available destinations. The canonical
// body and private directions never enter a scene thumbnail or a caption.
export function FilmSourceMap({
  id,
  original,
  heading,
  items,
  actions,
}: {
  id: string;
  original: { title: string; href: string; label: string };
  heading: string;
  items: { name: string; id: string; look: string; href?: string; poster: string; action?: ReactNode }[];
  actions?: ReactNode;
}) {
  return (
    <section className="cine-map" id={id} aria-label={heading}>
      <a className="cine-map-source" href={original.href} target="_blank" rel="noreferrer">
        <span>
          <FileText size={16} aria-hidden />
          {original.label}
          <ArrowUpRight size={15} aria-hidden />
        </span>
        <strong>{original.title}</strong>
      </a>
      <div className="cine-map-join">
        <GitFork size={16} aria-hidden />
        {heading}
      </div>
      <div className="cine-map-items">
        {items.map((item) => (
          <div key={item.id}>
            <a href={item.href} target="_blank" rel="noreferrer">
              <img src={item.poster} alt="" loading="lazy" />
              <strong>
                {item.name}
                <ArrowUpRight size={14} aria-hidden />
              </strong>
              <span>{item.look}</span>
            </a>
            {item.action}
          </div>
        ))}
      </div>
      {actions && <div className="cine-map-actions">{actions}</div>}
    </section>
  );
}
