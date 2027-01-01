import { H_PLATE, WEAPON_BRICK_SCALE } from '../../bricks/BrickMetrics.ts';
import type { WeaponBlueprint } from '../WeaponBlueprints.ts';

/**
 * ARMA 01 — SNAP-9 (Glock 17 Style)
 * Exact concept sheet match:
 * - 2-wide orange rear slide (6x2 visual density) + 2-wide red mid slide
 * - Cyan 2x2 front tactical compensator with dark vent slots & raised cyan front sight stud
 * - Red lower frame + trigger guard + cyan trigger + darkGray underbarrel rail
 * - 2x2 grip: lime, lime, yellow, lime + detachable 2x2 cyan extended magazine with front studs
 */
export const SNAP9_BLUEPRINT: WeaponBlueprint = {
  id: 'snap9',
  displayName: 'SNAP-9',
  shortLabel: 'PISTOLA',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.72,
  specs: [
    // --- SLIDE (Orange rear + Red mid, 2 studs wide) ---
    { gx: 0, y: 0.05, gz: -0.9, sx: 2, sz: 3, height: 'plate', color: 'orange', studs: true, partGroup: 'slide' },
    { gx: 0, y: 0.05, gz: -3.9, sx: 2, sz: 3, height: 'plate', color: 'red', studs: true, partGroup: 'slide' },

    // --- TACTICAL COMPENSATOR (Cyan front 2x2 block with dark vent slots, bore & raised front sight) ---
    { gx: 0, y: -0.82, gz: -6.35, sx: 2, sz: 1.9, height: 1.56, color: 'cyan', studs: false, partGroup: 'base' },
    // Dark recessed lateral vents + bore
    { gx: -0.98, y: -0.22, gz: -6.15, sx: 0.14, sz: 0.34, height: 0.56, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: -0.98, y: -0.22, gz: -6.68, sx: 0.14, sz: 0.34, height: 0.56, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 0.98, y: -0.22, gz: -6.15, sx: 0.14, sz: 0.34, height: 0.56, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 0.98, y: -0.22, gz: -6.68, sx: 0.14, sz: 0.34, height: 0.56, color: 'carbon', studs: false, partGroup: 'base' },
    { gx: 0, y: -0.24, gz: -7.28, sx: 0.68, sz: 0.14, height: 0.68, color: 'carbon', studs: false, partGroup: 'base' },
    // Raised cyan front sight stud tower + floating cyan ADS reticle above it
    { gx: 0, y: 0.72, gz: -6.55, sx: 1.0, sz: 0.95, height: 0.48, color: 'cyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'base' },
    { gx: 0, y: 1.72, gz: -6.55, sx: 1, sz: 1, height: 0.1, color: 'neonCyan', kind: 'holoSight', studs: false, partGroup: 'base' },

    // --- LOWER RED FRAME, UNDERBARREL RAIL & TRIGGER GUARD ---
    { gx: 0, y: -H_PLATE + 0.05, gz: -2.95, sx: 2, sz: 2.9, height: 'plate', color: 'red', studs: false, partGroup: 'base' },
    { gx: 0, y: -H_PLATE + 0.05, gz: -5.3, sx: 1.9, sz: 1.9, height: 'plate', color: 'red', studs: false, partGroup: 'base' },
    // Dark gray studded underbarrel accessory rail
    { gx: 0, y: -H_PLATE - 0.3, gz: -5.05, sx: 1.5, sz: 2.3, height: 0.36, color: 'darkGray', studs: true, studDirection: 'down', studCountX: 1, studCountZ: 3, partGroup: 'base' },
    // Red trigger guard frame
    { gx: 0, y: -H_PLATE - 1.0, gz: -2.35, sx: 1.1, sz: 1.95, height: 0.28, color: 'red', studs: false, partGroup: 'base' },
    { gx: 0, y: -H_PLATE - 0.98, gz: -3.28, sx: 1.1, sz: 0.32, height: 1.02, color: 'red', studs: false, partGroup: 'base' },
    // Cyan trigger blade
    { gx: 0, y: -H_PLATE - 0.68, gz: -2.02, sx: 0.52, sz: 0.42, height: 0.72, color: 'cyan', rx: 0.28, studs: false, partGroup: 'base' },

    // --- SIGNATURE 2x2 GRIP (Lime, Lime, Yellow, Lime) ---
    { gx: 0, y: -H_PLATE + 0.05, gz: -0.45, sx: 2, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },
    { gx: 0, y: -H_PLATE * 2 + 0.05, gz: -0.45, sx: 2, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },
    { gx: 0, y: -H_PLATE * 3 + 0.05, gz: -0.45, sx: 2, sz: 2, height: 'plate', color: 'yellow', studs: false, partGroup: 'base' },
    { gx: 0, y: -H_PLATE * 4 + 0.05, gz: -0.45, sx: 2, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },

    // --- DETACHABLE 2x2 CYAN MAGAZINE (front-facing studs matching sheet!) ---
    { gx: 0, y: -H_PLATE * 4 - 1.25, gz: -0.45, sx: 2, sz: 2, height: 1.32, color: 'cyan', studs: true, studDirection: 'front', studCountX: 2, studCountZ: 1, partGroup: 'magazine' },

    // --- EVO LV 2 (Overclock MK.II: studded tactical rails + heavy compensator + extended mag bumper) ---
    { gx: -1.24, y: -0.34, gz: -3.85, sx: 0.44, sz: 3.1, height: 0.62, color: 'darkGray', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo2' },
    { gx: 1.24, y: -0.34, gz: -3.85, sx: 0.44, sz: 3.1, height: 0.62, color: 'darkGray', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo2' },
    { gx: 0, y: -1.06, gz: -6.15, sx: 2.24, sz: 1.75, height: 0.44, color: 'silver', studs: true, studDirection: 'down', studCountX: 2, studCountZ: 2, partGroup: 'evo2' },
    { gx: 0, y: -H_PLATE * 4 - 1.88, gz: -0.45, sx: 2.16, sz: 2.18, height: 0.62, color: 'lime', studs: true, studDirection: 'front', studCountX: 2, studCountZ: 1, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin elevated energy accelerator fins + glowing muzzle crown) ---
    { gx: -1.38, y: 0.28, gz: -3.25, sx: 0.34, sz: 3.4, height: 0.52, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 4, partGroup: 'evo3' },
    { gx: 1.38, y: 0.28, gz: -3.25, sx: 0.34, sz: 3.4, height: 0.52, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 4, partGroup: 'evo3' },
    { gx: -1.46, y: -0.22, gz: -1.4, sx: 0.28, sz: 1.9, height: 0.44, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 2, partGroup: 'evo3' },
    { gx: 1.46, y: -0.22, gz: -1.4, sx: 0.28, sz: 1.9, height: 0.44, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 2, partGroup: 'evo3' },
    { gx: 0, y: -0.68, gz: -7.65, sx: 2.1, sz: 0.9, height: 1.18, color: 'energyGold', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared gilded plasma wing pods + rear crown + extended shroud) ---
    { gx: -1.68, y: 0.52, gz: -3.55, sx: 0.44, sz: 4.2, height: 0.62, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 4, partGroup: 'evo4' },
    { gx: 1.68, y: 0.52, gz: -3.55, sx: 0.44, sz: 4.2, height: 0.62, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 4, partGroup: 'evo4' },
    { gx: -1.78, y: -0.05, gz: -0.95, sx: 0.38, sz: 2.1, height: 0.54, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 2, partGroup: 'evo4' },
    { gx: 1.78, y: -0.05, gz: -0.95, sx: 0.38, sz: 2.1, height: 0.54, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 2, partGroup: 'evo4' },
    { gx: -1.32, y: -0.58, gz: -8.35, sx: 0.46, sz: 1.15, height: 1.38, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.32, y: -0.58, gz: -8.35, sx: 0.46, sz: 1.15, height: 1.38, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 1.72, z: 2.2 },
  hipPos: { x: 0.132, y: -0.118, z: -0.31 },
  hipRot: { x: 0.022, y: 0.055, z: -0.025 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: 0.1, z: -7.45 },
  ejectLocal: { x: 0, y: -3.2, z: -0.45 },
  handRightLocal: { x: 0.65, y: -2.05, z: 0.72 },
  handRightRot: { x: 0.12, y: 0.08, z: -0.06 },
  handLeftLocal: { x: -0.78, y: -2.18, z: 0.58 },
  handLeftRot: { x: 0.18, y: -0.26, z: 0.24 },
  worldScale: 0.03,
};

/**
 * ARMA 02 — BLOCK EAGLE .50 (Desert Eagle Style)
 * Exact concept sheet match:
 * - Heavy silver metallic slide (8x2 top studs along barrel) + darkGray rear serrations & ears
 * - DarkGray ported muzzle compensator + front sight post + bore
 * - DarkGray lower frame, trigger guard & underbarrel rail
 * - Angled bright orange 2x3 grip panels with lateral studs on both sides
 * - Detachable darkGray magazine with flared orange baseplate
 */
export const EAGLE50_BLUEPRINT: WeaponBlueprint = {
  id: 'eagle50',
  displayName: 'BLOCK EAGLE .50',
  shortLabel: 'EAGLE .50',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.74,
  specs: [
    // --- HEAVY SILVER SLIDE (8x2 studded top barrel + rear sight ears) ---
    { gx: 0, y: 0.0, gz: -4.2, sx: 2.0, sz: 7.4, height: 1.02, color: 'silver', studs: false, partGroup: 'slide' },
    { gx: 0, y: 0.72, gz: -4.95, sx: 1.92, sz: 4.9, height: 0.44, color: 'silver', studs: true, studCountX: 2, studCountZ: 7, partGroup: 'slide' },
    // Rear slide darkGray serration grip block + rear sight notch
    { gx: 0, y: 0.05, gz: -0.35, sx: 2.08, sz: 1.65, height: 1.06, color: 'darkGray', studs: false, partGroup: 'slide' },
    { gx: -0.68, y: 1.08, gz: -0.2, sx: 0.56, sz: 0.9, height: 0.48, color: 'darkGray', studs: false, partGroup: 'slide' },
    { gx: 0.68, y: 1.08, gz: -0.2, sx: 0.56, sz: 0.9, height: 0.48, color: 'darkGray', studs: false, partGroup: 'slide' },
    // Slide hammer at rear
    { gx: 0, y: -0.25, gz: 0.72, sx: 0.72, sz: 0.78, height: 0.85, color: 'darkGray', rx: -0.45, studs: false, partGroup: 'slide' },

    // --- PORTED DARK GRAY COMPENSATOR & MUZZLE ---
    { gx: 0, y: -0.42, gz: -8.35, sx: 2.04, sz: 1.55, height: 1.54, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 2, partGroup: 'base' },
    { gx: 0, y: 1.06, gz: -8.3, sx: 0.82, sz: 0.62, height: 0.52, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 0.1, gz: -9.16, sx: 0.82, sz: 0.22, height: 0.82, color: 'carbon', studs: false, partGroup: 'base' },
    // Clean floating cyan ADS reticle above front sight
    { gx: 0, y: 1.96, gz: -8.3, sx: 1, sz: 1, height: 0.1, color: 'neonCyan', kind: 'holoSight', studs: false, partGroup: 'base' },

    // --- DARK GRAY LOWER FRAME, PICATINNY RAIL & TRIGGER GUARD ---
    { gx: 0, y: -0.62, gz: -3.55, sx: 1.9, sz: 7.9, height: 0.66, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: -0.96, gz: -5.55, sx: 1.45, sz: 3.6, height: 0.36, color: 'darkGray', studs: true, studDirection: 'down', studCountX: 1, studCountZ: 4, partGroup: 'base' },
    // Beaver tail rear spur
    { gx: 0, y: -0.62, gz: 0.9, sx: 1.7, sz: 1.35, height: 0.42, color: 'darkGray', studs: false, partGroup: 'base' },
    // Trigger guard + trigger
    { gx: 0, y: -1.62, gz: -2.65, sx: 1.12, sz: 2.15, height: 0.28, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.58, gz: -3.65, sx: 1.12, sz: 0.34, height: 1.0, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.3, gz: -2.25, sx: 0.45, sz: 0.42, height: 0.72, color: 'silver', rx: 0.3, studs: false, partGroup: 'base' },

    // --- SIGNATURE ANGLED ORANGE 2x3 GRIP PANELS (with lateral studs on both sides!) ---
    { gx: 0, y: -3.9, gz: -0.35, sx: 1.82, sz: 2.25, height: 3.4, color: 'darkGray', rx: -0.2, studs: false, partGroup: 'base' },
    { gx: 0, y: -3.72, gz: -0.35, sx: 2.02, sz: 1.98, height: 3.25, color: 'orange', rx: -0.2, studs: true, studDirection: 'bothSides', studCountZ: 2, partGroup: 'base' },

    // --- DETACHABLE MAGAZINE (darkGray shaft + orange flared baseplate) ---
    { gx: 0, y: -4.55, gz: -0.1, sx: 1.62, sz: 1.95, height: 1.45, color: 'darkGray', rx: -0.2, studs: false, partGroup: 'magazine' },
    { gx: 0, y: -4.65, gz: -0.02, sx: 2.06, sz: 2.38, height: 0.62, color: 'orange', rx: -0.2, studs: false, partGroup: 'magazine' },

    // --- EVO LV 2 (Overclock MK.II: heavy twin side rails + ported shroud + extended baseplate) ---
    { gx: -1.22, y: 0.14, gz: -4.85, sx: 0.42, sz: 4.0, height: 0.64, color: 'orange', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo2' },
    { gx: 1.22, y: 0.14, gz: -4.85, sx: 0.42, sz: 4.0, height: 0.64, color: 'orange', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo2' },
    { gx: 0, y: -1.32, gz: -6.1, sx: 1.38, sz: 2.8, height: 0.62, color: 'silver', studs: true, studDirection: 'down', studCountX: 1, studCountZ: 3, partGroup: 'evo2' },
    { gx: 0, y: -5.18, gz: 0.08, sx: 2.18, sz: 2.48, height: 0.68, color: 'orange', rx: -0.2, studs: false, partGroup: 'evo2', followsMagazine: true },

    // --- EVO LV 3 (Pack-a-Brick: twin glowing accelerator rails + solar muzzle crown) ---
    { gx: -1.36, y: 0.72, gz: -4.4, sx: 0.34, sz: 4.4, height: 0.48, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: 1.36, y: 0.72, gz: -4.4, sx: 0.34, sz: 4.4, height: 0.48, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: -1.42, y: 0.08, gz: -1.65, sx: 0.3, sz: 2.1, height: 0.44, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 2, partGroup: 'evo3' },
    { gx: 1.42, y: 0.08, gz: -1.65, sx: 0.3, sz: 2.1, height: 0.44, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 2, partGroup: 'evo3' },
    { gx: 0, y: -0.68, gz: -9.58, sx: 2.24, sz: 1.05, height: 1.56, color: 'energyGold', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared solar plasma wing pods + rear crown + muzzle fins) ---
    { gx: -1.72, y: 0.96, gz: -4.45, sx: 0.46, sz: 5.0, height: 0.6, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: 1.72, y: 0.96, gz: -4.45, sx: 0.46, sz: 5.0, height: 0.6, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: -1.76, y: 0.24, gz: -1.25, sx: 0.4, sz: 2.3, height: 0.56, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 2, partGroup: 'evo4' },
    { gx: 1.76, y: 0.24, gz: -1.25, sx: 0.4, sz: 2.3, height: 0.56, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 2, partGroup: 'evo4' },
    { gx: -1.42, y: -0.64, gz: -10.35, sx: 0.48, sz: 1.28, height: 1.68, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.42, y: -0.64, gz: -10.35, sx: 0.48, sz: 1.28, height: 1.68, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 1.96, z: 2.4 },
  hipPos: { x: 0.138, y: -0.122, z: -0.318 },
  hipRot: { x: 0.018, y: 0.052, z: -0.025 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: 0.25, z: -9.3 },
  ejectLocal: { x: 0, y: -3.5, z: -0.1 },
  handRightLocal: { x: 0.68, y: -2.2, z: 0.45 },
  handRightRot: { x: 0.12, y: 0.08, z: -0.06 },
  handLeftLocal: { x: -0.82, y: -2.35, z: 0.35 },
  handLeftRot: { x: 0.18, y: -0.26, z: 0.24 },
  worldScale: 0.0295,
};
