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

    // Specific detachable classic reload parts matching the real toy guns:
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

    const basePistol = getEffectiveStats('pistol', 1);
    const lv2Pistol = getEffectiveStats('pistol', 2);
    const lv3Pistol = getEffectiveStats('pistol', 3);

    expect(lv2Pistol.damage).toBeGreaterThan(basePistol.damage);
    expect(lv2Pistol.magSize).toBeGreaterThan(basePistol.magSize);
    expect(lv3Pistol.damage).toBeGreaterThan(lv2Pistol.damage);
    expect(lv3Pistol.rpm).toBeGreaterThan(lv2Pistol.rpm);

    sys.addCubes(4);
    expect(sys.getEvolutionLevel()).toBe(2);
    sys.addCubes(6);
    expect(sys.getEvolutionLevel()).toBe(3);
  });

  it('executes classic magazine reload (ejects block, blocks firing, refills ammo, sword ignored)', () => {
    const sys = makeSystem();
    const maxAmmo = getEffectiveStats('pistol', 1).magSize;

    // Spend one bullet so reload starts.
    const shot = sys.update(0.016, 0, {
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
    expect(shot?.fired).toBe(true);
    expect(sys.getActiveState().ammo).toBe(maxAmmo - 1);

    expect(sys.triggerReload()).toBe('started');
    expect(sys.getReloadHudState().active).toBe(true);

    // Firing is blocked while reloading (no Snap Reload click shortcut).
    const blocked = sys.update(0.15, 0.15, {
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
    expect(blocked).toBeNull();

    // Past 26% progress -> spent cyan brick ejects.
    sys.update(WEAPON_STATS.pistol.reloadSec * 0.25, 0.5, {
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
    const eject = sys.consumeEjectEvent();
    expect(eject).not.toBeNull();
    expect(eject?.color).toBe('cyan');

    // Finish reload -> magazine refilled cleanly.
    sys.update(WEAPON_STATS.pistol.reloadSec, 2.5, {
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
    expect(sys.getActiveState().ammo).toBe(maxAmmo);

    // Sword never needs magazine reload.
    sys.switchWeapon('sword');
    expect(sys.triggerReload()).toBe('ignored');
  });

  it('fades floating cyan ADS reticle cleanly (no solid black box) and shows spare mag on pistol reload', () => {
    const sys = makeSystem();
    expect(sys.getReticleOpacity('pistol')).toBe(0);

    // Hold ADS until reticle fades in cleanly.
    for (let i = 0; i < 15; i++) {
      sys.update(0.02, i * 0.02, {
        fireHeld: false,
        adsHeld: true,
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
    }
    expect(sys.getReticleOpacity('pistol')).toBeGreaterThan(0.8);

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const hands = new FirstPersonHands(palette);

    for (const id of WEAPON_ORDER) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      if (!bp.isMelee) {
        expect(bp.specs.some((s) => s.kind === 'holoSight')).toBe(true);
        expect(model.reticleMaterials.length).toBe(1);
        expect(model.reticleMaterials[0].opacity).toBe(0);
      }
      hands.attachToWeapon(bp);
      hands.update(bp, model.parts, 'reloading', 0.5, 0, false);
      expect(hands.spareMagMesh.visible).toBe(id === 'pistol');
      hands.update(bp, model.parts, 'idle', 0, 0.9, false);
      expect(hands.spareMagMesh.visible).toBe(false);
    }

    palette.dispose();
    geom.dispose();
  });
});
