import type { WeaponCategory, WeaponEvolutionLevel, WeaponId } from '../core/Types.ts';
import type { MuzzleFlashSize, ShellKind } from '../vfx/CombatVFX.ts';

export type ReloadMode = 'mag' | 'topMag' | 'drum' | 'shellByShell';
export type CycleAction = 'none' | 'pump' | 'bolt';

export interface WeaponVfxProfile {
  shellKind: ShellKind;
  flashSize: MuzzleFlashSize;
  heavyImpact: boolean;
  streakLen: number;
}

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
  sprintToFireSec: number;
  tacSprintToFireSec: number;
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
  { level: 2, cubes: 12 },
  { level: 3, cubes: 28 },
  { level: 4, cubes: 65 },
];

export const EVO_DEATH_RETENTION_MIN_KILLS = 8;

export interface DeathEvoResult {
  level: WeaponEvolutionLevel;
  cubes: number;
  keptTier: boolean;
}

export function computeEvolutionAfterDeath(
  currentLevel: WeaponEvolutionLevel,
  totalKills: number,
): DeathEvoResult {
  if (currentLevel <= 1) {
    return { level: 1, cubes: 0, keptTier: false };
  }
  if (totalKills >= EVO_DEATH_RETENTION_MIN_KILLS && currentLevel >= 3) {
    const targetLevel = (currentLevel - 1) as WeaponEvolutionLevel;
    return {
      level: targetLevel,
      cubes: EVO_THRESHOLDS[targetLevel - 1].cubes,
      keptTier: true,
    };
  }
  return { level: 1, cubes: 0, keptTier: false };
}

export const PACK_A_BRICK_NAMES: Record<WeaponId, string> = {
  snap9: 'VORTEX-9',
  eagle50: 'SOLAR EAGLE .50',
  arcBlaster: 'ARC-TEMPEST',
  brickP90: 'SWARM-9000',
  brick8Rail: 'RAIL-BREAKER VIII',
  ak47: 'IRON TSAR 47',
  brickPump12: 'THUNDER-12',
  auto12: 'CYCLONE-12',
  boltAwp: 'STARPIERCER .338',
  block50Cal: 'TITAN-50 RAIL',
};

export const OMEGA_BRICK_NAMES: Record<WeaponId, string> = {
  snap9: 'OMEGA VORTEX-9000',
  eagle50: 'SUPERNOVA .50',
  arcBlaster: 'HYPER-TEMPEST X',
  brickP90: 'SINGULARITY-9000',
  brick8Rail: 'GOD-BREAKER IX',
  ak47: 'IMPERIAL TSAR Ω',
  brickPump12: 'CATACLYSM-12',
  auto12: 'APOCALYPSE-12',
  boltAwp: 'VOIDPIERCER .338',
  block50Cal: 'OBLIVION-50 Ω',
};

