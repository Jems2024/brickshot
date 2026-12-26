import type { WeaponEvolutionLevel, WeaponId } from '../core/Types.ts';

export interface WeaponBaseStats {
  id: WeaponId;
  displayName: string;
  auto: boolean;
  isMelee: boolean;
  rpm: number;
  damage: number;
  headshotMult: number;
  pellets: number;
  hipSpreadDeg: number;
  adsSpreadDeg: number;
  magSize: number;
  reloadSec: number;
  snapWindowStart: number;
  snapWindowEnd: number;
  adsTimeSec: number;
  recoilKickZ: number;
  recoilPitchRad: number;
  recoilYawRad: number;
  range: number;
  heavyRange?: number;
  heavyDamage?: number;
  heavyCooldownSec?: number;
  moveSpeedMult: number;
  tracerColor: number;
}

export const EVO_THRESHOLDS: { level: WeaponEvolutionLevel; cubes: number }[] = [
  { level: 1, cubes: 0 },
  { level: 2, cubes: 4 },
  { level: 3, cubes: 10 },
];

export const WEAPON_STATS: Record<WeaponId, WeaponBaseStats> = {
  pistol: {
    id: 'pistol',
    displayName: 'SNAP-9',
    auto: true,
    isMelee: false,
    rpm: 680,
    damage: 22,
    headshotMult: 1.75,
    pellets: 1,
    hipSpreadDeg: 2.3,
    adsSpreadDeg: 0.45,
    magSize: 24,
    reloadSec: 1.75,
    snapWindowStart: 0.40,
    snapWindowEnd: 0.62,
    adsTimeSec: 0.13,
    recoilKickZ: 0.036,
    recoilPitchRad: 0.022,
    recoilYawRad: 0.008,
    range: 75,
    moveSpeedMult: 1.04,
    tracerColor: 0x26b7e8,
  },
  blaster: {
    id: 'blaster',
    displayName: 'ARC-BLASTER',
    auto: true,
    isMelee: false,
    rpm: 270,
    damage: 38,
    headshotMult: 1.75,
    pellets: 1,
    hipSpreadDeg: 2.0,
    adsSpreadDeg: 0.35,
    magSize: 12,
    reloadSec: 2.15,
    snapWindowStart: 0.38,
    snapWindowEnd: 0.60,
    adsTimeSec: 0.17,
    recoilKickZ: 0.056,
    recoilPitchRad: 0.044,
    recoilYawRad: 0.014,
    range: 85,
    moveSpeedMult: 0.99,
    tracerColor: 0xfacc15,
  },
  rifle: {
    id: 'rifle',
    displayName: 'BRICK-8 RAIL',
    auto: true,
    isMelee: false,
    rpm: 145,
    damage: 20,
    headshotMult: 1.65,
    pellets: 5,
    hipSpreadDeg: 5.2,
    adsSpreadDeg: 0.65,
    magSize: 8,
    reloadSec: 2.25,
    snapWindowStart: 0.42,
    snapWindowEnd: 0.64,
    adsTimeSec: 0.19,
    recoilKickZ: 0.072,
    recoilPitchRad: 0.064,
    recoilYawRad: 0.018,
    range: 52,
    moveSpeedMult: 0.97,
    tracerColor: 0xff5e0e,
  },
  sword: {
    id: 'sword',
    displayName: 'BLOK-BLADE',
    auto: false,
    isMelee: true,
    rpm: 165,
    damage: 68,
    headshotMult: 1.35,
    pellets: 1,
    hipSpreadDeg: 0,
    adsSpreadDeg: 0,
    magSize: 3,
    reloadSec: 1.15,
    snapWindowStart: 0.36,
    snapWindowEnd: 0.64,
    adsTimeSec: 0.12,
    recoilKickZ: 0.04,
    recoilPitchRad: 0.01,
    recoilYawRad: 0.01,
    range: 3.2,
    heavyRange: 4.1,
    heavyDamage: 115,
    heavyCooldownSec: 0.78,
    moveSpeedMult: 1.15,
    tracerColor: 0x84cc16,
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
  overclock: boolean,
): EffectiveWeaponStats {
  const base = WEAPON_STATS[id];
  const dmgMult = evo === 3 ? 1.24 : evo === 2 ? 1.12 : 1.0;
  const rpmMult = evo === 3 ? 1.18 : evo === 2 ? 1.08 : 1.0;
  const magBonus = base.isMelee ? 0 : evo === 3 ? Math.ceil(base.magSize * 0.35) : evo === 2 ? Math.ceil(base.magSize * 0.18) : 0;
  const recoilMult = evo === 3 ? 0.72 : evo === 2 ? 0.85 : 1.0;
  const reachBonus = base.isMelee ? (evo === 3 ? 0.9 : evo === 2 ? 0.45 : 0) : 0;

  const ocDmg = overclock ? (base.isMelee ? 1.45 : 1.28) : 1.0;
  const ocRpm = overclock ? 1.25 : 1.0;

  const rpm = base.rpm * rpmMult * ocRpm;
  return {
    damage: Math.round(base.damage * dmgMult * ocDmg),
    rpm,
    magSize: base.magSize + magBonus,
    recoilMult,
    reach: base.range + reachBonus,
    fireIntervalSec: 60 / rpm,
  };
}
