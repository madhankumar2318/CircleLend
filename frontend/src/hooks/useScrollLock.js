import { useEffect } from 'react';

let activeLocks = 0;
let savedBodyOverflow = '';
let savedHtmlOverflow = '';
let savedBodyPaddingRight = '';

/**
 * Reference-counted scroll lock hook for modals/popups.
 * Prevents background page scrolling on desktop and mobile while preserving
 * scrollbar space on desktop to avoid horizontal layout shift.
 */
export function useScrollLock(isLocked) {
  useEffect(() => {
    if (!isLocked) return;

    if (activeLocks === 0) {
      savedBodyOverflow = document.body.style.overflow;
      savedHtmlOverflow = document.documentElement.style.overflow;
      savedBodyPaddingRight = document.body.style.paddingRight;

      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }
    }

    activeLocks += 1;

    return () => {
      activeLocks = Math.max(0, activeLocks - 1);
      if (activeLocks === 0) {
        document.body.style.overflow = savedBodyOverflow;
        document.documentElement.style.overflow = savedHtmlOverflow;
        document.body.style.paddingRight = savedBodyPaddingRight;
      }
    };
  }, [isLocked]);
}
