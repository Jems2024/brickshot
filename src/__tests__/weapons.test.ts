import { describe, expect, it } from 'vitest';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import { FirstPersonHands } from '../weapons/FirstPersonHands.ts';
import { WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';
import { WEAPON_ORDER, WeaponSystem } from '../weapons/WeaponSystem.ts';
import { getEffectiveStats, getEvolutionLevel, WEAPON_STATS } from '../weapons/WeaponStats.ts';

function makeSystem(): WeaponSystem {
  const geom = new BrickGeometryFactory();
  const palette = new PlasticPalette();
  const builder = new BrickBuilder(geom, palette);
  return new WeaponSystem(builder, new EventBus(), palette);
}

describe('Weapon Blueprints & Evolution', () => {
  it('builds all 4 real Mega Bloks weapons with required sub-groups and valid ADS sight', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    for (const id of WEAPON_ORDER) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      expect(model.brickCount).toBeGreaterThanOrEqual(8);
      expect(model.studCount).toBeGreaterThanOrEqual(1);
      expect(model.parts.evo2.children.length).toBeGreaterThan(0);
      expect(model.parts.evo3.children.length).toBeGreaterThan(0);
      expect(Number.isFinite(bp.adsSightLocal.y)).toBe(true);
    }

    // Specific detachable Snap Reload parts matching the real toy guns:
    expect(builder.buildModel(WEAPON_BLUEPRINTS.pistol.specs).parts.magazine.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.pistol.specs).parts.slide.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.blaster.specs).parts.sightHinge.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.blaster.specs).parts.energyCore.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.rifle.specs).parts.pump.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.sword.specs).parts.bladeUpper.children.length).toBeGreaterThan(0);
  });

  it('evolves weapons from Lv1 -> Lv2 -> Lv3 at 4 and 10 cubes with stat upgrades', () => {
    const sys = makeSystem();
    expect(sys.getEvolutionLevel()).toBe(1);
    expect(getEvolutionLevel(3)).toBe(1);
    expect(getEvolutionLevel(4)).toBe(2);
    expect(getEvolutionLevel(10)).toBe(3);

    const basePistol = getEffectiveStats('pistol', 1, false);
    const lv2Pistol = getEffectiveStats('pistol', 2, false);
    const lv3Pistol = getEffectiveStats('pistol', 3, true);

    expect(lv2Pistol.damage).toBeGreaterThan(basePistol.damage);
    expect(lv2Pistol.magSize).toBeGreaterThan(basePistol.magSize);
    expect(lv3Pistol.damage).toBeGreaterThan(lv2Pistol.damage);
    expect(lv3Pistol.rpm).toBeGreaterThan(lv2Pistol.rpm);

    sys.addCubes(4);
    expect(sys.getEvolutionLevel()).toBe(2);
    sys.addCubes(6);
    expect(sys.getEvolutionLevel()).toBe(3);
  });

  it('handles Snap Reload perfect timing vs jam penalty', () => {
    const sys = makeSystem();
    // Spend a couple bullets so reload starts.
    sys.update(0.016, 0, {
      fireHeld: true,
      adsHeld: false,
      reloadPressed: false,
      inspectPressed: false,
      switchTo: null,
      speedRatio: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      alive: true,
    });

    expect(sys.triggerReloadOrSnap()).toBe('started');
    const winMid = (WEAPON_STATS.pistol.snapWindowStart + WEAPON_STATS.pistol.snapWindowEnd) * 0.5;
    const stepToWindow = WEAPON_STATS.pistol.reloadSec * winMid;

    sys.update(stepToWindow, stepToWindow, {
      fireHeld: false,
      adsHeld: false,
      reloadPressed: false,
      inspectPressed: false,
      switchTo: null,
      speedRatio: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      alive: true,
    });

    expect(sys.triggerReloadOrSnap()).toBe('perfect');
    expect(sys.getActiveState().overclockCharges).toBeGreaterThan(0);
    expect(sys.getSnapReloadCount()).toBe(1);

    // Finish reload and verify jam on early miss next cycle.
    sys.update(0.6, stepToWindow + 0.6, {
      fireHeld: false,
      adsHeld: false,
      reloadPressed: false,
      inspectPressed: false,
      switchTo: null,
      speedRatio: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      alive: true,
    });
    expect(sys.getReloadHudState().active).toBe(false);

    sys.switchWeapon('blaster');
    // Let equip dip settle before firing one blaster shot.
    sys.update(0.35, 1.0, {
      fireHeld: false,
      adsHeld: false,
      reloadPressed: false,
      inspectPressed: false,
      switchTo: null,
      speedRatio: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      alive: true,
    });
    sys.update(0.05, 1.05, {
      fireHeld: true,
      adsHeld: false,
      reloadPressed: false,
      inspectPressed: false,
      switchTo: null,
      speedRatio: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      alive: true,
    });
    expect(sys.triggerReloadOrSnap()).toBe('started');
    sys.update(WEAPON_STATS.blaster.reloadSec * 0.2, 1.4, {
      fireHeld: false,
      adsHeld: false,
      reloadPressed: false,
      inspectPressed: false,
      switchTo: null,
      speedRatio: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      alive: true,
    });
    expect(sys.triggerReloadOrSnap()).toBe('jammed');
  });

  it('provides DOM-free Cyberpunk PBR textures, holoSight optics on firearms, and tactical voxel hands', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    // Verify new PBR materials and procedural DataTextures build cleanly in Node.
    expect(palette.getEnvironmentTexture().image.width).toBe(256);
    expect(palette.getHoloReticleTexture().image.width).toBe(128);
    expect(palette.get('gunmetal').metalness).toBeGreaterThan(0.7);
    expect(palette.get('neonCyan').emissiveIntensity).toBeGreaterThan(1.5);
    expect(geom.getBeveledArenaBoxGeometry().attributes.position.count).toBeGreaterThan(24);

    // Every firearm has a cyan holographic sight and FirstPersonHands animates cleanly.
    const hands = new FirstPersonHands(palette);
    for (const id of WEAPON_ORDER) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      if (!bp.isMelee) {
        expect(bp.specs.some((s) => s.kind === 'holoSight')).toBe(true);
      }
      hands.attachToWeapon(bp);
      hands.update(bp, model.parts, 'snapWindow', 0.5, 0.8, false);
      hands.update(bp, model.parts, 'finishing', 0.85, 0.0, false);
    }

    palette.dispose();
    geom.dispose();
  });
});
