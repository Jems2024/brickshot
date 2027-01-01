import { menuLogo } from './MenuIcons.ts';

export type LoadingOverlayMode = 'full' | 'map';

export interface LoadingShowOptions {
  title: string;
  subtitle?: string;
  detail?: string;
  progress?: number;
  mode?: LoadingOverlayMode;
  badge?: string;
}

function clampProgress(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

/**
 * Lightweight zero-backdrop-filter loading screen covering initial engine boot,
 * live map preview switching, match deployment, online joins, and return to menu.
 */
export class LoadingOverlay {
  private root: HTMLElement | null = null;
  private visible = false;
  private progress = 0;
  private mode: LoadingOverlayMode = 'full';
  private title = 'BRICKSHOT';
  private detail = 'Iniciando...';
  private hideTimer: number | null = null;

  constructor(container?: HTMLElement | null) {
    if (typeof document === 'undefined') return;

    const existing = document.getElementById('loading-root');
    if (existing) {
      this.root = existing;
    } else {
      const el = document.createElement('div');
      el.id = 'loading-root';
      el.className = 'ls-overlay ls-mode-full hidden';
      el.setAttribute('role', 'progressbar');
      el.setAttribute('aria-label', 'Cargando BRICKSHOT');
      el.innerHTML = `<div class="ls-logo" aria-hidden="true">${menuLogo}<span>BRICK<b>SHOT</b></span></div>`;
      (container ?? document.body).appendChild(el);
      this.root = el;
    }

    this.visible = !this.root.classList.contains('hidden');
  }

  static async waitForPaint(): Promise<void> {
    if (typeof requestAnimationFrame !== 'function') return;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
  }

  show(opts: LoadingShowOptions): void {
    if (this.hideTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }

    this.mode = opts.mode ?? 'full';
    this.title = opts.title;
    this.progress = clampProgress(opts.progress ?? 0);
    this.detail = opts.detail ?? 'Cargando...';
    this.visible = true;

    if (!this.root) return;

    this.root.classList.remove('hidden', 'is-fading', 'ls-mode-full', 'ls-mode-map');
    this.root.classList.add(this.mode === 'map' ? 'ls-mode-map' : 'ls-mode-full');

    this.applyProgressDom();
  }

  setProgress(progress: number, detail?: string): void {
    this.progress = clampProgress(progress);
    if (detail !== undefined) {
      this.detail = detail;
    }
    this.applyProgressDom();
  }

  private applyProgressDom(): void {
    // Retain meaningful loading state for assistive technology without visual counters.
    if (!this.root) return;
    this.root.setAttribute('aria-valuenow', String(this.progress));
    this.root.setAttribute('aria-valuetext', [this.title, this.detail, `${this.progress}%`].filter(Boolean).join(' · '));
  }

  hide(immediate = false): void {
    if (this.hideTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.visible = false;

    if (!this.root) return;
    if (immediate || typeof window === 'undefined') {
      this.root.classList.remove('is-fading');
      this.root.classList.add('hidden');
      return;
    }

    this.root.classList.add('is-fading');
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = null;
      if (!this.visible && this.root) {
        this.root.classList.remove('is-fading');
        this.root.classList.add('hidden');
      }
    }, 200);
  }

  isVisible(): boolean {
    return this.visible;
  }

  getProgress(): number {
    return this.progress;
  }

  getMode(): LoadingOverlayMode {
    return this.mode;
  }

  getTitle(): string {
    return this.title;
  }

  getDetail(): string {
    return this.detail;
  }
}