export function getUpgradedWeaponName(id: WeaponId, evo: WeaponEvolutionLevel): string {
  const baseName = WEAPON_STATS[id].displayName;
  if (evo === 4) return OMEGA_BRICK_NAMES[id];
  if (evo === 3) return PACK_A_BRICK_NAMES[id];
  if (evo === 2) return `${baseName} MK.II`;
  return baseName;
}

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
    sprintToFireSec: 0.08,
    tacSprintToFireSec: 0.125,
    adsWorldFov: 60,
    adsVmFov: 50,
    recoilKickZ: 0.032,
    recoilPitchRad: 0.02,
    recoilYawRad: 0.008,
    range: 65,
    moveSpeedMult: 1.06,
    tracerColor: 0xe6b468,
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
    sprintToFireSec: 0.095,
    tacSprintToFireSec: 0.145,
    adsWorldFov: 58,
    adsVmFov: 49,
    recoilKickZ: 0.068,
    recoilPitchRad: 0.058,
    recoilYawRad: 0.015,
    range: 82,
    moveSpeedMult: 1.02,
    tracerColor: 0xf0ba60,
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
    sprintToFireSec: 0.09,
    tacSprintToFireSec: 0.145,
    adsWorldFov: 58,
    adsVmFov: 50,
    recoilKickZ: 0.028,
    recoilPitchRad: 0.018,
    recoilYawRad: 0.01,
    range: 68,
    moveSpeedMult: 1.04,
    tracerColor: 0xe8c474,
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
    sprintToFireSec: 0.085,
    tacSprintToFireSec: 0.14,
    adsWorldFov: 58,
    adsVmFov: 50,
    recoilKickZ: 0.024,
    recoilPitchRad: 0.016,
    recoilYawRad: 0.011,
    range: 60,
    moveSpeedMult: 1.05,
    tracerColor: 0xe0ab58,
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
    sprintToFireSec: 0.115,
    tacSprintToFireSec: 0.175,
    adsWorldFov: 54,
    adsVmFov: 48,
    recoilKickZ: 0.038,
    recoilPitchRad: 0.025,
    recoilYawRad: 0.01,
    range: 95,
    moveSpeedMult: 0.98,
    tracerColor: 0x62aac0,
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
    sprintToFireSec: 0.125,
    tacSprintToFireSec: 0.185,
    adsWorldFov: 54,
    adsVmFov: 48,
    recoilKickZ: 0.046,
    recoilPitchRad: 0.034,
    recoilYawRad: 0.014,
    range: 95,
    moveSpeedMult: 0.96,
    tracerColor: 0xe39b52,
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
    sprintToFireSec: 0.105,
    tacSprintToFireSec: 0.16,
    adsWorldFov: 58,
    adsVmFov: 50,
    recoilKickZ: 0.078,
    recoilPitchRad: 0.068,
    recoilYawRad: 0.02,
    range: 36,
    moveSpeedMult: 0.99,
    tracerColor: 0xe5a254,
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
    sprintToFireSec: 0.115,
    tacSprintToFireSec: 0.175,
    adsWorldFov: 58,
    adsVmFov: 50,
    recoilKickZ: 0.055,
    recoilPitchRad: 0.045,
    recoilYawRad: 0.018,
    range: 32,
    moveSpeedMult: 0.94,
    tracerColor: 0xe8bd6c,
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
    sprintToFireSec: 0.15,
    tacSprintToFireSec: 0.215,
    adsWorldFov: 26,
    adsVmFov: 38,
    sniperScope: 'olive',
    recoilKickZ: 0.088,
    recoilPitchRad: 0.078,
    recoilYawRad: 0.014,
    range: 160,
    moveSpeedMult: 0.91,
    tracerColor: 0x6ab4c9,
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
    sprintToFireSec: 0.165,
    tacSprintToFireSec: 0.235,
    adsWorldFov: 24,
    adsVmFov: 36,
    sniperScope: 'gray',
    recoilKickZ: 0.105,
    recoilPitchRad: 0.098,
    recoilYawRad: 0.02,
    range: 185,
    moveSpeedMult: 0.87,
    tracerColor: 0xf2b263,
  },
};

export type EvoTierLabel = 'BASE' | 'MK.II' | 'PACK-A-BRICK' | 'OMEGA-BRICK';

export interface EffectiveWeaponStats {
  damage: number;
  rpm: number;
  magSize: number;
  recoilMult: number;
  reloadSec: number;
  shellReloadSec: number;
  cycleSec: number;
  adsTimeSec: number;
  sprintToFireSec: number;
  tacSprintToFireSec: number;
  spreadMult: number;
  pellets: number;
  auto: boolean;
  reach: number;
  fireIntervalSec: number;
  upgradedName: string;
  tierLabel: EvoTierLabel;
  tracerColor: number;
  streakLenMult: number;
}

export const WEAPON_VFX_PROFILES: Record<WeaponId, WeaponVfxProfile> = {
  snap9: { shellKind: 'pistol', flashSize: 'compact', heavyImpact: false, streakLen: 4.4 },
  eagle50: { shellKind: 'heavy', flashSize: 'heavy', heavyImpact: true, streakLen: 6.2 },
  arcBlaster: { shellKind: 'pistol', flashSize: 'compact', heavyImpact: false, streakLen: 4.6 },
  brickP90: { shellKind: 'pistol', flashSize: 'compact', heavyImpact: false, streakLen: 4.2 },
  brick8Rail: { shellKind: 'rifle', flashSize: 'standard', heavyImpact: false, streakLen: 5.8 },
  ak47: { shellKind: 'rifle', flashSize: 'standard', heavyImpact: true, streakLen: 6.2 },
  brickPump12: { shellKind: 'shotgun', flashSize: 'heavy', heavyImpact: true, streakLen: 3.2 },
  auto12: { shellKind: 'shotgun', flashSize: 'standard', heavyImpact: false, streakLen: 3.0 },
  boltAwp: { shellKind: 'heavy', flashSize: 'heavy', heavyImpact: true, streakLen: 9.2 },
  block50Cal: { shellKind: 'heavy', flashSize: 'heavy', heavyImpact: true, streakLen: 10.5 },
};

