import { WEAPON_BRICK_SCALE } from '../../bricks/BrickMetrics.ts';
import type { WeaponBlueprint } from '../WeaponBlueprints.ts';

/**
 * ARMA 09 — BOLT-AWP .338 (AWP / L96A1 Style)
 * Exact concept sheet match:
 * - olive 8x2 thumbhole chassis + rear adjustable buttpad
 * - darkGray upper action, right-side bolt handle ('bolt'), compact box mag
 * - long 10x1 darkGray studded barrel + boxy muzzle brake + angled studded bipod legs
 * - modular 4x1 olive/darkGray block sniper scope with glowing cyan lenses
 */
export const BOLT_AWP_BLUEPRINT: WeaponBlueprint = {
  id: 'boltAwp',
  displayName: 'BOLT-AWP .338',
  shortLabel: 'AWP .338',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.72,
  specs: [
    // --- OLIVE 8x2 CHASSIS & THUMBHOLE STOCK ---
    { gx: 0, y: -1.35, gz: -2.6, sx: 1.9, sz: 7.4, height: 1.35, color: 'olive', studs: false, partGroup: 'base' },
    // Thumbhole rear stock blocks
    { gx: 0, y: -0.92, gz: 2.85, sx: 1.82, sz: 3.6, height: 1.0, color: 'olive', studs: true, studCountX: 2, studCountZ: 4, partGroup: 'base' },
    { gx: 0, y: -2.95, gz: 4.95, sx: 1.84, sz: 1.85, height: 2.95, color: 'olive', studs: false, partGroup: 'base' },
    { gx: 0, y: -3.15, gz: 2.85, sx: 1.78, sz: 2.65, height: 0.85, color: 'olive', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.6, gz: 1.05, sx: 1.55, sz: 1.25, height: 1.55, color: 'olive', rx: -0.25, studs: false, partGroup: 'base' },
    // DarkGray cheek rest & recoil buttpad
    { gx: 0, y: 0.08, gz: 4.35, sx: 1.86, sz: 2.1, height: 0.56, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: -3.05, gz: 6.1, sx: 1.92, sz: 0.58, height: 3.68, color: 'darkGray', studs: false, partGroup: 'base' },

    // --- DARK GRAY ACTION, RIGHT-SIDE BOLT HANDLE ('bolt') & COMPACT BOX MAG ---
    { gx: 0, y: 0.0, gz: -0.5, sx: 1.65, sz: 3.4, height: 0.92, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 4, partGroup: 'base' },
    { gx: 1.15, y: 0.25, gz: 0.45, sx: 0.95, sz: 0.36, height: 0.34, color: 'silver', studs: false, partGroup: 'bolt' },
    { gx: 1.62, y: -0.15, gz: 0.45, sx: 0.44, sz: 0.44, height: 0.44, color: 'darkGray', studs: false, partGroup: 'bolt' },
    { gx: 0, y: -2.85, gz: -1.65, sx: 1.5, sz: 1.85, height: 1.65, color: 'darkGray', studs: false, partGroup: 'magazine' },

    // --- LONG 10x1 DARK GRAY STUDDED BARREL & MUZZLE BRAKE ---
    { gx: 0, y: -0.18, gz: -7.5, sx: 1.0, sz: 10.6, height: 0.88, color: 'darkGray', studs: true, studCountX: 1, studCountZ: 10, partGroup: 'base' },
    { gx: 0, y: -0.4, gz: -13.15, sx: 1.28, sz: 1.25, height: 1.32, color: 'darkGray', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'base' },
    { gx: 0, y: -0.05, gz: -13.8, sx: 0.56, sz: 0.14, height: 0.56, color: 'carbon', studs: false, partGroup: 'base' },

    // --- ANGLED STUDDED BIPOD ---
    { gx: 0, y: -1.85, gz: -5.65, sx: 1.45, sz: 1.0, height: 0.55, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: -1.05, y: -4.1, gz: -5.85, sx: 0.55, sz: 0.55, height: 2.65, color: 'darkGray', rz: -0.34, studs: true, studDirection: 'front', studCountX: 1, partGroup: 'base' },
    { gx: 1.05, y: -4.1, gz: -5.85, sx: 0.55, sz: 0.55, height: 2.65, color: 'darkGray', rz: 0.34, studs: true, studDirection: 'front', studCountX: 1, partGroup: 'base' },

    // --- MODULAR 4x1 OLIVE BLOCK SNIPER SCOPE ---
    { gx: 0, y: 0.92, gz: -1.85, sx: 1.12, sz: 0.65, height: 0.95, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 0.92, gz: 0.15, sx: 1.12, sz: 0.65, height: 0.95, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 1.55, gz: -0.85, sx: 1.48, sz: 4.1, height: 1.38, color: 'olive', studs: true, studCountX: 1, studCountZ: 4, partGroup: 'base' },
    { gx: 0, y: 1.38, gz: -3.25, sx: 1.92, sz: 1.45, height: 1.72, color: 'olive', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'base' },
    { gx: 0, y: 1.44, gz: 1.42, sx: 1.72, sz: 1.15, height: 1.62, color: 'olive', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'base' },
    { gx: 0, y: 1.55, gz: -4.0, sx: 1.35, sz: 0.1, height: 1.35, color: 'neonCyan', kind: 'scopeLens', studs: false, partGroup: 'base' },
    { gx: 0, y: 1.55, gz: 2.02, sx: 1.25, sz: 0.1, height: 1.25, color: 'neonCyan', kind: 'scopeLens', studs: false, partGroup: 'base' },
    // Turret dial
    { gx: 0, y: 2.92, gz: -0.85, sx: 0.92, sz: 0.92, height: 0.56, color: 'darkGray', studs: false, partGroup: 'base' },

    // --- EVO LV 2 (Overclock MK.II: heavy flanking chassis rails + barrel stabilizer collar) ---
    { gx: -1.24, y: -0.74, gz: -4.2, sx: 0.48, sz: 4.5, height: 0.72, color: 'silver', studs: true, studDirection: 'left', studCountZ: 5, partGroup: 'evo2' },
    { gx: 1.24, y: -0.74, gz: -4.2, sx: 0.48, sz: 4.5, height: 0.72, color: 'silver', studs: true, studDirection: 'right', studCountZ: 5, partGroup: 'evo2' },
    { gx: 0, y: -0.82, gz: -11.4, sx: 1.56, sz: 2.2, height: 0.6, color: 'darkGray', studs: true, studDirection: 'down', studCountX: 1, studCountZ: 2, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin railgun accelerator fins flanking scope + cyan muzzle core) ---
    { gx: -1.32, y: 0.12, gz: -5.6, sx: 0.36, sz: 6.2, height: 0.56, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 6, partGroup: 'evo3' },
    { gx: 1.32, y: 0.12, gz: -5.6, sx: 0.36, sz: 6.2, height: 0.56, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 6, partGroup: 'evo3' },
    { gx: -1.22, y: 1.18, gz: -1.0, sx: 0.3, sz: 3.4, height: 0.42, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo3' },
    { gx: 1.22, y: 1.18, gz: -1.0, sx: 0.3, sz: 3.4, height: 0.42, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo3' },
    { gx: 0, y: -0.58, gz: -14.25, sx: 1.72, sz: 1.05, height: 1.54, color: 'energyCyan', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared voidpiercer railgun wings + rear crown + muzzle shroud) ---
    { gx: -1.72, y: 0.36, gz: -5.85, sx: 0.48, sz: 7.0, height: 0.68, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 7, partGroup: 'evo4' },
    { gx: 1.72, y: 0.36, gz: -5.85, sx: 0.48, sz: 7.0, height: 0.68, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 7, partGroup: 'evo4' },
    { gx: -1.62, y: 1.38, gz: -0.85, sx: 0.42, sz: 3.8, height: 0.54, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo4' },
    { gx: 1.62, y: 1.38, gz: -0.85, sx: 0.42, sz: 3.8, height: 0.54, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo4' },
    { gx: -1.24, y: -0.52, gz: -15.2, sx: 0.5, sz: 1.55, height: 1.72, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.24, y: -0.52, gz: -15.2, sx: 0.5, sz: 1.55, height: 1.72, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 2.24, z: 2.8 },
  hipPos: { x: 0.175, y: -0.155, z: -0.245 },
  hipRot: { x: 0.03, y: -0.075, z: -0.015 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: 0.2, z: -13.6 },
  ejectLocal: { x: 0, y: -2.4, z: -1.65 },
  handRightLocal: { x: 0.78, y: -1.85, z: 1.05 },
  handRightRot: { x: 0.12, y: 0.08, z: -0.05 },
  handLeftLocal: { x: -0.82, y: -1.25, z: -4.4 },
  handLeftRot: { x: -0.05, y: -0.2, z: 0.44 },
  worldScale: 0.034,
};

/**
 * ARMA 10 — BLOCK-50 CAL (Barrett .50 Style)
 * Exact concept sheet match:
 * - heavy darkGray receiver & vented forend shroud (top studs + dark recessed vent slots)
 * - massive 12x1 studded barrel ending in 3-chamber rectangular blocky muzzle brake
 * - darkRed upper stock comb, skeletonized stock frame & grip accents
 * - large slanted 3x2 darkGray box magazine + bipod legs + 5x1 darkGray block scope!
 */
export const BLOCK_50CAL_BLUEPRINT: WeaponBlueprint = {
  id: 'block50Cal',
  displayName: 'BLOCK-50 CAL',
  shortLabel: '.50 CAL',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.68,
  specs: [
    // --- HEAVY DARK GRAY RECEIVER & VENTED SHROUD ---
    { gx: 0, y: -1.35, gz: -0.15, sx: 2.15, sz: 6.2, height: 2.15, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 6, partGroup: 'base' },
    { gx: 0, y: -0.95, gz: -5.45, sx: 2.02, sz: 4.5, height: 1.72, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 5, partGroup: 'base' },
    // Dark recessed lateral cooling vents along forend shroud
    { gx: -1.04, y: -0.35, gz: -4.2, sx: 0.12, sz: 0.62, height: 0.62, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: -1.04, y: -0.35, gz: -5.2, sx: 0.12, sz: 0.62, height: 0.62, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: -1.04, y: -0.35, gz: -6.2, sx: 0.12, sz: 0.62, height: 0.62, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 1.04, y: -0.35, gz: -4.2, sx: 0.12, sz: 0.62, height: 0.62, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 1.04, y: -0.35, gz: -5.2, sx: 0.12, sz: 0.62, height: 0.62, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 1.04, y: -0.35, gz: -6.2, sx: 0.12, sz: 0.62, height: 0.62, color: 'carbon', studs: false, partGroup: 'base' },
    // Side bolt handle
    { gx: 1.32, y: -0.1, gz: -0.25, sx: 0.68, sz: 0.56, height: 0.36, color: 'silver', studs: false, partGroup: 'bolt' },

    // --- MASSIVE 12x1 STUDDED BARREL & 3-CHAMBER RECTANGULAR BARRETT MUZZLE BRAKE ---
    { gx: 0, y: -0.35, gz: -11.4, sx: 1.15, sz: 7.6, height: 0.96, color: 'darkGray', studs: true, studCountX: 1, studCountZ: 8, partGroup: 'base' },
    // Iconic heavy rectangular muzzle brake (darkGray blocks + carbon side vents)
    { gx: 0, y: -0.78, gz: -16.1, sx: 2.38, sz: 2.25, height: 1.85, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 2, partGroup: 'base' },
    { gx: -1.2, y: -0.42, gz: -15.65, sx: 0.16, sz: 0.56, height: 1.15, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: -1.2, y: -0.42, gz: -16.55, sx: 0.16, sz: 0.56, height: 1.15, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 1.2, y: -0.42, gz: -15.65, sx: 0.16, sz: 0.56, height: 1.15, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 1.2, y: -0.42, gz: -16.55, sx: 0.16, sz: 0.56, height: 1.15, color: 'carbon', studs: false, partGroup: 'base' },

    // --- HEAVY BIPOD ---
    { gx: -1.25, y: -4.2, gz: -7.15, sx: 0.62, sz: 0.62, height: 3.45, color: 'darkGray', rz: -0.28, studs: true, studDirection: 'front', studCountX: 1, partGroup: 'base' },
    { gx: 1.25, y: -4.2, gz: -7.15, sx: 0.62, sz: 0.62, height: 3.45, color: 'darkGray', rz: 0.28, studs: true, studDirection: 'front', studCountX: 1, partGroup: 'base' },

    // --- LARGE SLANTED 3x2 BOX MAGAZINE ---
    { gx: 0, y: -4.45, gz: -2.05, sx: 1.92, sz: 2.95, height: 3.15, color: 'darkGray', studs: true, studDirection: 'front', studCountX: 2, studCountZ: 1, partGroup: 'magazine' },

    // --- SKELETONIZED DARK GRAY + DARK RED STOCK & GRIP ---
    { gx: 0, y: 0.15, gz: 4.55, sx: 2.08, sz: 3.3, height: 0.72, color: 'darkRed', studs: true, studCountX: 2, studCountZ: 3, partGroup: 'base' },
    { gx: 0, y: -1.1, gz: 4.9, sx: 2.0, sz: 4.1, height: 1.28, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: -3.25, gz: 6.35, sx: 2.05, sz: 1.35, height: 3.05, color: 'darkRed', studs: false, partGroup: 'base' },
    { gx: 0, y: -3.25, gz: 4.35, sx: 1.92, sz: 2.9, height: 0.85, color: 'darkRed', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.65, gz: 3.05, sx: 1.75, sz: 1.15, height: 1.55, color: 'darkRed', studs: false, partGroup: 'base' },
    // Grip with darkRed accent panels
    { gx: 0, y: -3.95, gz: 1.45, sx: 1.55, sz: 1.48, height: 2.68, color: 'darkGray', rx: -0.32, studs: false, partGroup: 'base' },
    { gx: 0, y: -3.85, gz: 1.45, sx: 1.66, sz: 1.15, height: 2.25, color: 'darkRed', rx: -0.32, studs: false, partGroup: 'base' },

    // --- MODULAR 5x1 DARK GRAY BLOCK SCOPE ---
    { gx: 0, y: 0.8, gz: -1.85, sx: 1.15, sz: 0.7, height: 1.05, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 0.8, gz: 0.65, sx: 1.15, sz: 0.7, height: 1.05, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 1.6, gz: -0.6, sx: 1.6, sz: 5.2, height: 1.5, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 5, partGroup: 'base' },
    { gx: 0, y: 1.4, gz: -3.55, sx: 2.08, sz: 1.55, height: 1.88, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'base' },
    { gx: 0, y: 1.48, gz: 2.05, sx: 1.88, sz: 1.25, height: 1.72, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'base' },
    { gx: 0, y: 1.58, gz: -4.35, sx: 1.5, sz: 0.1, height: 1.5, color: 'neonCyan', kind: 'scopeLens', studs: false, partGroup: 'base' },
    { gx: 0, y: 1.62, gz: 2.7, sx: 1.35, sz: 0.1, height: 1.35, color: 'neonCyan', kind: 'scopeLens', studs: false, partGroup: 'base' },
    // Scope turret
    { gx: 0, y: 3.1, gz: -0.6, sx: 0.98, sz: 0.98, height: 0.56, color: 'darkGray', studs: false, partGroup: 'base' },

    // --- EVO LV 2 (Overclock MK.II: heavy darkRed flank rails + barrel stabilizer shroud) ---
    { gx: -1.34, y: -0.5, gz: -5.0, sx: 0.48, sz: 4.8, height: 0.74, color: 'darkRed', studs: true, studDirection: 'left', studCountZ: 5, partGroup: 'evo2' },
    { gx: 1.34, y: -0.5, gz: -5.0, sx: 0.48, sz: 4.8, height: 0.74, color: 'darkRed', studs: true, studDirection: 'right', studCountZ: 5, partGroup: 'evo2' },
    { gx: 0, y: -1.04, gz: -11.4, sx: 1.72, sz: 2.8, height: 0.62, color: 'silver', studs: true, studDirection: 'down', studCountX: 2, studCountZ: 3, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin Titan railgun fins + golden muzzle crown) ---
    { gx: -1.42, y: 0.28, gz: -6.2, sx: 0.38, sz: 7.0, height: 0.56, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 6, partGroup: 'evo3' },
    { gx: 1.42, y: 0.28, gz: -6.2, sx: 0.38, sz: 7.0, height: 0.56, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 6, partGroup: 'evo3' },
    { gx: -1.3, y: 1.24, gz: -0.8, sx: 0.32, sz: 3.8, height: 0.46, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo3' },
    { gx: 1.3, y: 1.24, gz: -0.8, sx: 0.32, sz: 3.8, height: 0.46, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo3' },
    { gx: 0, y: -0.96, gz: -17.55, sx: 2.68, sz: 1.05, height: 2.08, color: 'energyGold', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared oblivion railgun wings + rear crown + muzzle shroud) ---
    { gx: -1.82, y: 0.54, gz: -6.4, sx: 0.5, sz: 7.8, height: 0.72, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 7, partGroup: 'evo4' },
    { gx: 1.82, y: 0.54, gz: -6.4, sx: 0.5, sz: 7.8, height: 0.72, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 7, partGroup: 'evo4' },
    { gx: -1.7, y: 1.46, gz: -0.7, sx: 0.44, sz: 4.2, height: 0.58, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo4' },
    { gx: 1.7, y: 1.46, gz: -0.7, sx: 0.44, sz: 4.2, height: 0.58, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo4' },
    { gx: -1.62, y: -0.88, gz: -18.5, sx: 0.56, sz: 1.65, height: 2.24, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.62, y: -0.88, gz: -18.5, sx: 0.56, sz: 1.65, height: 2.24, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 2.35, z: 3.0 },
  hipPos: { x: 0.185, y: -0.155, z: -0.25 },
  hipRot: { x: 0.03, y: -0.075, z: -0.015 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: 0.15, z: -17.1 },
  ejectLocal: { x: 0, y: -3.2, z: -2.05 },
  handRightLocal: { x: 0.84, y: -2.25, z: 1.5 },
  handRightRot: { x: 0.12, y: 0.08, z: -0.05 },
  handLeftLocal: { x: -0.88, y: -1.05, z: -5.2 },
  handLeftRot: { x: -0.05, y: -0.2, z: 0.44 },
  worldScale: 0.031,
};
