import type { PointerEvent } from 'react';
import { useSpring, useReducedMotion, motion, useMotionTemplate, type MotionStyle } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useAdminT } from '@/i18n/admin-i18n';

const follow = { stiffness: 460, damping: 32, mass: 0.56 };

// The lens samples only the packaged landscape, never text or page pixels.
export function HorizonLink() {
  const { t } = useAdminT();
  const reduce = useReducedMotion();
  const x = useSpring(50, follow);
  const y = useSpring(40, follow);
  const left = useMotionTemplate`${x}%`;
  const top = useMotionTemplate`${y}%`;
  function track(event: PointerEvent<HTMLAnchorElement>, start = false) {
    if (reduce || event.pointerType === 'touch') return;
    const rect = event.currentTarget.getBoundingClientRect();
    const a = (100 * (event.clientX - rect.left)) / rect.width;
    const b = (100 * (event.clientY - rect.top)) / rect.height;
    if (start) {
      x.jump(a);
      y.jump(b);
    } else {
      x.set(a);
      y.set(b);
    }
  }
  return (
    <Link
      className="desk-window"
      to="/admin/scenes"
      onPointerEnter={(e) => track(e, true)}
      onPointerMove={(e) => track(e)}
    >
      <motion.span className="desk-lens" aria-hidden style={{ '--lens-x': left, '--lens-y': top } as MotionStyle}>
        <span />
      </motion.span>
      <span className="desk-window-label">
        <span>{t('studio.title')}</span>
        <ArrowUpRight size={14} aria-hidden />
      </span>
    </Link>
  );
}
