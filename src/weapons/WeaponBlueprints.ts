import type { BrickSpec } from '../bricks/BrickBuilder.ts';
import { H_PLATE, H_TALL, WEAPON_BRICK_SCALE } from '../bricks/BrickMetrics.ts';
import type { Vec3, WeaponId } from '../core/Types.ts';

export interface WeaponBlueprint {
  id: WeaponId;
  displayName: string;
  shortLabel: string;
  slot: number;
  isMelee: boolean;
  scale: number;
  specs: BrickSpec[];
  /** Local position (in brick units) where the camera eye aligns in ADS. */
  adsSightLocal: Vec3;
  /** Hip-fire transform relative to camera eye (in meters / radians). */
  hipPos: Vec3;
  hipRot: Vec3;
  /** ADS subtle rotation tweak (radians). */
  adsRot: Vec3;
  /** Muzzle local position (in brick units) for tracer & flash origin. */
  muzzleLocal: Vec3;
  /** Ejection point for Snap Reload discarded bricks (in brick units). */
  ejectLocal: Vec3;
  /** Anchor for the right gloved hand (in brick units). */
  handRightLocal: Vec3;
  /** Anchor for the left support gloved hand (in brick units). */
  handLeftLocal: Vec3;
  /** Pivot for hinged sight (Weapon 2) in brick units. */
  sightHingePivot?: Vec3;
  /** Scale for third-person miniature weapon held by bots. */
  worldScale: number;
}

