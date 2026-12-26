import type { Vec3, WeaponId } from '../core/Types.ts';

const DEG_TO_RAD = Math.PI / 180;
const MAX_SEED = 2147483647;

export interface RecoilStep {
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
}

export interface WeaponRecoilSpec {
  pattern: RecoilStep[];
  recoveryDelaySec: number;
  recoverySpeed: number;
  resetSec: number;
}

export const RECOIL_SPECS: Record<WeaponId, WeaponRecoilSpec> = {
  pistol: {
    pattern: [
      { yawDeg: 0.0, pitchDeg: 0.55, rollDeg: 0.45 },
      { yawDeg: 0.16, pitchDeg: 0.72, rollDeg: -0.5 },
      { yawDeg: -0.18, pitchDeg: 0.85, rollDeg: 0.6 },
      { yawDeg: 0.24, pitchDeg: 0.92, rollDeg: -0.65 },
      { yawDeg: -0.28, pitchDeg: 0.98, rollDeg: 0.7 },
      { yawDeg: 0.20, pitchDeg: 1.02, rollDeg: -0.55 },
      { yawDeg: -0.16, pitchDeg: 0.95, rollDeg: 0.5 },
      { yawDeg: 0.12, pitchDeg: 0.90, rollDeg: -0.45 },
    ],
    recoveryDelaySec: 0.12,
    recoverySpeed: 9.5,
    resetSec: 0.65,
  },
  blaster: {
    pattern: [
      { yawDeg: 0.0, pitchDeg: 1.15, rollDeg: 1.1 },
      { yawDeg: 0.25, pitchDeg: 1.38, rollDeg: -1.15 },
      { yawDeg: -0.32, pitchDeg: 1.55, rollDeg: 1.2 },
      { yawDeg: 0.38, pitchDeg: 1.62, rollDeg: -1.25 },
      { yawDeg: -0.26, pitchDeg: 1.52, rollDeg: 1.0 },
      { yawDeg: 0.18, pitchDeg: 1.48, rollDeg: -0.95 },
    ],
    recoveryDelaySec: 0.18,
    recoverySpeed: 7.5,
    resetSec: 0.85,
  },
  rifle: {
    pattern: [
      { yawDeg: 0.0, pitchDeg: 1.85, rollDeg: 1.6 },
      { yawDeg: 0.38, pitchDeg: 2.15, rollDeg: -1.8 },
      { yawDeg: -0.44, pitchDeg: 2.30, rollDeg: 1.85 },
      { yawDeg: 0.28, pitchDeg: 2.05, rollDeg: -1.5 },
    ],
    recoveryDelaySec: 0.24,
    recoverySpeed: 6.8,
    resetSec: 1.0,
  },
  sword: {
    pattern: [{ yawDeg: 0, pitchDeg: 0.25, rollDeg: 2.4 }],
    recoveryDelaySec: 0.08,
    recoverySpeed: 14.0,
    resetSec: 0.45,
  },
};

function weaponHash(id: WeaponId): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) % MAX_SEED;
  }
  return h;
}

/** Deterministic Park-Miller PRNG in [0, 1). */
export function random01(seed: number): number {
  let v = Math.floor(Math.abs(seed)) % MAX_SEED;
  if (v <= 0) v += MAX_SEED - 1;
  v = (v * 48271) % MAX_SEED;
  return v / MAX_SEED;
}

export function createShotSeed(weaponId: WeaponId, fireSeq: number, shotIndex = 0): number {
  const seq = Number.isFinite(fireSeq) ? Math.floor(fireSeq) : 0;
  return weaponHash(weaponId) + seq * 8191 + shotIndex * 131071;
}

export interface AppliedRecoilKick {
  pitchRad: number;
  yawRad: number;
  rollRad: number;
}

/**
 * Learnable deterministic recoil pattern controller with delayed smooth recovery
 * (inspired by Valorant / CoD / Apex). Pure math — zero Three.js dependency.
 */
export class RecoilController {
  private shotIndex = 0;
  private timeSinceShot = 10;
  private lastWeapon: WeaponId = 'pistol';
  appliedPitch = 0;
  appliedYaw = 0;
  cameraRoll = 0;

