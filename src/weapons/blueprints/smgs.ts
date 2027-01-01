import { H_PLATE, WEAPON_BRICK_SCALE } from '../../bricks/BrickMetrics.ts';
import type { WeaponBlueprint } from '../WeaponBlueprints.ts';

/**
 * ARMA 03 — ARC-BLASTER (MP5 / Vector Style)
 * Exact concept sheet match:
 * - darkGreen 5x2 studded top rail + front sight ear + vertical foregrip + folding stock
 * - red 2-wide forend with lateral studs + angled red pistol grip
 * - royalBlue upper receiver stripe + curved 3x2 royalBlue magazine
 * - orange lower receiver + lime magwell collar
 * - yellow 2x2 curved top sight + yellow studded muzzle block
 */
export const ARC_BLASTER_BLUEPRINT: WeaponBlueprint = {
  id: 'arcBlaster',
  displayName: 'ARC-BLASTER',
  shortLabel: 'ARC SMG',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.86,
  specs: [
    // --- TOP DARK GREEN RAIL (5x2 + rear) + FRONT SIGHT ---
    { gx: 0, y: 0.45, gz: -3.1, sx: 2.0, sz: 8.6, height: 0.64, color: 'darkGreen', studs: true, studCountX: 2, studCountZ: 8, partGroup: 'base' },
    { gx: -0.66, y: 1.05, gz: -7.1, sx: 0.56, sz: 0.72, height: 0.68, color: 'darkGreen', studs: false, partGroup: 'base' },
    { gx: 0.66, y: 1.05, gz: -7.1, sx: 0.56, sz: 0.72, height: 0.68, color: 'darkGreen', studs: false, partGroup: 'base' },

    // --- YELLOW 2x2 CURVED TOP SIGHT (signature silhouette) + FLOATING CYAN RETICLE ---
    { gx: 0, y: 1.08, gz: -1.65, sx: 1.65, sz: 2.0, height: 1.05, color: 'yellow', kind: 'curvedSight', studs: true, partGroup: 'base' },
    { gx: 0, y: 2.24, gz: -7.1, sx: 1, sz: 1, height: 0.1, color: 'neonCyan', kind: 'holoSight', studs: false, partGroup: 'base' },

    // --- YELLOW STUDDED MUZZLE BLOCK ---
    { gx: 0, y: -0.55, gz: -8.1, sx: 1.4, sz: 1.5, height: 0.92, color: 'yellow', studs: true, studCountX: 1, studCountZ: 2, partGroup: 'base' },

    // --- RED HANDGUARD WITH BOTH-SIDES STUDS + DARK GREEN VERTICAL FOREGRIP ---
    { gx: 0, y: -0.95, gz: -5.3, sx: 2.05, sz: 4.4, height: 1.42, color: 'red', studs: true, studDirection: 'bothSides', studCountZ: 5, partGroup: 'base' },
    { gx: 0, y: -3.25, gz: -5.75, sx: 1.25, sz: 1.18, height: 2.35, color: 'darkGreen', studs: true, studDirection: 'front', studCountX: 1, studCountZ: 1, partGroup: 'base' },

    // --- ROYAL BLUE UPPER RECEIVER + ORANGE LOWER + LIME MAGWELL ---
    { gx: 0, y: -0.45, gz: -1.2, sx: 2.02, sz: 4.2, height: 0.92, color: 'royalBlue', studs: false, partGroup: 'base' },
    { gx: 0, y: -0.95, gz: -0.85, sx: 1.96, sz: 3.1, height: 0.56, color: 'orange', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.85, gz: -2.4, sx: 1.98, sz: 1.5, height: 1.15, color: 'lime', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.85, gz: -0.8, sx: 1.92, sz: 1.9, height: 0.92, color: 'orange', studs: false, partGroup: 'base' },
    // Charging handle knob
    { gx: -1.16, y: -0.05, gz: -2.0, sx: 0.45, sz: 0.65, height: 0.34, color: 'silver', studs: false, partGroup: 'bolt' },

    // --- ANGLED RED PISTOL GRIP & TRIGGER GUARD ---
    { gx: 0, y: -2.45, gz: -1.1, sx: 1.1, sz: 1.45, height: 0.28, color: 'red', studs: false, partGroup: 'base' },
    { gx: 0, y: -4.15, gz: 0.25, sx: 1.48, sz: 1.45, height: 2.55, color: 'red', rx: -0.32, studs: false, partGroup: 'base' },

    // --- STEPPED CURVED ROYAL BLUE 3x2 MAGAZINE ---
    { gx: 0, y: -3.25, gz: -2.55, sx: 1.65, sz: 1.38, height: 1.52, color: 'royalBlue', rx: 0.14, studs: false, partGroup: 'magazine' },
    { gx: 0, y: -4.55, gz: -2.85, sx: 1.65, sz: 1.38, height: 1.52, color: 'royalBlue', rx: 0.32, studs: false, partGroup: 'magazine' },
    { gx: 0, y: -5.45, gz: -3.32, sx: 1.68, sz: 1.44, height: 1.0, color: 'royalBlue', rx: 0.44, studs: false, partGroup: 'magazine' },

    // --- STEPPED FOLDING STOCK (darkGreen + royalBlue) ---
    { gx: 0, y: 0.12, gz: 2.9, sx: 1.75, sz: 4.1, height: 0.72, color: 'darkGreen', studs: true, studCountX: 2, studCountZ: 4, partGroup: 'base' },
    { gx: 0, y: -0.68, gz: 3.6, sx: 1.65, sz: 2.6, height: 0.85, color: 'darkGreen', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.75, gz: 4.5, sx: 1.65, sz: 1.0, height: 1.45, color: 'royalBlue', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.65, gz: 3.6, sx: 1.65, sz: 0.9, height: 1.05, color: 'darkGreen', studs: false, partGroup: 'base' },

    // --- EVO LV 2 (Overclock MK.II: heavy stabilizer side rails + extended lime mag bumper) ---
    { gx: -1.28, y: -0.28, gz: -5.0, sx: 0.48, sz: 3.8, height: 0.66, color: 'yellow', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo2' },
    { gx: 1.28, y: -0.28, gz: -5.0, sx: 0.48, sz: 3.8, height: 0.66, color: 'yellow', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo2' },
    { gx: 0, y: -6.02, gz: -3.65, sx: 1.88, sz: 1.62, height: 0.72, color: 'lime', rx: 0.44, studs: true, studDirection: 'front', studCountX: 2, studCountZ: 1, partGroup: 'evo2', followsMagazine: true },
    { gx: 0, y: -1.15, gz: -7.95, sx: 1.86, sz: 1.35, height: 0.56, color: 'darkGray', studs: false, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin elevated accelerator fins + golden muzzle core) ---
    { gx: -1.38, y: 0.48, gz: -4.4, sx: 0.36, sz: 4.2, height: 0.54, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 4, partGroup: 'evo3' },
    { gx: 1.38, y: 0.48, gz: -4.4, sx: 0.36, sz: 4.2, height: 0.54, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 4, partGroup: 'evo3' },
    { gx: -1.44, y: -0.05, gz: -1.4, sx: 0.32, sz: 2.2, height: 0.46, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 2, partGroup: 'evo3' },
    { gx: 1.44, y: -0.05, gz: -1.4, sx: 0.32, sz: 2.2, height: 0.46, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 2, partGroup: 'evo3' },
    { gx: 0, y: -0.78, gz: -9.2, sx: 1.82, sz: 0.92, height: 1.24, color: 'energyGold', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared tempest wing coils + rear crown + muzzle fins) ---
    { gx: -1.72, y: 0.72, gz: -4.2, sx: 0.46, sz: 4.9, height: 0.64, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: 1.72, y: 0.72, gz: -4.2, sx: 0.46, sz: 4.9, height: 0.64, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: -1.76, y: 0.14, gz: -1.0, sx: 0.4, sz: 2.5, height: 0.56, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 2, partGroup: 'evo4' },
    { gx: 1.76, y: 0.14, gz: -1.0, sx: 0.4, sz: 2.5, height: 0.56, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 2, partGroup: 'evo4' },
    { gx: -1.26, y: -0.68, gz: -9.95, sx: 0.48, sz: 1.25, height: 1.48, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.26, y: -0.68, gz: -9.95, sx: 0.48, sz: 1.25, height: 1.48, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 2.24, z: 2.6 },
  hipPos: { x: 0.158, y: -0.136, z: -0.305 },
  hipRot: { x: 0.012, y: 0.055, z: -0.032 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: -0.1, z: -8.9 },
  ejectLocal: { x: 0, y: -3.5, z: -2.6 },
  handRightLocal: { x: 0.78, y: -2.55, z: 0.8 },
  handRightRot: { x: 0.12, y: 0.06, z: -0.05 },
  handLeftLocal: { x: -0.78, y: -2.1, z: -5.2 },
  handLeftRot: { x: 0.06, y: -0.18, z: 0.34 },
  worldScale: 0.045,
};

/**
 * ARMA 04 — BRICK-P90 (FN P90 Style)
 * Exact concept sheet match:
 * - Olive bullpup rear 4x3 body + integrated front grip loop
 * - royalBlue lower thumbhole frame framing the open grip cutout
 * - darkGray upper front receiver bridge + open reflex sight hood + boxy studded muzzle brake
 * - Horizontal translucent amber 6x2 top magazine lying flat along the upper spine!
 */
export const BRICK_P90_BLUEPRINT: WeaponBlueprint = {
  id: 'brickP90',
  displayName: 'BRICK-P90',
  shortLabel: 'P90',
  isMelee: false,
  scale: WEAPON_BRICK_SCALE * 0.86,
  specs: [
    // --- OLIVE BULLPUP REAR BODY (4x3 solid block stack) ---
    { gx: 0, y: -1.65, gz: 1.55, sx: 2.1, sz: 5.0, height: 2.2, color: 'olive', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.78, gz: 4.18, sx: 2.12, sz: 0.65, height: 2.45, color: 'darkGray', studs: false, partGroup: 'base' },

    // --- ROYAL BLUE LOWER THUMBHOLE FRAME ---
    { gx: 0, y: -2.65, gz: -0.95, sx: 1.85, sz: 1.55, height: 1.15, color: 'royalBlue', studs: false, partGroup: 'base' },
    { gx: 0, y: -2.95, gz: 1.2, sx: 1.85, sz: 1.15, height: 1.38, color: 'royalBlue', studs: false, partGroup: 'base' },
    { gx: 0, y: -3.25, gz: -0.1, sx: 1.85, sz: 3.1, height: 0.72, color: 'royalBlue', studs: false, partGroup: 'base' },
    // Front integrated grip + trigger guard loop in olive
    { gx: 0, y: -2.95, gz: -3.35, sx: 1.85, sz: 1.45, height: 1.45, color: 'olive', studs: false, partGroup: 'base' },
    { gx: 0, y: -3.25, gz: -4.25, sx: 1.85, sz: 0.85, height: 1.75, color: 'olive', studs: false, partGroup: 'base' },
    { gx: 0, y: -1.8, gz: -3.55, sx: 1.9, sz: 2.65, height: 1.1, color: 'olive', studs: false, partGroup: 'base' },

    // --- DARK GRAY FRONT RECEIVER ARCH & OPEN REFLEX HOOD ---
    { gx: 0, y: -0.7, gz: -3.65, sx: 2.08, sz: 3.9, height: 1.35, color: 'darkGray', studs: false, partGroup: 'base' },
    // Elevated sight arch bridge
    { gx: 0, y: 0.65, gz: -2.9, sx: 2.0, sz: 2.8, height: 0.7, color: 'darkGray', studs: true, studCountX: 2, studCountZ: 3, partGroup: 'base' },
    { gx: 0, y: 0.58, gz: -5.1, sx: 1.95, sz: 1.3, height: 0.75, color: 'darkGray', rx: -0.4, studs: false, partGroup: 'base' },
    // Clean reflex sight wings flanking floating cyan reticle
    { gx: -0.74, y: 1.32, gz: -3.65, sx: 0.3, sz: 1.4, height: 0.92, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0.74, y: 1.32, gz: -3.65, sx: 0.3, sz: 1.4, height: 0.92, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 2.15, gz: -3.65, sx: 1.7, sz: 1.1, height: 0.24, color: 'darkGray', studs: false, partGroup: 'base' },
    { gx: 0, y: 1.78, gz: -3.65, sx: 1, sz: 1, height: 0.1, color: 'neonCyan', kind: 'holoSight', studs: false, partGroup: 'base' },

    // --- BOXY DARK GRAY STUDDED MUZZLE BRAKE ---
    { gx: 0, y: -0.55, gz: -6.25, sx: 1.15, sz: 1.35, height: 1.15, color: 'darkGray', studs: true, studDirection: 'bothSides', studCountZ: 2, partGroup: 'base' },
    { gx: 0, y: 0.55, gz: -6.25, sx: 1.12, sz: 1.3, height: 0.08, color: 'darkGray', studs: true, studCountX: 1, studCountZ: 2, partGroup: 'base' },
    { gx: 0, y: -0.25, gz: -6.96, sx: 0.56, sz: 0.12, height: 0.56, color: 'carbon', studs: false, partGroup: 'base' },

    // --- SIGNATURE HORIZONTAL TRANSLUCENT AMBER 6x2 TOP MAGAZINE ---
    { gx: 0, y: 0.52, gz: 0.95, sx: 1.88, sz: 5.8, height: H_PLATE * 0.95, color: 'amberTranslucent', studs: true, studCountX: 2, studCountZ: 6, partGroup: 'magazine' },

    // --- EVO LV 2 (Overclock MK.II: twin amber studded side pods + heavy collar) ---
    { gx: -1.32, y: -0.32, gz: -3.8, sx: 0.48, sz: 3.6, height: 0.68, color: 'amberTranslucent', studs: true, studDirection: 'left', studCountZ: 4, partGroup: 'evo2' },
    { gx: 1.32, y: -0.32, gz: -3.8, sx: 0.48, sz: 3.6, height: 0.68, color: 'amberTranslucent', studs: true, studDirection: 'right', studCountZ: 4, partGroup: 'evo2' },
    { gx: 0, y: -1.02, gz: -6.15, sx: 1.72, sz: 1.4, height: 0.5, color: 'silver', studs: false, partGroup: 'evo2' },

    // --- EVO LV 3 (Pack-a-Brick: twin flanking plasma rails + energy muzzle crown) ---
    { gx: -1.36, y: 0.68, gz: -0.6, sx: 0.34, sz: 4.8, height: 0.46, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: 1.36, y: 0.68, gz: -0.6, sx: 0.34, sz: 4.8, height: 0.46, color: 'energyGold', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo3' },
    { gx: -1.38, y: 0.12, gz: -4.2, sx: 0.3, sz: 2.8, height: 0.42, color: 'energyCyan', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo3' },
    { gx: 1.38, y: 0.12, gz: -4.2, sx: 0.3, sz: 2.8, height: 0.42, color: 'energyCyan', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo3' },
    { gx: 0, y: -0.78, gz: -7.28, sx: 1.72, sz: 0.9, height: 1.32, color: 'energyGold', studs: true, studCountX: 2, studCountZ: 1, partGroup: 'evo3' },

    // --- EVO LV 4 (OMEGA-BRICK: flared singularity wing pods + rear crown + muzzle fins) ---
    { gx: -1.7, y: 0.88, gz: -0.85, sx: 0.46, sz: 5.4, height: 0.6, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: 1.7, y: 0.88, gz: -0.85, sx: 0.46, sz: 5.4, height: 0.6, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 5, partGroup: 'evo4' },
    { gx: -1.74, y: 0.28, gz: -4.2, sx: 0.4, sz: 3.1, height: 0.56, color: 'energyGold', studs: true, studDirection: 'left', studCountZ: 3, partGroup: 'evo4' },
    { gx: 1.74, y: 0.28, gz: -4.2, sx: 0.4, sz: 3.1, height: 0.56, color: 'energyGold', studs: true, studDirection: 'right', studCountZ: 3, partGroup: 'evo4' },
    { gx: -1.24, y: -0.68, gz: -8.05, sx: 0.48, sz: 1.22, height: 1.5, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
    { gx: 1.24, y: -0.68, gz: -8.05, sx: 0.48, sz: 1.22, height: 1.5, color: 'energyCyan', studs: true, studCountX: 1, studCountZ: 1, partGroup: 'evo4' },
  ],
  adsSightLocal: { x: 0, y: 1.78, z: 2.8 },
  hipPos: { x: 0.152, y: -0.124, z: -0.295 },
  hipRot: { x: 0.016, y: 0.058, z: -0.032 },
  adsRot: { x: 0, y: 0, z: 0 },
  muzzleLocal: { x: 0, y: 0.0, z: -6.9 },
  ejectLocal: { x: 0, y: 1.2, z: 0.95 },
  handRightLocal: { x: 0.72, y: -1.95, z: -1.25 },
  handRightRot: { x: 0.1, y: 0.06, z: -0.05 },
  handLeftLocal: { x: -0.78, y: -1.55, z: -3.55 },
  handLeftRot: { x: 0.06, y: -0.2, z: 0.36 },
  worldScale: 0.045,
};
