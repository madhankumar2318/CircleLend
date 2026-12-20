import React, { useEffect, useRef, useState } from 'react';
import { Bell, Clock, X } from 'lucide-react';
import {
  formatCountdownHMS,
  formatLocalTime12h,
  parseLocalDateTimeMs,
} from '../utils/dateUtils';

export const REMINDER_COOLDOWN_MS = 4 * 60 * 60 * 1000;
const LONG_PRESS_MS = 380;

/**
 * Gentle Reminder button with 12-hour AM/PM timestamp and a live 4-hour reverse countdown clock
 * shown on Desktop hover or Mobile long-press during cooldown.
 */
const GentleReminderButton = ({ request, sending = false, onSend }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showCooldownPopover, setShowCooldownPopover] = useState(false);
  const [alignLeft, setAlignLeft] = useState(false);
  const [isPressing, setIsPressing] = useState(false);

  const wrapperRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const touchStartPosRef = useRef(null);
  const openedByTouchRef = useRef(false);
  const lastTouchAtRef = useRef(0);

  const sentMs = parseLocalDateTimeMs(request?.lastReminderSentAt);
  const remainingMs = sentMs != null ? Math.max(0, sentMs + REMINDER_COOLDOWN_MS - nowMs) : 0;
  const inCooldown = remainingMs > 0;
  const isPopoverVisible = showCooldownPopover && inCooldown;

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
    setIsPressing(false);
  };

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!inCooldown) return undefined;
    const stepMs = isPopoverVisible ? 1000 : 30000;
    const interval = setInterval(() => setNowMs(Date.now()), stepMs);
    return () => clearInterval(interval);
  }, [inCooldown, isPopoverVisible]);

  useEffect(() => {
    if (!isPopoverVisible) return undefined;
    const handleOutside = (e) => {
      if (!wrapperRef.current?.contains(e.target)) {
        setShowCooldownPopover(false);
        openedByTouchRef.current = false;
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [isPopoverVisible]);

  const computeHorizontalAlign = () => {
    const r = wrapperRef.current?.getBoundingClientRect();
    setAlignLeft(Boolean(r && r.right < 224));
  };

  const openPopover = (fromTouch) => {
    openedByTouchRef.current = fromTouch;
    computeHorizontalAlign();
    setNowMs(Date.now());
    setShowCooldownPopover(true);
  };

  const handleMouseEnter = () => {
    if (!inCooldown) return;
    if (Date.now() - lastTouchAtRef.current < 900) return;
    openPopover(false);
  };

  const handleMouseLeave = () => {
    if (!openedByTouchRef.current) {
      setShowCooldownPopover(false);
    }
  };

  const handleTouchStart = (e) => {
    if (!inCooldown || e.touches?.length !== 1) return;
    const touch = e.touches[0];
    clearLongPress();
    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    lastTouchAtRef.current = Date.now();
    setIsPressing(true);

    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      setIsPressing(false);
      try {
        navigator.vibrate?.(16);
      } catch {
        // Ignore devices without vibration API
      }
      openPopover(true);
    }, LONG_PRESS_MS);
  };

  const handleTouchMove = (e) => {
    if (!touchStartPosRef.current || !longPressTimerRef.current) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
    const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPress();
    }
  };

  const handleTouchEndOrCancel = () => {
    lastTouchAtRef.current = Date.now();
    clearLongPress();
  };

  const sentTimeText = formatLocalTime12h(request?.lastReminderSentAt);
  const countdownText = formatCountdownHMS(remainingMs);

  return (
    <div
      ref={wrapperRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="relative inline-flex"
    >
      <button
        type="button"
        onClick={() => {
          if (sending || inCooldown) return;
          onSend?.();
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEndOrCancel}
        onTouchCancel={handleTouchEndOrCancel}
        onContextMenu={(e) => {
          if (inCooldown) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        aria-disabled={sending || inCooldown}
        disabled={sending}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition border ${
          inCooldown
            ? `chat-bubble-touch select-none bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300/90 border-emerald-200 dark:border-emerald-800/50 cursor-help ${
                isPressing ? 'scale-[0.97] opacity-90' : ''
              }`
            : 'bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60 shadow-2xs disabled:opacity-50'
        }`}
      >
        <Bell className={`w-3.5 h-3.5 ${sending ? 'animate-bounce' : ''}`} />
        {sending
          ? 'Sending...'
          : inCooldown
            ? `✓ Reminded (${sentTimeText})`
            : 'Gentle Reminder'}
      </button>

      {isPopoverVisible && (
        <div
          role="tooltip"
          className={`absolute bottom-full mb-2 z-30 w-52 p-3 rounded-2xl bg-slate-900/95 dark:bg-slate-800/95 text-white border border-emerald-500/40 shadow-2xl backdrop-blur-md select-none ${
            alignLeft ? 'left-0' : 'right-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              <Clock className="w-3 h-3" />
              Next Reminder In
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowCooldownPopover(false);
                openedByTouchRef.current = false;
              }}
              aria-label="Close countdown"
              className="p-0.5 text-slate-400 hover:text-white rounded-md sm:hidden"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div className="text-lg font-mono font-bold tabular-nums tracking-wider text-white">
            {countdownText}
          </div>
          <p className="text-[10px] text-slate-300 mt-0.5">
            Sent at <strong className="font-semibold text-white">{sentTimeText}</strong> • 4h limit
          </p>
        </div>
      )}
    </div>
  );
};

export default GentleReminderButton;
