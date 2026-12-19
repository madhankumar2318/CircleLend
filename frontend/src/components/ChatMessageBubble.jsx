import React, { useEffect, useRef, useState } from 'react';
import { Ban, Check, Clock, Copy, MoreHorizontal, Pencil, Trash2, Users, UserX, X } from 'lucide-react';
import { formatChatTime, parseChatTimestampMs } from '../utils/dateUtils';

const LONG_PRESS_DELAY_MS = 420;
const TOUCH_MOVE_CANCEL_PX = 10;
export const CHAT_ACTION_WINDOW_MS = 15 * 60 * 1000;

// Shared guard against browser-synthesized compatibility mouse/click events
// emitted on the newly mounted backdrop right when a long-press finger lifts.
let longPressFingerStillDown = false;
let lastLongPressReleaseAt = 0;

/**
 * Single chat bubble supporting desktop right-click + hover ⋯ menu and mobile long-press
 * for copying, editing (within 15 min), deleting for everyone (within 15 min), or deleting for me (anytime).
 */
export const ChatMessageBubble = ({
  msg,
  isMine,
  readOnly = false,
  otherName,
  timestampRaw,
  isEditing = false,
  isMenuSelected = false,
  onOpenMenu,
  children,
}) => {
  const bubbleRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const touchStartPosRef = useRef(null);
  const longPressTriggeredRef = useRef(false);
  const isTouchDownRef = useRef(false);
  const lastTouchTimeRef = useRef(0);
  const [isPressing, setIsPressing] = useState(false);

  const isDeletedForEveryone = Boolean(msg?.deletedForEveryone);
  const canOpenMenu = !isDeletedForEveryone || (Boolean(isMine) && !readOnly);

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

  const getAnchorRect = () => {
    const r = bubbleRef.current?.getBoundingClientRect();
    if (!r) return null;
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
  };

  const openMenu = ({ isTouch, x, y }) => {
    onOpenMenu?.({
      msg,
      isMine,
      readOnly,
      timestampRaw,
      rect: getAnchorRect(),
      x,
      y,
      openedAt: Date.now(),
      isTouch,
    });
  };

  const openTouchMenu = () => {
    longPressTriggeredRef.current = true;
    longPressFingerStillDown = true;
    longPressTimerRef.current = null;
    setIsPressing(false);
    try {
      navigator.vibrate?.(18);
    } catch {
      // Ignore browsers without vibration API
    }
    openMenu({ isTouch: true });
  };

  const handleTouchStart = (e) => {
    if (!canOpenMenu || e.touches?.length !== 1) return;
    const touch = e.touches[0];
    clearLongPress();
    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    longPressTriggeredRef.current = false;
    isTouchDownRef.current = true;
    lastTouchTimeRef.current = Date.now();
    setIsPressing(true);

    longPressTimerRef.current = setTimeout(() => {
      openTouchMenu();
    }, LONG_PRESS_DELAY_MS);
  };

  const handleTouchMove = (e) => {
    if (!touchStartPosRef.current || !longPressTimerRef.current) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
    const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
    if (dx > TOUCH_MOVE_CANCEL_PX || dy > TOUCH_MOVE_CANCEL_PX) {
      clearLongPress();
    }
  };

  const handleTouchEndOrCancel = () => {
    if (longPressTriggeredRef.current) {
      longPressFingerStillDown = false;
      lastLongPressReleaseAt = Date.now();
    }
    isTouchDownRef.current = false;
    lastTouchTimeRef.current = Date.now();
    clearLongPress();
  };

  const handleContextMenu = (e) => {
    if (!canOpenMenu) return;
    e.preventDefault();
    e.stopPropagation();

    const nativeEvt = e.nativeEvent;
    const pointerType = nativeEvt?.pointerType;
    const isTouchOrigin =
      pointerType === 'touch' ||
      (pointerType !== 'mouse' &&
        (isTouchDownRef.current ||
          Boolean(nativeEvt?.sourceCapabilities?.firesTouchEvents) ||
          Date.now() - lastTouchTimeRef.current < 900));

    if (isTouchOrigin) {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (!longPressTriggeredRef.current) {
        openTouchMenu();
      }
      return;
    }

    longPressTriggeredRef.current = false;
    openMenu({ isTouch: false, x: e.clientX, y: e.clientY });
  };

  const handleActionClick = (e) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    openMenu({ isTouch: false, x: rect.left, y: rect.bottom + 4 });
  };

  const timeText = formatChatTime(timestampRaw);

  const actionBtn = canOpenMenu ? (
    <button
      type="button"
      onClick={handleActionClick}
      title="Message options (or right-click)"
      aria-label="Message actions"
      className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-full text-gray-400 hover:text-gray-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition shrink-0 cursor-pointer"
    >
      <MoreHorizontal className="w-3.5 h-3.5" />
    </button>
  ) : null;

  const bubbleClasses = isDeletedForEveryone
    ? isMine
      ? 'bg-emerald-900/40 dark:bg-emerald-950/60 text-emerald-100/80 border border-emerald-600/40 rounded-br-none'
      : 'bg-gray-100/90 dark:bg-slate-800/60 text-gray-500 dark:text-slate-400 border border-gray-200 dark:border-slate-700 rounded-bl-none'
    : isMine
      ? 'bg-emerald-600 text-white rounded-br-none'
      : 'bg-white dark:bg-slate-800 text-gray-800 dark:text-gray-100 border border-gray-200 dark:border-slate-700 rounded-bl-none';

  return (
    <div className={`w-full flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
      <div className="text-[10px] text-gray-400 dark:text-gray-500 mb-0.5 px-1 font-medium">
        {isMine ? 'You' : msg.senderName || otherName}
      </div>

      {/* w-full ensures max-w-[80%] / sm:max-w-[78%] resolves against the chat pane width, not a shrink-wrapped row */}
      <div
        className={`group w-full flex items-center gap-1.5 min-w-0 ${
          isMine ? 'justify-end' : 'justify-start'
        }`}
      >
        {isMine && actionBtn}

        <div
          ref={bubbleRef}
          onContextMenu={handleContextMenu}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEndOrCancel}
          onTouchCancel={handleTouchEndOrCancel}
          style={
            canOpenMenu
              ? {
                  WebkitTouchCallout: 'none',
                  ...(isPressing || isMenuSelected ? { userSelect: 'none', WebkitUserSelect: 'none' } : {}),
                }
              : undefined
          }
          className={`w-fit max-w-[80%] sm:max-w-[78%] min-w-0 px-3.5 py-2 rounded-2xl text-xs sm:text-[13px] leading-relaxed shadow-sm whitespace-pre-wrap break-words transition-all duration-150 ${
            canOpenMenu ? 'chat-bubble-touch cursor-context-menu' : ''
          } ${isPressing ? 'scale-[0.97] opacity-90' : ''} ${
            isMenuSelected ? 'ring-2 ring-emerald-400 dark:ring-emerald-300 shadow-md relative z-[71]' : ''
          } ${isEditing ? 'ring-2 ring-amber-400 dark:ring-amber-300' : ''} ${bubbleClasses}`}
        >
          {isDeletedForEveryone ? (
            <span className="inline-flex items-center gap-1.5 italic text-[11px] sm:text-xs">
              <Ban className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>{isMine ? 'You deleted this message' : 'This message was deleted'}</span>
            </span>
          ) : (
            children ?? msg.content
          )}
        </div>

        {!isMine && actionBtn}
      </div>

      <div className="text-[9px] text-gray-400 dark:text-gray-500 mt-0.5 px-1 flex items-center gap-1">
        <Clock className="w-2.5 h-2.5" />
        <span>{timeText}</span>
        {!isDeletedForEveryone && msg.edited && (
          <span className="text-[9px] text-gray-400 dark:text-slate-400 italic">• edited</span>
        )}
      </div>
    </div>
  );
};

/**
 * Anchored Contextual Popover Menu (works consistently beside the selected bubble on both mobile & desktop)
 * with Copy, Edit (15m limit), Delete for Everyone (15m limit), and Delete for Me (anytime).
 */
export const ChatMessageActionMenu = ({
  menuState,
  onClose,
  onCopy,
  onStartEdit,
  onDelete,
  deleting = false,
}) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const backdropGestureStartedRef = useRef(false);

  const isOpen = Boolean(menuState?.msg);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape' && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    const tick = setInterval(() => setNowMs(Date.now()), 5000);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      clearInterval(tick);
    };
  }, [isOpen, deleting, onClose]);

  if (!isOpen) return null;

  const { msg, isMine, readOnly, timestampRaw, rect } = menuState;
  const isDeletedForEveryone = Boolean(msg.deletedForEveryone);
  const originMs = msg.sentEpochMs ?? parseChatTimestampMs(timestampRaw);
  const elapsedMs = originMs != null ? Math.max(0, nowMs - originMs) : CHAT_ACTION_WINDOW_MS + 1;
  const remainingMs = Math.max(0, CHAT_ACTION_WINDOW_MS - elapsedMs);
  const withinWindow = originMs != null && elapsedMs <= CHAT_ACTION_WINDOW_MS;
  const minsLeft = Math.max(1, Math.ceil(remainingMs / 60000));

  const canCopy = !isDeletedForEveryone && Boolean(msg.content);
  const canEdit = Boolean(isMine) && !readOnly && !isDeletedForEveryone && withinWindow;
  const canDeleteForEveryone = Boolean(isMine) && !readOnly && !isDeletedForEveryone && withinWindow;
  const canDeleteForMe = Boolean(isMine) && !readOnly;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
  const menuW = Math.min(238, vw - 24);

  const mainRowCount =
    (canCopy ? 1 : 0) + (canEdit ? 1 : 0) + (canDeleteForMe || canDeleteForEveryone ? 1 : 0);
  const showWindowExpiredHint =
    Boolean(isMine) && !readOnly && !isDeletedForEveryone && !withinWindow;
  const estH = confirmingDelete
    ? canDeleteForEveryone
      ? 198
      : 152
    : 38 + mainRowCount * 42 + (showWindowExpiredHint ? 28 : 4);

  let left;
  if (rect) {
    left = isMine ? rect.right - menuW : rect.left;
  } else {
    left = (menuState.x ?? vw / 2) - (isMine ? menuW : 0);
  }
  left = Math.max(12, Math.min(left, vw - menuW - 12));

  let top;
  if (rect) {
    const neededBelowH = Math.max(estH, canDeleteForEveryone ? 198 : estH);
    const belowTop = rect.bottom + 8;
    const aboveTop = rect.top - estH - 8;
    if (belowTop + neededBelowH <= vh - 16) {
      top = belowTop;
    } else if (aboveTop >= 16) {
      top = aboveTop;
    } else {
      top = Math.max(16, Math.min(belowTop, vh - estH - 16));
    }
  } else {
    top = Math.max(16, Math.min(menuState.y ?? vh / 2, vh - estH - 16));
  }

  const markBackdropTouchStart = (e) => {
    e.stopPropagation();
    if (e.target === e.currentTarget) {
      lastLongPressReleaseAt = 0;
      longPressFingerStillDown = false;
      backdropGestureStartedRef.current = true;
    }
  };

  const markBackdropMouseDown = (e) => {
    e.stopPropagation();
    if (e.target !== e.currentTarget) return;
    if (
      longPressFingerStillDown ||
      Date.now() - lastLongPressReleaseAt < 650 ||
      e.nativeEvent?.sourceCapabilities?.firesTouchEvents
    ) {
      return;
    }
    backdropGestureStartedRef.current = true;
  };

  const handleBackdropClick = (e) => {
    e.stopPropagation();
    if (e.target !== e.currentTarget || deleting) return;
    if (!backdropGestureStartedRef.current) return;
    backdropGestureStartedRef.current = false;
    onClose();
  };

  const handleOverlayContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const ageMs = Date.now() - (menuState.openedAt || 0);
    if (deleting || menuState.isTouch || ageMs < 250) return;
    onClose();
  };

  const noSelectStyle = {
    WebkitTouchCallout: 'none',
    WebkitUserSelect: 'none',
    userSelect: 'none',
  };

  return (
    <div
      style={noSelectStyle}
      className="fixed inset-0 !mt-0 z-[70] bg-black/40 backdrop-blur-[1.5px] select-none chat-bubble-touch"
      onMouseDown={markBackdropMouseDown}
      onTouchStart={markBackdropTouchStart}
      onTouchEnd={(e) => e.stopPropagation()}
      onClick={handleBackdropClick}
      onContextMenu={handleOverlayContextMenu}
    >
      <div
        role="menu"
        style={{ left: `${left}px`, top: `${top}px`, width: `${menuW}px`, ...noSelectStyle }}
        className="fixed bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/90 shadow-2xl overflow-hidden select-none chat-bubble-touch"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="px-3 py-2 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/90 dark:bg-slate-800/70">
          <div className="min-w-0 flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-gray-600 dark:text-gray-300 truncate italic">
              {isDeletedForEveryone ? 'Deleted message' : `"${msg.content}"`}
            </span>
            {isMine && !readOnly && !isDeletedForEveryone && withinWindow && (
              <span className="shrink-0 text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                {minsLeft}m
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Close menu"
            className="p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-md shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {confirmingDelete ? (
          <div className="p-2.5 space-y-1.5">
            <div className="px-1 text-[11px] font-semibold text-gray-700 dark:text-gray-200">
              {canDeleteForEveryone ? 'Delete this message?' : 'Remove from your chat?'}
            </div>

            {canDeleteForEveryone && (
              <button
                type="button"
                disabled={deleting}
                onClick={() => onDelete(msg, 'EVERYONE')}
                className="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-2 transition disabled:opacity-50"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="flex-1">Delete for Everyone</span>
              </button>
            )}

            <button
              type="button"
              disabled={deleting}
              onClick={() => onDelete(msg, 'ME')}
              className={`w-full px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center gap-2 transition disabled:opacity-50 ${
                canDeleteForEveryone
                  ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-gray-800 dark:text-gray-100'
                  : 'bg-rose-600 hover:bg-rose-700 text-white'
              }`}
            >
              <UserX className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1">
                {deleting ? 'Deleting...' : 'Delete for Me'}
              </span>
            </button>

            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
              className="w-full py-1.5 rounded-xl text-[11px] font-semibold text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-slate-800/80">
            {canCopy && (
              <button
                type="button"
                onClick={() => onCopy?.(msg)}
                className="w-full px-3.5 py-2.5 text-left text-xs sm:text-[13px] font-semibold text-gray-800 dark:text-gray-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-800 flex items-center gap-2.5 transition"
              >
                <Copy className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span>Copy Message</span>
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => onStartEdit(msg)}
                className="w-full px-3.5 py-2.5 text-left text-xs sm:text-[13px] font-semibold text-gray-800 dark:text-gray-100 hover:bg-emerald-50 dark:hover:bg-slate-800 active:bg-emerald-100 dark:active:bg-slate-800 flex items-center gap-2.5 transition"
              >
                <Pencil className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="flex-1">Edit Message</span>
              </button>
            )}

            {(canDeleteForMe || canDeleteForEveryone) && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="w-full px-3.5 py-2.5 text-left text-xs sm:text-[13px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:bg-rose-100 dark:active:bg-rose-950/50 flex items-center gap-2.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{canDeleteForEveryone ? 'Delete Message' : 'Delete for Me'}</span>
              </button>
            )}

            {showWindowExpiredHint && (
              <div className="px-3.5 py-1.5 bg-slate-50/70 dark:bg-slate-950/40 text-[10px] text-gray-400 dark:text-slate-500">
                15m limit for edit & Delete for Everyone passed
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Compact, unobtrusive in-chat feedback pill anchored at the bottom of the message area
 * so chat headers and close buttons stay completely clear.
 */
export const ChatNoticePill = ({ text }) => {
  if (!text) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute bottom-3 inset-x-0 z-20 flex justify-center px-3"
    >
      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 dark:bg-slate-800/95 text-white text-[11px] font-medium shadow-lg border border-slate-700/70 backdrop-blur-md">
        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>{text}</span>
      </div>
    </div>
  );
};