  registerShot(weaponId: WeaponId, scale = 1.0): AppliedRecoilKick {
    const spec = RECOIL_SPECS[weaponId];
    if (weaponId !== this.lastWeapon || this.timeSinceShot > spec.resetSec) {
      this.shotIndex = 0;
      this.lastWeapon = weaponId;
    }

    const idx = Math.min(this.shotIndex, spec.pattern.length - 1);
    const step = spec.pattern[idx];
    this.shotIndex++;
    this.timeSinceShot = 0;

    const pitchRad = step.pitchDeg * DEG_TO_RAD * scale;
    const yawRad = step.yawDeg * DEG_TO_RAD * scale;
    const rollRad = step.rollDeg * DEG_TO_RAD * scale;

    this.appliedPitch += pitchRad;
    this.appliedYaw += yawRad;
    this.cameraRoll += rollRad * 0.55;

    return { pitchRad, yawRad, rollRad };
  }

  /**
   * Returns pitch/yaw recovery deltas to pull view back smoothly after the recovery delay.
   */
  update(dt: number, weaponId: WeaponId): { recoverPitch: number; recoverYaw: number } {
    this.timeSinceShot += dt;
    const spec = RECOIL_SPECS[weaponId];

    // Camera roll spring decays rapidly so vision always feels snappy.
    this.cameraRoll *= Math.exp(-dt * 15);
    if (Math.abs(this.cameraRoll) < 1e-5) this.cameraRoll = 0;

    if (this.timeSinceShot > spec.resetSec) {
      this.shotIndex = 0;
    }

    let recoverPitch = 0;
    let recoverYaw = 0;
    if (this.timeSinceShot >= spec.recoveryDelaySec) {
      const k = Math.min(1, spec.recoverySpeed * dt);
      recoverPitch = -this.appliedPitch * k;
      recoverYaw = -this.appliedYaw * k;
      this.appliedPitch += recoverPitch;
      this.appliedYaw += recoverYaw;
      if (Math.abs(this.appliedPitch) < 1e-5) this.appliedPitch = 0;
      if (Math.abs(this.appliedYaw) < 1e-5) this.appliedYaw = 0;
    }

    return { recoverPitch, recoverYaw };
  }

  reset(): void {
    this.shotIndex = 0;
    this.timeSinceShot = 10;
    this.appliedPitch = 0;
    this.appliedYaw = 0;
    this.cameraRoll = 0;
  }
}

function buildBasis(fwd: Vec3): { right: Vec3; up: Vec3 } {
  const helper: Vec3 = Math.abs(fwd.y) < 0.99 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  // right = normalize(fwd x helper)
  const rx = fwd.y * helper.z - fwd.z * helper.y;
  const ry = fwd.z * helper.x - fwd.x * helper.z;
  const rz = fwd.x * helper.y - fwd.y * helper.x;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  const right: Vec3 = { x: rx / rLen, y: ry / rLen, z: rz / rLen };

  // up = normalize(right x fwd)
  const ux = right.y * fwd.z - right.z * fwd.y;
  const uy = right.z * fwd.x - right.x * fwd.z;
  const uz = right.x * fwd.y - right.y * fwd.x;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  const up: Vec3 = { x: ux / uLen, y: uy / uLen, z: uz / uLen };
  return { right, up };
}

/**
 * Generates uniform-disk deterministic pellet/spread ray directions shared 1:1
 * between client tracers and authoritative server hit detection.
 */
export function generatePelletDirections(
  forward: Vec3,
  spreadDeg: number,
  pellets: number,
  seed: number,
): Vec3[] {
  const fLen = Math.hypot(forward.x, forward.y, forward.z) || 1;
  const fwd: Vec3 = { x: forward.x / fLen, y: forward.y / fLen, z: forward.z / fLen };
  const spreadRad = spreadDeg * DEG_TO_RAD;
  if (spreadRad <= 1e-6 && pellets === 1) {
    return [fwd];
  }

  const { right, up } = buildBasis(fwd);
  const dirs: Vec3[] = [];
  for (let i = 0; i < pellets; i++) {
    const angle = random01(seed + i * 7919) * Math.PI * 2;
    const radius = Math.sqrt(random01(seed + i * 7919 + 131071)) * spreadRad;
    const offR = Math.cos(angle) * radius;
    const offU = Math.sin(angle) * radius;
    const dx = fwd.x + right.x * offR + up.x * offU;
    const dy = fwd.y + right.y * offR + up.y * offU;
    const dz = fwd.z + right.z * offR + up.z * offU;
    const len = Math.hypot(dx, dy, dz) || 1;
    dirs.push({ x: dx / len, y: dy / len, z: dz / len });
  }
  return dirs;
}

/** Pure forward unit vector from yaw & pitch (yaw=0 looks along -Z). */
export function dirFromYawPitch(yaw: number, pitch: number): Vec3 {
  const cosP = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosP,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosP,
  };
}
