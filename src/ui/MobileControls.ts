import type { InputManager } from '../core/InputManager.ts';

const AUTO_FIRE_STORAGE_KEY = 'brickshot_autofire_v1';

export function loadAutoFirePref(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_FIRE_STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function saveAutoFirePref(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_FIRE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors (private mode).
  }
}

/**
 * Zero-churn multi-touch FPS controls for phones & tablets:
 * - Left floating analog thumbstick (auto-sprint when pushed past 80%).
 * - Right open-area drag-to-aim look pad.
 * - Ergonomic right-thumb buttons: Fire (also tracks aim drag while firing!),
 *   ADS toggle, Jump, Crouch/Slide, Reload.
 */
export class MobileControls {
  private root: HTMLElement;
  private input: InputManager;
  private onUnlockAudio: () => void;
  private onAutoFireChange?: (enabled: boolean) => void;

  private joyZone!: HTMLElement;
  private joyBase!: HTMLElement;
  private joyKnob!: HTMLElement;
  private lookZone!: HTMLElement;
  private btnFire!: HTMLButtonElement;
  private btnAds!: HTMLButtonElement;
  private btnJump!: HTMLButtonElement;
  private btnSlide!: HTMLButtonElement;
  private btnReload!: HTMLButtonElement;
  private btnAuto!: HTMLButtonElement;

  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private readonly joyRadius = 46;

  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;

  private firePointerId: number | null = null;
  private fireLastX = 0;
  private fireLastY = 0;

  private jumpPointerId: number | null = null;
  private slidePointerId: number | null = null;

  constructor(
    root: HTMLElement,
    input: InputManager,
    onUnlockAudio: () => void,
    onAutoFireChange?: (enabled: boolean) => void,
  ) {
    this.root = root;
    this.input = input;
    this.onUnlockAudio = onUnlockAudio;
    this.onAutoFireChange = onAutoFireChange;
    this.render();
    this.bindEvents();
    this.applyAutoFire(loadAutoFirePref());
  }

  syncAutoFireState(enabled: boolean): void {
    this.applyAutoFire(enabled);
  }

