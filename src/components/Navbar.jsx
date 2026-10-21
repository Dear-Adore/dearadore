'use client';

import { useState, useEffect, useLayoutEffect, useRef, memo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { LayoutGrid, ShoppingBag, User } from 'lucide-react';
import CreateButton from './CreateButton';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const navItems = [
  { label: 'Beranda', path: '/', icon: LayoutGrid },
  { label: 'Katalog', path: '/katalog', icon: ShoppingBag },
  { label: 'Akun', path: '/akun', icon: User },
];

// Spec §3: consistent spring physics across all interactions
const SPRING = { type: 'spring', stiffness: 300, damping: 30 };

const Navbar = () => {
  const pathname = usePathname();
  const navbarRef = useRef(null);
  const isFirstMount = useRef(true);

  // Spec §4: local-coordinate pill state — never absolute/document coordinates
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0, top: 0, height: 0, opacity: 0 });
  // Spec §2: magnetic displacement — which path is currently hovered
  const [hoveredPath, setHoveredPath] = useState(null);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    isFirstMount.current = false;
    const check = () => setIsMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Spec §2: magnetic displacement algorithm
  const getHoverOffset = (path) => {
    if (!hoveredPath) return 0;
    const paths = navItems.map((i) => i.path);
    const hoveredIndex = paths.indexOf(hoveredPath);
    const currentIndex = paths.indexOf(path);
    if (currentIndex < hoveredIndex) return -10;  // push left
    if (currentIndex > hoveredIndex) return 10;   // push right
    return 0;                                      // hovered item stays
  };

  const getActiveItem = () =>
    navItems.find((item) => {
      if (item.path === '/') return pathname === '/' || pathname === '/beranda';
      if (item.path === '/akun') return pathname.startsWith('/akun');
      return pathname.startsWith(item.path);
    });

  const activeItem = getActiveItem();
  const activePath = activeItem?.path ?? null;

  // Spec §4: pill also gets magnetic displacement + scale when its item is hovered
  const activeHoverOffset = activePath ? getHoverOffset(activePath) : 0;
  const isActiveHovered = hoveredPath === activePath;

  // Measure local offsetLeft/offsetTop synchronously before paint
  useIsomorphicLayoutEffect(() => {
    const updatePill = () => {
      const activeEl = navbarRef.current?.querySelector('.nav-item.active');
      if (activeEl) {
        const nextLeft = activeEl.offsetLeft;
        const nextWidth = activeEl.offsetWidth;
        const nextTop = activeEl.offsetTop;
        const nextHeight = activeEl.offsetHeight;

        setPillStyle((prev) => {
          if (
            prev.opacity === 1 &&
            prev.left === nextLeft &&
            prev.width === nextWidth &&
            prev.top === nextTop &&
            prev.height === nextHeight
          ) {
            return prev;
          }
          return {
            left: nextLeft,
            width: nextWidth,
            top: nextTop,
            height: nextHeight,
            opacity: 1,
          };
        });
      } else {
        setPillStyle((prev) => (prev.opacity === 0 ? prev : { ...prev, opacity: 0 }));
      }
    };

    updatePill();

    // Track text-width expansion on route change without unnecessary state churn
    let frameId;
    let count = 0;
    const tick = () => {
      updatePill();
      count++;
      if (count < 20) frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    window.addEventListener('resize', updatePill);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', updatePill);
    };
  }, [pathname, isMobile]);

  // Soft-hide on internal pages so component remains mounted and never re-triggers entrance animations
  const isKatalogDetail = pathname?.startsWith('/katalog/') && pathname !== '/katalog';
  const isBuatUndangan = pathname?.startsWith('/buat-undangan');
  const isAdminPage = pathname?.startsWith('/admin');
  const isSalesPage = pathname?.startsWith('/sales');
  const isHidden = Boolean(isKatalogDetail || isBuatUndangan || isAdminPage || isSalesPage);

  return (
    <div
      className="navbar-wrapper"
      style={{
        opacity: isHidden ? 0 : 1,
        transform: isHidden ? 'translateY(100px)' : 'translateY(0)',
        pointerEvents: isHidden ? 'none' : 'auto',
        transition: 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease',
      }}
    >
      {/* Centering via margin:auto + width:max-content (no translateX) */}
      <motion.nav
        ref={navbarRef}
        className="navbar"
        initial={false}
        animate={{ y: 0, opacity: 1 }}
        transition={SPRING}
        onMouseLeave={() => setHoveredPath(null)}
      >
        {/* Persistent pill, always in DOM as sibling of nav items */}
        {pillStyle.opacity > 0 && (
          <motion.div
            className="active-pill"
            animate={{
              left: pillStyle.left,
              width: pillStyle.width,
              top: pillStyle.top,
              height: pillStyle.height,
              x: activeHoverOffset,
              scale: isActiveHovered ? 1.1 : 1,
            }}
            transition={SPRING}
            style={{
              position: 'absolute',
              opacity: pillStyle.opacity,
              pointerEvents: 'none',
              zIndex: 0,
            }}
          />
        )}

        {navItems.map((item) => {
          const isActive =
            item.path === '/'
              ? pathname === '/' || pathname === '/beranda'
              : item.path === '/akun'
              ? pathname.startsWith('/akun')
              : pathname.startsWith(item.path);

          const offset = getHoverOffset(item.path);
          const isHovered = hoveredPath === item.path;
          const Icon = item.icon;

          return (
            <Link
              key={item.path}
              href={item.path}
              className={`nav-item${isActive ? ' active' : ''}`}
              onMouseEnter={() => setHoveredPath(item.path)}
            >
              {/* Magnetic x displacement + hover scale + tap scale */}
              <motion.div
                className="nav-item-content"
                animate={{
                  x: offset,
                  scale: isHovered ? 1.1 : 1,
                }}
                whileTap={{ scale: 0.95 }}
                transition={SPRING}
              >
                <span className="nav-item-icon">
                  <Icon size={18} strokeWidth={2.2} />
                </span>

                {/* Spring-animated label width for mobile expand */}
                <motion.span
                  className="nav-item-label"
                  animate={{
                    width: isMobile ? (isActive ? 'auto' : 0) : 'auto',
                    opacity: isMobile ? (isActive ? 1 : 0) : 1,
                    marginLeft: isMobile && !isActive ? 0 : 4,
                  }}
                  transition={SPRING}
                  style={{ overflow: 'hidden', whiteSpace: 'nowrap', display: 'inline-block' }}
                >
                  {item.label}
                </motion.span>
              </motion.div>
            </Link>
          );
        })}
      </motion.nav>

      <CreateButton />
    </div>
  );
};

export default memo(Navbar);
