import { WEAPON_BRICK_SCALE } from '../../bricks/BrickMetrics.ts';
import type { WeaponBlueprint } from '../WeaponBlueprints.ts';

/**
 * ARMA 05 — BRICK-8 RAIL (M4A1 Style)
 * Exact concept sheet match:
 * - darkGreen 8x2 continuous studded top rail + cyan front & rear sight ears
 * - orange front muzzle/barrel block (top studs)
 * - multicolor 4x2 handguard (purple front, red mid, lime rear, all with lateral studs)
 * - royalBlue upper receiver, red magwell, lime rear lower receiver, red+royalBlue grip
 * - curved royalBlue magazine + adjustable royalBlue 4x3 M4 buttstock
 */
export const BRICK8_RAIL_BLUEPRINT: WeaponBlueprint = {
  id: 'brick8Rail',
  displayName: 'BRICK-8 RAIL',
  shortLabel: 'BRICK-8',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.96,
  specs: [
    // --- CONTINUOUS 8x2 DARK GREEN TOP RAIL ---
    { gx: 0, y: 0.45, gz: -3.65, sx: 2.0, sz: 8.4, height: 0.72, color: 'darkGreen', studs: true, studCountX: 2, studCountZ: 8, partGroup: 'base' },
    // Cyan rear & front sight ear blocks
    { gx: 0, y: 1.15, gz: -0.15, sx: 1.85, sz: 1.0, height: 0.78, color: 'cyan', studs: false, partGroup: 'base' },
    { gx: 0, y: 1.15, gz: -7.15, sx: 1.85, sz: 1.05, height: 0.88, color: 'cyan', studs: false, partGroup: 'base' },
    { gx: 0, y: 2.42, gz: -7.15, sx: 1, sz: 1, height: 0.1, color: 'neonCyan', kind: 'holoSight', studs: false, partGroup: 'base' },

    // --- ORANGE FRONT BARREL & MUZZLE ---
    { gx: 0, y: -0.65, gz: -9.0, sx: 1.35, sz: 2.0, height: 0.96, color: 'orange', studs: true, studCountX: 1, studCountZ: 2, partGroup: 'base' },

    // --- MULTICOLOR 4x2 HANDGUARD (purple front + red mid + lime rear + lateral studs) ---
    { gx: 0, y: -0.95, gz: -7.1, sx: 2.05, sz: 1.55, height: 1.44, color: 'purple', studs: true, studDirection: 'bothSides', studCountZ: 2, partGroup: 'base' },
    { gx: 0, y: -0.95, gz: -5.15, sx: 2.05, sz: 2.45, height: 1.44, color: 'red', studs: true, studDirection: 'bothSides', studCountZ: 3, partGroup: 'base' },
    { gx: 0, y: -0.95, gz: -3.2, sx: 2.05, sz: 1.55, height: 1.44, color: 'lime', studs: true, studDirection: 'bothSides', studCountZ: 2, partGroup: 'base' },
    { gx: 0, y: -1.3, gz: -5.3, sx: 1.9, sz: 4.5, height: 0.42, color: 'purple', studs: false, partGroup: 'base' },

    // --- RECEIVER (royalBlue upper, red magwell, lime rear lower, darkGray bolt) ---
    { gx: 0, y: -0.45, gz: -0.65, sx: 2.04, sz: 3.7, height: 0.94, color: 'royalBlue', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.05, gz: -1.75, sx: 1.98, sz: 1.65, height: 1.62, color: 'red', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.75, gz: 0.15, sx: 1.98, sz: 2.25, height: 1.32, color: 'lime', studs: false, partGroup: 'base' },
    // Charging handle / side bolt
    { gx: 1.12, y: -0.15, gz: -0.35, sx: 0.36, sz: 1.1, height: 0.36, color: 'darkGray', studs: false, partGroup: 'bolt' },

    // --- TRIGGER GUARD & STRIPED RED/BLUE PISTOL GRIP ---
    { gx: 0, y: -2.4, gz: -0.25, sx: 1.0, sz: 1.55, height: 0.28, color: 'lime', studs: false, partGroup: 'base' },
    { gx: 0, y: -4.2, gz: 0.88, sx: 1.48, sz: 1.42, height: 2.65, color: 'red', rx: -0.32, studs: false, partGroup: 'base' },
    { gx: 0, y: -3.65, gz: 0.72, sx: 1.54, sz: 1.46, height: 0.56, color: 'royalBlue', rx: -0.32, studs: false, partGroup: 'base' },

    // --- CURVED ROYAL BLUE MAGAZINE ---
    { gx: 0, y: -3.35, gz: -1.85, sx: 1.58, sz: 1.45, height: 1.55, color: 'royalBlue', rx: 0.14, studs: false, partGroup: 'magazine' },
    { gx: 0, y: -4.75, gz: -2.18, sx: 1.58, sz: 1.45, height: 1.55, color: 'royalBlue', rx: 0.3, studs: false, partGroup: 'magazine' },
    { gx: 0, y: -5.6, gz: -2.65, sx: 1.62, sz: 1.5, height: 0.9, color: 'royalBlue', rx: 0.42, studs: false, partGroup: 'magazine' },

    // --- ADJUSTABLE ROYAL BLUE 4x3 M4 STOCK ---
    { gx: 0, y: -0.32, gz: 2.2, sx: 1.05, sz: 2.4, height: 0.9, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: -0.1, gz: 4.35, sx: 1.82, sz: 3.85, height: 1.08, color: 'royalBlue', studs: true, studCountX: 2, studCountZ: 4, partGroup: 'base' },
    { gx: 0, y: -1.18, gz: 4.6, sx: 1.72, sz: 2.75, height: 1.15, color: 'royalBlue', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.15, gz: 5.55, sx: 1.75, sz: 1.2, height: 1.32, color: 'royalBlue', studs: false, partGroup: 'base' },

    // --- EVO LV 2 (Overclock MK.II: heavy orange flank rails + extended lime mag bumper + barrel collar) ---
    { gx: -1.32, y: -0.22, gz: -4.75, sx: 0.48, sz: 4.1, height: 0.66, color: 'orange', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo2' },
    { gx: 1.32, y: -0.22, gz: -4.75, sx: 0.48, sz: 4.1, height: 0.66, color: 'orange', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo2' },
    { gx: 0, y: -6.12, gz: -2.95, sx: 1.82, sz: 1.68, height: 0.75, color: 'lime', rx: 0.42, studs: true, studDirection: 'front', studCountX: 2, studCountZ: 1, partGroup: 'evo2', followsMagazine: true },
    { gx: 0, y: -1.16, gz: -8.65, sx: 1.72, sz: 1.55, height: 0.56, color: 'silver', studs: false, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin elevated energy rail fins + glowing muzzle accelerator) ---
    { gx: -1.42, y: 0.56, gz: -4.5, sx: 0.36, sz: 4.8, height: 0.56, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: 1.42, y: 0.56, gz: -4.5, sx: 0.36, sz: 4.8, height: 0.56, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: -1.48, y: -0.04, gz: -1.0, sx: 0.32, sz: 2.3, height: 0.48, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 2, partGroup: 'evo3' },
    { gx: 1.48, y: -0.04, gz: -1.0, sx: 0.32, sz: 2.3, height: 0.48, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 2, partGroup: 'evo3' },
    { gx: 0, y: -0.92, gz: -10.4, sx: 1.82, sz: 0.96, height: 1.28, color: 'energyGold', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared god-breaker wing pods + rear crown + muzzle shroud fins) ---
    { gx: -1.78, y: 0.8, gz: -4.35, sx: 0.48, sz: 5.5, height: 0.68, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: 1.78, y: 0.8, gz: -4.35, sx: 0.48, sz: 5.5, height: 0.68, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: -1.82, y: 0.16, gz: -0.7, sx: 0.42, sz: 2.6, height: 0.58, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo4' },
    { gx: 1.82, y: 0.16, gz: -0.7, sx: 0.42, sz: 2.6, height: 0.58, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo4' },
    { gx: -1.28, y: -0.82, gz: -11.2, sx: 0.5, sz: 1.35, height: 1.56, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.28, y: -0.82, gz: -11.2, sx: 0.5, sz: 1.35, height: 1.56, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 2.42, z: 2.6 },
  hipPos: { x: 0.172, y: -0.144, z: -0.312 },
  hipRot: { x: 0.008, y: 0.052, z: -0.032 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: -0.2, z: -10.0 },
  ejectLocal: { x: 0, y: -3.5, z: -1.85 },
  handRightLocal: { x: 0.78, y: -2.6, z: 0.95 },
  handRightRot: { x: 0.12, y: 0.08, z: -0.05 },
  handLeftLocal: { x: -0.82, y: -1.1, z: -5.1 },
  handLeftRot: { x: -0.06, y: -0.22, z: 0.48 },
  worldScale: 0.0525,
};

/**
 * ARMA 06 — AK-BLOCK 47 (AK-47 Style)
 * Exact concept sheet match:
 * - darkGray 5x2 metallic receiver with top studs + right-side bolt handle + barrel/gas block/front AK sight tower
 * - woodBrown 4x3 wooden buttstock, angled wooden grip & wooden handguard with lateral studs
 * - stepped curved bright orange 4x2 banana magazine with lateral studs!
 */
export const AK47_BLUEPRINT: WeaponBlueprint = {
  id: 'ak47',
  displayName: 'AK-BLOCK 47',
  shortLabel: 'AK-47',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.95,
  specs: [
    // --- DARK GRAY STAMPED RECEIVER (5x2 studded top dust cover) ---
    { gx: 0, y: -1.25, gz: -0.45, sx: 2.02, sz: 5.4, height: 1.72, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 0.45, gz: -0.45, sx: 1.88, sz: 5.0, height: 0.56, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 6, partGroup: 'base' },
    // Right-side charging bolt handle
    { gx: 1.25, y: -0.25, gz: -1.45, sx: 0.72, sz: 0.52, height: 0.36, color: 'silver', studs: false, partGroup: 'bolt' },

    // --- BARREL, GAS TUBE & FRONT AK SIGHT TOWER ---
    { gx: 0, y: -0.35, gz: -8.3, sx: 0.85, sz: 5.4, height: 0.74, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 0.25, gz: -6.8, sx: 0.96, sz: 2.8, height: 0.62, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 0.32, gz: -9.85, sx: 1.15, sz: 0.85, height: 1.62, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 2.26, gz: -9.85, sx: 1, sz: 1, height: 0.1, color: 'neonCyan', kind: 'holoSight', studs: false, partGroup: 'base' },

    // --- WOOD BROWN HANDGUARD (top + lateral studs) ---
    { gx: 0, y: -0.95, gz: -4.95, sx: 2.08, sz: 3.4, height: 1.62, color: 'woodBrown', studs: true, studDirection: 'bothSides', studCountZ: 4, partGroup: 'base' },
    { gx: 0, y: 0.64, gz: -4.95, sx: 1.85, sz: 3.3, height: 0.24, color: 'woodBrown', studs: true, studCountX: 2, studCountZ: 4, partGroup: 'base' },

    // --- WOOD BROWN 4x3 STEPPED BUTTSTOCK ---
    { gx: 0, y: -0.58, gz: 4.35, sx: 1.84, sz: 4.3, height: 1.05, color: 'woodBrown', studs: true, studCountX: 2, studCountZ: 5, partGroup: 'base' },
    { gx: 0, y: -1.52, gz: 4.85, sx: 1.82, sz: 3.3, height: 1.0, color: 'woodBrown', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.42, gz: 5.45, sx: 1.82, sz: 2.1, height: 0.96, color: 'woodBrown', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.48, gz: 6.52, sx: 1.86, sz: 0.42, height: 2.98, color: 'darkGray', studs: false, partGroup: 'base' },

    // --- WOOD BROWN ANGLED PISTOL GRIP & TRIGGER GUARD ---
    { gx: 0, y: -2.05, gz: 0.35, sx: 1.0, sz: 1.5, height: 0.28, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: -3.75, gz: 1.6, sx: 1.48, sz: 1.42, height: 2.65, color: 'woodBrown', rx: -0.34, studs: false, partGroup: 'base' },

    // --- STEPPED CURVED BRIGHT ORANGE 4x2 BANANA MAGAZINE (with lateral studs) ---
    { gx: 0, y: -2.95, gz: -1.85, sx: 1.66, sz: 1.62, height: 1.75, color: 'orange', rx: 0.16, studs: true, studDirection: 'bothSides', studCountZ: 2, partGroup: 'magazine' },
    { gx: 0, y: -4.45, gz: -2.35, sx: 1.66, sz: 1.62, height: 1.75, color: 'orange', rx: 0.34, studs: true, studDirection: 'bothSides', studCountZ: 2, partGroup: 'magazine' },
    { gx: 0, y: -5.65, gz: -3.05, sx: 1.68, sz: 1.66, height: 1.42, color: 'orange', rx: 0.5, studs: true, studDirection: 'bothSides', studCountZ: 2, partGroup: 'magazine' },

    // --- EVO LV 2 (Overclock MK.II: heavy armored side rails + extended banana mag bumper) ---
    { gx: -1.32, y: -0.26, gz: -4.85, sx: 0.46, sz: 3.8, height: 0.66, color: 'darkGray', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo2' },
    { gx: 1.32, y: -0.26, gz: -4.85, sx: 0.46, sz: 3.8, height: 0.66, color: 'darkGray', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo2' },
    { gx: 0, y: -6.32, gz: -3.5, sx: 1.84, sz: 1.82, height: 0.72, color: 'darkGray', rx: 0.5, studs: true, studDirection: 'bothSides', studCountZ: 2, partGroup: 'evo2', followsMagazine: true },
    { gx: 0, y: -0.82, gz: -8.65, sx: 1.24, sz: 1.9, height: 0.52, color: 'silver', studs: false, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin gold accelerator rails + cyan muzzle booster) ---
    { gx: -1.42, y: 0.52, gz: -4.2, sx: 0.36, sz: 4.5, height: 0.52, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: 1.42, y: 0.52, gz: -4.2, sx: 0.36, sz: 4.5, height: 0.52, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: -1.44, y: -0.05, gz: -0.85, sx: 0.32, sz: 2.3, height: 0.46, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 2, partGroup: 'evo3' },
    { gx: 1.44, y: -0.05, gz: -0.85, sx: 0.32, sz: 2.3, height: 0.46, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 2, partGroup: 'evo3' },
    { gx: 0, y: -0.62, gz: -11.35, sx: 1.56, sz: 1.05, height: 1.15, color: 'energyCyan', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared imperial wing coils + rear crown + golden muzzle fins) ---
    { gx: -1.78, y: 0.78, gz: -4.1, sx: 0.48, sz: 5.2, height: 0.64, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: 1.78, y: 0.78, gz: -4.1, sx: 0.48, sz: 5.2, height: 0.64, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: -1.8, y: 0.14, gz: -0.6, sx: 0.42, sz: 2.6, height: 0.58, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo4' },
    { gx: 1.8, y: 0.14, gz: -0.6, sx: 0.42, sz: 2.6, height: 0.58, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo4' },
    { gx: -1.2, y: -0.58, gz: -12.15, sx: 0.5, sz: 1.4, height: 1.48, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.2, y: -0.58, gz: -12.15, sx: 0.5, sz: 1.4, height: 1.48, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 2.26, z: 2.6 },
  hipPos: { x: 0.172, y: -0.144, z: -0.316 },
  hipRot: { x: 0.01, y: 0.052, z: -0.032 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: 0.0, z: -10.9 },
  ejectLocal: { x: 0, y: -3.6, z: -2.0 },
  handRightLocal: { x: 0.78, y: -2.35, z: 1.55 },
  handRightRot: { x: 0.12, y: 0.08, z: -0.05 },
  handLeftLocal: { x: -0.86, y: -0.95, z: -4.95 },
  handLeftRot: { x: -0.06, y: -0.2, z: 0.48 },
  worldScale: 0.052,
};
