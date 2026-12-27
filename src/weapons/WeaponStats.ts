import type { WeaponCategory, WeaponEvolutionLevel, WeaponId } from '../core/Types.ts';

export type ReloadMode = 'mag' | 'topMag' | 'drum' | 'shellByShell';
export type CycleAction = 'none' | 'pump' | 'bolt';

export interface WeaponBaseStats {
  id: WeaponId;
  displayName: string;
  subtitle: string;
  category: WeaponCategory;
  categoryLabel: string;
  rangeLabel: string;
  cadenceLabel: string;
  auto: boolean;
  rpm: number;
  damage: number;
  headshotMult: number;
  pellets: number;
  hipSpreadDeg: number;
  adsSpreadDeg: number;
  magSize: number;
  reloadSec: number;
  /** Per-shell insertion duration when reloadMode === 'shellByShell'. */
  shellReloadSec?: number;
  reloadMode: ReloadMode;
  cycleAction: CycleAction;
  cycleSec: number;
  adsTimeSec: number;
  adsWorldFov: number;
  adsVmFov: number;
  sniperScope?: 'olive' | 'gray';
  recoilKickZ: number;
  recoilPitchRad: number;
  recoilYawRad: number;
  range: number;
  moveSpeedMult: number;
  tracerColor: number;
}

export const WEAPON_CATEGORIES: { id: WeaponCategory; label: string }[] = [
  { id: 'pistol', label: 'PISTOLAS' },
  { id: 'smg', label: 'SUBFUSILES' },
  { id: 'rifle', label: 'FUSILES' },
  { id: 'shotgun', label: 'ESCOPETAS' },
  { id: 'sniper', label: 'FRANCOTIRADORES' },
];

export const EVO_THRESHOLDS: { level: WeaponEvolutionLevel; cubes: number }[] = [
  { level: 1, cubes: 0 },
  { level: 2, cubes: 4 },
  { level: 3, cubes: 10 },
];

