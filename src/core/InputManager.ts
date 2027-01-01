import type { LoadoutPair, PlayerInputFrame, WeaponId } from './Types.ts';
import { DEFAULT_LOADOUT } from '../shared/Protocol.ts';

export class InputManager {
  private canvas: HTMLCanvasElement;
  private keys = new Set<string>();
  private mouseLeft = false;
  private mouseRight = false;
  private yawDelta = 0;
  private pitchDelta = 0;
  private pendingReload = false;
  private pendingInspect = false;
  private pendingMelee = false;
  private pendingJump = false;
  private pendingSwitch: WeaponId | null = null;
  private locked = false;
  private lastUnlockTime = 0;
  private sensitivity = 1.0;
  private adsSensScale = 1.0;
  private invertY = false;
  private activeWeaponGetter: () => WeaponId;
  private loadoutGetter: () => LoadoutPair;
  private lockListeners = new Set<(locked: boolean) => void>();
  private fireClickListeners = new Set<() => void>();
  private allowLock = false;

  // Touch / Mobile Controls State
  private touchMode = false;
  private touchMoveX = 0; // -1 left .. +1 right
  private touchMoveY = 0; // -1 forward .. +1 backward
  private touchFire = false;
  private touchAds = false;
  private touchCrouch = false;
  private touchJumpHeld = false;
  private touchAutoFireEnabled = true;
  private touchAutoFireHeld = false;

  constructor(
    canvas: HTMLCanvasElement,
    activeWeaponGetter: () => WeaponId,
    loadoutGetter: () => LoadoutPair = () => DEFAULT_LOADOUT,
  ) {
    this.canvas = canvas;
    this.activeWeaponGetter = activeWeaponGetter;
    this.loadoutGetter = loadoutGetter;
    this.bindEvents();
  }

  setTouchMode(enabled: boolean): void {
    this.touchMode = enabled;
    if (!enabled) this.resetTouchState();
  }

  isTouchMode(): boolean {
    return this.touchMode;
  }

  setSensitivity(value: number): void {
    this.sensitivity = Math.max(0.2, Math.min(3.5, value));
  }

  setInvertY(invert: boolean): void {
    this.invertY = invert;
  }

  setAdsSensitivityScale(scale: number): void {
    this.adsSensScale = Math.max(0.25, Math.min(1.0, Number.isFinite(scale) ? scale : 1.0));
  }

  setAllowPointerLock(allow: boolean): void {
    this.allowLock = allow;
    if (!allow && typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  isLocked(): boolean {
    return this.touchMode ? true : this.locked;
  }

  isTabHeld(): boolean {
    return this.keys.has('Tab');
  }

  onLockChange(cb: (locked: boolean) => void): () => void {
    this.lockListeners.add(cb);
    return () => this.lockListeners.delete(cb);
  }

  onFirePress(cb: () => void): () => void {
    this.fireClickListeners.add(cb);
    return () => this.fireClickListeners.delete(cb);
  }

  // --- Touch Control API ---
  setTouchMove(x: number, y: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  addTouchLookDelta(dx: number, dy: number): void {
    const scale = 0.0044 * this.sensitivity * this.adsSensScale;
    this.yawDelta -= dx * scale;
    this.pitchDelta -= dy * scale * (this.invertY ? -1 : 1);
  }

  setTouchFire(held: boolean): void {
    if (held && !this.touchFire) {
      for (const cb of this.fireClickListeners) cb();
    }
    this.touchFire = held;
  }

  setTouchAds(held: boolean): void {
    this.touchAds = held;
  }

  isTouchAdsActive(): boolean {
    return this.touchAds;
  }

  toggleTouchAds(): boolean {
    this.touchAds = !this.touchAds;
    return this.touchAds;
  }

  setTouchCrouch(held: boolean): void {
    this.touchCrouch = held;
  }

  setTouchJumpHeld(held: boolean): void {
    if (held && !this.touchJumpHeld) {
      this.pendingJump = true;
    }
    this.touchJumpHeld = held;
  }

  /** Mobile auto-fire option: when enabled, the engine fires automatically while an enemy is under the crosshair. */
  setTouchAutoFireEnabled(enabled: boolean): void {
    this.touchAutoFireEnabled = enabled;
    if (!enabled) this.touchAutoFireHeld = false;
  }

  isTouchAutoFireEnabled(): boolean {
    return this.touchMode && this.touchAutoFireEnabled;
  }

  setTouchAutoFireHeld(held: boolean): void {
    this.touchAutoFireHeld = held && this.touchAutoFireEnabled;
  }

  triggerReload(): void {
    this.pendingReload = true;
  }

  triggerMelee(): void {
    this.pendingMelee = true;
  }

  triggerWeaponSwitch(id: WeaponId): void {
    this.pendingSwitch = id;
  }

  resetTouchState(): void {
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchFire = false;
    this.touchAds = false;
    this.touchCrouch = false;
    this.touchJumpHeld = false;
    this.touchAutoFireHeld = false;
  }

  requestPointerLock(): void {
    if (this.touchMode || !this.allowLock) return;
    if (document.pointerLockElement === this.canvas) return;
    if (performance.now() - this.lastUnlockTime < 220) return;
    try {
      const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Ignore transient browser lock rejections.
        });
      }
    } catch {
      // Ignore if environment disallows pointer lock.
    }
  }

