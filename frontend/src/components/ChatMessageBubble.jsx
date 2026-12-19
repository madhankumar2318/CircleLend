import React, { useEffect, useRef, useState } from 'react';
import { Clock, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react';
import { formatChatTime } from '../utils/dateUtils';

const LONG_PRESS_DELAY_MS = 420;
const TOUCH_MOVE_CANCEL_PX = 10;

// Shared guard against browser-synthesized compatibility mouse/click events
// emitted on the newly mounted backdrop right when a long-press finger lifts.
let longPressFingerStillDown = false;
let lastLongPressReleaseAt = 0;

/**
 * Single chat bubble supporting desktop right-click + hover ⋯ menu and mobile long-press
 * for editing or deleting the user's own messages.
 */
export const ChatMessageBubble = ({
  msg,
  isMine,
  readOnly = false,
  otherName,
  timestampRaw,
  isEditing = false,
  onOpenMenu,
  children,
}) => {
  const longPressTimerRef = useRef(null);
  const touchStartPosRef = useRef(null);
  const longPressTriggeredRef = useRef(false);
  const isTouchDownRef = useRef(false);
  const lastTouchTimeRef = useRef(0);
  const [isPressing, setIsPressing] = useState(false);

  const canAct = isMine && !readOnly;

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

  const openTouchSheet = () => {
    longPressTriggeredRef.current = true;
    longPressFingerStillDown = true;
    longPressTimerRef.current = null;
    setIsPressing(false);
    try {
      navigator.vibrate?.(18);
    } catch {
      // Ignore browsers without vibration API
    }
    onOpenMenu?.({
      msg,
      mode: 'sheet',
      openedAt: Date.now(),
      isTouch: true,
    });
  };

  const handleTouchStart = (e) => {
    if (!canAct || e.touches?.length !== 1) return;
    const touch = e.touches[0];
    clearLongPress();
    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    longPressTriggeredRef.current = false;
    isTouchDownRef.current = true;
    lastTouchTimeRef.current = Date.now();
    setIsPressing(true);

    longPressTimerRef.current = setTimeout(() => {
      openTouchSheet();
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
    if (!canAct) return;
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
      // Android/mobile browsers fire contextmenu around ~500ms during long-press.
      // Never convert the mobile sheet into a desktop popup, and avoid duplicate opens.
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (!longPressTriggeredRef.current) {
        openTouchSheet();
      }
      return;
    }

    longPressTriggeredRef.current = false;
    onOpenMenu?.({
      msg,
      mode: 'context',
      x: e.clientX,
      y: e.clientY,
      openedAt: Date.now(),
      isTouch: false,
    });
  };

  const handleActionClick = (e) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    onOpenMenu?.({
      msg,
      mode: 'context',
      x: rect.left,
      y: rect.bottom + 4,
      openedAt: Date.now(),
      isTouch: false,
    });
  };

  const timeText = formatChatTime(timestampRaw);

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
        {canAct && (
          <button
            type="button"
            onClick={handleActionClick}
            title="Edit or delete message (or right-click)"
            aria-label="Message actions"
            className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-full text-gray-400 hover:text-gray-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition shrink-0 cursor-pointer"
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>
        )}

        <div
          onContextMenu={handleContextMenu}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEndOrCancel}
          onTouchCancel={handleTouchEndOrCancel}
          style={
            canAct
              ? {
                  WebkitTouchCallout: 'none',
                  ...(isPressing ? { userSelect: 'none', WebkitUserSelect: 'none' } : {}),
                }
              : undefined
          }
          className={`w-fit max-w-[80%] sm:max-w-[78%] min-w-0 px-3.5 py-2 rounded-2xl text-xs sm:text-[13px] leading-relaxed shadow-sm whitespace-pre-wrap break-words transition-transform duration-150 ${
            canAct ? 'chat-bubble-touch cursor-context-menu' : ''
          } ${isPressing ? 'scale-[0.97] opacity-90' : ''} ${
            isEditing ? 'ring-2 ring-amber-400 dark:ring-amber-300' : ''
          } ${
            isMine
              ? 'bg-emerald-600 text-white rounded-br-none'
              : 'bg-white dark:bg-slate-800 text-gray-800 dark:text-gray-100 border border-gray-200 dark:border-slate-700 rounded-bl-none'
          }`}
        >
          {children ?? msg.content}
        </div>
      </div>

      <div className="text-[9px] text-gray-400 dark:text-gray-500 mt-0.5 px-1 flex items-center gap-1">
        <Clock className="w-2.5 h-2.5" />
        <span>{timeText}</span>
        {msg.edited && (
          <span className="text-[9px] text-gray-400 dark:text-slate-400 italic">• edited</span>
        )}
      </div>
    </div>
  );
};