  private applyAutoFire(enabled: boolean): void {
    this.input.setTouchAutoFireEnabled(enabled);
    this.btnAuto.classList.toggle('on', enabled);
    this.btnAuto.textContent = enabled ? 'AUTO: SÍ' : 'AUTO: NO';
    this.btnAuto.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="mc-rotate-hint">Gira el móvil en horizontal para mejor experiencia</div>
      <div class="mc-joy-zone" id="mc-joy-zone">
        <div class="mc-joy-base" id="mc-joy-base">
          <div class="mc-joy-knob" id="mc-joy-knob"></div>
        </div>
      </div>
      <div class="mc-look-zone" id="mc-look-zone"></div>
      <button type="button" class="mc-btn mc-auto" id="mc-auto" aria-label="Auto disparo">AUTO: SÍ</button>
      <div class="mc-actions">
        <button type="button" class="mc-btn mc-reload" id="mc-reload" aria-label="Recargar">R</button>
        <button type="button" class="mc-btn mc-ads" id="mc-ads" aria-label="Apuntar">MIRA</button>
        <button type="button" class="mc-btn mc-jump" id="mc-jump" aria-label="Saltar">▲</button>
        <button type="button" class="mc-btn mc-slide" id="mc-slide" aria-label="Deslizar">SLD</button>
        <button type="button" class="mc-btn mc-fire" id="mc-fire" aria-label="Disparar">FIRE</button>
      </div>
    `;

    this.joyZone = this.root.querySelector('#mc-joy-zone')!;
    this.joyBase = this.root.querySelector('#mc-joy-base')!;
    this.joyKnob = this.root.querySelector('#mc-joy-knob')!;
    this.lookZone = this.root.querySelector('#mc-look-zone')!;
    this.btnFire = this.root.querySelector('#mc-fire')!;
    this.btnAds = this.root.querySelector('#mc-ads')!;
    this.btnJump = this.root.querySelector('#mc-jump')!;
    this.btnSlide = this.root.querySelector('#mc-slide')!;
    this.btnReload = this.root.querySelector('#mc-reload')!;
    this.btnAuto = this.root.querySelector('#mc-auto')!;
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    if (!visible) this.reset();
  }

  syncAdsState(active: boolean): void {
    this.btnAds.classList.toggle('active', active);
  }

  reset(): void {
    this.joyPointerId = null;
    this.lookPointerId = null;
    this.firePointerId = null;
    this.jumpPointerId = null;
    this.slidePointerId = null;
    this.joyBase.classList.remove('active');
    this.joyKnob.style.transform = 'translate3d(0px, 0px, 0)';
    this.btnFire.classList.remove('active');
    this.btnAds.classList.remove('active');
    this.btnJump.classList.remove('active');
    this.btnSlide.classList.remove('active');
    this.input.resetTouchState();
  }

  private bindEvents(): void {
    // --- Floating Virtual Left Thumbstick ---
    this.joyZone.addEventListener('pointerdown', (e) => {
      if (this.joyPointerId !== null) return;
      e.preventDefault();
      this.onUnlockAudio();
      this.joyPointerId = e.pointerId;
      this.joyZone.setPointerCapture(e.pointerId);
      const rect = this.joyZone.getBoundingClientRect();
      this.joyOriginX = e.clientX;
      this.joyOriginY = e.clientY;
      this.joyBase.style.left = `${e.clientX - rect.left}px`;
      this.joyBase.style.top = `${e.clientY - rect.top}px`;
      this.joyBase.classList.add('active');
      this.joyKnob.style.transform = 'translate3d(0px, 0px, 0)';
      this.input.setTouchMove(0, 0);
    });

    this.joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      let dx = e.clientX - this.joyOriginX;
      let dy = e.clientY - this.joyOriginY;
      const dist = Math.hypot(dx, dy);
      if (dist > this.joyRadius) {
        const s = this.joyRadius / dist;
        dx *= s;
        dy *= s;
      }
      this.joyKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      this.input.setTouchMove(dx / this.joyRadius, dy / this.joyRadius);
    });

    const releaseJoy = (e: PointerEvent): void => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joyBase.classList.remove('active');
      this.joyKnob.style.transform = 'translate3d(0px, 0px, 0)';
      this.input.setTouchMove(0, 0);
    };
    this.joyZone.addEventListener('pointerup', releaseJoy);
    this.joyZone.addEventListener('pointercancel', releaseJoy);

    // --- Right Open-Area Look Pad ---
    this.lookZone.addEventListener('pointerdown', (e) => {
      if (this.lookPointerId !== null) return;
      e.preventDefault();
      this.onUnlockAudio();
      this.lookPointerId = e.pointerId;
      this.lookZone.setPointerCapture(e.pointerId);
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
    });

    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.lookLastX;
      const dy = e.clientY - this.lookLastY;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.input.addTouchLookDelta(dx, dy);
    });

    const releaseLook = (e: PointerEvent): void => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
    };
    this.lookZone.addEventListener('pointerup', releaseLook);
    this.lookZone.addEventListener('pointercancel', releaseLook);

    // --- Fire Button (also allows dragging thumb to track targets while shooting!) ---
    this.btnFire.addEventListener('pointerdown', (e) => {
      if (this.firePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.onUnlockAudio();
      this.firePointerId = e.pointerId;
      this.btnFire.setPointerCapture(e.pointerId);
      this.fireLastX = e.clientX;
      this.fireLastY = e.clientY;
      this.btnFire.classList.add('active');
      this.input.setTouchFire(true);
    });

    this.btnFire.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.firePointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.fireLastX;
      const dy = e.clientY - this.fireLastY;
      this.fireLastX = e.clientX;
      this.fireLastY = e.clientY;
      this.input.addTouchLookDelta(dx * 0.85, dy * 0.85);
    });

    const releaseFire = (e: PointerEvent): void => {
      if (e.pointerId !== this.firePointerId) return;
      this.firePointerId = null;
      this.btnFire.classList.remove('active');
      this.input.setTouchFire(false);
    };
    this.btnFire.addEventListener('pointerup', releaseFire);
    this.btnFire.addEventListener('pointercancel', releaseFire);

    // --- ADS Toggle Button ---
    this.btnAds.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onUnlockAudio();
      const active = this.input.toggleTouchAds();
      this.btnAds.classList.toggle('active', active);
    });

    // --- Jump Button ---
    this.btnJump.addEventListener('pointerdown', (e) => {
      if (this.jumpPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.onUnlockAudio();
      this.jumpPointerId = e.pointerId;
      this.btnJump.setPointerCapture(e.pointerId);
      this.btnJump.classList.add('active');
      this.input.setTouchJumpHeld(true);
    });
    const releaseJump = (e: PointerEvent): void => {
      if (e.pointerId !== this.jumpPointerId) return;
      this.jumpPointerId = null;
      this.btnJump.classList.remove('active');
      this.input.setTouchJumpHeld(false);
    };
    this.btnJump.addEventListener('pointerup', releaseJump);
    this.btnJump.addEventListener('pointercancel', releaseJump);

    // --- Crouch / Slide Button ---
    this.btnSlide.addEventListener('pointerdown', (e) => {
      if (this.slidePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.onUnlockAudio();
      this.slidePointerId = e.pointerId;
      this.btnSlide.setPointerCapture(e.pointerId);
      this.btnSlide.classList.add('active');
      this.input.setTouchCrouch(true);
    });
    const releaseSlide = (e: PointerEvent): void => {
      if (e.pointerId !== this.slidePointerId) return;
      this.slidePointerId = null;
      this.btnSlide.classList.remove('active');
      this.input.setTouchCrouch(false);
    };
    this.btnSlide.addEventListener('pointerup', releaseSlide);
    this.btnSlide.addEventListener('pointercancel', releaseSlide);

    // --- Auto-Fire Toggle ---
    this.btnAuto.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onUnlockAudio();
      const next = !this.input.isTouchAutoFireEnabled();
      saveAutoFirePref(next);
      this.applyAutoFire(next);
      this.onAutoFireChange?.(next);
    });

    // --- Reload Button ---
    this.btnReload.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onUnlockAudio();
      this.input.triggerReload();
      this.input.setTouchAds(false);
      this.btnAds.classList.remove('active');
    });
  }

  dispose(): void {
    this.reset();
    this.root.innerHTML = '';
  }
}
