import type { WeaponId } from '../core/Types.ts';
import type { ReloadMode } from './WeaponStats.ts';

// The moving part, glove and sound cues share these normalized keyframes.
export const RELEASE = 0.36;
export const PICKUP = 0.48;
export const DRY_SEAT = 0.72;
export const TACTICAL_SEAT = 0.78;
export const RACK = 0.85;
export const SHELL_SEAT = 0.69;

export function smoothPhase(t: number, start: number, end: number): number {
  const x = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return x * x * (3 - 2 * x);
}

export function magTravel(mode: ReloadMode): number {
  return mode === 'topMag' ? 4.8 : mode === 'drum' ? -5.3 : -4.85;
}

export function magOffset(t: number, dry: boolean): number {
  const seat = dry ? DRY_SEAT : TACTICAL_SEAT;
  if (t <= PICKUP) return smoothPhase(t, 0.11, RELEASE);
  if (t <= seat) return 1 - smoothPhase(t, PICKUP, seat);
  return -0.035 * Math.sin(Math.PI * smoothPhase(t, seat, seat + 0.06));
}

export function rackPull(t: number): number {
  return t < RACK ? smoothPhase(t, 0.8, RACK) : 1 - smoothPhase(t, RACK, 0.91);
}

// Pose is measured in camera space. Heavy frames turn later and settle more slowly.
// Cant and pitch describe the loading stance, not the player's aim.
interface ReloadPose {
  reach: number;
  pitch: number;
  yaw: number;
  cant: number;
  weight: number;
  twist: number;
}

export const RELOAD_POSE: Record<WeaponId, ReloadPose> = {
  snap9: { reach: 0.304, pitch: 0.055, yaw: 0.89, cant: -0.5, weight: 0.64, twist: -0.12 },
  eagle50: { reach: 0.334, pitch: 0.045, yaw: 0.96, cant: -0.61, weight: 0.86, twist: -0.16 },
  arcBlaster: { reach: 0.384, pitch: 0.05, yaw: 0.8, cant: -0.59, weight: 0.74, twist: 0.17 },
  brickP90: { reach: 0.385, pitch: 0.012, yaw: 0.83, cant: 0.31, weight: 0.8, twist: 0.21 },
  brick8Rail: { reach: 0.407, pitch: 0.033, yaw: 0.92, cant: -0.55, weight: 0.95, twist: -0.23 },
  ak47: { reach: 0.41, pitch: 0.051, yaw: 0.97, cant: -0.63, weight: 1.03, twist: 0.14 },
  brickPump12: { reach: 0.417, pitch: 0.031, yaw: 0.82, cant: -0.71, weight: 0.96, twist: 0 },
  auto12: { reach: 0.421, pitch: 0.018, yaw: 0.94, cant: -0.48, weight: 1.14, twist: -0.32 },
  boltAwp: { reach: 0.43, pitch: 0.01, yaw: 0.81, cant: -0.48, weight: 1.07, twist: 0.14 },
  block50Cal: { reach: 0.452, pitch: 0.005, yaw: 0.85, cant: -0.46, weight: 1.24, twist: -0.21 },
};

export function pulse(t: number, start: number, peak: number, end: number): number {
  return t < peak ? smoothPhase(t, start, peak) : 1 - smoothPhase(t, peak, end);
}
