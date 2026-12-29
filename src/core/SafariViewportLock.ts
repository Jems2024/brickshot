/**
 * Prevents iOS Safari double-tap zoom, pinch-to-zoom gestures, ctrl/meta wheel zoom,
 * and viewport bounce so the game stays locked at full-screen (100dvh) at 1.0x scale.
 */
const DOUBLE_TAP_WINDOW_MS = 320;
const TAP_SLOP_PX = 18;

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function closestInteractiveButton(target: EventTarget | null): HTMLElement | null {
  const el = target as { closest?: (sel: string) => Element | null } | null;
  if (!el || typeof el.closest !== 'function') return null;
  if (el.closest('#mobile-controls-root')) return null;
  const btn = el.closest('button, [role="button"]');
  return btn ? (btn as HTMLElement) : null;
}

function isInsideMobileControls(target: EventTarget | null): boolean {
  const el = target as { closest?: (sel: string) => Element | null } | null;
  return Boolean(el && typeof el.closest === 'function' && el.closest('#mobile-controls-root'));
}

export function installSafariZoomLock(
  doc: Document = document,
  win: Window = window,
): () => void {
  let lastTouchEndMs = 0;
  let startX = 0;
  let startY = 0;
  let activeSingleTouch = false;

  const preventDefault = (e: Event): void => {
    if (e.cancelable) {
      e.preventDefault();
    }
  };

  const onTouchStart = (e: TouchEvent): void => {
    if (e.touches && e.touches.length > 1) {
      // Allow dual-thumb gameplay inside #mobile-controls-root (gesturestart blocks pinch zoom).
      if (!isInsideMobileControls(e.target) && e.cancelable) {
        e.preventDefault();
      }
      activeSingleTouch = false;
      return;
    }
    if (e.touches && e.touches.length === 1) {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      activeSingleTouch = true;
    }
  };

  const onTouchEnd = (e: TouchEvent): void => {
    if (isEditableTarget(e.target)) {
      lastTouchEndMs = 0;
      activeSingleTouch = false;
      return;
    }
    if (!e.changedTouches || e.changedTouches.length !== 1) {
      activeSingleTouch = false;
      return;
    }
    const touch = e.changedTouches[0];
    const moved = activeSingleTouch
      ? Math.hypot(touch.clientX - startX, touch.clientY - startY)
      : 0;
    activeSingleTouch = false;
    if (moved > TAP_SLOP_PX) {
      return;
    }

    const now = Date.now();
    if (now - lastTouchEndMs > 0 && now - lastTouchEndMs <= DOUBLE_TAP_WINDOW_MS) {
      if (e.cancelable) {
        e.preventDefault();
      }
      const btn = closestInteractiveButton(e.target);
      if (btn && typeof btn.click === 'function') {
        btn.click();
      }
    }
    lastTouchEndMs = now;
  };

  const onWheel = (e: WheelEvent): void => {
    if ((e.ctrlKey || e.metaKey) && e.cancelable) {
      e.preventDefault();
    }
  };

  const resetScroll = (): void => {
    try {
      win.scrollTo?.(0, 0);
    } catch {
      // Ignore environments without scrollTo.
    }
  };

  doc.addEventListener('gesturestart', preventDefault, { passive: false });
  doc.addEventListener('gesturechange', preventDefault, { passive: false });
  doc.addEventListener('gestureend', preventDefault, { passive: false });
  doc.addEventListener('dblclick', preventDefault, { passive: false });
  doc.addEventListener('touchstart', onTouchStart, { passive: false });
  doc.addEventListener('touchend', onTouchEnd, { passive: false });
  win.addEventListener('wheel', onWheel, { passive: false });
  win.addEventListener('orientationchange', resetScroll);
  win.visualViewport?.addEventListener('resize', resetScroll);

  return () => {
    doc.removeEventListener('gesturestart', preventDefault);
    doc.removeEventListener('gesturechange', preventDefault);
    doc.removeEventListener('gestureend', preventDefault);
    doc.removeEventListener('dblclick', preventDefault);
    doc.removeEventListener('touchstart', onTouchStart);
    doc.removeEventListener('touchend', onTouchEnd);
    win.removeEventListener('wheel', onWheel);
    win.removeEventListener('orientationchange', resetScroll);
    win.visualViewport?.removeEventListener('resize', resetScroll);
  };
}

/**
 * Best-effort fullscreen request for Android Chrome and supported tablets.
 * Silently ignored on iPhone Safari where Apple restricts JS fullscreen to Home Screen PWAs.
 */
export function requestFullscreenSafe(el: HTMLElement = document.documentElement): void {
  try {
    const doc = document as Document & {
      fullscreenElement?: Element | null;
      webkitFullscreenElement?: Element | null;
    };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
    const target = el as HTMLElement & {
      requestFullscreen?: () => Promise<void>;
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (typeof target.requestFullscreen === 'function') {
      void target.requestFullscreen().catch(() => {});
    } else if (typeof target.webkitRequestFullscreen === 'function') {
      const res = target.webkitRequestFullscreen();
      if (res && typeof (res as Promise<void>).catch === 'function') {
        void (res as Promise<void>).catch(() => {});
      }
    }
  } catch {
    // Unsupported or blocked by browser policy.
  }
}