export function getWeaponVfxProfile(id: WeaponId): WeaponVfxProfile {
  return WEAPON_VFX_PROFILES[id];
}

export function getEvolutionLevel(cubes: number): WeaponEvolutionLevel {
  if (cubes >= EVO_THRESHOLDS[3].cubes) return 4;
  if (cubes >= EVO_THRESHOLDS[2].cubes) return 3;
  if (cubes >= EVO_THRESHOLDS[1].cubes) return 2;
  return 1;
}

export function getNextEvoCubes(cubes: number): number | null {
  if (cubes < EVO_THRESHOLDS[1].cubes) return EVO_THRESHOLDS[1].cubes;
  if (cubes < EVO_THRESHOLDS[2].cubes) return EVO_THRESHOLDS[2].cubes;
  if (cubes < EVO_THRESHOLDS[3].cubes) return EVO_THRESHOLDS[3].cubes;
  return null;
}

export function getEffectiveStats(
  id: WeaponId,
  evo: WeaponEvolutionLevel,
): EffectiveWeaponStats {
  const base = WEAPON_STATS[id];
  const dmgMult = evo === 4 ? 2.35 : evo === 3 ? 1.65 : evo === 2 ? 1.3 : 1.0;
  const rpmMult = evo === 4 ? 1.52 : evo === 3 ? 1.28 : evo === 2 ? 1.15 : 1.0;
  const magBonus =
    evo === 4
      ? Math.max(8, Math.ceil(base.magSize * 1.6))
      : evo === 3
        ? Math.max(4, Math.ceil(base.magSize * 0.85))
        : evo === 2
          ? Math.max(2, Math.ceil(base.magSize * 0.45))
          : 0;
  const recoilMult = evo === 4 ? 0.32 : evo === 3 ? 0.58 : evo === 2 ? 0.78 : 1.0;
  const reloadMult = evo === 4 ? 0.48 : evo === 3 ? 0.68 : evo === 2 ? 0.82 : 1.0;
  const shellReloadMult = evo === 4 ? 0.46 : evo === 3 ? 0.66 : evo === 2 ? 0.82 : 1.0;
  const cycleMult = evo === 4 ? 0.48 : evo === 3 ? 0.7 : evo === 2 ? 0.84 : 1.0;
  const adsMult = evo === 4 ? 0.6 : evo === 3 ? 0.76 : evo === 2 ? 0.86 : 1.0;
  const sprintToFireMult = evo === 4 ? 0.58 : evo === 3 ? 0.72 : evo === 2 ? 0.85 : 1.0;
  const spreadMult = evo === 4 ? 0.4 : evo === 3 ? 0.62 : evo === 2 ? 0.8 : 1.0;
  const pelletBonus = base.pellets > 1 ? (evo === 4 ? 8 : evo === 3 ? 4 : evo === 2 ? 1 : 0) : 0;
  const rpm = base.rpm * rpmMult;

  return {
    damage: Math.round(base.damage * dmgMult),
    rpm,
    magSize: base.magSize + magBonus,
    recoilMult,
    reloadSec: base.reloadSec * reloadMult,
    shellReloadSec: (base.shellReloadSec ?? 0.42) * shellReloadMult,
    cycleSec: base.cycleSec * cycleMult,
    adsTimeSec: base.adsTimeSec * adsMult,
    sprintToFireSec: base.sprintToFireSec * sprintToFireMult,
    tacSprintToFireSec: base.tacSprintToFireSec * sprintToFireMult,
    spreadMult,
    pellets: base.pellets + pelletBonus,
    auto: base.auto || (evo >= 3 && id === 'eagle50') || (evo === 4 && id === 'block50Cal'),
    reach: base.range,
    fireIntervalSec: 60 / rpm,
    upgradedName: getUpgradedWeaponName(id, evo),
    tierLabel:
      evo === 4 ? 'OMEGA-BRICK' : evo === 3 ? 'PACK-A-BRICK' : evo === 2 ? 'MK.II' : 'BASE',
    tracerColor: evo === 4 ? 0xffe066 : evo === 3 ? 0x6ec6dc : evo === 2 ? 0xf4c46a : base.tracerColor,
    streakLenMult: evo === 4 ? 1.85 : evo === 3 ? 1.42 : evo === 2 ? 1.18 : 1.0,
  };
}
