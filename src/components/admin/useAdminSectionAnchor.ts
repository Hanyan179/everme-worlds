import { useEffect } from 'react';
import { useLocation } from '@tanstack/react-router';

/** These forms appear after the router has already tried to scroll to the fragment. */
export function useAdminSectionAnchor(ready: boolean) {
  const hash = useLocation({ select: (location) => location.hash });
  useEffect(() => {
    if (!ready || !hash) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(hash)?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, ready]);
}
