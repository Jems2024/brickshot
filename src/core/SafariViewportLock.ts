import { tryLockNativeLandscape } from './ViewportOrientation.ts';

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

function isZoomedIn(win: Window): boolean {
  const scale = win.visualViewport?.scale;
  return typeof scale === 'number' && Number.isFinite(scale) && scale > 1.02;
}

export function installSafariZoomLock(
  doc: Document = document,
  win: Window = window,
): () => void {
  let lastTouchEndMs = 0;
  let startX = 0;
  let startY = 0;
  let activeSingleTouch = false;
  let resettingViewport = false;

  const preventDefault = (e: Event): void => {
    if (e.cancelable) {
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

  const resetViewportZoomIfNeeded = (): void => {
    resetScroll();
    if (!isZoomedIn(win) || resettingViewport) {
      return;
    }
    const meta = doc.querySelector?.('meta[name="viewport"]') as HTMLMetaElement | null;
    if (!meta || typeof meta.getAttribute !== 'function' || typeof meta.setAttribute !== 'function') {
      return;
    }
    const original = meta.getAttribute('content');
    if (!original) {
      return;
    }
    resettingViewport = true;
    const nudged = /maximum-scale\s*=/.test(original)
      ? original.replace(/maximum-scale\s*=\s*[\d.]+/, 'maximum-scale=1.0001')
      : `${original}, maximum-scale=1.0001`;
    meta.setAttribute('content', nudged);

    const restore = (): void => {
      meta.setAttribute('content', original);
      resetScroll();
      resettingViewport = false;
    };

    if (typeof win.requestAnimationFrame === 'function') {
      win.requestAnimationFrame(restore);
    } else if (typeof win.setTimeout === 'function') {
      win.setTimeout(restore, 50);
    } else {
      restore();
    }
  };

  const onGestureStart = (e: Event): void => {
    if (isZoomedIn(win)) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }
  };

  const onGestureChange = (e: Event): void => {
    const scale = (e as Event & { scale?: number }).scale;
    if (isZoomedIn(win) && typeof scale === 'number' && scale < 1) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }
  };

  const onGestureEnd = (e: Event): void => {
    if (isZoomedIn(win)) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }
  };

  const onTouchStart = (e: TouchEvent): void => {
    if (e.touches && e.touches.length > 1) {
      // Allow dual-thumb gameplay inside #mobile-controls-root and pinch-out escape if already zoomed in.
      if (!isInsideMobileControls(e.target) && !isZoomedIn(win) && e.cancelable) {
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
      if (isZoomedIn(win)) {
        resetViewportZoomIfNeeded();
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

  doc.addEventListener('gesturestart', onGestureStart, { passive: false });
  doc.addEventListener('gesturechange', onGestureChange, { passive: false });
  doc.addEventListener('gestureend', onGestureEnd, { passive: false });
  doc.addEventListener('dblclick', preventDefault, { passive: false });
  doc.addEventListener('touchstart', onTouchStart, { passive: false });
  doc.addEventListener('touchend', onTouchEnd, { passive: false });
  win.addEventListener('wheel', onWheel, { passive: false });
  win.addEventListener('pageshow', resetViewportZoomIfNeeded);
  win.addEventListener('orientationchange', resetViewportZoomIfNeeded);
  win.visualViewport?.addEventListener('resize', resetScroll);

  if (isZoomedIn(win)) {
    resetViewportZoomIfNeeded();
  }

  return () => {
    doc.removeEventListener('gesturestart', onGestureStart);
    doc.removeEventListener('gesturechange', onGestureChange);
    doc.removeEventListener('gestureend', onGestureEnd);
    doc.removeEventListener('dblclick', preventDefault);
    doc.removeEventListener('touchstart', onTouchStart);
    doc.removeEventListener('touchend', onTouchEnd);
    win.removeEventListener('wheel', onWheel);
    win.removeEventListener('pageshow', resetViewportZoomIfNeeded);
    win.removeEventListener('orientationchange', resetViewportZoomIfNeeded);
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
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      tryLockNativeLandscape();
      return;
    }
    const target = el as HTMLElement & {
      requestFullscreen?: () => Promise<void>;
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (typeof target.requestFullscreen === 'function') {
      void target
        .requestFullscreen()
        .then(() => tryLockNativeLandscape())
        .catch(() => {});
    } else if (typeof target.webkitRequestFullscreen === 'function') {
      const res = target.webkitRequestFullscreen();
      if (res && typeof (res as Promise<void>).then === 'function') {
        void (res as Promise<void>)
          .then(() => tryLockNativeLandscape())
          .catch(() => {});
      } else {
        tryLockNativeLandscape();
      }
    }
  } catch {
    // Unsupported or blocked by browser policy.
  }
}