export const WEAPON_STATS: Record<WeaponId, WeaponBaseStats> = {
  // ==================== PISTOLAS (2) ====================
  snap9: {
    id: 'snap9',
    displayName: 'SNAP-9',
    subtitle: 'Pistola Compacta',
    category: 'pistol',
    categoryLabel: 'PISTOLA',
    rangeLabel: 'CORTO',
    cadenceLabel: '550 RPM',
    auto: true,
    rpm: 550,
    damage: 25,
    headshotMult: 1.75,
    pellets: 1,
    hipSpreadDeg: 2.1,
    adsSpreadDeg: 0.42,
    magSize: 24,
    reloadSec: 1.45,
    reloadMode: 'mag',
    cycleAction: 'none',
    cycleSec: 0,
    adsTimeSec: 0.12,
    adsWorldFov: 60,
    adsVmFov: 50,
    recoilKickZ: 0.032,
    recoilPitchRad: 0.02,
    recoilYawRad: 0.008,
    range: 65,
    moveSpeedMult: 1.06,
    tracerColor: 0x29abe2,
  },
  eagle50: {
    id: 'eagle50',
    displayName: 'BLOCK EAGLE .50',
    subtitle: 'Pistola Pesada',
    category: 'pistol',
    categoryLabel: 'PISTOLA',
    rangeLabel: 'MEDIO',
    cadenceLabel: '180 RPM',
    auto: false,
    rpm: 180,
    damage: 55,
    headshotMult: 2.0,
    pellets: 1,
    hipSpreadDeg: 2.4,
    adsSpreadDeg: 0.25,
    magSize: 7,
    reloadSec: 1.7,
    reloadMode: 'mag',
    cycleAction: 'none',
    cycleSec: 0,
    adsTimeSec: 0.14,
    adsWorldFov: 58,
    adsVmFov: 49,
    recoilKickZ: 0.068,
    recoilPitchRad: 0.058,
    recoilYawRad: 0.015,
    range: 82,
    moveSpeedMult: 1.02,
    tracerColor: 0xffb703,
  },

  // ==================== SUBFUSILES (2) ====================
  arcBlaster: {
    id: 'arcBlaster',
    displayName: 'ARC-BLASTER',
    subtitle: 'Subfusil Táctico',
    category: 'smg',
    categoryLabel: 'SUBFUSIL',
    rangeLabel: 'MEDIO-CORTO',
    cadenceLabel: '800 RPM',
    auto: true,
    rpm: 800,
    damage: 20,
    headshotMult: 1.65,
    pellets: 1,
    hipSpreadDeg: 2.2,
    adsSpreadDeg: 0.48,
    magSize: 30,
    reloadSec: 1.6,
    reloadMode: 'mag',
    cycleAction: 'none',
    cycleSec: 0,
    adsTimeSec: 0.13,
    adsWorldFov: 58,
    adsVmFov: 50,
    recoilKickZ: 0.028,
    recoilPitchRad: 0.018,
    recoilYawRad: 0.01,
    range: 68,
    moveSpeedMult: 1.04,
    tracerColor: 0xfacc15,
  },
  brickP90: {
    id: 'brickP90',
    displayName: 'BRICK-P90',
    subtitle: 'Subfusil Compacto',
    category: 'smg',
    categoryLabel: 'SUBFUSIL',
    rangeLabel: 'CORTO',
    cadenceLabel: '900 RPM',
    auto: true,
    rpm: 900,
    damage: 18,
    headshotMult: 1.6,
    pellets: 1,
    hipSpreadDeg: 2.35,
    adsSpreadDeg: 0.55,
    magSize: 50,
    reloadSec: 1.95,
    reloadMode: 'topMag',
    cycleAction: 'none',
    cycleSec: 0,
    adsTimeSec: 0.13,
    adsWorldFov: 58,
    adsVmFov: 50,
    recoilKickZ: 0.024,
    recoilPitchRad: 0.016,
    recoilYawRad: 0.011,
    range: 60,
    moveSpeedMult: 1.05,
    tracerColor: 0xf59e0b,
  },

  // ==================== FUSILES DE ASALTO (2) ====================
  brick8Rail: {
    id: 'brick8Rail',
    displayName: 'BRICK-8 RAIL',
    subtitle: 'Fusil de Asalto M4',
    category: 'rifle',
    categoryLabel: 'FUSIL',
    rangeLabel: 'MEDIO-LARGO',
    cadenceLabel: '650 RPM',
    auto: true,
    rpm: 650,
    damage: 30,
    headshotMult: 1.75,
    pellets: 1,
    hipSpreadDeg: 2.8,
    adsSpreadDeg: 0.28,
    magSize: 30,
    reloadSec: 1.8,
    reloadMode: 'mag',
    cycleAction: 'none',
    cycleSec: 0,
    adsTimeSec: 0.16,
    adsWorldFov: 54,
    adsVmFov: 48,
    recoilKickZ: 0.038,
    recoilPitchRad: 0.025,
    recoilYawRad: 0.01,
    range: 95,
    moveSpeedMult: 0.98,
    tracerColor: 0x00f2fe,
  },
  ak47: {
    id: 'ak47',
    displayName: 'AK-BLOCK 47',
    subtitle: 'Fusil Pesado AK',
    category: 'rifle',
    categoryLabel: 'FUSIL',
    rangeLabel: 'MEDIO-LARGO',
    cadenceLabel: '580 RPM',
    auto: true,
    rpm: 580,
    damage: 36,
    headshotMult: 1.8,
    pellets: 1,
    hipSpreadDeg: 3.1,
    adsSpreadDeg: 0.34,
    magSize: 30,
    reloadSec: 1.9,
    reloadMode: 'mag',
    cycleAction: 'none',
    cycleSec: 0,
    adsTimeSec: 0.17,
    adsWorldFov: 54,
    adsVmFov: 48,
    recoilKickZ: 0.046,
    recoilPitchRad: 0.034,
    recoilYawRad: 0.014,
    range: 95,
    moveSpeedMult: 0.96,
    tracerColor: 0xff7300,
  },

  // ==================== ESCOPETAS (2) ====================
  brickPump12: {
    id: 'brickPump12',
    displayName: 'BRICK-PUMP 12',
    subtitle: 'Escopeta de Bombeo',
    category: 'shotgun',
    categoryLabel: 'ESCOPETA',
    rangeLabel: 'CORTO',
    cadenceLabel: 'BOMBEO',
    auto: false,
    rpm: 78,
    damage: 12,
    headshotMult: 1.45,
    pellets: 8,
    hipSpreadDeg: 5.2,
    adsSpreadDeg: 3.4,
    magSize: 6,
    reloadSec: 2.4,
    shellReloadSec: 0.42,
    reloadMode: 'shellByShell',
    cycleAction: 'pump',
    cycleSec: 0.56,
    adsTimeSec: 0.16,
    adsWorldFov: 58,
    adsVmFov: 50,
    recoilKickZ: 0.078,
    recoilPitchRad: 0.068,
    recoilYawRad: 0.02,
    range: 36,
    moveSpeedMult: 0.99,
    tracerColor: 0xff9e00,
  },
  auto12: {
    id: 'auto12',
    displayName: 'AUTO-12 BLOCK',
    subtitle: 'Escopeta Automática',
    category: 'shotgun',
    categoryLabel: 'ESCOPETA',
    rangeLabel: 'CORTO',
    cadenceLabel: '300 RPM',
    auto: true,
    rpm: 300,
    damage: 8,
    headshotMult: 1.4,
    pellets: 8,
    hipSpreadDeg: 6.2,
    adsSpreadDeg: 4.3,
    magSize: 20,
    reloadSec: 2.35,
    reloadMode: 'drum',
    cycleAction: 'none',
    cycleSec: 0,
    adsTimeSec: 0.18,
    adsWorldFov: 58,
    adsVmFov: 50,
    recoilKickZ: 0.055,
    recoilPitchRad: 0.045,
    recoilYawRad: 0.018,
    range: 32,
    moveSpeedMult: 0.94,
    tracerColor: 0xfef08a,
  },

  // ==================== FRANCOTIRADORES (2) ====================
  boltAwp: {
    id: 'boltAwp',
    displayName: 'BOLT-AWP .338',
    subtitle: 'Francotirador Cerrojo',
    category: 'sniper',
    categoryLabel: 'SNIPER',
    rangeLabel: 'MUY LARGO',
    cadenceLabel: 'CERROJO',
    auto: false,
    rpm: 50,
    damage: 110,
    headshotMult: 2.2,
    pellets: 1,
    hipSpreadDeg: 6.5,
    adsSpreadDeg: 0.03,
    magSize: 5,
    reloadSec: 2.3,
    reloadMode: 'mag',
    cycleAction: 'bolt',
    cycleSec: 0.92,
    adsTimeSec: 0.21,
    adsWorldFov: 26,
    adsVmFov: 38,
    sniperScope: 'olive',
    recoilKickZ: 0.088,
    recoilPitchRad: 0.078,
    recoilYawRad: 0.014,
    range: 160,
    moveSpeedMult: 0.91,
    tracerColor: 0x38bdf8,
  },
  block50Cal: {
    id: 'block50Cal',
    displayName: 'BLOCK-50 CAL',
    subtitle: 'Francotirador Pesado',
    category: 'sniper',
    categoryLabel: 'SNIPER',
    rangeLabel: 'EXTREMO',
    cadenceLabel: 'SEMIAUTO',
    auto: false,
    rpm: 110,
    damage: 150,
    headshotMult: 2.2,
    pellets: 1,
    hipSpreadDeg: 7.4,
    adsSpreadDeg: 0.05,
    magSize: 10,
    reloadSec: 2.65,
    reloadMode: 'mag',
    cycleAction: 'none',
    cycleSec: 0,
    adsTimeSec: 0.24,
    adsWorldFov: 24,
    adsVmFov: 36,
    sniperScope: 'gray',
    recoilKickZ: 0.105,
    recoilPitchRad: 0.098,
    recoilYawRad: 0.02,
    range: 185,
    moveSpeedMult: 0.87,
    tracerColor: 0xf43f5e,
  },
};