  exitPointerLock(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  /** Consumes accumulated mouse/touch delta on every render frame (decoupled from fixed physics & hitstop). */
  consumeLookDelta(): { yawDelta: number; pitchDelta: number } {
    const out = { yawDelta: this.yawDelta, pitchDelta: this.pitchDelta };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return out;
  }

  sampleFrame(): PlayerInputFrame {
    const kbForward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const kbRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const touchForward = -this.touchMoveY;
    const touchRight = this.touchMoveX;
    const touchSprint = touchForward > 0.78 && Math.hypot(touchForward, touchRight) > 0.8;

    const forward = Math.max(-1, Math.min(1, kbForward + touchForward));
    const right = Math.max(-1, Math.min(1, kbRight + touchRight));

    const frame: PlayerInputFrame = {
      forward,
      right,
      jump: this.pendingJump || this.keys.has('Space') || this.touchJumpHeld,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || touchSprint,
      crouch: this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.touchCrouch,
      fire: (this.mouseLeft && this.locked) || this.touchFire || this.touchAutoFireHeld,
      ads: (this.mouseRight && this.locked) || this.touchAds,
      reload: this.pendingReload,
      inspect: this.pendingInspect,
      melee: this.pendingMelee,
      weaponSwitch: this.pendingSwitch,
      yawDelta: this.yawDelta,
      pitchDelta: this.pitchDelta,
    };

    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.pendingReload = false;
    this.pendingInspect = false;
    this.pendingMelee = false;
    this.pendingJump = false;
    this.pendingSwitch = null;
    return frame;
  }

  resetState(): void {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.resetTouchState();
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.pendingReload = false;
    this.pendingInspect = false;
    this.pendingMelee = false;
    this.pendingJump = false;
    this.pendingSwitch = null;
    this.adsSensScale = 1.0;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.allowLock) return;
    if (['Space', 'ControlLeft', 'ControlRight', 'Tab'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.code === 'Space' && !e.repeat) {
      this.pendingJump = true;
    }
    if (e.code === 'KeyR' && !e.repeat) {
      this.pendingReload = true;
    }
    if (e.code === 'KeyF' && !e.repeat) {
      this.pendingInspect = true;
    }
    if ((e.code === 'KeyV' || e.code === 'KeyE') && !e.repeat) {
      this.pendingMelee = true;
    }
    if (e.code === 'Digit1' && !e.repeat) {
      this.pendingSwitch = this.loadoutGetter()[0];
    } else if (e.code === 'Digit2' && !e.repeat) {
      this.pendingSwitch = this.loadoutGetter()[1];
    } else if (e.code === 'KeyQ' && !e.repeat) {
      const pair = this.loadoutGetter();
      this.pendingSwitch = this.activeWeaponGetter() === pair[0] ? pair[1] : pair[0];
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.locked) return;
    const scale = 0.0021 * this.sensitivity * this.adsSensScale;
    this.yawDelta -= e.movementX * scale;
    this.pitchDelta -= e.movementY * scale * (this.invertY ? -1 : 1);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.allowLock || this.touchMode) return;
    if (!this.locked) return;
    if (e.button === 0) {
      this.mouseLeft = true;
      for (const cb of this.fireClickListeners) cb();
    }
    if (e.button === 2) {
      this.mouseRight = true;
    }
    if (e.button === 1) {
      e.preventDefault();
      this.pendingMelee = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseLeft = false;
    if (e.button === 2) this.mouseRight = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.allowLock || !this.locked || this.touchMode) return;
    e.preventDefault();
    const pair = this.loadoutGetter();
    this.pendingSwitch = this.activeWeaponGetter() === pair[0] ? pair[1] : pair[0];
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.allowLock) e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    const nowLocked = document.pointerLockElement === this.canvas;
    if (this.locked && !nowLocked) {
      this.lastUnlockTime = performance.now();
      this.resetState();
    }
    this.locked = nowLocked;
    for (const cb of this.lockListeners) cb(this.locked);
  };

  private onBlur = (): void => {
    this.resetState();
  };

  private bindEvents(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  dispose(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }
}
