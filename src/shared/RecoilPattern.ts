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
  snap9: {
    pattern: [
      { yawDeg: 0.0, pitchDeg: 0.52, rollDeg: 0.42 },
      { yawDeg: 0.15, pitchDeg: 0.68, rollDeg: -0.46 },
      { yawDeg: -0.17, pitchDeg: 0.8, rollDeg: 0.55 },
      { yawDeg: 0.22, pitchDeg: 0.88, rollDeg: -0.6 },
      { yawDeg: -0.24, pitchDeg: 0.92, rollDeg: 0.62 },
      { yawDeg: 0.18, pitchDeg: 0.95, rollDeg: -0.5 },
    ],
    recoveryDelaySec: 0.12,
    recoverySpeed: 9.8,
    resetSec: 0.62,
  },
  eagle50: {
    pattern: [
      { yawDeg: 0.12, pitchDeg: 2.35, rollDeg: 1.9 },
      { yawDeg: -0.24, pitchDeg: 2.65, rollDeg: -2.1 },
      { yawDeg: 0.3, pitchDeg: 2.8, rollDeg: 2.2 },
    ],
    recoveryDelaySec: 0.2,
    recoverySpeed: 7.4,
    resetSec: 0.85,
  },
  arcBlaster: {
    pattern: [
      { yawDeg: 0.0, pitchDeg: 0.48, rollDeg: 0.38 },
      { yawDeg: 0.14, pitchDeg: 0.58, rollDeg: -0.4 },
      { yawDeg: -0.16, pitchDeg: 0.64, rollDeg: 0.45 },
      { yawDeg: 0.22, pitchDeg: 0.68, rollDeg: -0.5 },
      { yawDeg: -0.25, pitchDeg: 0.7, rollDeg: 0.48 },
      { yawDeg: 0.18, pitchDeg: 0.66, rollDeg: -0.42 },
    ],
    recoveryDelaySec: 0.1,
    recoverySpeed: 10.5,
    resetSec: 0.55,
  },
  brickP90: {
    pattern: [
      { yawDeg: 0.0, pitchDeg: 0.42, rollDeg: 0.34 },
      { yawDeg: -0.14, pitchDeg: 0.48, rollDeg: -0.36 },
      { yawDeg: 0.18, pitchDeg: 0.54, rollDeg: 0.4 },
      { yawDeg: -0.2, pitchDeg: 0.58, rollDeg: -0.44 },
      { yawDeg: 0.24, pitchDeg: 0.6, rollDeg: 0.42 },
      { yawDeg: -0.16, pitchDeg: 0.55, rollDeg: -0.38 },
    ],
    recoveryDelaySec: 0.09,
    recoverySpeed: 11.2,
    resetSec: 0.52,
  },
  brick8Rail: {
    pattern: [
      { yawDeg: 0.0, pitchDeg: 0.78, rollDeg: 0.65 },
      { yawDeg: 0.16, pitchDeg: 0.92, rollDeg: -0.7 },
      { yawDeg: -0.18, pitchDeg: 1.04, rollDeg: 0.75 },
      { yawDeg: 0.25, pitchDeg: 1.1, rollDeg: -0.8 },
      { yawDeg: -0.22, pitchDeg: 1.08, rollDeg: 0.74 },
      { yawDeg: 0.15, pitchDeg: 1.02, rollDeg: -0.68 },
    ],
    recoveryDelaySec: 0.14,
    recoverySpeed: 8.8,
    resetSec: 0.72,
  },
  ak47: {
    pattern: [
      { yawDeg: 0.0, pitchDeg: 1.12, rollDeg: 0.95 },
      { yawDeg: 0.26, pitchDeg: 1.35, rollDeg: -1.1 },
      { yawDeg: -0.34, pitchDeg: 1.48, rollDeg: 1.18 },
      { yawDeg: 0.42, pitchDeg: 1.56, rollDeg: -1.25 },
      { yawDeg: -0.38, pitchDeg: 1.5, rollDeg: 1.15 },
      { yawDeg: 0.28, pitchDeg: 1.42, rollDeg: -1.0 },
    ],
    recoveryDelaySec: 0.16,
    recoverySpeed: 7.8,
    resetSec: 0.82,
  },
  brickPump12: {
    pattern: [
      { yawDeg: 0.12, pitchDeg: 2.6, rollDeg: 2.1 },
      { yawDeg: -0.18, pitchDeg: 2.75, rollDeg: -2.2 },
    ],
    recoveryDelaySec: 0.22,
    recoverySpeed: 6.8,
    resetSec: 0.95,
  },
  auto12: {
    pattern: [
      { yawDeg: 0.08, pitchDeg: 1.55, rollDeg: 1.25 },
      { yawDeg: -0.22, pitchDeg: 1.78, rollDeg: -1.4 },
      { yawDeg: 0.28, pitchDeg: 1.92, rollDeg: 1.5 },
      { yawDeg: -0.26, pitchDeg: 1.86, rollDeg: -1.45 },
    ],
    recoveryDelaySec: 0.16,
    recoverySpeed: 7.4,
    resetSec: 0.85,
  },
  boltAwp: {
    pattern: [{ yawDeg: 0.15, pitchDeg: 3.4, rollDeg: 2.5 }],
    recoveryDelaySec: 0.26,
    recoverySpeed: 6.2,
    resetSec: 1.1,
  },
  block50Cal: {
    pattern: [
      { yawDeg: 0.2, pitchDeg: 4.1, rollDeg: 3.1 },
      { yawDeg: -0.28, pitchDeg: 4.35, rollDeg: -3.2 },
    ],
    recoveryDelaySec: 0.28,
    recoverySpeed: 5.6,
    resetSec: 1.2,
  },
};

