import { WEAPON_BRICK_SCALE } from '../../bricks/BrickMetrics.ts';
import type { WeaponBlueprint } from '../WeaponBlueprints.ts';

/**
 * ARMA 07 — BRICK-PUMP 12 (Remington 870 Style)
 * Exact concept sheet match:
 * - darkGray receiver with silver ejection port ('bolt')
 * - long darkGray 8x2 studded top barrel + lower parallel magazine tube
 * - bright orange ribbed 3x2 pump forend ('pump') under barrel
 * - stepped red + royalBlue striped 4x3 buttstock with red top studs!
 */
export const BRICK_PUMP12_BLUEPRINT: WeaponBlueprint = {
  id: 'brickPump12',
  displayName: 'BRICK-PUMP 12',
  shortLabel: 'PUMP 12',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.96,
  specs: [
    // --- DARK GRAY RECEIVER & SILVER EJECTION PORT ---
    { gx: 0, y: -1.15, gz: 0.1, sx: 2.04, sz: 4.5, height: 1.72, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 4, partGroup: 'base' },
    { gx: 0.96, y: -0.35, gz: -0.3, sx: 0.28, sz: 1.75, height: 0.68, color: 'silver', studs: false, partGroup: 'bolt' },
    // Rear receiver ramp & front sight bead
    { gx: 0, y: 0.56, gz: 1.85, sx: 1.7, sz: 0.9, height: 0.42, color: 'darkGray', studs: false, partGroup: 'base' },

    // --- LONG 8x2 DARK GRAY STUDDED BARREL + PARALLEL MAG TUBE ---
    { gx: 0, y: -0.15, gz: -5.6, sx: 1.75, sz: 7.9, height: 0.78, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 9, partGroup: 'base' },
    { gx: 0, y: -0.95, gz: -5.6, sx: 1.25, sz: 7.8, height: 0.78, color: 'darkGray', studs: false, partGroup: 'base' },
    // Barrel clamp + raised front bead sight
    { gx: 0, y: -0.95, gz: -8.35, sx: 1.82, sz: 0.72, height: 1.56, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 0.6, gz: -9.0, sx: 0.75, sz: 0.6, height: 0.52, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 1.55, gz: -9.0, sx: 1, sz: 1, height: 0.1, color: 'neonCyan', kind: 'holoSight', studs: false, partGroup: 'base' },

    // --- BRIGHT ORANGE RIBBED 3x2 PUMP FOREND ('pump' slides back/forward on each shot!) ---
    { gx: 0, y: -1.42, gz: -5.2, sx: 2.28, sz: 3.3, height: 1.25, color: 'orange', studs: false, partGroup: 'pump' },
    { gx: 0, y: -1.36, gz: -4.2, sx: 2.38, sz: 0.42, height: 1.12, color: 'orange', studs: false, partGroup: 'pump' },
    { gx: 0, y: -1.36, gz: -5.0, sx: 2.38, sz: 0.42, height: 1.12, color: 'orange', studs: false, partGroup: 'pump' },
    { gx: 0, y: -1.36, gz: -5.8, sx: 2.38, sz: 0.42, height: 1.12, color: 'orange', studs: false, partGroup: 'pump' },
    { gx: 0, y: -1.36, gz: -6.5, sx: 2.38, sz: 0.42, height: 1.12, color: 'orange', studs: false, partGroup: 'pump' },

    // --- TRIGGER GUARD ---
    { gx: 0, y: -1.78, gz: 0.95, sx: 1.0, sz: 1.65, height: 0.28, color: 'darkGray', studs: false, partGroup: 'base' },

    // --- SIGNATURE RED + ROYAL BLUE STRIPED 4x3 BUTTSTOCK ---
    { gx: 0, y: -1.55, gz: 3.1, sx: 1.78, sz: 1.65, height: 1.5, color: 'red', rx: -0.25, studs: false, partGroup: 'base' },
    { gx: 0, y: -0.85, gz: 5.55, sx: 1.92, sz: 4.15, height: 1.12, color: 'red', studs: true, studCountX: 2, studCountZ: 4, partGroup: 'base' },
    { gx: 0, y: -1.72, gz: 5.55, sx: 1.94, sz: 4.05, height: 0.92, color: 'royalBlue', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.6, gz: 5.95, sx: 1.94, sz: 3.2, height: 0.92, color: 'red', studs: false, partGroup: 'base' },
    // Blue recoil buttpad
    { gx: 0, y: -2.75, gz: 7.65, sx: 1.98, sz: 0.56, height: 3.15, color: 'royalBlue', studs: false, partGroup: 'base' },

    // --- EVO LV 2 (Overclock MK.II: twin orange side shell saddles + heavy choke collar) ---
    { gx: -1.24, y: -0.38, gz: -0.35, sx: 0.44, sz: 3.9, height: 0.85, color: 'orange', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo2' },
    { gx: 1.24, y: -0.38, gz: -0.35, sx: 0.44, sz: 3.9, height: 0.85, color: 'orange', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo2' },
    { gx: 0, y: -1.16, gz: -9.85, sx: 1.88, sz: 1.45, height: 1.62, color: 'silver', studs: true, studDirection: 'down', studCountX: 2, studCountZ: 1, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin glowing barrel accelerator rails + thunder choke crown) ---
    { gx: -1.24, y: 0.35, gz: -4.2, sx: 0.34, sz: 4.4, height: 0.52, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: 1.24, y: 0.35, gz: -4.2, sx: 0.34, sz: 4.4, height: 0.52, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: -1.36, y: -0.1, gz: -0.35, sx: 0.3, sz: 2.6, height: 0.46, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo3' },
    { gx: 1.36, y: -0.1, gz: -0.35, sx: 0.3, sz: 2.6, height: 0.46, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo3' },
    { gx: 0, y: -0.42, gz: -10.75, sx: 2.1, sz: 1.0, height: 1.18, color: 'energyGold', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared cataclysm wing stabilizers + rear crown + muzzle fins) ---
    { gx: -1.62, y: 0.58, gz: -4.2, sx: 0.46, sz: 5.0, height: 0.64, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: 1.62, y: 0.58, gz: -4.2, sx: 0.46, sz: 5.0, height: 0.64, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: -1.72, y: 0.08, gz: -0.2, sx: 0.4, sz: 3.0, height: 0.58, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo4' },
    { gx: 1.72, y: 0.08, gz: -0.2, sx: 0.4, sz: 3.0, height: 0.58, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo4' },
    { gx: -1.36, y: -0.38, gz: -11.6, sx: 0.5, sz: 1.35, height: 1.56, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.36, y: -0.38, gz: -11.6, sx: 0.5, sz: 1.35, height: 1.56, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 1.55, z: 2.6 },
  hipPos: { x: 0.172, y: -0.136, z: -0.316 },
  hipRot: { x: 0.012, y: 0.05, z: -0.035 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: 0.2, z: -9.8 },
  ejectLocal: { x: 0.2, y: -1.5, z: -0.8 },
  handRightLocal: { x: 0.78, y: -1.9, z: 2.75 },
  handRightRot: { x: 0.18, y: 0.08, z: -0.04 },
  handLeftLocal: { x: -0.85, y: -1.25, z: -5.2 },
  handLeftRot: { x: -0.04, y: -0.2, z: 0.45 },
  worldScale: 0.053,
};

/**
 * ARMA 08 — AUTO-12 BLOCK (AA-12 Style)
 * Exact concept sheet match:
 * - darkGray boxy 5x2 receiver & wide forend shroud covered in top + lateral studs
 * - raised darkGray front & rear sight towers + muzzle tube + side bolt handle
 * - massive layered 4x4 darkGray drum magazine with dense front-facing studs!
 * - red + carbon black 4x3 buttstock & striped pistol grip
 */
export const AUTO12_BLUEPRINT: WeaponBlueprint = {
  id: 'auto12',
  displayName: 'AUTO-12 BLOCK',
  shortLabel: 'AUTO-12',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.94,
  specs: [
    // --- DARK GRAY BOXY 5x2 RECEIVER & WIDE STUDDED FOREND ---
    { gx: 0, y: -1.2, gz: -0.35, sx: 2.15, sz: 5.2, height: 2.0, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 6, partGroup: 'base' },
    { gx: 0, y: -1.08, gz: -4.95, sx: 2.24, sz: 4.6, height: 1.88, color: 'darkGray', studs: true, studDirection: 'bothSides', studCountZ: 5, partGroup: 'base' },
    { gx: 0, y: 0.76, gz: -4.95, sx: 2.16, sz: 4.5, height: 0.24, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 5, partGroup: 'base' },
    // Sight towers + floating cyan ADS reticle
    { gx: 0, y: 0.8, gz: 0.85, sx: 1.75, sz: 0.82, height: 1.15, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 0.85, gz: -6.85, sx: 1.55, sz: 0.76, height: 1.25, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 2.38, gz: -6.85, sx: 1, sz: 1, height: 0.1, color: 'neonCyan', kind: 'holoSight', studs: false, partGroup: 'base' },
    // Muzzle barrel extension + side bolt handle
    { gx: 0, y: -0.65, gz: -8.35, sx: 1.15, sz: 2.2, height: 1.1, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 1.28, y: -0.15, gz: -1.45, sx: 0.55, sz: 0.75, height: 0.36, color: 'silver', studs: false, partGroup: 'bolt' },

    // --- MASSIVE 4x4 LAYERED BLOCK DRUM MAGAZINE (dense front-facing studs matching Sheet 08!) ---
    { gx: 0, y: -4.35, gz: -2.25, sx: 3.1, sz: 1.78, height: 3.1, color: 'darkGray', studs: true, studDirection: 'front', studCountX: 3, studCountZ: 1, partGroup: 'magazine' },
    { gx: 0, y: -5.1, gz: -2.25, sx: 2.0, sz: 1.82, height: 4.5, color: 'darkGray', studs: true, studDirection: 'front', studCountX: 2, studCountZ: 1, partGroup: 'magazine' },
    { gx: 0, y: -3.75, gz: -2.25, sx: 4.25, sz: 1.76, height: 1.95, color: 'darkGray', studs: true, studDirection: 'front', studCountX: 4, studCountZ: 1, partGroup: 'magazine' },
    // Inner drum hub detail (carbon black ring)
    { gx: 0, y: -3.55, gz: -3.18, sx: 1.6, sz: 0.18, height: 1.6, color: 'carbon', studs: false, partGroup: 'magazine' },

    // --- RED & CARBON BLACK 4x3 BUTTSTOCK + GRIP ---
    { gx: 0, y: 0.1, gz: 4.45, sx: 1.86, sz: 4.6, height: 0.78, color: 'red', studs: true, studCountX: 2, studCountZ: 5, partGroup: 'base' },
    { gx: 0, y: -0.95, gz: 4.45, sx: 1.82, sz: 4.5, height: 1.08, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.02, gz: 5.05, sx: 1.86, sz: 3.4, height: 1.08, color: 'red', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.18, gz: 6.72, sx: 1.9, sz: 0.56, height: 3.1, color: 'darkGray', studs: false, partGroup: 'base' },
    // Red/black grip
    { gx: 0, y: -3.75, gz: 0.95, sx: 1.48, sz: 1.45, height: 2.65, color: 'red', rx: -0.32, studs: false, partGroup: 'base' },
    { gx: 0, y: -3.35, gz: 0.85, sx: 1.54, sz: 0.82, height: 1.9, color: 'carbon', rx: -0.32, studs: false, partGroup: 'base' },

    // --- EVO LV 2 (Overclock MK.II: heavy red studded flank rails + extended drum muzzle shroud) ---
    { gx: -1.4, y: -0.24, gz: -4.95, sx: 0.48, sz: 4.1, height: 0.68, color: 'red', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo2' },
    { gx: 1.4, y: -0.24, gz: -4.95, sx: 0.48, sz: 4.1, height: 0.68, color: 'red', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo2' },
    { gx: 0, y: -1.16, gz: -8.35, sx: 1.82, sz: 1.65, height: 0.64, color: 'silver', studs: false, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin elevated energy rails + cyclone muzzle crown) ---
    { gx: -1.48, y: 0.62, gz: -4.3, sx: 0.36, sz: 4.8, height: 0.54, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: 1.48, y: 0.62, gz: -4.3, sx: 0.36, sz: 4.8, height: 0.54, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: -1.52, y: -0.02, gz: -0.6, sx: 0.32, sz: 2.6, height: 0.46, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo3' },
    { gx: 1.52, y: -0.02, gz: -0.6, sx: 0.32, sz: 2.6, height: 0.46, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo3' },
    { gx: 0, y: -0.92, gz: -9.85, sx: 1.98, sz: 1.0, height: 1.44, color: 'energyGold', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared apocalypse wing pods + rear crown + muzzle fins) ---
    { gx: -1.84, y: 0.86, gz: -4.25, sx: 0.48, sz: 5.4, height: 0.66, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: 1.84, y: 0.86, gz: -4.25, sx: 0.48, sz: 5.4, height: 0.66, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: -1.88, y: 0.16, gz: -0.35, sx: 0.42, sz: 3.0, height: 0.58, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo4' },
    { gx: 1.88, y: 0.16, gz: -0.35, sx: 0.42, sz: 3.0, height: 0.58, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo4' },
    { gx: -1.38, y: -0.86, gz: -10.65, sx: 0.52, sz: 1.38, height: 1.66, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.38, y: -0.86, gz: -10.65, sx: 0.52, sz: 1.38, height: 1.66, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 2.38, z: 2.6 },
  hipPos: { x: 0.178, y: -0.148, z: -0.318 },
  hipRot: { x: 0.008, y: 0.048, z: -0.034 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: -0.1, z: -9.4 },
  ejectLocal: { x: 0, y: -3.2, z: -2.25 },
  handRightLocal: { x: 0.8, y: -2.35, z: 1.05 },
  handRightRot: { x: 0.12, y: 0.08, z: -0.05 },
  handLeftLocal: { x: -0.92, y: -1.05, z: -4.95 },
  handLeftRot: { x: -0.05, y: -0.2, z: 0.45 },
  worldScale: 0.051,
};
