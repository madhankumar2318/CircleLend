import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Horizontal scrollable strip with a visible compact scroll indicator pill underneath
 * and left/right overflow arrow cues. Highlights in bright emerald while scrolling.
 */
const ScrollableStrip = ({
  children,
  className = '',
  wrapperClassName = '',
  fadeFromClass = 'from-[#f8fafc] dark:from-[#090d16]',
  ariaLabel = 'Scrollable options',
  onScrollingChange,
}) => {
  const scrollRef = useRef(null);
  const scrollTimerRef = useRef(null);
  const [isScrolling, setIsScrolling] = useState(false);
  const [metrics, setMetrics] = useState({
    hasOverflow: false,
    canLeft: false,
    canRight: false,
    thumbLeftPct: 0,
    thumbWidthPct: 100,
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

    setMetrics((prev) => {
      if (
        prev.hasOverflow === hasOverflow &&
        prev.canLeft === canLeft &&
        prev.canRight === canRight &&
        Math.abs(prev.thumbLeftPct - thumbLeftPct) < 0.5 &&
        prev.thumbWidthPct === thumbWidthPct
      ) {
        return prev;
      }
      return { hasOverflow, canLeft, canRight, thumbLeftPct, thumbWidthPct };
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

  const markScrolling = useCallback(() => {
    setIsScrolling(true);
    onScrollingChange?.(true);
    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = setTimeout(() => {
      setIsScrolling(false);
      onScrollingChange?.(false);
      scrollTimerRef.current = null;
    }, 420);
  }, [onScrollingChange]);

  const handleScroll = () => {
    markScrolling();
    measureScroll();
  };

  const stepScroll = (direction) => {
    const el = scrollRef.current;
    if (!el) return;
    markScrolling();
    el.scrollBy({ left: direction * Math.max(140, el.clientWidth * 0.55), behavior: 'smooth' });
  };

  const handleTrackClick = (e) => {
    const el = scrollRef.current;
    if (!el || !metrics.hasOverflow) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    markScrolling();
    el.scrollTo({ left: ratio * maxScroll, behavior: 'smooth' });
  };

  return (
    <div className={`relative ${wrapperClassName}`}>
      <div className="relative flex items-center">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          aria-label={ariaLabel}
          className={`flex-1 min-w-0 overflow-x-auto scrollbar-none touch-pan-x scroll-smooth ${className}`}
        >
          {children}
        </div>

        {/* Left edge overflow fade + quick scroll cue */}
        {metrics.canLeft && (
          <div
            className={`pointer-events-none absolute left-0 inset-y-0 w-9 bg-gradient-to-r ${fadeFromClass} via-transparent to-transparent flex items-center justify-start z-10`}
          >
            <button
              type="button"
              onClick={() => stepScroll(-1)}
              aria-label="Scroll options left"
              className={`pointer-events-auto w-6 h-6 rounded-full border shadow-md flex items-center justify-center transition-colors duration-200 ${
                isScrolling
                  ? 'bg-emerald-600 text-white border-emerald-400'
                  : 'bg-white/95 dark:bg-slate-800/95 text-gray-700 dark:text-gray-200 border-slate-300 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Right edge overflow fade + quick scroll cue */}
        {metrics.canRight && (
          <div
            className={`pointer-events-none absolute right-0 inset-y-0 w-9 bg-gradient-to-l ${fadeFromClass} via-transparent to-transparent flex items-center justify-end z-10`}
          >
            <button
              type="button"
              onClick={() => stepScroll(1)}
              aria-label="Scroll options right"
              className={`pointer-events-auto w-6 h-6 rounded-full border shadow-md flex items-center justify-center transition-colors duration-200 ${
                isScrolling
                  ? 'bg-emerald-600 text-white border-emerald-400'
                  : 'bg-white/95 dark:bg-slate-800/95 text-gray-700 dark:text-gray-200 border-slate-300 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Compact visible scroll indicator track (turns bright emerald while scrolling) */}
      {metrics.hasOverflow && (
        <div className="flex items-center justify-center gap-2 mt-1.5 select-none">
          <div
            role="scrollbar"
            aria-label="Horizontal scroll position"
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(metrics.thumbLeftPct)}
            onClick={handleTrackClick}
            title="Swipe options or tap track to scroll"
            className={`relative w-32 sm:w-40 h-1.5 rounded-full cursor-pointer overflow-hidden transition-colors duration-200 ${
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
          </div>
        </div>
      )}
    </div>
  );
};

export default ScrollableStrip;
