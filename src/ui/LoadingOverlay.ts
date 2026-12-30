export type LoadingOverlayMode = 'full' | 'map';

export interface LoadingShowOptions {
  title: string;
  subtitle?: string;
  detail?: string;
  progress?: number;
  mode?: LoadingOverlayMode;
  badge?: string;
}

const LOADING_TIPS: readonly string[] = [
  'Recoge los cubos brillantes al eliminar enemigos para evolucionar tu arma hasta Nv. 4.',
  'Pulsa Shift + C para hacer slide táctico y Espacio para un slide-cancel rápido.',
  'Los disparos a la cabeza infligen daño crítico y marcan un hitmarker dorado.',
  'En el mapa del barco, mantente bajo techo durante la lluvia para ángulos de emboscada.',
  'Puedes cambiar tu equipo (A / D) y tu armamento en cualquier momento desde el menú.',
];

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
  private titleEl: HTMLElement | null = null;
  private badgeEl: HTMLElement | null = null;
  private subtitleEl: HTMLElement | null = null;
  private detailEl: HTMLElement | null = null;
  private pctEl: HTMLElement | null = null;
  private barFillEl: HTMLElement | null = null;
  private tipEl: HTMLElement | null = null;

  private visible = false;
  private progress = 0;
  private mode: LoadingOverlayMode = 'full';
  private title = 'BRICKSHOT';
  private detail = 'Iniciando...';
  private tipCursor = 0;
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
      el.setAttribute('aria-live', 'polite');
      (container ?? document.body).appendChild(el);
      this.root = el;
    }

    if (!this.root.querySelector('.ls-card')) {
      this.root.innerHTML = `
        <div class="ls-kicker">BRICKSHOT // SISTEMA DE DESPLIEGUE</div>
        <div class="ls-card">
          <span class="ls-corner ls-corner-tl" aria-hidden="true"></span>
          <span class="ls-corner ls-corner-tr" aria-hidden="true"></span>
          <span class="ls-corner ls-corner-bl" aria-hidden="true"></span>
          <span class="ls-corner ls-corner-br" aria-hidden="true"></span>
          <div class="ls-head">
            <span class="ls-spinner" aria-hidden="true"></span>
            <div class="ls-head-copy">
              <div class="ls-title-row">
                <h2 class="ls-title">BRICKSHOT</h2>
                <span class="ls-badge">CARGANDO</span>
              </div>
              <div class="ls-sub">PREPARANDO MOTOR 3D</div>
            </div>
          </div>
          <div class="ls-bar-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="ls-bar-fill" style="width:0%"></div>
          </div>
          <div class="ls-meta">
            <span class="ls-detail">Iniciando...</span>
            <span class="ls-pct">0%</span>
          </div>
          <div class="ls-tip"></div>
        </div>
      `;
    }

    this.titleEl = this.root.querySelector('.ls-title');
    this.badgeEl = this.root.querySelector('.ls-badge');
    this.subtitleEl = this.root.querySelector('.ls-sub');
    this.detailEl = this.root.querySelector('.ls-detail');
    this.pctEl = this.root.querySelector('.ls-pct');
    this.barFillEl = this.root.querySelector('.ls-bar-fill');
    this.tipEl = this.root.querySelector('.ls-tip');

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

    if (this.titleEl) this.titleEl.textContent = this.title;
    if (this.badgeEl) {
      const badge = opts.badge ?? (this.mode === 'map' ? 'VISTA PREVIA' : 'CARGANDO');
      this.badgeEl.textContent = badge;
      this.badgeEl.style.display = badge ? '' : 'none';
    }
    if (this.subtitleEl) {
      this.subtitleEl.textContent = opts.subtitle ?? (this.mode === 'map' ? 'CAMBIANDO ESCENARIO' : 'PREPARANDO PARTIDA');
    }
    if (this.tipEl) {
      if (this.mode === 'full') {
        this.tipEl.textContent = LOADING_TIPS[this.tipCursor % LOADING_TIPS.length];
        this.tipCursor++;
      } else {
        this.tipEl.textContent = '';
      }
    }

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
    if (this.barFillEl) {
      this.barFillEl.style.width = `${this.progress}%`;
      const track = this.barFillEl.parentElement;
      if (track) track.setAttribute('aria-valuenow', String(this.progress));
    }
    if (this.pctEl) {
      const pctText = `${this.progress}%`;
      if (this.pctEl.textContent !== pctText) this.pctEl.textContent = pctText;
    }
    if (this.detailEl && this.detailEl.textContent !== this.detail) {
      this.detailEl.textContent = this.detail;
    }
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
