import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

/**
 * Horizontal scrollable strip with a clean visible compact scroll indicator pill underneath
 * that users can both tap and directly drag side-to-side (mobile touch & desktop mouse).
 * Optionally highlights where the active option sits and offers a one-tap jump pill when scrolled off-screen.
 */
const ScrollableStrip = ({
  children,
  className = '',
  wrapperClassName = '',
  fadeFromClass = 'from-[#f8fafc] dark:from-[#090d16]',
  ariaLabel = 'Scrollable options',
  onScrollingChange,
  activeLabel = '',
  activeIcon = null,
  activeDotClassName = 'bg-emerald-500 dark:bg-emerald-400',
  activeBadgeClassName = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60',
}) => {
  const scrollRef = useRef(null);
  const trackInnerRef = useRef(null);
  const scrollTimerRef = useRef(null);
  const dragRef = useRef({
    active: false,
    pointerId: null,
    grabOffsetPx: 0,
    trackLeft: 0,
    travelSpan: 1,
    maxScroll: 0,
  });

  const [isScrolling, setIsScrolling] = useState(false);
  const [metrics, setMetrics] = useState({
    hasOverflow: false,
    canLeft: false,
    canRight: false,
    thumbLeftPct: 0,
    thumbWidthPct: 100,
    activeOffDir: null,
    activeTrackPct: null,
  });

  const measureScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);
    const hasOverflow = maxScroll > 4;
    const thumbWidthPct = hasOverflow
      ? Math.max(26, Math.min(72, Math.round((clientWidth / scrollWidth) * 100)))
      : 100;
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollLeft / maxScroll)) : 0;
    const thumbLeftPct = ratio * (100 - thumbWidthPct);
    const canLeft = hasOverflow && scrollLeft > 4;
    const canRight = hasOverflow && scrollLeft < maxScroll - 4;

    let activeOffDir = null;
    let activeTrackPct = null;
    if (hasOverflow) {
      const activeEl = el.querySelector('[data-strip-active="true"]');
      if (activeEl) {
        const elRect = el.getBoundingClientRect();
        const activeRect = activeEl.getBoundingClientRect();
        if (activeRect.right <= elRect.left + 24) {
          activeOffDir = 'left';
        } else if (activeRect.left >= elRect.right - 24) {
          activeOffDir = 'right';
        }
        const activeCenterInScroll = (activeRect.left - elRect.left) + scrollLeft + activeRect.width / 2;
        activeTrackPct = Math.max(4, Math.min(96, (activeCenterInScroll / scrollWidth) * 100));
      }
    }

    setMetrics((prev) => {
      if (
        prev.hasOverflow === hasOverflow &&
        prev.canLeft === canLeft &&
        prev.canRight === canRight &&
        Math.abs(prev.thumbLeftPct - thumbLeftPct) < 0.4 &&
        prev.thumbWidthPct === thumbWidthPct &&
        prev.activeOffDir === activeOffDir &&
        (prev.activeTrackPct == null && activeTrackPct == null
          ? true
          : prev.activeTrackPct != null &&
            activeTrackPct != null &&
            Math.abs(prev.activeTrackPct - activeTrackPct) < 0.5)
      ) {
        return prev;
      }
      return {
        hasOverflow,
        canLeft,
        canRight,
        thumbLeftPct,
        thumbWidthPct,
        activeOffDir,
        activeTrackPct,
      };
    });
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;

    const raf = requestAnimationFrame(measureScroll);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measureScroll());
      ro.observe(el);
      if (el.firstElementChild) {
        Array.from(el.children).forEach((child) => ro.observe(child));
      }
    }
    window.addEventListener('resize', measureScroll);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', measureScroll);
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
      }
    };
  }, [measureScroll, children]);

  const setScrollingActive = useCallback(
    (persist = false) => {
      setIsScrolling(true);
      onScrollingChange?.(true);
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
      if (!persist) {
        scrollTimerRef.current = setTimeout(() => {
          setIsScrolling(false);
          onScrollingChange?.(false);
          scrollTimerRef.current = null;
        }, 420);
      }
    },
    [onScrollingChange]
  );

  const handleScroll = () => {
    setScrollingActive(dragRef.current.active);
    measureScroll();
  };

  const applyDragScroll = (clientX) => {
    const el = scrollRef.current;
    const d = dragRef.current;
    if (!el || !d.active) return;
    const trackLeft = trackInnerRef.current?.getBoundingClientRect().left ?? d.trackLeft;
    const x = clientX - trackLeft - d.grabOffsetPx;
    const ratio = Math.min(1, Math.max(0, x / d.travelSpan));
    el.scrollLeft = ratio * d.maxScroll;
    measureScroll();
  };

  const scrollToActive = () => {
    const activeEl = scrollRef.current?.querySelector('[data-strip-active="true"]');
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  const handlePointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = scrollRef.current;
    const trackEl = trackInnerRef.current;
    if (!el || !trackEl || !metrics.hasOverflow) return;

    const trackRect = trackEl.getBoundingClientRect();
    if (!trackRect.width) return;

    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const thumbPx = (metrics.thumbWidthPct / 100) * trackRect.width;
    const travelSpan = Math.max(1, trackRect.width - thumbPx);
    const curThumbLeftPx = (metrics.thumbLeftPct / 100) * trackRect.width;
    const offsetX = e.clientX - trackRect.left;

    const grabbedThumb = offsetX >= curThumbLeftPx - 6 && offsetX <= curThumbLeftPx + thumbPx + 6;
    const grabOffsetPx = grabbedThumb
      ? Math.max(0, Math.min(thumbPx, offsetX - curThumbLeftPx))
      : thumbPx / 2;

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      grabOffsetPx,
      trackLeft: trackRect.left,
      travelSpan,
      maxScroll,
    };

    // Bypass CSS scroll-behavior: smooth during drag for instant 1:1 finger tracking
    el.style.scrollBehavior = 'auto';
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setScrollingActive(true);

    if (!grabbedThumb) {
      applyDragScroll(e.clientX);
    }
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active) return;
    applyDragScroll(e.clientX);
  };

  const endDrag = (e) => {
    if (!dragRef.current.active) return;
    const el = scrollRef.current;
    if (el) {
      el.style.scrollBehavior = '';
    }
    try {
      if (e?.pointerId != null) {
        e.currentTarget?.releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Ignore if capture was already released
    }
    dragRef.current.active = false;
    setScrollingActive(false);
  };

  return (
    <div className={`relative ${wrapperClassName}`}>
      <div className="relative">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          aria-label={ariaLabel}
          className={`w-full overflow-x-auto scrollbar-none touch-pan-x scroll-smooth ${className}`}
        >
          {children}
        </div>

        {/* Subtle non-blocking edge fades when options extend off-screen */}
        {metrics.canLeft && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-0 inset-y-0 w-4 bg-gradient-to-r ${fadeFromClass} to-transparent`}
          />
        )}
        {metrics.canRight && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute right-0 inset-y-0 w-4 bg-gradient-to-l ${fadeFromClass} to-transparent`}
          />
        )}
      </div>

      {/* Compact draggable & clickable scroll indicator bar + off-screen active cue */}
      {metrics.hasOverflow && (
        <div className="flex flex-col items-center mt-1 gap-0.5 select-none">
          <div
            role="scrollbar"
            aria-label="Horizontal scroll slider"
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(metrics.thumbLeftPct)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{ touchAction: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
            title="Drag slider or swipe options side-to-side"
            className="w-36 sm:w-44 py-2 cursor-grab active:cursor-grabbing flex items-center"
          >
            <div
              ref={trackInnerRef}
              className={`relative w-full h-1.5 rounded-full overflow-hidden transition-colors duration-200 ${
                isScrolling
                  ? 'bg-emerald-500/25 dark:bg-emerald-500/25'
                  : 'bg-slate-200/90 dark:bg-slate-800'
              }`}
            >
              <div
                style={{
                  width: `${metrics.thumbWidthPct}%`,
                  left: `${metrics.thumbLeftPct}%`,
                }}
                className={`absolute top-0 bottom-0 rounded-full transition-[background-color,box-shadow] duration-200 ${
                  isScrolling
                    ? 'bg-emerald-500 dark:bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.75)]'
                    : 'bg-slate-400/80 dark:bg-slate-500/80'
                }`}
              />
              {metrics.activeTrackPct != null && (
                <div
                  aria-hidden="true"
                  style={{ left: `${metrics.activeTrackPct}%` }}
                  className={`absolute top-0 bottom-0 w-2 -translate-x-1/2 rounded-full ring-1 ring-white/60 dark:ring-slate-950/80 ${activeDotClassName}`}
                />
              )}
            </div>
          </div>

          {metrics.activeOffDir && activeLabel && (
            <button
              type="button"
              onClick={scrollToActive}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors shadow-2xs active:scale-95 ${activeBadgeClassName}`}
              title={`Jump back to ${activeLabel}`}
            >
              {metrics.activeOffDir === 'left' && <ArrowLeft className="w-3 h-3 shrink-0" />}
              {activeIcon}
              <span>Viewing: {activeLabel}</span>
              {metrics.activeOffDir === 'right' && <ArrowRight className="w-3 h-3 shrink-0" />}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default ScrollableStrip;