/**
 * Floating Desktop Context Menu + Mobile Bottom Sheet for Edit Message / Delete Message.
 */
export const ChatMessageActionMenu = ({
  menuState,
  onClose,
  onStartEdit,
  onDelete,
  deleting = false,
}) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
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
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, deleting, onClose]);

  if (!isOpen) return null;

  const isSheet = menuState.mode === 'sheet';
  const menuW = 196;
  const menuH = confirmingDelete ? 116 : 96;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const left = Math.max(12, Math.min(menuState.x ?? vw / 2, vw - menuW - 12));
  const top = Math.max(12, Math.min(menuState.y ?? vh / 2, vh - menuH - 12));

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
    // Reject synthetic compatibility mousedown generated by touchEnd of the bubble long-press.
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
    // Ignore trailing synthetic clicks or finger-lift releases from the bubble long-press itself.
    if (!backdropGestureStartedRef.current) return;
    backdropGestureStartedRef.current = false;
    onClose();
  };

  const handleOverlayContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const ageMs = Date.now() - (menuState.openedAt || 0);
    // Never dismiss a mobile sheet (trailing native contextmenu) or a desktop menu opened in this same click.
    if (deleting || isSheet || menuState.isTouch || ageMs < 250) return;
    onClose();
  };

  return (
    <div
      className="fixed inset-0 !mt-0 z-[70]"
      onMouseDown={markBackdropMouseDown}
      onTouchStart={markBackdropTouchStart}
      onTouchEnd={(e) => e.stopPropagation()}
      onClick={handleBackdropClick}
      onContextMenu={handleOverlayContextMenu}
    >
      {isSheet ? (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-[1px] flex items-end justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onMouseDown={markBackdropMouseDown}
          onTouchStart={markBackdropTouchStart}
          onTouchEnd={(e) => e.stopPropagation()}
          onClick={handleBackdropClick}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60">
              <p className="text-xs text-gray-600 dark:text-gray-300 truncate italic">
                "{menuState.msg.content}"
              </p>
              <button
                type="button"
                disabled={deleting}
                onClick={onClose}
                aria-label="Close menu"
                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmingDelete ? (
              <div className="p-4 space-y-3">
                <p className="text-xs font-semibold text-gray-800 dark:text-gray-100">
                  Delete this message for both participants?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmingDelete(false)}
                    className="flex-1 py-2.5 rounded-xl text-xs font-semibold bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => onDelete(menuState.msg)}
                    className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
                  >
                    {deleting ? 'Deleting...' : 'Yes, Delete'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-slate-800">
                <button
                  type="button"
                  onClick={() => onStartEdit(menuState.msg)}
                  className="w-full px-4 py-3.5 text-left text-sm font-semibold text-gray-800 dark:text-gray-100 hover:bg-emerald-50 dark:hover:bg-slate-800 active:bg-emerald-100 dark:active:bg-slate-800 flex items-center gap-3 transition"
                >
                  <Pencil className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Edit Message</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="w-full px-4 py-3.5 text-left text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:bg-rose-100 dark:active:bg-rose-950/50 flex items-center gap-3 transition"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Message</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div
          style={{ left: `${left}px`, top: `${top}px`, width: `${menuW}px` }}
          className="fixed bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden py-1"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {confirmingDelete ? (
            <div className="p-2.5 space-y-2">
              <p className="text-[11px] font-semibold text-gray-800 dark:text-gray-100">
                Delete this message?
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmingDelete(false)}
                  className="flex-1 py-1.5 rounded-lg text-[11px] font-semibold bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => onDelete(menuState.msg)}
                  className="flex-1 py-1.5 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onStartEdit(menuState.msg)}
                className="w-full px-3 py-2 text-left text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center gap-2.5 transition"
              >
                <Pencil className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Edit Message</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Message</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
