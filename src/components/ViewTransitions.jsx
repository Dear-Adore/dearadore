'use client';

import { usePathname } from 'next/navigation';

// ponytail: key={pathname} forces React to remount this div on every route change,
// which re-triggers the CSS animation. No JS timing, no startViewTransition race.
// Ceiling: enter-only — old page disappears instantly (no exit anim).
// Upgrade: add a useLayoutEffect that flushes a fade-out class before unmount,
// or revisit startViewTransition once Next.js 15 ViewTransition API stabilises.
export default function PageTransition({ children }) {
  const pathname = usePathname();

  return (
    <div key={pathname} className="page-transition">
      {children}
    </div>
  );
}
