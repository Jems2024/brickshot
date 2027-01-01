import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetLibrary } from '../assets/AssetLibrary.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import { FirstPersonHands } from '../weapons/FirstPersonHands.ts';
import { SpringAnimator } from '../weapons/SpringAnimator.ts';
import { ALL_WEAPON_IDS, WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';
import { WeaponSystem } from '../weapons/WeaponSystem.ts';
import {
  computeEvolutionAfterDeath,
  EVO_DEATH_RETENTION_MIN_KILLS,
  EVO_THRESHOLDS,
  getEffectiveStats,
  getEvolutionLevel,
  getNextEvoCubes,
  getUpgradedWeaponName,
  WEAPON_STATS,
} from '../weapons/WeaponStats.ts';

function makeSystem(): WeaponSystem {
  const geom = new BrickGeometryFactory();
  const palette = new PlasticPalette();
  const builder = new BrickBuilder(geom, palette);
  return new WeaponSystem(builder, new EventBus(), palette);
}

const IDLE_OPTS = {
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
};

describe('10-Weapon Modular Brick Arsenal & 2-Weapon Loadout', () => {
  it('builds all 10 modular brick firearms with instanced studs, evo2/evo3 and exact requested stats', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    expect(ALL_WEAPON_IDS).toHaveLength(10);

    for (const id of ALL_WEAPON_IDS) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      expect(model.brickCount).toBeGreaterThanOrEqual(8);
      expect(model.studCount).toBeGreaterThanOrEqual(4);
      expect(model.parts.evo2.children.length).toBeGreaterThanOrEqual(2);
      expect(model.parts.evo3.children.length).toBeGreaterThanOrEqual(2);
      expect(model.parts.evo4.children.length).toBeGreaterThanOrEqual(2);
      expect(Number.isFinite(bp.adsSightLocal.y)).toBe(true);
    }

    // Verify exact stats specified in concept art sheets.
    expect(WEAPON_STATS.snap9.damage).toBe(25);
    expect(WEAPON_STATS.snap9.magSize).toBe(24);
    expect(WEAPON_STATS.eagle50.damage).toBe(55);
    expect(WEAPON_STATS.eagle50.magSize).toBe(7);
    expect(WEAPON_STATS.arcBlaster.damage).toBe(20);
    expect(WEAPON_STATS.arcBlaster.magSize).toBe(30);
    expect(WEAPON_STATS.brickP90.damage).toBe(18);
    expect(WEAPON_STATS.brickP90.magSize).toBe(50);
    expect(WEAPON_STATS.brick8Rail.damage).toBe(30);
    expect(WEAPON_STATS.brick8Rail.magSize).toBe(30);
    expect(WEAPON_STATS.ak47.damage).toBe(36);
    expect(WEAPON_STATS.ak47.magSize).toBe(30);
    expect(WEAPON_STATS.brickPump12.damage).toBe(12);
    expect(WEAPON_STATS.brickPump12.pellets).toBe(8);
    expect(WEAPON_STATS.brickPump12.magSize).toBe(6);
    expect(WEAPON_STATS.auto12.damage).toBe(8);
    expect(WEAPON_STATS.auto12.pellets).toBe(8);
    expect(WEAPON_STATS.auto12.magSize).toBe(20);
    expect(WEAPON_STATS.boltAwp.damage).toBe(110);
    expect(WEAPON_STATS.boltAwp.magSize).toBe(5);
    expect(WEAPON_STATS.block50Cal.damage).toBe(150);
    expect(WEAPON_STATS.block50Cal.magSize).toBe(10);

    // Detachable sub-parts for signature animations.
    expect(builder.buildModel(WEAPON_BLUEPRINTS.snap9.specs).parts.magazine.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.brickP90.specs).parts.magazine.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.brickPump12.specs).parts.pump.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.auto12.specs).parts.magazine.children.length).toBeGreaterThan(0);
    expect(builder.buildModel(WEAPON_BLUEPRINTS.boltAwp.specs).parts.bolt.children.length).toBeGreaterThan(0);

    palette.dispose();
    geom.dispose();
  });

  it('strictly enforces a 2-weapon loadout (slots 1 & 2 only, blocks unequipped 3rd weapon)', () => {
    const sys = makeSystem();
    sys.resetForNewMatch(['snap9', 'brickPump12']);

    expect(sys.getLoadout()).toEqual(['snap9', 'brickPump12']);
    expect(sys.getActiveId()).toBe('snap9');

    const slots = sys.getSlotsHud();
    expect(slots).toHaveLength(2);
    expect(slots.map((s) => s.id)).toEqual(['snap9', 'brickPump12']);
    expect(slots.map((s) => s.slot)).toEqual([1, 2]);

    // Switching to an unequipped weapon MUST be blocked.
    expect(sys.switchWeapon('ak47')).toBe(false);
    expect(sys.getActiveId()).toBe('snap9');

    // Cycling toggles strictly between slot 1 and slot 2.
    expect(sys.cycleEquippedWeapon()).toBe(true);
    expect(sys.getActiveId()).toBe('brickPump12');
    expect(sys.cycleEquippedWeapon()).toBe(true);
    expect(sys.getActiveId()).toBe('snap9');
  });

  it('evolves weapons Pack-a-Brick style (Lv1 -> Lv2 -> Lv3 -> mythic Lv4 at 12, 28, 65 cubes)', () => {
    const sys = makeSystem();
    expect(sys.getEvolutionLevel()).toBe(1);
    expect(EVO_THRESHOLDS.map((t) => t.cubes)).toEqual([0, 12, 28, 65]);
    expect(getEvolutionLevel(11)).toBe(1);
    expect(getEvolutionLevel(12)).toBe(2);
    expect(getEvolutionLevel(27)).toBe(2);
    expect(getEvolutionLevel(28)).toBe(3);
    expect(getEvolutionLevel(64)).toBe(3);
    expect(getEvolutionLevel(65)).toBe(4);
    expect(getNextEvoCubes(0)).toBe(12);
    expect(getNextEvoCubes(12)).toBe(28);
    expect(getNextEvoCubes(28)).toBe(65);
    expect(getNextEvoCubes(65)).toBeNull();

    const base = getEffectiveStats('brick8Rail', 1);
    const lv2 = getEffectiveStats('brick8Rail', 2);
    const lv3 = getEffectiveStats('brick8Rail', 3);
    const lv4 = getEffectiveStats('brick8Rail', 4);

    expect(lv2.damage).toBeGreaterThan(base.damage);
    expect(lv2.magSize).toBeGreaterThan(base.magSize);
    expect(lv2.reloadSec).toBeLessThan(base.reloadSec);
    expect(lv2.adsTimeSec).toBeLessThan(base.adsTimeSec);
    expect(lv2.spreadMult).toBeLessThan(base.spreadMult);
    expect(lv3.damage).toBeGreaterThan(lv2.damage);
    expect(lv3.rpm).toBeGreaterThan(lv2.rpm);
    expect(lv3.magSize).toBeGreaterThan(lv2.magSize);
    expect(lv3.reloadSec).toBeLessThan(lv2.reloadSec);
    expect(lv3.adsTimeSec).toBeLessThan(lv2.adsTimeSec);
    expect(lv3.spreadMult).toBeLessThan(lv2.spreadMult);
    expect(lv4.damage).toBeGreaterThan(lv3.damage);
    expect(lv4.rpm).toBeGreaterThan(lv3.rpm);
    expect(lv4.magSize).toBeGreaterThan(lv3.magSize);
    expect(lv4.reloadSec).toBeLessThan(lv3.reloadSec);
    expect(lv4.spreadMult).toBeLessThan(lv3.spreadMult);
    expect(lv4.tierLabel).toBe('OMEGA-BRICK');

    // Signature Pack-a-Brick & OMEGA-BRICK renames across tiers.
    expect(getUpgradedWeaponName('snap9', 1)).toBe('SNAP-9');
    expect(getUpgradedWeaponName('snap9', 2)).toBe('SNAP-9 MK.II');
    expect(getUpgradedWeaponName('snap9', 3)).toBe('VORTEX-9');
    expect(getUpgradedWeaponName('snap9', 4)).toBe('OMEGA VORTEX-9000');
    expect(getUpgradedWeaponName('brick8Rail', 3)).toBe('RAIL-BREAKER VIII');
    expect(getUpgradedWeaponName('block50Cal', 4)).toBe('OBLIVION-50 Ω');

    // Shotgun extra pellets & faster cycle speed (8 -> 9 -> 12 -> 16).
    expect(getEffectiveStats('brickPump12', 1).pellets).toBe(8);
    expect(getEffectiveStats('brickPump12', 2).pellets).toBe(9);
    expect(getEffectiveStats('brickPump12', 3).pellets).toBe(12);
    expect(getEffectiveStats('brickPump12', 4).pellets).toBe(16);
    expect(getEffectiveStats('auto12', 3).pellets).toBe(12);
    expect(getEffectiveStats('auto12', 4).pellets).toBe(16);
    expect(getEffectiveStats('brickPump12', 3).cycleSec).toBeLessThan(
      getEffectiveStats('brickPump12', 1).cycleSec,
    );
    expect(getEffectiveStats('brickPump12', 4).cycleSec).toBeLessThan(
      getEffectiveStats('brickPump12', 3).cycleSec,
    );

    // Functional mutations: Eagle .50 auto at Lv.3+, Block-50 Cal auto at Lv.4.
    expect(getEffectiveStats('eagle50', 1).auto).toBe(false);
    expect(getEffectiveStats('eagle50', 2).auto).toBe(false);
    expect(getEffectiveStats('eagle50', 3).auto).toBe(true);
    expect(getEffectiveStats('eagle50', 3).upgradedName).toBe('SOLAR EAGLE .50');
    expect(getEffectiveStats('block50Cal', 3).auto).toBe(false);
    expect(getEffectiveStats('block50Cal', 4).auto).toBe(true);

    // Live WeaponSystem evolution updates names, slots and expanded mag capacity.
    sys.resetForNewMatch(['snap9', 'eagle50']);
    sys.addCubes(12);
    expect(sys.getEvolutionLevel()).toBe(2);
    expect(sys.getActiveDisplayName()).toBe('SNAP-9 MK.II');
    expect(sys.getSlotsHud().map((s) => s.label)).toEqual(['SNAP-9 MK.II', 'BLOCK EAGLE .50 MK.II']);
    expect(sys.getActiveState().ammo).toBe(getEffectiveStats('snap9', 2).magSize);

    sys.addCubes(16);
    expect(sys.getEvolutionLevel()).toBe(3);
    expect(sys.getActiveDisplayName()).toBe('VORTEX-9');
    expect(sys.getSlotsHud().map((s) => s.label)).toEqual(['VORTEX-9', 'SOLAR EAGLE .50']);
    expect(sys.getActiveState().ammo).toBe(getEffectiveStats('snap9', 3).magSize);

    sys.addCubes(37);
    expect(sys.getEvolutionLevel()).toBe(4);
    expect(sys.getActiveDisplayName()).toBe('OMEGA VORTEX-9000');
    expect(sys.getSlotsHud().map((s) => s.label)).toEqual(['OMEGA VORTEX-9000', 'SUPERNOVA .50']);
    expect(sys.getActiveState().ammo).toBe(getEffectiveStats('snap9', 4).magSize);
  });

  it('resets weapon evolution to Lv.1 on death, or drops 1 tier when totalKills >= 8', () => {
    expect(EVO_DEATH_RETENTION_MIN_KILLS).toBe(8);
    expect(computeEvolutionAfterDeath(1, 20)).toEqual({ level: 1, cubes: 0, keptTier: false });
    expect(computeEvolutionAfterDeath(3, 4)).toEqual({ level: 1, cubes: 0, keptTier: false });
    expect(computeEvolutionAfterDeath(3, 8)).toEqual({ level: 2, cubes: 12, keptTier: true });
    expect(computeEvolutionAfterDeath(4, 12)).toEqual({ level: 3, cubes: 28, keptTier: true });
    expect(computeEvolutionAfterDeath(4, 5)).toEqual({ level: 1, cubes: 0, keptTier: false });
    expect(computeEvolutionAfterDeath(2, 10)).toEqual({ level: 1, cubes: 0, keptTier: false });

    const bus = new EventBus();
    const downgrades: { prevLevel: number; level: number; keptTier: boolean }[] = [];
    bus.on('weaponDowngrade', (ev) => downgrades.push(ev));

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const sys = new WeaponSystem(builder, bus, palette);

    sys.resetForNewMatch(['snap9', 'brick8Rail']);
    sys.addCubes(65);
    expect(sys.getEvolutionLevel()).toBe(4);

    // Dying with 12 kills (>= 8) keeps 1 tier below (Lv.3 / 28 cubes).
    const res1 = sys.applyDeathReset(12);
    expect(res1).toEqual({ prevLevel: 4, level: 3, cubes: 28, keptTier: true });
    expect(sys.getEvolutionLevel()).toBe(3);
    expect(sys.getCubes()).toBe(28);
    expect(sys.getActiveDisplayName()).toBe('VORTEX-9');
    expect(sys.getActiveState().ammo).toBe(getEffectiveStats('snap9', 3).magSize);

    // Dying with 4 kills (< 8) resets fully to Lv.1 / 0 cubes.
    const res2 = sys.applyDeathReset(4);
    expect(res2).toEqual({ prevLevel: 3, level: 1, cubes: 0, keptTier: false });
    expect(sys.getEvolutionLevel()).toBe(1);
    expect(sys.getCubes()).toBe(0);
    expect(sys.getActiveDisplayName()).toBe('SNAP-9');
    expect(sys.getActiveState().ammo).toBe(getEffectiveStats('snap9', 1).magSize);

    expect(downgrades).toHaveLength(2);
    palette.dispose();
    geom.dispose();
  });

  it('executes classic magazine reload on SNAP-9 and topMag amber reload on BRICK-P90', () => {
    const sys = makeSystem();
    sys.resetForNewMatch(['snap9', 'brickP90']);
    const maxAmmo = getEffectiveStats('snap9', 1).magSize;

    // Wait out brief equip dip so weapon can fire.
    sys.update(0.25, 0.25, IDLE_OPTS);
    const shot = sys.update(0.016, 0.26, { ...IDLE_OPTS, fireHeld: true });
    expect(shot?.fired).toBe(true);
    expect(sys.getActiveState().ammo).toBe(maxAmmo - 1);

    expect(sys.triggerReload()).toBe('started');
    expect(sys.getReloadHudState().active).toBe(true);
    expect(sys.update(0.15, 0.41, { ...IDLE_OPTS, fireHeld: true })).toBeNull();

    // Past 28% progress -> spent cyan mag brick ejects.
    sys.update(WEAPON_STATS.snap9.reloadSec * 0.26, 0.8, IDLE_OPTS);
    const eject = sys.consumeEjectEvent();
    expect(eject?.color).toBe('cyan');

    sys.update(WEAPON_STATS.snap9.reloadSec, 2.5, IDLE_OPTS);
    expect(sys.getReloadHudState().active).toBe(false);
    expect(sys.getActiveState().ammo).toBe(maxAmmo);

    // Switch to BRICK-P90 and confirm amber topMag ejection.
    sys.switchWeapon('brickP90');
    sys.update(0.25, 2.8, IDLE_OPTS);
    expect(sys.update(0.016, 2.82, { ...IDLE_OPTS, fireHeld: true })?.fired).toBe(true);
    expect(sys.triggerReload()).toBe('started');
    sys.update(WEAPON_STATS.brickP90.reloadSec * 0.35, 3.6, IDLE_OPTS);
    expect(sys.consumeEjectEvent()?.color).toBe('amberTranslucent');
  });

  it('supports interruptible shell-by-shell reload on BRICK-PUMP 12', () => {
    const sys = makeSystem();
    sys.resetForNewMatch(['brickPump12', 'snap9']);
    sys.update(0.25, 0.25, IDLE_OPTS);

    // Fire 2 shells (leaving 4/6).
    expect(sys.update(0.016, 0.3, { ...IDLE_OPTS, fireHeld: true })?.fired).toBe(true);
    sys.update(0.85, 1.15, IDLE_OPTS);
    expect(sys.update(0.016, 1.2, { ...IDLE_OPTS, fireHeld: true })?.fired).toBe(true);
    expect(sys.getActiveState().ammo).toBe(4);

    // Advance out of pump cycle and start reload.
    sys.update(0.8, 2.0, IDLE_OPTS);
    expect(sys.triggerReload()).toBe('started');
    sys.update((WEAPON_STATS.brickPump12.shellReloadSec ?? 0.42) + 0.02, 2.5, IDLE_OPTS);
    expect(sys.getActiveState().ammo).toBe(5);
    expect(sys.getReloadHudState().active).toBe(true);

    // Firing mid-reload immediately interrupts reload and shoots!
    const interruptShot = sys.update(0.016, 2.52, { ...IDLE_OPTS, fireHeld: true });
    expect(interruptShot?.fired).toBe(true);
    expect(sys.getReloadHudState().active).toBe(false);
    expect(sys.getActiveState().ammo).toBe(4);
  });

  it('activates sniper scope overlay in ADS on BOLT-AWP .338 and shows clean holo reticle on non-snipers', () => {
    const sys = makeSystem();
    sys.resetForNewMatch(['boltAwp', 'eagle50']);
    sys.update(0.25, 0.25, IDLE_OPTS);

    expect(sys.isSniperScopeActive()).toBe(false);
    for (let i = 0; i < 20; i++) {
      sys.update(0.02, 0.3 + i * 0.02, { ...IDLE_OPTS, adsHeld: true });
    }
    expect(sys.isSniperScopeActive()).toBe(true);
    expect(sys.getSniperScopeTint()).toBe('olive');

    // Firing triggers bolt cycle and eases sniper scope back out.
    expect(sys.update(0.016, 0.72, { ...IDLE_OPTS, adsHeld: true, fireHeld: true })?.fired).toBe(true);
    for (let i = 0; i < 12; i++) {
      sys.update(0.02, 0.74 + i * 0.02, { ...IDLE_OPTS, adsHeld: true });
    }
    expect(sys.isSniperScopeActive()).toBe(false);

    // Non-sniper holo reticle opacity & FirstPersonHands spare mag check.
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const hands = new FirstPersonHands(palette);

    for (const id of ALL_WEAPON_IDS) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      if (!WEAPON_STATS[id].sniperScope) {
        expect(bp.specs.some((s) => s.kind === 'holoSight')).toBe(true);
        expect(model.reticleMaterials[0].opacity).toBe(0);
      }
      hands.attachToWeapon(bp);
      hands.update(
        bp,
        model.parts,
        'reloading',
        0.5,
        WEAPON_STATS[id].reloadMode,
        WEAPON_STATS[id].cycleAction,
        0,
        0,
        false,
      );
      expect(hands.spareMagMesh.visible).toBe(true);
    }

    palette.dispose();
    geom.dispose();
  });

  it('preserves colored modular brick weapons after applyGlbAssets and runs finite Paso 3.2 sway/blowback/reloads', () => {
    const sys = makeSystem();
    const assets = new AssetLibrary();
    sys.applyGlbAssets(assets);

    // Every weapon must stay visible with colored brick meshes & finite CoD spring motion.
    for (const id of ALL_WEAPON_IDS) {
      sys.resetForNewMatch([id, id === 'snap9' ? 'eagle50' : 'snap9']);
      sys.update(0.25, 0.25, { ...IDLE_OPTS, strafeRatio: 0.75, speedRatio: 0.8 });
      const shot = sys.update(0.016, 0.28, {
        ...IDLE_OPTS,
        fireHeld: true,
        yawDelta: 0.02,
        pitchDelta: -0.01,
        strafeRatio: -1,
        velY: 4.5,
        isGrounded: false,
      });
      expect(shot?.fired).toBe(true);
      expect(sys.weaponMount.children.some((c) => c.visible)).toBe(true);
      expect(Number.isFinite(sys.weaponMount.position.x)).toBe(true);
      expect(Number.isFinite(sys.weaponMount.position.y)).toBe(true);
      expect(Number.isFinite(sys.weaponMount.position.z)).toBe(true);
      expect(Number.isFinite(sys.weaponMount.rotation.x)).toBe(true);
      expect(Number.isFinite(sys.weaponMount.rotation.z)).toBe(true);

      sys.update(0.65, 0.95, IDLE_OPTS);
      sys.triggerReload();
      for (let step = 0; step < 12; step++) {
        sys.update(0.18, 1.0 + step * 0.18, IDLE_OPTS);
        expect(Number.isFinite(sys.weaponMount.position.y)).toBe(true);
        expect(Number.isFinite(sys.weaponMount.rotation.z)).toBe(true);
      }
    }
    assets.dispose();
  });

  it('supports team-colored hands, live trigger finger pull, and faster tactical vs dry reloads', () => {
    const bus = new EventBus();
    const events: string[] = [];
    bus.on('reloadStart', (e) => events.push(`start:${e.isDry ? 'dry' : 'tac'}`));
    bus.on('reloadMagOut', () => events.push('magOut'));
    bus.on('reloadMagIn', () => events.push('magIn'));
    bus.on('reloadBoltRack', () => events.push('boltRack'));
    bus.on('reloadComplete', (e) => events.push(`done:${e.isDry ? 'dry' : 'tac'}`));

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const sys = new WeaponSystem(builder, bus, palette);
    sys.resetForNewMatch(['brick8Rail', 'snap9']);

    // Team armor switches cleanly between red and blue.
    sys.setTeam('red');
    expect(sys.hands!.getTeam()).toBe('red');
    sys.setTeam('blue');
    expect(sys.hands!.getTeam()).toBe('blue');

    // Firing pulls the live right index finger inward.
    sys.update(0.25, 0.25, IDLE_OPTS);
    const curlIdle = sys.hands!.getRightIndexCurl();
    const shot = sys.update(0.016, 0.27, { ...IDLE_OPTS, fireHeld: true });
    expect(shot?.fired).toBe(true);
    expect(sys.hands!.getTriggerPull()).toBeGreaterThan(0.5);
    expect(sys.hands!.getRightIndexCurl()).toBeGreaterThan(curlIdle);

    // Tactical reload (ammo > 0) finishes faster and SKIPS boltRack!
    events.length = 0;
    expect(sys.triggerReload()).toBe('started');
    expect(sys.isCurrentReloadDry()).toBe(false);
    let tacTime = 0;
    while (sys.getReloadHudState().active && tacTime < 4) {
      sys.update(0.02, 1 + tacTime, IDLE_OPTS);
      tacTime += 0.02;
    }
    expect(events).toEqual(['start:tac', 'magOut', 'magIn', 'done:tac']);

    // Empty the magazine completely and verify dry reload runs boltRack and takes longer.
    sys.update(0.2, 4, IDLE_OPTS);
    while (sys.getActiveState().ammo > 0) {
      sys.update(0.15, 4.2, { ...IDLE_OPTS, fireHeld: true });
    }
    events.length = 0;
    expect(sys.triggerReload()).toBe('started');
    expect(sys.isCurrentReloadDry()).toBe(true);
    let dryTime = 0;
    while (sys.getReloadHudState().active && dryTime < 4) {
      sys.update(0.02, 8 + dryTime, IDLE_OPTS);
      dryTime += 0.02;
    }
    expect(events).toEqual(['start:dry', 'magOut', 'magIn', 'boltRack', 'done:dry']);
    expect(dryTime).toBeGreaterThan(tacTime);

    palette.dispose();
    geom.dispose();
  });

  it('drives real stud-scale mag/bolt travel, locks hands onto live parts, and aims forearms toward virtual shoulders', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const anim = new SpringAnimator();
    const hands = new FirstPersonHands(palette);
    const mount = new THREE.Group();

    const baseCtx = {
      time: 1,
      dt: 0.016,
      adsBlend: 0,
      isAds: false,
      speedRatio: 0,
      strafeRatio: 0,
      velY: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      reloadPhase: 'idle' as const,
      reloadProgress: 0,
      reloadMode: 'mag' as const,
      isDryReload: true,
      cycleAction: 'none' as const,
      cycleProgress: 0,
      inspectActive: false,
      inspectProgress: 0,
      switchDip: 0,
      evoPopScale: 1,
    };

    const cases = [
      { id: 'brick8Rail' as const, mode: 'mag' as const, sign: -1, expectRock: false },
      { id: 'ak47' as const, mode: 'mag' as const, sign: -1, expectRock: true },
      { id: 'brickP90' as const, mode: 'topMag' as const, sign: 1, expectRock: false },
      { id: 'auto12' as const, mode: 'drum' as const, sign: -1, expectRock: false },
    ];

    for (const c of cases) {
      const bp = WEAPON_BLUEPRINTS[c.id];
      const model = builder.buildModel(bp.specs, bp.scale);
      anim.bindBlueprint(bp, model.parts);
      hands.attachToWeapon(bp, model.parts);

      // Rest pose (handguard)
      anim.update(mount, { ...baseCtx, blueprint: bp, parts: model.parts, reloadMode: c.mode });
      hands.update(bp, model.parts, 'idle', 0, c.mode, 'none', 0, 0, false, 0.016, true, false);
      const restLeftY = hands.getLeftHandPosition().y;
      const restForearmQ = hands.getLeftForearmQuaternion().clone();
      expect(Number.isFinite(restForearmQ.x) && Number.isFinite(restForearmQ.w)).toBe(true);

      // Mid-extraction (p = 0.28): real brick-stud mag travel (> 2.5 studs) and hand follows magazine.
      anim.update(mount, {
        ...baseCtx,
        blueprint: bp,
        parts: model.parts,
        reloadPhase: 'reloading',
        reloadProgress: 0.28,
        reloadMode: c.mode,
      });
      hands.update(bp, model.parts, 'reloading', 0.28, c.mode, 'none', 0, 0, false, 0.016, true, false);

      const magY = model.parts.magazine.position.y;
      expect(Math.abs(magY)).toBeGreaterThan(2.5);
      expect(Math.sign(magY)).toBe(c.sign);
      if (c.expectRock) {
        expect(Math.abs(model.parts.magazine.rotation.x)).toBeGreaterThan(0.2);
      }

      const midLeftY = hands.getLeftHandPosition().y;
      expect(Math.sign(midLeftY - restLeftY)).toBe(c.sign);

      const midForearmQ = hands.getLeftForearmQuaternion();
      expect(
        Number.isFinite(midForearmQ.x) &&
          Number.isFinite(midForearmQ.y) &&
          Number.isFinite(midForearmQ.z) &&
          Number.isFinite(midForearmQ.w),
      ).toBe(true);
      expect(midForearmQ.angleTo(restForearmQ)).toBeGreaterThan(0.05);
    }

    // Bolt-action sniper cycle moves bolt > 1.0 stud and tracks right hand dynamically.
    const awpBp = WEAPON_BLUEPRINTS.boltAwp;
    const awpModel = builder.buildModel(awpBp.specs, awpBp.scale);
    anim.bindBlueprint(awpBp, awpModel.parts);
    hands.attachToWeapon(awpBp, awpModel.parts);

    anim.update(mount, { ...baseCtx, blueprint: awpBp, parts: awpModel.parts, cycleAction: 'bolt', cycleProgress: 0 });
    hands.update(awpBp, awpModel.parts, 'idle', 0, 'mag', 'bolt', 0, 0, false, 0.016, true, false);
    const restRight = hands.getRightHandPosition().clone();

    anim.update(mount, { ...baseCtx, blueprint: awpBp, parts: awpModel.parts, cycleAction: 'bolt', cycleProgress: 0.45 });
    hands.update(awpBp, awpModel.parts, 'idle', 0, 'mag', 'bolt', 0.45, 0, false, 0.016, true, false);
    expect(awpModel.parts.bolt.position.z).toBeGreaterThan(1.0);
    expect(hands.getRightHandPosition().distanceTo(restRight)).toBeGreaterThan(0.02);

    // Dry reload bolt rack also pulls bolt > 1.0 stud.
    anim.update(mount, {
      ...baseCtx,
      blueprint: awpBp,
      parts: awpModel.parts,
      reloadPhase: 'reloading',
      reloadProgress: 0.88,
      reloadMode: 'mag',
      isDryReload: true,
    });
    expect(awpModel.parts.bolt.position.z).toBeGreaterThan(1.0);

    palette.dispose();
    geom.dispose();
  });

  it('enforces true-to-class weapon length hierarchy in both first-person and third-person scales', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    const measureBaseLength = (id: (typeof ALL_WEAPON_IDS)[number], scale: number): number => {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, scale);
      model.parts.evo2.visible = false;
      model.parts.evo3.visible = false;
      model.parts.evo4.visible = false;
      model.root.updateMatrixWorld(true);
      const box = new THREE.Box3();
      model.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        let cur: THREE.Object3D | null = mesh;
        while (cur) {
          if (!cur.visible) return;
          cur = cur.parent;
        }
        mesh.geometry.computeBoundingBox();
        if (mesh.geometry.boundingBox) {
          box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
        }
      });
      return box.getSize(new THREE.Vector3()).z;
    };

    const fpLen = Object.fromEntries(ALL_WEAPON_IDS.map((id) => [id, measureBaseLength(id, WEAPON_BLUEPRINTS[id].scale)]));
    const wpLen = Object.fromEntries(
      ALL_WEAPON_IDS.map((id) => [id, measureBaseLength(id, WEAPON_BLUEPRINTS[id].worldScale)]),
    );

    const maxPistolFp = Math.max(fpLen.snap9, fpLen.eagle50);
    const minSmgFp = Math.min(fpLen.brickP90, fpLen.arcBlaster);
    const minLongFp = Math.min(fpLen.brick8Rail, fpLen.ak47, fpLen.brickPump12, fpLen.auto12);
    const minSniperFp = Math.min(fpLen.boltAwp, fpLen.block50Cal);

    expect(maxPistolFp).toBeLessThan(minSmgFp);
    expect(Math.max(fpLen.brickP90, fpLen.arcBlaster)).toBeLessThan(minLongFp);
    expect(Math.max(fpLen.brick8Rail, fpLen.ak47, fpLen.brickPump12, fpLen.auto12)).toBeLessThan(minSniperFp);

    expect(fpLen.brick8Rail / fpLen.snap9).toBeGreaterThan(2.4);
    expect(fpLen.ak47 / fpLen.snap9).toBeGreaterThan(2.4);
    expect(fpLen.boltAwp / fpLen.snap9).toBeGreaterThan(3.2);
    expect(fpLen.block50Cal / fpLen.snap9).toBeGreaterThan(3.2);

    const maxPistolWp = Math.max(wpLen.snap9, wpLen.eagle50);
    const minSmgWp = Math.min(wpLen.brickP90, wpLen.arcBlaster);
    const minLongWp = Math.min(wpLen.brick8Rail, wpLen.ak47, wpLen.brickPump12, wpLen.auto12);
    const minSniperWp = Math.min(wpLen.boltAwp, wpLen.block50Cal);

    expect(maxPistolWp).toBeLessThan(minSmgWp);
    expect(Math.max(wpLen.brickP90, wpLen.arcBlaster)).toBeLessThan(minLongWp);
    expect(Math.max(wpLen.brick8Rail, wpLen.ak47, wpLen.brickPump12, wpLen.auto12)).toBeLessThan(minSniperWp);

    expect(wpLen.brick8Rail / wpLen.snap9).toBeGreaterThan(3.3);
    expect(wpLen.ak47 / wpLen.snap9).toBeGreaterThan(3.3);
    expect(wpLen.boltAwp / wpLen.snap9).toBeGreaterThan(4.4);
    expect(wpLen.block50Cal / wpLen.snap9).toBeGreaterThan(4.4);

    palette.dispose();
    geom.dispose();
  });

  it('enforces CoD sprint-to-fire delay, resets it on slide cancel, and expands crosshair spread dynamically', () => {
    const sys = makeSystem();
    sys.resetForNewMatch(['brick8Rail', 'snap9']);
    sys.update(0.3, 0.3, IDLE_OPTS);

    const idleSpread = sys.getCrosshairSpreadPx(0, true, false, false, false);
    const sprintSpread = sys.getCrosshairSpreadPx(1, true, true, false, false);
    const tacSpread = sys.getCrosshairSpreadPx(1, true, true, true, false);
    const airSpread = sys.getCrosshairSpreadPx(0.8, false, false, false, false);
    expect(sprintSpread).toBeGreaterThan(idleSpread);
    expect(tacSpread).toBeGreaterThan(sprintSpread);
    expect(airSpread).toBeGreaterThan(idleSpread);

    // Tactical sprint arms sprint-to-fire timer; pressing fire drops sprint and waits out the brief raise.
    sys.update(0.05, 0.35, { ...IDLE_OPTS, speedRatio: 1, isSprinting: true, isTacticalSprinting: true });
    expect(sys.getSprintOutTimer()).toBeGreaterThan(0.12);

    const earlyShot = sys.update(0.016, 0.366, { ...IDLE_OPTS, fireHeld: true });
    expect(earlyShot).toBeNull();

    // After sprint-to-fire completes, shot fires cleanly.
    let fired = false;
    for (let i = 0; i < 15; i++) {
      const res = sys.update(0.02, 0.4 + i * 0.02, { ...IDLE_OPTS, fireHeld: true });
      if (res?.fired) {
        fired = true;
        break;
      }
    }
    expect(fired).toBe(true);

    // Slide cancel resets sprint-to-fire immediately so player can fire on the very next frame.
    sys.update(0.25, 1.0, { ...IDLE_OPTS, speedRatio: 1, isSprinting: true, isTacticalSprinting: true });
    expect(sys.getSprintOutTimer()).toBeGreaterThan(0.1);
    sys.addSlideCancelPop();
    expect(sys.getSprintOutTimer()).toBe(0);
    const instantShot = sys.update(0.016, 1.02, { ...IDLE_OPTS, fireHeld: true });
    expect(instantShot?.fired).toBe(true);
  });
});