export const WEAPON_BLUEPRINTS: Record<WeaponId, WeaponBlueprint> = {
  /**
   * 1. Pistola Táctica / Subfusil Compacto — SNAP-9 (Cyberpunk Tactical Upgrade)
   */
  pistol: {
    id: 'pistol',
    displayName: 'SNAP-9',
    shortLabel: 'PISTOLA',
    slot: 1,
    isMelee: false,
    scale: WEAPON_BRICK_SCALE,
    specs: [
      // Top slide: orange 3-stud rear + red 3-stud mid (signature real-block silhouette).
      { gx: 0, y: 0, gz: -1.0, sx: 1, sz: 3, height: 'plate', color: 'orange', studs: true, partGroup: 'slide' },
      { gx: 0, y: 0, gz: -4.0, sx: 1, sz: 3, height: 'plate', color: 'red', studs: true, partGroup: 'slide' },

      // Cyan Holographic ADS Reflex Sight riding on top of the slide!
      { gx: 0, y: H_PLATE, gz: -1.8, sx: 1, sz: 1, height: 'tall', color: 'gunmetal', kind: 'holoSight', studs: false, partGroup: 'slide' },

      // Lower red frame + metallic gunmetal side rail trim.
      { gx: 0, y: -H_PLATE, gz: -3.0, sx: 1, sz: 3, height: 'plate', color: 'red', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_PLATE, gz: -6.0, sx: 1, sz: 3, height: 'plate', color: 'red', studs: true, partGroup: 'base' },
      { gx: -0.54, y: -H_PLATE * 0.45, gz: -4.0, sx: 0.14, sz: 5.4, height: 0.28, color: 'gunmetal', studs: false, partGroup: 'base' },
      { gx: 0.54, y: -H_PLATE * 0.45, gz: -4.0, sx: 0.14, sz: 5.4, height: 0.28, color: 'gunmetal', studs: false, partGroup: 'base' },
      { gx: -0.59, y: -H_PLATE * 0.25, gz: -4.5, sx: 0.06, sz: 3.8, height: 0.09, color: 'neonOrange', studs: false, partGroup: 'base' },
      { gx: 0.59, y: -H_PLATE * 0.25, gz: -4.5, sx: 0.06, sz: 3.8, height: 0.09, color: 'neonOrange', studs: false, partGroup: 'base' },

      // Tall cyan front sight block at muzzle (-7).
      { gx: 0, y: 0, gz: -7.0, sx: 1, sz: 1, height: 'tall', color: 'cyan', studs: true, partGroup: 'base' },

      // Cyan underbarrel tactical module + gunmetal muzzle core.
      { gx: 0, y: -H_PLATE - H_TALL, gz: -5.0, sx: 1, sz: 1, height: 'tall', color: 'cyan', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_PLATE * 0.85, gz: -7.45, sx: 0.65, sz: 0.42, height: 0.48, color: 'gunmetal', studs: false, partGroup: 'base' },

      // Grip: 4 horizontal signature plates (lime, lime, yellow, lime) + glowing circuit trace.
      { gx: 0, y: -H_PLATE, gz: -0.5, sx: 1, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_PLATE * 2, gz: -0.5, sx: 1, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_PLATE * 3, gz: -0.5, sx: 1, sz: 2, height: 'plate', color: 'yellow', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_PLATE * 4, gz: -0.5, sx: 1, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },
      { gx: -0.54, y: -H_PLATE * 3.1, gz: -0.5, sx: 0.07, sz: 0.9, height: 1.5, color: 'neonCyan', studs: false, partGroup: 'base' },
      { gx: 0.54, y: -H_PLATE * 3.1, gz: -0.5, sx: 0.07, sz: 0.9, height: 1.5, color: 'neonCyan', studs: false, partGroup: 'base' },

      // Extended cyan magazine block protruding below grip (detaches on Snap Reload!).
      { gx: 0, y: -H_PLATE * 4 - H_TALL, gz: -0.1, sx: 1, sz: 1, height: 'tall', color: 'cyan', studs: false, partGroup: 'magazine' },
      { gx: 0, y: -H_PLATE * 4 - H_TALL - 0.14, gz: -0.1, sx: 1.05, sz: 1.05, height: 0.18, color: 'gunmetal', studs: false, partGroup: 'magazine' },

      // Evolution Lv2: side stabilizer rails + extended mag collar.
      { gx: -0.78, y: -H_PLATE * 0.85, gz: -4.2, sx: 1, sz: 2, height: 0.42, color: 'cyan', studs: false, partGroup: 'evo2' },
      { gx: 0.78, y: -H_PLATE * 0.85, gz: -4.2, sx: 1, sz: 2, height: 0.42, color: 'cyan', studs: false, partGroup: 'evo2' },
      { gx: 0, y: -H_PLATE * 4 - H_TALL - 0.48, gz: -0.1, sx: 1, sz: 1, height: 0.35, color: 'lime', studs: false, partGroup: 'evo2' },

      // Evolution Lv3: energy-cyan muzzle compensator + golden dorsal fins.
      { gx: 0, y: -H_PLATE * 0.9, gz: -8.0, sx: 1, sz: 1, height: 0.9, color: 'energyCyan', studs: true, partGroup: 'evo3' },
      { gx: -0.7, y: 0.08, gz: -1.5, sx: 1, sz: 2, height: 0.36, color: 'energyGold', studs: false, partGroup: 'evo3' },
      { gx: 0.7, y: 0.08, gz: -1.5, sx: 1, sz: 2, height: 0.36, color: 'energyGold', studs: false, partGroup: 'evo3' },
    ],
    adsSightLocal: { x: 0, y: H_PLATE + 0.78, z: 2.3 },
    hipPos: { x: 0.165, y: -0.155, z: -0.29 },
    hipRot: { x: 0.03, y: -0.06, z: -0.02 },
    adsRot: { x: 0, y: 0, z: 0 },
    muzzleLocal: { x: 0, y: H_PLATE * 0.4, z: -7.9 },
    ejectLocal: { x: 0, y: -H_PLATE * 4.5, z: -0.1 },
    handRightLocal: { x: 0.25, y: -1.9, z: 0.45 },
    handLeftLocal: { x: -0.45, y: -1.65, z: -4.2 },
    worldScale: 0.056,
  },

  /**
   * 2. Blaster Pesado con Mira Curva — ARC-BLASTER (Cyberpunk Tactical Upgrade)
   */
  blaster: {
    id: 'blaster',
    displayName: 'ARC-BLASTER',
    shortLabel: 'BLASTER',
    slot: 2,
    isMelee: false,
    scale: WEAPON_BRICK_SCALE * 1.05,
    specs: [
      // Top dark-green rail: 4 rear studs + 3 front studs (signature silhouette).
      { gx: 0, y: 0, gz: -1.5, sx: 1, sz: 4, height: 'plate', color: 'darkGreen', studs: true, partGroup: 'base' },
      { gx: 0, y: 0, gz: -5.0, sx: 1, sz: 3, height: 'plate', color: 'darkGreen', studs: true, partGroup: 'base' },

      // Rear holographic reflex optic co-witnessed with the curved yellow front canopy!
      { gx: 0, y: H_PLATE, gz: -1.2, sx: 1, sz: 1, height: 'tall', color: 'gunmetal', kind: 'holoSight', studs: false, partGroup: 'base' },

      // Large curved yellow sight sitting on front half of green rail (hinges open on reload!).
      { gx: 0, y: H_PLATE, gz: -4.55, sx: 1, sz: 2, height: 'tall', color: 'yellow', kind: 'curvedSight', studs: true, partGroup: 'sightHinge' },

      // Hidden glowing energy core revealed when the yellow curved sight flips open.
      { gx: 0, y: H_PLATE + 0.05, gz: -4.5, sx: 1, sz: 1, height: 0.56, color: 'energyGold', studs: false, partGroup: 'energyCore' },

      // Underbarrel plates: lime (mid) + red (muzzle) + metallic gunmetal shrouds & neon conduits.
      { gx: 0, y: -H_PLATE, gz: -3.5, sx: 1, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_PLATE, gz: -5.5, sx: 1, sz: 2, height: 'plate', color: 'red', studs: false, partGroup: 'base' },
      { gx: -0.55, y: -0.1, gz: -3.6, sx: 0.14, sz: 5.2, height: 0.42, color: 'gunmetal', studs: false, partGroup: 'base' },
      { gx: 0.55, y: -0.1, gz: -3.6, sx: 0.14, sz: 5.2, height: 0.42, color: 'gunmetal', studs: false, partGroup: 'base' },
      { gx: -0.62, y: 0.08, gz: -3.8, sx: 0.06, sz: 4.2, height: 0.09, color: 'neonCyan', studs: false, partGroup: 'base' },
      { gx: 0.62, y: 0.08, gz: -3.8, sx: 0.06, sz: 4.2, height: 0.09, color: 'neonCyan', studs: false, partGroup: 'base' },

      // Thick heavy grip: dark blue top + 2 big red blocks below + carbon side wrap.
      { gx: 0, y: -H_TALL, gz: -1.5, sx: 1, sz: 2, height: 'tall', color: 'darkBlue', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_TALL * 2, gz: -1.5, sx: 1, sz: 2, height: 'tall', color: 'red', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_TALL * 3, gz: -1.5, sx: 1, sz: 2, height: 'tall', color: 'red', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_TALL * 2.1, gz: -0.45, sx: 0.85, sz: 0.14, height: 1.65, color: 'carbon', studs: false, partGroup: 'base' },

      // Evolution Lv2: twin side power-cell bricks + lime underbarrel stabilizer.
      { gx: -0.82, y: -H_PLATE * 0.4, gz: -3.0, sx: 1, sz: 3, height: 0.52, color: 'yellow', studs: false, partGroup: 'evo2' },
      { gx: 0.82, y: -H_PLATE * 0.4, gz: -3.0, sx: 1, sz: 3, height: 0.52, color: 'yellow', studs: false, partGroup: 'evo2' },
      { gx: 0, y: -H_PLATE - 0.55, gz: -5.5, sx: 1, sz: 1, height: 0.55, color: 'lime', studs: false, partGroup: 'evo2' },

      // Evolution Lv3: energy-gold dorsal fins + muzzle accelerator ring.
      { gx: -0.74, y: H_PLATE + 0.12, gz: -4.6, sx: 1, sz: 2, height: 0.48, color: 'energyGold', studs: false, partGroup: 'evo3' },
      { gx: 0.74, y: H_PLATE + 0.12, gz: -4.6, sx: 1, sz: 2, height: 0.48, color: 'energyGold', studs: false, partGroup: 'evo3' },
      { gx: 0, y: -H_PLATE * 0.7, gz: -7.0, sx: 1, sz: 1, height: 1.05, color: 'energyGold', studs: false, partGroup: 'evo3' },
    ],
    sightHingePivot: { x: 0, y: H_PLATE, z: -5.6 },
    adsSightLocal: { x: 0, y: H_PLATE + 0.78, z: 2.5 },
    hipPos: { x: 0.175, y: -0.165, z: -0.27 },
    hipRot: { x: 0.03, y: -0.07, z: -0.02 },
    adsRot: { x: 0, y: 0, z: 0 },
    muzzleLocal: { x: 0, y: H_PLATE * 0.25, z: -6.9 },
    ejectLocal: { x: 0, y: H_PLATE + 0.65, z: -4.5 },
    handRightLocal: { x: 0.28, y: -2.05, z: -0.55 },
    handLeftLocal: { x: -0.5, y: -1.1, z: -4.4 },
    worldScale: 0.056,
  },

  /**
   * 3. Rifle Táctico / Escopeta Larga — BRICK-8 RAIL (Cyberpunk Tactical Upgrade)
   */
  rifle: {
    id: 'rifle',
    displayName: 'BRICK-8 RAIL',
    shortLabel: 'RIFLE / ESC.',
    slot: 3,
    isMelee: false,
    scale: WEAPON_BRICK_SCALE * 0.94,
    specs: [
      // Continuous 8-stud dark-green top rail (two 4x1 plates end-to-end).
      { gx: 0, y: 0, gz: -1.5, sx: 1, sz: 4, height: 'plate', color: 'darkGreen', studs: true, partGroup: 'base' },
      { gx: 0, y: 0, gz: -5.5, sx: 1, sz: 4, height: 'plate', color: 'darkGreen', studs: true, partGroup: 'base' },

      // Cyan Holographic ADS Reflex Optic on top of the 8-stud rail!
      { gx: 0, y: H_PLATE, gz: -2.0, sx: 1, sz: 1, height: 'tall', color: 'gunmetal', kind: 'holoSight', studs: false, partGroup: 'base' },

      // Muzzle front cyan tall block + orange plate + bottom red muzzle bar.
      { gx: 0, y: -H_PLATE, gz: -8.0, sx: 1, sz: 1, height: 'tall', color: 'cyan', studs: true, partGroup: 'base' },
      { gx: 0, y: -H_PLATE * 2, gz: -9.5, sx: 1, sz: 2, height: 'plate', color: 'orange', studs: true, partGroup: 'base' },
      { gx: 0, y: -H_PLATE * 3, gz: -9.0, sx: 1, sz: 3, height: 'plate', color: 'red', studs: false, partGroup: 'base' },

      // Gunmetal rail shrouds & glowing neon cyan power traces along barrel.
      { gx: -0.56, y: -0.15, gz: -5.0, sx: 0.14, sz: 7.4, height: 0.38, color: 'gunmetal', studs: false, partGroup: 'base' },
      { gx: 0.56, y: -0.15, gz: -5.0, sx: 0.14, sz: 7.4, height: 0.38, color: 'gunmetal', studs: false, partGroup: 'base' },
      { gx: -0.63, y: 0.02, gz: -5.0, sx: 0.06, sz: 6.2, height: 0.09, color: 'neonCyan', studs: false, partGroup: 'base' },
      { gx: 0.63, y: 0.02, gz: -5.0, sx: 0.06, sz: 6.2, height: 0.09, color: 'neonCyan', studs: false, partGroup: 'base' },

      // Multicolor handguard (mid red & purple slide back on Snap Reload!).
      { gx: 0, y: -H_PLATE, gz: -3.5, sx: 1, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_PLATE, gz: -6.0, sx: 1, sz: 3, height: 'plate', color: 'red', studs: false, partGroup: 'pump' },
      { gx: 0, y: -H_PLATE * 2, gz: -5.0, sx: 1, sz: 3, height: 'plate', color: 'purple', studs: false, partGroup: 'pump' },
      { gx: 0, y: -H_PLATE * 2, gz: -7.5, sx: 1, sz: 2, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },

      // Heavy grip: dark blue top + 2 big red blocks below.
      { gx: 0, y: -H_TALL, gz: -1.5, sx: 1, sz: 2, height: 'tall', color: 'darkBlue', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_TALL * 2, gz: -1.5, sx: 1, sz: 2, height: 'tall', color: 'red', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_TALL * 3, gz: -1.5, sx: 1, sz: 2, height: 'tall', color: 'red', studs: false, partGroup: 'base' },

      // Evolution Lv2: side orange tactical rails + rear lime stock stub.
      { gx: -0.82, y: -H_PLATE * 0.45, gz: -4.8, sx: 1, sz: 4, height: 0.44, color: 'orange', studs: false, partGroup: 'evo2' },
      { gx: 0.82, y: -H_PLATE * 0.45, gz: -4.8, sx: 1, sz: 4, height: 0.44, color: 'orange', studs: false, partGroup: 'evo2' },
      { gx: 0, y: -H_PLATE * 1.1, gz: 0.9, sx: 1, sz: 2, height: 0.85, color: 'lime', studs: false, partGroup: 'evo2' },

      // Evolution Lv3: glowing energy-cyan rail strips + flared breacher muzzle block.
      { gx: -0.72, y: H_PLATE * 0.25, gz: -5.5, sx: 1, sz: 3, height: 0.34, color: 'energyCyan', studs: false, partGroup: 'evo3' },
      { gx: 0.72, y: H_PLATE * 0.25, gz: -5.5, sx: 1, sz: 3, height: 0.34, color: 'energyCyan', studs: false, partGroup: 'evo3' },
      { gx: 0, y: -H_PLATE * 2.1, gz: -11.0, sx: 1, sz: 1, height: 1.05, color: 'energyGold', studs: true, partGroup: 'evo3' },
    ],
    adsSightLocal: { x: 0, y: H_PLATE + 0.78, z: 2.4 },
    hipPos: { x: 0.175, y: -0.165, z: -0.23 },
    hipRot: { x: 0.025, y: -0.055, z: -0.015 },
    adsRot: { x: 0, y: 0, z: 0 },
    muzzleLocal: { x: 0, y: -H_PLATE * 0.8, z: -10.8 },
    ejectLocal: { x: 0.3, y: -H_PLATE * 1.2, z: -5.5 },
    handRightLocal: { x: 0.28, y: -2.05, z: -0.55 },
    handLeftLocal: { x: -0.45, y: -1.45, z: -5.4 },
    worldScale: 0.05,
  },

  /**
   * 4. Espada Cuerpo a Cuerpo de Cubos — BLOK-BLADE (Cyberpunk Plasma Upgrade)
   */
  sword: {
    id: 'sword',
    displayName: 'BLOK-BLADE',
    shortLabel: 'ESPADA',
    slot: 4,
    isMelee: true,
    scale: WEAPON_BRICK_SCALE * 1.08,
    specs: [
      // Handle below crossguard (y = 0): lime bar + darkBlue/purple pommel + carbon wrap.
      { gx: 0, y: -H_PLATE, gz: 0, sx: 2, sz: 1, height: 'plate', color: 'lime', studs: false, partGroup: 'base' },
      { gx: -0.5, y: -H_PLATE - H_TALL, gz: 0, sx: 1, sz: 1, height: 'tall', color: 'darkBlue', studs: false, partGroup: 'base' },
      { gx: 0.5, y: -H_PLATE - H_TALL, gz: 0, sx: 1, sz: 1, height: 'tall', color: 'purple', studs: false, partGroup: 'base' },
      { gx: 0, y: -H_PLATE - H_TALL * 0.55, gz: 0, sx: 2.1, sz: 1.08, height: 0.28, color: 'carbon', studs: false, partGroup: 'base' },

      // Crossguard: 4-stud wide dark-green bar reinforced with gunmetal brackets.
      { gx: 0, y: 0, gz: 0, sx: 4, sz: 1, height: 'plate', color: 'darkGreen', studs: true, partGroup: 'base' },
      { gx: 0, y: 0.08, gz: 0.54, sx: 2.2, sz: 0.14, height: 0.34, color: 'gunmetal', studs: false, partGroup: 'base' },
      { gx: 0, y: 0.08, gz: -0.54, sx: 2.2, sz: 0.14, height: 0.34, color: 'gunmetal', studs: false, partGroup: 'base' },

      // Blade base (dark blue 2-wide) + 2 red layers + glowing cyan mono-edge spines.
      { gx: 0, y: H_PLATE, gz: 0, sx: 2, sz: 1, height: 'tall', color: 'darkBlue', studs: false, partGroup: 'base' },
      { gx: 0, y: H_PLATE + H_TALL, gz: 0, sx: 2, sz: 1, height: 'tall', color: 'red', studs: false, partGroup: 'base' },
      { gx: 0, y: H_PLATE + H_TALL * 2, gz: 0, sx: 2, sz: 1, height: 'tall', color: 'red', studs: false, partGroup: 'base' },
      { gx: 0, y: H_PLATE + 0.3, gz: 0.53, sx: 0.24, sz: 0.08, height: H_TALL * 2.8, color: 'gunmetal', studs: false, partGroup: 'base' },
      { gx: -1.04, y: H_PLATE + 0.1, gz: 0, sx: 0.09, sz: 0.18, height: H_TALL * 3.0, color: 'neonCyan', studs: false, partGroup: 'base' },
      { gx: 1.04, y: H_PLATE + 0.1, gz: 0, sx: 0.09, sz: 0.18, height: H_TALL * 3.0, color: 'neonCyan', studs: false, partGroup: 'base' },

      // Upper blade (in bladeUpper group for Snap-Charge tighten animation!).
      { gx: -0.5, y: H_PLATE + H_TALL * 3, gz: 0, sx: 1, sz: 1, height: 'tall', color: 'orange', studs: false, partGroup: 'bladeUpper' },
      { gx: 0.5, y: H_PLATE + H_TALL * 3, gz: 0, sx: 1, sz: 1, height: 'tall', color: 'purple', studs: false, partGroup: 'bladeUpper' },
      { gx: 0, y: H_PLATE + H_TALL * 4, gz: 0, sx: 2, sz: 1, height: 'plate', color: 'lime', studs: false, partGroup: 'bladeUpper' },
      { gx: -0.5, y: H_PLATE * 2 + H_TALL * 4, gz: 0, sx: 1, sz: 1, height: 'tall', color: 'orange', studs: false, partGroup: 'bladeUpper' },
      { gx: 0.5, y: H_PLATE * 2 + H_TALL * 4, gz: 0, sx: 1, sz: 1, height: 'tall', color: 'cyan', studs: false, partGroup: 'bladeUpper' },
      { gx: 0, y: H_PLATE * 2 + H_TALL * 5, gz: 0, sx: 2, sz: 1, height: 'tall', color: 'orange', kind: 'swordTip', studs: true, partGroup: 'bladeUpper' },
      { gx: -1.04, y: H_PLATE + H_TALL * 3.0, gz: 0, sx: 0.09, sz: 0.18, height: H_TALL * 2.5, color: 'neonCyan', studs: false, partGroup: 'bladeUpper' },
      { gx: 1.04, y: H_PLATE + H_TALL * 3.0, gz: 0, sx: 0.09, sz: 0.18, height: H_TALL * 2.5, color: 'neonCyan', studs: false, partGroup: 'bladeUpper' },

      // Evolution Lv2: glowing cyan wing tips on crossguard.
      { gx: -2.25, y: 0, gz: 0, sx: 1, sz: 1, height: 'plate', color: 'energyCyan', studs: true, partGroup: 'evo2' },
      { gx: 2.25, y: 0, gz: 0, sx: 1, sz: 1, height: 'plate', color: 'energyCyan', studs: true, partGroup: 'evo2' },

      // Evolution Lv3: golden plasma side edges along blade.
      { gx: -1.2, y: H_PLATE + H_TALL * 1.4, gz: 0, sx: 1, sz: 1, height: H_TALL * 2.2, color: 'energyGold', studs: false, partGroup: 'evo3' },
      { gx: 1.2, y: H_PLATE + H_TALL * 1.4, gz: 0, sx: 1, sz: 1, height: H_TALL * 2.2, color: 'energyGold', studs: false, partGroup: 'evo3' },
    ],
    adsSightLocal: { x: 0.14, y: 2.6, z: 3.4 },
    hipPos: { x: 0.24, y: -0.22, z: -0.34 },
    hipRot: { x: 0.34, y: -0.32, z: 0.16 },
    adsRot: { x: 0.58, y: -0.52, z: 0.45 },
    muzzleLocal: { x: 0, y: H_PLATE * 2 + H_TALL * 5.2, z: 0 },
    ejectLocal: { x: 0, y: H_PLATE + H_TALL * 3.0, z: 0 },
    handRightLocal: { x: 0.35, y: -1.1, z: 0.2 },
    handLeftLocal: { x: -0.45, y: -1.7, z: 0.5 },
    worldScale: 0.056,
  },
};