function weaponHash(id: WeaponId): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) % MAX_SEED;
  }
  return h;
}

export function random01(seed: number): number {
  let v = Math.floor(Math.abs(seed)) % MAX_SEED;
  if (v <= 0) v += MAX_SEED - 1;
  v = (v * 48271) % MAX_SEED;
  return v / MAX_SEED;
}

export function createShotSeed(weaponId: WeaponId, fireSeq: number, tickSalt = 0): number {
  const raw = weaponHash(weaponId) * 7919 + Math.floor(Math.abs(fireSeq)) * 104729 + Math.floor(Math.abs(tickSalt)) * 131;
  return (raw % (MAX_SEED - 2)) + 1;
}

export function dirFromYawPitch(yaw: number, pitch: number): Vec3 {
  const cosP = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosP,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosP,
  };
}

export function generatePelletDirections(
  forward: Vec3,
  spreadDeg: number,
  pelletCount: number,
  baseSeed: number,
): Vec3[] {
  const fLen = Math.hypot(forward.x, forward.y, forward.z) || 1;
  const fx = forward.x / fLen;
  const fy = forward.y / fLen;
  const fz = forward.z / fLen;

  if (spreadDeg <= 0.001) {
    const out: Vec3[] = [];
    for (let i = 0; i < pelletCount; i++) out.push({ x: fx, y: fy, z: fz });
    return out;
  }

  const upY = Math.abs(fy) < 0.98 ? 1 : 0;
  const upZ = upY === 0 ? 1 : 0;
  let rx = fy * upZ - fz * upY;
  let ry = fz * 0 - fx * upZ;
  let rz = fx * upY - fy * 0;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  const maxTan = Math.tan(spreadDeg * DEG_TO_RAD);
  const dirs: Vec3[] = [];

  for (let i = 0; i < pelletCount; i++) {
    const s1 = baseSeed + i * 9973;
    const s2 = baseSeed + i * 19457 + 53;
    const radius = Math.sqrt(random01(s1)) * maxTan;
    const theta = random01(s2) * Math.PI * 2;
    const ox = Math.cos(theta) * radius;
    const oy = Math.sin(theta) * radius;

    const dx = fx + rx * ox + ux * oy;
    const dy = fy + ry * ox + uy * oy;
    const dz = fz + rz * ox + uz * oy;
    const len = Math.hypot(dx, dy, dz) || 1;
    dirs.push({ x: dx / len, y: dy / len, z: dz / len });
  }

  return dirs;
}

export class RecoilController {
  private shotIndex = 0;
  private idleTimer = 0;
  private accumPitch = 0;
  private accumYaw = 0;
  cameraRoll = 0;

  reset(): void {
    this.shotIndex = 0;
    this.idleTimer = 0;
    this.accumPitch = 0;
    this.accumYaw = 0;
    this.cameraRoll = 0;
  }

  registerShot(weaponId: WeaponId, scale = 1.0): { pitchRad: number; yawRad: number } {
    const spec = RECOIL_SPECS[weaponId];
    const step = spec.pattern[this.shotIndex % spec.pattern.length];
    this.shotIndex++;
    this.idleTimer = 0;

    const pitchRad = step.pitchDeg * DEG_TO_RAD * scale;
    const yawRad = step.yawDeg * DEG_TO_RAD * scale;
    this.accumPitch += pitchRad;
    this.accumYaw += yawRad;
    this.cameraRoll = Math.max(-0.08, Math.min(0.08, this.cameraRoll + step.rollDeg * DEG_TO_RAD * scale));
    return { pitchRad, yawRad };
  }

  update(dt: number, weaponId: WeaponId): { recoverPitch: number; recoverYaw: number } {
    const spec = RECOIL_SPECS[weaponId];
    this.idleTimer += dt;
    this.cameraRoll *= Math.exp(-dt * 16);

    if (this.idleTimer > spec.resetSec) {
      this.shotIndex = 0;
    }

    if (this.idleTimer < spec.recoveryDelaySec || (Math.abs(this.accumPitch) < 1e-4 && Math.abs(this.accumYaw) < 1e-4)) {
      return { recoverPitch: 0, recoverYaw: 0 };
    }

    const factor = 1 - Math.exp(-dt * spec.recoverySpeed);
    const dp = -this.accumPitch * factor;
    const dy = -this.accumYaw * factor;
    this.accumPitch += dp;
    this.accumYaw += dy;
    return { recoverPitch: dp, recoverYaw: dy };
  }
}