describe('sprint viewmodel visibility', () => {
  it('keeps normal sprint low-ready and tactical sprint raised right & clear of the centre reticle', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    for (const id of ALL_WEAPON_IDS) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      const anim = new SpringAnimator();
      const mount = new THREE.Group();
      anim.bindBlueprint(bp, model.parts);

      // 1. Tactical sprint: shifted right away from reticle, barrel angled cleanly up, never closer to camera.
      let tacMinX = Infinity;
      let tacMaxZ = -Infinity;
      let tacMinRx = Infinity;
      for (let frame = 0; frame < 180; frame++) {
        anim.update(mount, {
          time: frame / 60,
          dt: 1 / 60,
          blueprint: bp,
          parts: model.parts,
          speedRatio: 1,
          strafeRatio: 0,
          velY: 0,
          isGrounded: true,
          isSprinting: true,
          isTacticalSprinting: true,
          isSliding: false,
          isAds: false,
          adsBlend: 0,
          yawDelta: 0,
          pitchDelta: 0,
          reloadPhase: 'idle',
          reloadProgress: 0,
          reloadMode: 'mag',
          isDryReload: true,
          cycleAction: 'none',
          cycleProgress: 0,
          inspectActive: false,
          inspectProgress: 0,
          switchDip: 0,
          evoPopScale: 1,
        });
        if (frame >= 120) {
          tacMinX = Math.min(tacMinX, mount.position.x);
          tacMaxZ = Math.max(tacMaxZ, mount.position.z);
          tacMinRx = Math.min(tacMinRx, mount.rotation.x);
        }
      }

      expect(tacMinX, id).toBeGreaterThanOrEqual(bp.hipPos.x + 0.015);
      expect(tacMaxZ, id).toBeLessThanOrEqual(bp.hipPos.z);
      expect(tacMinRx, id).toBeGreaterThan(0.65);

      // 2. Normal sprint: lowers smoothly below hip height and never creeps closer to camera.
      let sprMaxY = -Infinity;
      let sprMaxZ = -Infinity;
      for (let frame = 0; frame < 180; frame++) {
        anim.update(mount, {
          time: frame / 60,
          dt: 1 / 60,
          blueprint: bp,
          parts: model.parts,
          speedRatio: 1,
          strafeRatio: 0,
          velY: 0,
          isGrounded: true,
          isSprinting: true,
          isTacticalSprinting: false,
          isSliding: false,
          isAds: false,
          adsBlend: 0,
          yawDelta: 0,
          pitchDelta: 0,
          reloadPhase: 'idle',
          reloadProgress: 0,
          reloadMode: 'mag',
          isDryReload: true,
          cycleAction: 'none',
          cycleProgress: 0,
          inspectActive: false,
          inspectProgress: 0,
          switchDip: 0,
          evoPopScale: 1,
        });
        if (frame >= 120) {
          sprMaxY = Math.max(sprMaxY, mount.position.y);
          sprMaxZ = Math.max(sprMaxZ, mount.position.z);
        }
      }

      expect(sprMaxY, id).toBeLessThan(bp.hipPos.y);
      expect(sprMaxZ, id).toBeLessThanOrEqual(bp.hipPos.z);
    }

    palette.dispose();
    geom.dispose();
  });

  it('executes CoD weapon melee bash: cancels reload/ADS/sprint, emits swing, triggers impact peak, scales damage & animates all 10 weapons', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const bus = new EventBus();
    const swings: string[] = [];
    bus.on('meleeSwing', ({ weaponId }) => swings.push(weaponId));
    const sys = new WeaponSystem(builder, bus, palette);

    sys.resetForNewMatch(['brick8Rail', 'snap9']);
    sys.update(0.3, 0.3, IDLE_OPTS);

    // Fire 1 shot so we can start a reload, then cancel reload + ADS + sprint with melee.
    expect(sys.update(0.016, 0.32, { ...IDLE_OPTS, fireHeld: true })?.fired).toBe(true);
    expect(sys.triggerReload()).toBe('started');
    expect(sys.getReloadHudState().active).toBe(true);

    sys.update(0.016, 0.34, { ...IDLE_OPTS, adsHeld: true, isSprinting: true, isTacticalSprinting: true, meleePressed: true });
    expect(sys.isMeleeActive()).toBe(true);
    expect(sys.consumeMeleeSwingStarted()).toBe(true);
    expect(sys.consumeMeleeSwingStarted()).toBe(false);
    expect(sys.getReloadHudState().active).toBe(false);
    expect(sys.getAdsBlend()).toBe(0);
    expect(swings).toEqual(['brick8Rail']);

    // Firing is blocked during the swing, and cooldown prevents immediate double-swing.
    expect(sys.update(0.02, 0.36, { ...IDLE_OPTS, fireHeld: true, meleePressed: true })).toBeNull();
    expect(swings).toHaveLength(1);

    // Advance until impact peak (~28% of 0.44s = 0.123s).
    let impact = null;
    for (let i = 0; i < 20; i++) {
      sys.update(0.016, 0.38 + i * 0.016, IDLE_OPTS);
      const ev = sys.consumeMeleeImpact();
      if (ev) {
        impact = ev;
        break;
      }
    }
    expect(impact).not.toBeNull();
    expect(impact!.damage).toBe(65);
    expect(impact!.brickDamage).toBe(100);
    expect(sys.consumeMeleeImpact()).toBeNull();

    // Evolution scales melee damage (Lv4 = 95).
    sys.addCubes(65);
    for (let i = 0; i < 40; i++) sys.update(0.02, 0.8 + i * 0.02, IDLE_OPTS);
    expect(sys.isMeleeActive()).toBe(false);
    sys.update(0.016, 1.7, { ...IDLE_OPTS, meleePressed: true });
    let evoImpact = null;
    for (let i = 0; i < 20; i++) {
      sys.update(0.016, 1.72 + i * 0.016, IDLE_OPTS);
      const ev = sys.consumeMeleeImpact();
      if (ev) {
        evoImpact = ev;
        break;
      }
    }
    expect(evoImpact?.damage).toBe(95);

    // Bash animation stays finite and sweeps left across screen on all 10 weapons.
    const anim = new SpringAnimator();
    const mount = new THREE.Group();
    for (const id of ALL_WEAPON_IDS) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      anim.bindBlueprint(bp, model.parts);
      let minX = Infinity;
      for (let i = 0; i <= 25; i++) {
        const p = i / 25;
        anim.update(mount, {
          time: i / 60,
          dt: 1 / 60,
          blueprint: bp,
          parts: model.parts,
          speedRatio: 0,
          isGrounded: true,
          isSprinting: false,
          isSliding: false,
          isAds: false,
          adsBlend: 0,
          yawDelta: 0,
          pitchDelta: 0,
          reloadPhase: 'idle',
          reloadProgress: 0,
          reloadMode: 'mag',
          cycleAction: 'none',
          cycleProgress: 0,
          inspectActive: false,
          inspectProgress: 0,
          meleeActive: true,
          meleeProgress: p,
          switchDip: 0,
          evoPopScale: 1,
        });
        expect(Number.isFinite(mount.position.x + mount.position.y + mount.position.z)).toBe(true);
        expect(Number.isFinite(mount.rotation.x + mount.rotation.y + mount.rotation.z)).toBe(true);
        minX = Math.min(minX, mount.position.x);
      }
      expect(minX, id).toBeLessThan(bp.hipPos.x - 0.1);
    }

    palette.dispose();
    geom.dispose();
  });
});