export interface EffectiveWeaponStats {
  damage: number;
  rpm: number;
  magSize: number;
  recoilMult: number;
  reach: number;
  fireIntervalSec: number;
}

export function getEvolutionLevel(cubes: number): WeaponEvolutionLevel {
  if (cubes >= 10) return 3;
  if (cubes >= 4) return 2;
  return 1;
}

export function getNextEvoCubes(cubes: number): number | null {
  if (cubes < 4) return 4;
  if (cubes < 10) return 10;
  return null;
}

export function getEffectiveStats(
  id: WeaponId,
  evo: WeaponEvolutionLevel,
): EffectiveWeaponStats {
  const base = WEAPON_STATS[id];
  const dmgMult = evo === 3 ? 1.22 : evo === 2 ? 1.11 : 1.0;
  const rpmMult = evo === 3 ? 1.15 : evo === 2 ? 1.07 : 1.0;
  const magBonus = evo === 3 ? Math.max(1, Math.ceil(base.magSize * 0.3)) : evo === 2 ? Math.max(1, Math.ceil(base.magSize * 0.15)) : 0;
  const recoilMult = evo === 3 ? 0.72 : evo === 2 ? 0.85 : 1.0;

  const rpm = base.rpm * rpmMult;
  return {
    damage: Math.round(base.damage * dmgMult),
    rpm,
    magSize: base.magSize + magBonus,
    recoilMult,
    reach: base.range,
    fireIntervalSec: 60 / rpm,
  };
}
