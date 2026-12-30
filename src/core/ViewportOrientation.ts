import { isTouchDevice } from './isMobile.ts';

export const VIEWPORT_CHANGE_EVENT = 'brickshot:viewportchange';

export interface LogicalViewportSize {
  width: number;
  height: number;
  physicalWidth: number;
  physicalHeight: number;
  rotated: boolean;
}

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const DEFAULT_DESKTOP_WIDTH = 1280;
const DEFAULT_DESKTOP_HEIGHT = 720;
const ORIENTATION_SYNC_DELAY_MS = 140;

export function getPhysicalViewportSize(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
): { width: number; height: number } {
  if (!win) {
    return { width: DEFAULT_DESKTOP_WIDTH, height: DEFAULT_DESKTOP_HEIGHT };
  }
  const vv = win.visualViewport;
  const zoomed = typeof vv?.scale === 'number' && Number.isFinite(vv.scale) && vv.scale > 1.02;
  const rawW = !zoomed && typeof vv?.width === 'number' && vv.width > 0 ? vv.width : win.innerWidth;
  const rawH = !zoomed && typeof vv?.height === 'number' && vv.height > 0 ? vv.height : win.innerHeight;
  return {
    width: Math.max(1, Math.round(rawW || DEFAULT_DESKTOP_WIDTH)),
    height: Math.max(1, Math.round(rawH || DEFAULT_DESKTOP_HEIGHT)),
  };
}

export function shouldForceLandscape(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
  touchOverride?: boolean,
): boolean {
  if (!win) return false;
  const touch = touchOverride ?? isTouchDevice();
  if (!touch) return false;
  const phys = getPhysicalViewportSize(win);
  return phys.height > phys.width;
}

export function isForcedLandscapeActive(
  doc?: Document,
  win?: Window,
): boolean {
  const d = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (d?.documentElement?.classList && typeof d.documentElement.classList.contains === 'function') {
    return d.documentElement.classList.contains('force-landscape');
  }
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  return w ? shouldForceLandscape(w) : false;
}

export function getLogicalViewportSize(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
  doc?: Document,
): LogicalViewportSize {
  if (!win) {
    return {
      width: DEFAULT_DESKTOP_WIDTH,
      height: DEFAULT_DESKTOP_HEIGHT,
      physicalWidth: DEFAULT_DESKTOP_WIDTH,
      physicalHeight: DEFAULT_DESKTOP_HEIGHT,
      rotated: false,
    };
  }
  const phys = getPhysicalViewportSize(win);
  const rotated = isForcedLandscapeActive(doc, win);
  return {
    width: rotated ? phys.height : phys.width,
    height: rotated ? phys.width : phys.height,
    physicalWidth: phys.width,
    physicalHeight: phys.height,
    rotated,
  };
}

/**
 * Transforms physical screen pointer deltas into the rotated #app coordinate space.
 * CSS `transform: rotate(90deg)` rotates local +X onto screen +Y (down) and local +Y onto screen -X (left),
 * so its inverse maps (dx, dy) -> (dy, -dx).
 */
export function mapPointerDeltaToLogical(
  dx: number,
  dy: number,
  rotated: boolean,
): { dx: number; dy: number } {
  if (!rotated) {
    return { dx, dy };
  }
  return { dx: dy === 0 ? 0 : dy, dy: dx === 0 ? 0 : -dx };
}

/**
 * Transforms a physical viewport client coordinate inside a bounding rect into the element's
 * local unrotated coordinate space when #app is rotated +90deg clockwise.
 */
export function mapClientPointInRectToLogical(
  clientX: number,
  clientY: number,
  rect: RectLike,
  rotated: boolean,
): { x: number; y: number; width: number; height: number } {
  if (!rotated) {
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
  }
  return {
    x: clientY - rect.top,
    y: rect.right - clientX,
    width: rect.height,
    height: rect.width,
  };
}

export function tryLockNativeLandscape(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
): void {
  if (!win) return;
  try {
    const orientation = (win.screen as { orientation?: { lock?: (mode: string) => Promise<void> } } | undefined)
      ?.orientation;
    const result = orientation?.lock?.('landscape');
    if (result && typeof result.catch === 'function') {
      void result.catch(() => {});
    }
  } catch {
    // Unsupported on iOS Safari or when outside fullscreen.
  }
}

export function installLandscapeLock(
  doc: Document = document,
  win: Window = window,
  options?: { isTouch?: () => boolean },
): () => void {
  let lastForced: boolean | null = null;
  let lastW = 0;
  let lastH = 0;
  let orientationTimer: number | ReturnType<typeof setTimeout> | null = null;

  const sync = (emitIfChanged: boolean): void => {
    const phys = getPhysicalViewportSize(win);
    const touch = options?.isTouch ? options.isTouch() : isTouchDevice();
    const forced = touch && phys.height > phys.width;
    const rootEl = doc.documentElement;

    rootEl.classList.toggle('force-landscape', forced);
    if (forced) {
      rootEl.style.setProperty('--vp-w', `${phys.height}px`);
      rootEl.style.setProperty('--vp-h', `${phys.width}px`);
    } else {
      rootEl.style.removeProperty('--vp-w');
      rootEl.style.removeProperty('--vp-h');
    }

    const changed = forced !== lastForced || phys.width !== lastW || phys.height !== lastH;
    if (changed) {
      lastForced = forced;
      lastW = phys.width;
      lastH = phys.height;
      try {
        win.scrollTo?.(0, 0);
      } catch {
        // Ignore environments without scrollTo.
      }
      if (emitIfChanged && typeof Event === 'function' && typeof win.dispatchEvent === 'function') {
        win.dispatchEvent(new Event(VIEWPORT_CHANGE_EVENT));
      }
    }
  };

  const clearTimer = (): void => {
    if (orientationTimer === null) return;
    if (typeof win.clearTimeout === 'function') {
      win.clearTimeout(orientationTimer as number);
    } else {
      clearTimeout(orientationTimer as ReturnType<typeof setTimeout>);
    }
    orientationTimer = null;
  };

  const onResize = (): void => {
    sync(true);
  };

  const onOrientationChange = (): void => {
    sync(true);
    clearTimer();
    const schedule = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
    orientationTimer = schedule(() => {
      orientationTimer = null;
      sync(true);
    }, ORIENTATION_SYNC_DELAY_MS);
  };

  sync(false);
  win.addEventListener('resize', onResize);
  win.visualViewport?.addEventListener('resize', onResize);
  win.addEventListener('orientationchange', onOrientationChange);

  return () => {
    clearTimer();
    win.removeEventListener('resize', onResize);
    win.visualViewport?.removeEventListener('resize', onResize);
    win.removeEventListener('orientationchange', onOrientationChange);
  };
}
