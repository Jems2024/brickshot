import type { PlayerInputFrame, WeaponId } from './Types.ts';

const WEAPON_KEYS: Record<string, WeaponId> = {
  Digit1: 'pistol',
  Digit2: 'blaster',
  Digit3: 'rifle',
  Digit4: 'sword',
};

const WEAPON_ORDER: WeaponId[] = ['pistol', 'blaster', 'rifle', 'sword'];

export class InputManager {
  private canvas: HTMLCanvasElement;
  private keys = new Set<string>();
  private mouseLeft = false;
  private mouseRight = false;
  private yawDelta = 0;
  private pitchDelta = 0;
  private pendingReload = false;
  private pendingInspect = false;
  private pendingJump = false;
  private pendingSwitch: WeaponId | null = null;
  private locked = false;
  private lastUnlockTime = 0;
  private sensitivity = 1.0;
  private activeWeaponGetter: () => WeaponId;
  private lockListeners = new Set<(locked: boolean) => void>();
  private fireClickListeners = new Set<() => void>();
  private allowLock = false;

  constructor(canvas: HTMLCanvasElement, activeWeaponGetter: () => WeaponId) {
    this.canvas = canvas;
    this.activeWeaponGetter = activeWeaponGetter;
    this.bindEvents();
  }

  setSensitivity(value: number): void {
    this.sensitivity = Math.max(0.2, Math.min(3.5, value));
  }

  setAllowPointerLock(allow: boolean): void {
    this.allowLock = allow;
    if (!allow && document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  isLocked(): boolean {
    return this.locked;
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

  requestPointerLock(): void {
    if (!this.allowLock) return;
    if (document.pointerLockElement === this.canvas) return;
    // Brief cooldown avoids browser SecurityError immediately after pressing ESC.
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
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  /** Consumes accumulated mouse delta on every render frame (decoupled from fixed physics & hitstop). */
  consumeLookDelta(): { yawDelta: number; pitchDelta: number } {
    const out = { yawDelta: this.yawDelta, pitchDelta: this.pitchDelta };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return out;
  }

  sampleFrame(): PlayerInputFrame {
    const forward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const right = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const frame: PlayerInputFrame = {
      forward,
      right,
      jump: this.pendingJump || this.keys.has('Space'),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      crouch: this.keys.has('KeyC') || this.keys.has('ControlLeft'),
      fire: this.mouseLeft && this.locked,
      ads: this.mouseRight && this.locked,
      reload: this.pendingReload,
      inspect: this.pendingInspect,
      weaponSwitch: this.pendingSwitch,
      yawDelta: this.yawDelta,
      pitchDelta: this.pitchDelta,
    };

    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.pendingReload = false;
    this.pendingInspect = false;
    this.pendingJump = false;
    this.pendingSwitch = null;
    return frame;
  }

  resetState(): void {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.pendingReload = false;
    this.pendingInspect = false;
    this.pendingJump = false;
    this.pendingSwitch = null;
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
    const weapon = WEAPON_KEYS[e.code];
    if (weapon && !e.repeat) {
      this.pendingSwitch = weapon;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.locked) return;
    const scale = 0.0021 * this.sensitivity;
    this.yawDelta -= e.movementX * scale;
    this.pitchDelta -= e.movementY * scale;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.allowLock) return;
    if (!this.locked) {
      return;
    }
    if (e.button === 0) {
      this.mouseLeft = true;
      for (const cb of this.fireClickListeners) cb();
    }
    if (e.button === 2) {
      this.mouseRight = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseLeft = false;
    if (e.button === 2) this.mouseRight = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.allowLock || !this.locked) return;
    e.preventDefault();
    const cur = WEAPON_ORDER.indexOf(this.activeWeaponGetter());
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = (cur + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.pendingSwitch = WEAPON_ORDER[next];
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
