import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createArenaBlueprint, createBrickboxArena, MAP_CATALOG } from '../arena/ArenaBlueprint.ts';
import { ArenaBuilder } from '../arena/ArenaBuilder.ts';
import { CitySkylineBuilder } from '../arena/CitySkylineBuilder.ts';
import { makeOutdoorScenery } from '../arena/OutdoorScenery.ts';
import { makeToyRoom } from '../arena/ToyRoom.ts';
import {
  getSharedCloudTexture,
  GOLDEN_HOUR_SUN_DIR,
  GoldenHourSky,
} from '../arena/GoldenHourSky.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import {
  BrickGeometryFactory,
  createRoundedBoxGeometry,
} from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { getIndustrialBrickMaps, getToyPlasticMaps } from '../bricks/ProceduralSurfaceMaps.ts';
import { PostFXPipeline } from '../core/PostFXPipeline.ts';
import { getTargetPixelRatio, resolveDefaultQuality } from '../core/RendererFactory.ts';
import { BlockCharacterMesh } from '../entities/BlockCharacterMesh.ts';
import {
  createCharacterState,
  PLAYER_HEIGHT_STAND,
  PLAYER_RADIUS,
  stepCharacterPhysics,
} from '../physics/CharacterPhysics.ts';
import { WorldCollider } from '../physics/WorldCollider.ts';
import { FirstPersonHands } from '../weapons/FirstPersonHands.ts';
import { CombatVFX } from '../vfx/CombatVFX.ts';
import { ALL_WEAPON_IDS, WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';

describe('Ultra Browser Graphics Upgrade (TSL, HDRI, Rounded Geometry & Quality Tiers)', () => {
  it('resolves default graphics quality cleanly per device and backend', () => {
    expect(resolveDefaultQuality(true, 'WebGPU')).toBe('low');
    expect(resolveDefaultQuality(true, 'WebGL 2')).toBe('low');
    expect(resolveDefaultQuality(false, 'WebGPU')).toBe('ultra');
    expect(resolveDefaultQuality(false, 'WebGL 2')).toBe('high');
  });

  it('builds MeshPhysicalNodeMaterial with TSL bevel/cavity nodes and 512x256 HalfFloat HDRI', () => {
    const palette = new PlasticPalette();
    const env = palette.getEnvironmentTexture();
    expect(env.image.width).toBe(512);
    expect(env.image.height).toBe(256);
    expect(env.type).toBe(THREE.HalfFloatType);

    const orange = palette.get('orange');
    expect(orange.isMeshPhysicalNodeMaterial).toBe(true);
    expect(orange.colorNode).not.toBeNull();
    expect(orange.aoNode).not.toBeNull();

    const neon = palette.get('neonCyan');
    expect(neon.isMeshPhysicalNodeMaterial).toBe(true);
    expect(neon.emissiveIntensity).toBeCloseTo(2.6, 2);

    palette.dispose();
  });

  it('generates rounded box geometry with finite positions and unit-length vertex normals', () => {
    const geom = createRoundedBoxGeometry(0.4, 0.2, 0.3, 0.04, 2);
    const pos = geom.attributes.position;
    const norm = geom.attributes.normal;
    expect(pos.count).toBeGreaterThan(24);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(Number.isFinite(pos.getZ(i))).toBe(true);
      const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
      expect(len).toBeCloseTo(1.0, 3);
    }
    geom.dispose();
  });

  it('constructs all 10 weapons, sculpted FirstPersonHands and rounded BlockCharacterMesh cleanly in Node', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const hands = new FirstPersonHands(palette);

    for (const id of ALL_WEAPON_IDS) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      expect(model.brickCount).toBeGreaterThan(0);
      hands.attachToWeapon(bp);
    }

    const trooper = new BlockCharacterMesh('red', 'brick8Rail', builder, palette);
    let meshCount = 0;
    trooper.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount++;
    });
    expect(meshCount).toBeGreaterThan(20);
    expect(trooper.getStudCount()).toBeGreaterThanOrEqual(20);

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('generates Golden Hour HDRI with finite texels and HDR sun luminance > 1.5', () => {
    const palette = new PlasticPalette();
    const env = palette.getEnvironmentTexture();
    const data = env.image.data as Uint16Array;
    let maxLum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = THREE.DataUtils.fromHalfFloat(data[i]);
      const g = THREE.DataUtils.fromHalfFloat(data[i + 1]);
      const b = THREE.DataUtils.fromHalfFloat(data[i + 2]);
      expect(Number.isFinite(r)).toBe(true);
      expect(Number.isFinite(g)).toBe(true);
      expect(Number.isFinite(b)).toBe(true);
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (lum > maxLum) maxLum = lum;
    }
    expect(maxLum).toBeGreaterThan(1.5);
    palette.dispose();
  });

  it('builds GoldenHourSky with unit low-elevation sun, MeshBasicNodeMaterial and quality switching', () => {
    expect(GOLDEN_HOUR_SUN_DIR.length()).toBeCloseTo(1.0, 4);
    expect(GOLDEN_HOUR_SUN_DIR.y).toBeGreaterThan(0.15);
    expect(GOLDEN_HOUR_SUN_DIR.y).toBeLessThan(0.38);

    const sky = new GoldenHourSky();
    expect(sky.mesh.material).toBeInstanceOf(THREE.MeshBasicNodeMaterial);
    expect((sky.mesh.geometry as THREE.SphereGeometry).parameters.radius).toBeGreaterThanOrEqual(300);
    sky.setQuality('low');
    expect(sky.mesh.material).toBeInstanceOf(THREE.MeshBasicNodeMaterial);
    sky.setQuality('high');
    sky.setQuality('ultra');
    sky.update(12.5);
    sky.dispose();
  });

  it('builds all 52 skyscrapers across 3 skyline layers and full ArenaBuilder cleanly in Node', () => {
    const bp = createBrickboxArena();
    expect(bp.skyscrapers.length).toBe(52);
    const avgDist = (layer: 1 | 2 | 3) => {
      const group = bp.skyscrapers.filter((s) => s.layer === layer);
      expect(group.length).toBeGreaterThanOrEqual(16);
      return group.reduce((acc, s) => acc + Math.hypot(s.x, s.z), 0) / group.length;
    };
    const d1 = avgDist(1);
    const d2 = avgDist(2);
    const d3 = avgDist(3);
    expect(d2).toBeGreaterThan(d1);
    expect(d3).toBeGreaterThan(d2);

    const cityGroup = new THREE.Group();
    const skyline = new CitySkylineBuilder();
    skyline.build(bp.skyscrapers, cityGroup);
    expect(cityGroup.children.length).toBeGreaterThanOrEqual(10);
    let neonLayers = 0;
    let studLayers = 0;
    for (const child of cityGroup.children) {
      expect(child).toBeInstanceOf(THREE.InstancedMesh);
      const inst = child as THREE.InstancedMesh;
      if (inst.name.startsWith('skyline_neon')) {
        neonLayers++;
        const mat = inst.material as THREE.MeshPhysicalNodeMaterial;
        expect(mat.emissiveIntensity).toBeGreaterThanOrEqual(2.0);
      }
      if (inst.name.startsWith('skyline_studs_')) {
        studLayers++;
        expect(inst.geometry).toBeInstanceOf(THREE.CylinderGeometry);
      }
    }
    expect(neonLayers).toBeGreaterThanOrEqual(4);
    expect(studLayers).toBeGreaterThanOrEqual(4);
    skyline.update(5.0);
    skyline.dispose();

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new ArenaBuilder(geom, palette);
    const world = new WorldCollider();
    builder.build(bp, world);
    builder.setQuality('ultra');
    builder.setQuality('low');
    builder.update(0.016, 4.0);
    builder.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('uses a vibrant multi-color toy-brick arena palette with restrained accents and zero magenta', () => {
    const sunElevDeg = (Math.asin(GOLDEN_HOUR_SUN_DIR.y) * 180) / Math.PI;
    expect(sunElevDeg).toBeGreaterThanOrEqual(10);
    expect(sunElevDeg).toBeLessThanOrEqual(15);

    const palette = new PlasticPalette();
    const adNames = new Set([
      'adGraphite',
      'adConcrete',
      'adConcreteDark',
      'adSand',
      'adAmber',
      'adCyanMuted',
      'adGlass',
    ] as const);
    for (const name of adNames) {
      const m = palette.get(name);
      expect(m.isMeshPhysicalNodeMaterial).toBe(true);
    }
    expect(palette.get('adCyanMuted').emissiveIntensity).toBeLessThanOrEqual(0.9);
    expect(palette.get('adGlass').depthWrite).toBe(false);
    palette.dispose();

    const bp = createBrickboxArena();
    const bannedStrips = bp.neonStrips.filter(
      (s) => s.color === 'neonMagenta' || s.color === 'neonCyan' || s.color === 'neonOrange',
    );
    expect(bannedStrips.length).toBe(0);

    const cyanStrips = bp.neonStrips.filter((s) => s.color === 'adCyanMuted');
    const amberStrips = bp.neonStrips.filter((s) => s.color === 'adAmber');
    expect(amberStrips.length).toBeGreaterThanOrEqual(12);
    expect(cyanStrips.length).toBeLessThanOrEqual(Math.floor(bp.neonStrips.length * 0.5));

    const vibrantColors = new Set([
      'red',
      'orange',
      'yellow',
      'lime',
      'darkGreen',
      'cyan',
      'royalBlue',
      'purple',
    ]);
    const usedVibrant = new Set<string>();
    for (const b of bp.staticBlocks) {
      expect(b.color).not.toBe('neonMagenta');
      if (vibrantColors.has(b.color)) usedVibrant.add(b.color);
    }
    for (const d of bp.destructibleBlocks) {
      expect(d.color).not.toBe('neonMagenta');
      if (vibrantColors.has(d.color)) usedVibrant.add(d.color);
    }
    expect(usedVibrant.size).toBeGreaterThanOrEqual(6);
    expect(bp.destructibleBlocks.length).toBeGreaterThanOrEqual(70);
    expect(bp.staticBlocks.filter((b) => !b.decorOnly).length).toBeGreaterThanOrEqual(30);
  });

  it('guarantees clear spawns, waypoints, underpass headroom, non-overlapping destructibles, and walkable side ramps', () => {
    const bp = createBrickboxArena();
    const world = new WorldCollider();
    const solidBoxes = bp.staticBlocks
      .filter((b) => !b.decorOnly)
      .map((b) => ({
        minX: b.x - b.w * 0.5,
        minY: b.y,
        minZ: b.z - b.d * 0.5,
        maxX: b.x + b.w * 0.5,
        maxY: b.y + b.h,
        maxZ: b.z + b.d * 0.5,
      }));
    for (const box of solidBoxes) world.addStaticBox(box);
    bp.destructibleBlocks.forEach((d, idx) => {
      const h = d.size * 0.5;
      world.addDestructibleBrick(
        idx,
        { minX: d.x - h, minY: d.y, minZ: d.z - h, maxX: d.x + h, maxY: d.y + d.size, maxZ: d.z + h },
        d.hp,
        d.color,
      );
    });

    const overlapsBox = (
      ax0: number, ay0: number, az0: number, ax1: number, ay1: number, az1: number,
      b: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number },
    ) => ax0 < b.maxX && ax1 > b.minX && ay0 < b.maxY && ay1 > b.minY && az0 < b.maxZ && az1 > b.minZ;

    // Spawns and waypoints strictly inside bounds and clear of every solid/destructible collider.
    const allPoints = [...bp.spawns.red, ...bp.spawns.blue, ...bp.ffaSpawns, ...bp.waypoints];
    for (const pt of allPoints) {
      expect(Math.abs(pt.x)).toBeLessThanOrEqual(bp.halfSize - 1);
      expect(Math.abs(pt.z)).toBeLessThanOrEqual(bp.halfSize - 1);
      const hit = world.intersects(
        pt.x - PLAYER_RADIUS,
        pt.y,
        pt.z - PLAYER_RADIUS,
        pt.x + PLAYER_RADIUS,
        pt.y + PLAYER_HEIGHT_STAND,
        pt.z + PLAYER_RADIUS,
      );
      expect(hit, `point (${pt.x}, ${pt.y}, ${pt.z}) collided`).toBe(false);
    }

    // No destructible brick overlaps any solid static block.
    for (const d of bp.destructibleBlocks) {
      const h = d.size * 0.5 - 0.001;
      for (const box of solidBoxes) {
        expect(
          overlapsBox(d.x - h, d.y + 0.001, d.z - h, d.x + h, d.y + d.size - 0.001, d.z + h, box),
          `destructible (${d.x},${d.y},${d.z}) overlaps static box`,
        ).toBe(false);
      }
    }

    // Central underpass headroom >= 2.6m and clear N-S / E-W ground passage.
    const upHit = world.raycast({ x: 0, y: 0.2, z: 0 }, { x: 0, y: 1, z: 0 }, 5);
    expect(upHit).not.toBeNull();
    expect(upHit!.point.y).toBeGreaterThanOrEqual(2.6);
    expect(world.raycast({ x: 0, y: 1.0, z: 0 }, { x: 1, y: 0, z: 0 }, 10)).toBeNull();
    expect(world.raycast({ x: 0, y: 1.0, z: 0 }, { x: -1, y: 0, z: 0 }, 10)).toBeNull();

    // East ramp walks cleanly from ground up onto the central deck (yaw=0 faces -Z).
    const eastClimber = createCharacterState({ x: 6.3, y: 0, z: 9.8 }, 0);
    for (let i = 0; i < 120; i++) {
      stepCharacterPhysics(
        eastClimber,
        { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
      if (eastClimber.pos.z <= 2.65 && eastClimber.pos.y >= 3.25) break;
    }
    expect(eastClimber.pos.y).toBeGreaterThanOrEqual(3.25);

    // West ramp walks cleanly from ground up onto the central deck (yaw=Math.PI faces +Z).
    const westClimber = createCharacterState({ x: -6.3, y: 0, z: -9.8 }, Math.PI);
    for (let i = 0; i < 120; i++) {
      stepCharacterPhysics(
        westClimber,
        { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
      if (westClimber.pos.z >= -2.65 && westClimber.pos.y >= 3.25) break;
    }
    expect(westClimber.pos.y).toBeGreaterThanOrEqual(3.25);
  });

  it('optimizes PC DPR caps, seamless cached cloud texture, and disables microscopic stud shadow casting', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { devicePixelRatio: 2 },
    });
    try {
      expect(getTargetPixelRatio(false, 'low')).toBe(1.0);
      expect(getTargetPixelRatio(false, 'high')).toBe(1.25);
      expect(getTargetPixelRatio(false, 'ultra')).toBe(1.5);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
    }

    // Seamless cached 256x256 RGBA cloud texture with RepeatWrapping and finite byte values.
    const cloudTex = getSharedCloudTexture();
    expect(getSharedCloudTexture()).toBe(cloudTex);
    expect(cloudTex.image.width).toBe(256);
    expect(cloudTex.image.height).toBe(256);
    expect(cloudTex.wrapS).toBe(THREE.RepeatWrapping);
    expect(cloudTex.wrapT).toBe(THREE.RepeatWrapping);
    const pixels = cloudTex.image.data as Uint8Array;
    expect(pixels.length).toBe(256 * 256 * 4);
    for (let i = 0; i < pixels.length; i += 257) {
      expect(Number.isFinite(pixels[i])).toBe(true);
    }

    // Trooper studs & weapon instanced studs do not cast shadows while still receiving shadows.
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    const wModel = builder.buildModel(WEAPON_BLUEPRINTS.brick8Rail.specs, WEAPON_BLUEPRINTS.brick8Rail.scale);
    let weaponStudMeshes = 0;
    wModel.root.traverse((obj) => {
      const inst = obj as THREE.InstancedMesh;
      if (inst.isInstancedMesh) {
        weaponStudMeshes++;
        expect(inst.castShadow).toBe(false);
        expect(inst.receiveShadow).toBe(true);
      }
    });
    expect(weaponStudMeshes).toBeGreaterThan(0);

    const trooper = new BlockCharacterMesh('blue', 'snap9', builder, palette);
    let trooperStudMeshes = 0;
    trooper.root.traverse((obj) => {
      if (obj.name === 'trooper_studs') {
        trooperStudMeshes++;
        expect(obj.castShadow).toBe(false);
        expect(obj.receiveShadow).toBe(true);
      }
    });
    expect(trooperStudMeshes).toBeGreaterThan(0);

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('switches toy room detail without restoring broken cover or retaining old scenery', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new ArenaBuilder(geom, palette);
    const world = new WorldCollider();
    const layout = createArenaBlueprint('brickHouse');
    const room = () => builder.root.getObjectByName('toy-room');
    const triangles = () => {
      let count = 0;
      room()!.traverse(obj => {
        if (obj instanceof THREE.InstancedMesh) {
          const g = obj.geometry;
          count += obj.count * (g.index?.count ?? g.attributes.position.count) / 3;
        }
      });
      return count;
    };
    try {
      builder.build(layout, world);
      const full = room()!;
      const highCount = triangles();
      const { x, y, z } = layout.destructibleBlocks[0];
      const covered = () => world.intersects(x - .1, y + .1, z - .1, x + .1, y + .9, z + .1);
      expect(covered()).toBe(true);
      world.deactivateBrick(0);
      builder.hideDestructibleBrick(0);
      builder.setQuality('low');
      expect(full.parent).toBeNull();
      expect(triangles()).toBeLessThan(highCount / 2);
      expect(covered()).toBe(false);
      const light = room();
      builder.setQuality('low');
      expect(room()).toBe(light);
      builder.setQuality('high');
      expect(triangles()).toBe(highCount);
      expect(covered()).toBe(false);
      builder.build(layout, world);
      expect(covered()).toBe(true);
      builder.build(createArenaBlueprint('neonBlocks'), world);
      expect(room()).toBeUndefined();
    } finally {
      builder.dispose();
      geom.dispose();
      palette.dispose();
    }
  });

  it('validates all 3 maps (neonBlocks, cargoShip, brickHouse) for clear spawns, non-overlapping bricks, rain/ocean & walkable toy fort stairs', () => {
    expect(MAP_CATALOG.map((m) => m.id)).toEqual(['neonBlocks', 'cargoShip', 'brickHouse']);

    const overlapsBox = (
      ax0: number, ay0: number, az0: number, ax1: number, ay1: number, az1: number,
      b: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number },
    ) => ax0 < b.maxX && ax1 > b.minX && ay0 < b.maxY && ay1 > b.minY && az0 < b.maxZ && az1 > b.minZ;

    for (const meta of MAP_CATALOG) {
      const bp = createArenaBlueprint(meta.id);
      const world = new WorldCollider();
      const solidBoxes = bp.staticBlocks
        .filter((b) => !b.decorOnly)
        .map((b) => ({
          minX: b.x - b.w * 0.5,
          minY: b.y,
          minZ: b.z - b.d * 0.5,
          maxX: b.x + b.w * 0.5,
          maxY: b.y + b.h,
          maxZ: b.z + b.d * 0.5,
        }));
      for (const box of solidBoxes) world.addStaticBox(box);
      bp.destructibleBlocks.forEach((d, idx) => {
        const h = d.size * 0.5;
        world.addDestructibleBrick(
          idx,
          { minX: d.x - h, minY: d.y, minZ: d.z - h, maxX: d.x + h, maxY: d.y + d.size, maxZ: d.z + h },
          d.hp,
          d.color,
        );
      });

      const allPts = [...bp.spawns.red, ...bp.spawns.blue, ...bp.ffaSpawns, ...bp.waypoints];
      for (const pt of allPts) {
        expect(Math.abs(pt.x), `${meta.id} point X`).toBeLessThanOrEqual(bp.halfSize - 1);
        expect(Math.abs(pt.z), `${meta.id} point Z`).toBeLessThanOrEqual(bp.halfSize - 1);
        expect(
          world.intersects(
            pt.x - PLAYER_RADIUS,
            pt.y,
            pt.z - PLAYER_RADIUS,
            pt.x + PLAYER_RADIUS,
            pt.y + PLAYER_HEIGHT_STAND,
            pt.z + PLAYER_RADIUS,
          ),
          `${meta.id} point (${pt.x}, ${pt.y}, ${pt.z}) collided`,
        ).toBe(false);
      }

      for (const d of bp.destructibleBlocks) {
        const h = d.size * 0.5 - 0.001;
        for (const box of solidBoxes) {
          expect(
            overlapsBox(d.x - h, d.y + 0.001, d.z - h, d.x + h, d.y + d.size - 0.001, d.z + h, box),
            `${meta.id} destructible (${d.x},${d.y},${d.z}) overlaps static box`,
          ).toBe(false);
        }
      }

      if (meta.id === 'cargoShip') {
        expect(bp.environment).toBe('nightRain');
        expect(bp.isCargoShip).toBe(true);
        expect(bp.skyscrapers.length).toBe(0);

        const geom = new BrickGeometryFactory();
        const palette = new PlasticPalette();
        const builder = new ArenaBuilder(geom, palette);
        builder.build(bp, world);

        // Volumetric ship floodlights, warm corridor lamps, red beacons & dynamic lights
        const counts = builder.getStormLightCounts();
        expect(counts.beams).toBeGreaterThanOrEqual(6);
        expect(counts.lamps).toBeGreaterThanOrEqual(6);
        expect(counts.beacons).toBeGreaterThanOrEqual(6);
        expect(counts.pointLights).toBeGreaterThanOrEqual(4);

        // Rain shelter occlusion under central covered catwalk vs open deck
        expect(builder.getRainShelterCount()).toBeGreaterThanOrEqual(1);
        expect(builder.isPointUnderRainShelter(0, 1.5, 0)).toBe(true);
        expect(builder.isPointUnderRainShelter(0, 1.5, 16)).toBe(false);

        // Quality scaling: fewer drops & splashes on mobile low quality
        const rain = builder.getRainMesh();
        const splashes = builder.getRainSplashMesh();
        expect(rain).not.toBeNull();
        expect(splashes).not.toBeNull();
        expect(builder.getOceanMesh()).not.toBeNull();

        builder.setQuality('ultra');
        expect(rain!.count).toBe(760);
        expect(splashes!.count).toBe(140);
        builder.setQuality('high');
        expect(rain!.count).toBe(560);
        expect(splashes!.count).toBe(140);
        builder.setQuality('low');
        expect(rain!.count).toBe(180);
        expect(splashes!.count).toBe(40);

        // Soft lightning queues a realistic delayed thunder event
        builder.triggerLightningNow();
        const thunder = builder.consumePendingThunder();
        expect(thunder).not.toBeNull();
        expect(thunder!.delaySec).toBeGreaterThanOrEqual(0.8);
        expect(builder.consumePendingThunder()).toBeNull();

        builder.update(0.016, 1.0, { x: 0, y: 1.7, z: 0 });
        builder.dispose();
        palette.dispose();
        geom.dispose();
      }

      if (meta.id === 'brickHouse') {
        // The routes below the fort and its bridges must stay clear.
        expect(world.raycast({ x: 0, y: 1.0, z: 8.0 }, { x: 0, y: 0, z: -1 }, 5.0)).toBeNull();
        expect(world.raycast({ x: 0, y: 1.0, z: -8.0 }, { x: 0, y: 0, z: 1 }, 5.0)).toBeNull();
        expect(world.raycast({ x: 9.0, y: 1.0, z: 0 }, { x: -1, y: 0, z: 0 }, 5.0)).toBeNull();
        // The elevated platform covers the ground-level crossing.
        const deckHit = world.raycast({ x: 0, y: 0.4, z: 3.5 }, { x: 0, y: 1, z: 0 }, 5.0);
        expect(deckHit).not.toBeNull();
        expect(deckHit!.point.y).toBeGreaterThanOrEqual(2.9);

        // East exterior brick staircase climbs smoothly onto 2nd-floor balcony (y >= 3.4).
        const climber = createCharacterState({ x: 8.5, y: 0, z: 9.0 }, 0);
        for (let i = 0; i < 150; i++) {
          stepCharacterPhysics(
            climber,
            { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
            world,
            1 / 60,
          );
          if (climber.pos.y >= 3.4) break;
        }
        expect(climber.pos.y).toBeGreaterThanOrEqual(3.4);

        // Warm porch lanterns & interior PointLight build cleanly and toggle off on low mobile quality.
        const geom = new BrickGeometryFactory();
        const palette = new PlasticPalette();
        const builder = new ArenaBuilder(geom, palette);
        builder.build(bp, world);
        const houseLights = builder.getStormLightCounts();
        expect(houseLights.lamps).toBe(2);
        expect(houseLights.pointLights).toBe(1);
        builder.setQuality('low');
        builder.dispose();
        palette.dispose();
        geom.dispose();
      }
    }
  });

  it('Phase 1 LUZ: scales shadow maps (low/high/ultra), aligns ToyRoom sunset window, keeps marine fill cool, and grounds troopers', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const world = new WorldCollider();
    const builder = new ArenaBuilder(geom, palette);

    // neonBlocks: directional shadow sizing + soft radius + bounce GI
    builder.build(createArenaBlueprint('neonBlocks'), world);
    const findKeyLight = (root: THREE.Object3D): THREE.DirectionalLight | null => {
      let found: THREE.DirectionalLight | null = null;
      root.traverse((obj) => {
        if (!found && obj instanceof THREE.DirectionalLight && obj.castShadow) found = obj;
      });
      return found;
    };
    builder.setQuality('ultra');
    const sunUltra = findKeyLight(builder.root);
    expect(sunUltra).not.toBeNull();
    expect(sunUltra!.shadow.mapSize.width).toBe(2048);
    expect(sunUltra!.shadow.radius).toBeGreaterThanOrEqual(3.8);
    builder.setQuality('high');
    expect(sunUltra!.shadow.mapSize.width).toBe(1024);
    builder.setQuality('low');
    expect(sunUltra!.castShadow).toBe(false);

    // cargoShip: cool marine fill (blue dominant over red, zero warm orange wash)
    builder.setQuality('ultra');
    builder.build(createArenaBlueprint('cargoShip'), world);
    const shipDirLights: THREE.DirectionalLight[] = [];
    builder.root.traverse((obj) => {
      if (obj instanceof THREE.DirectionalLight) shipDirLights.push(obj);
    });
    expect(shipDirLights.length).toBeGreaterThanOrEqual(3);
    for (const dl of shipDirLights) {
      expect(dl.color.b).toBeGreaterThanOrEqual(dl.color.r);
    }

    // brickHouse: window-aligned sunset sun + live dynamic shadows + 2048 ultra map
    builder.build(createArenaBlueprint('brickHouse'), world);
    const houseSun = findKeyLight(builder.root);
    expect(houseSun).not.toBeNull();
    expect(houseSun!.position.x).toBeGreaterThan(30);
    expect(houseSun!.position.z).toBeLessThan(-20);
    expect(houseSun!.shadow.autoUpdate).toBe(true);
    expect(houseSun!.shadow.mapSize.width).toBe(2048);
    builder.setQuality('high');
    expect(houseSun!.shadow.mapSize.width).toBe(1024);
    builder.setQuality('low');
    expect(findKeyLight(builder.root)).toBeNull();

    // Trooper contact shadow exists and scales/fades across stances
    const brickBuilder = new BrickBuilder(geom, palette);
    const trooper = new BlockCharacterMesh('blue', 'brick8Rail', brickBuilder, palette);
    const contactShadow = trooper.root.getObjectByName('trooper_contact_shadow') as THREE.Mesh | undefined;
    expect(contactShadow).toBeDefined();
    expect(contactShadow!.castShadow).toBe(false);
    trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0, 0, { grounded: true, crouching: true });
    expect(contactShadow!.scale.x).toBeCloseTo(1.14, 2);

    trooper.dispose();
    builder.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('Phase 2 PROFUNDIDAD: attaches TSL seam/base AO to OutdoorScenery, ToyRoom & PlasticPalette and switches PostFXPipeline cleanly', () => {
    const bp = createArenaBlueprint('neonBlocks');
    const scenery = makeOutdoorScenery(bp, false);
    let outdoorAoCount = 0;
    let outdoorBatches = 0;
    scenery.root.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        outdoorBatches++;
        const mat = obj.material as THREE.MeshStandardNodeMaterial;
        if (mat.isMeshStandardNodeMaterial && mat.aoNode) outdoorAoCount++;
      }
    });
    expect(outdoorBatches).toBeLessThan(30);
    expect(outdoorAoCount).toBeGreaterThanOrEqual(1);
    scenery.dispose();

    const toy = makeToyRoom(false, 'ultra');
    let toyAoCount = 0;
    toy.root.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        const mat = obj.material as THREE.MeshStandardNodeMaterial;
        if (mat.isMeshStandardNodeMaterial && mat.aoNode) toyAoCount++;
      }
    });
    expect(toyAoCount).toBeGreaterThanOrEqual(1);
    toy.dispose();

    const palette = new PlasticPalette();
    const instBase = palette.createInstancedBase();
    expect(instBase.aoNode).toBeTruthy();
    expect(instBase.colorNode).toBeTruthy();
    instBase.dispose();
    palette.dispose();

    const dummyRenderer = {} as unknown as THREE.WebGPURenderer;
    const dummyScene = new THREE.Scene();
    const dummyCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 400);
    const fx = new PostFXPipeline(dummyRenderer, dummyScene, dummyCam, dummyScene, dummyCam);
    fx.setQuality('low');
    expect(fx.getQuality()).toBe('low');
    fx.setQuality('high');
    expect(fx.getQuality()).toBe('high');
    fx.setAdaptiveAoReduced(true);
    fx.setQuality('ultra');
    expect(fx.getQuality()).toBe('ultra');
    fx.setAdaptiveAoReduced(false);
    fx.dispose();
  });

  it('Phase 3 SUELO Y MATERIALES: generates glossy/matte wear+crack maps, adds UVs & TSL roughnessNode across maps', () => {
    for (const maps of [getIndustrialBrickMaps(), getToyPlasticMaps()]) {
      expect(maps.normalMap.image.width).toBe(256);
      expect(maps.normalMap.image.height).toBe(256);
      const nData = maps.normalMap.image.data as Uint8Array;
      const rData = maps.roughnessMap.image.data as Uint8Array;
      let minRough = 255;
      let maxRough = 0;
      for (let i = 0; i < rData.length; i += 4) {
        expect(Number.isFinite(nData[i])).toBe(true);
        if (rData[i] < minRough) minRough = rData[i];
        if (rData[i] > maxRough) maxRough = rData[i];
      }
      expect(minRough).toBeLessThan(100);
      expect(maxRough).toBeGreaterThan(195);
    }

    const bp = createArenaBlueprint('neonBlocks');
    const scenery = makeOutdoorScenery(bp, false);
    let outdoorBatches = 0;
    let foundOutdoorMat = false;
    let roundHasUv = false;
    scenery.root.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        outdoorBatches++;
        const mat = obj.material as THREE.MeshStandardNodeMaterial;
        if (mat.isMeshStandardNodeMaterial && mat.normalMap && mat.roughnessMap && mat.roughnessNode) {
          foundOutdoorMat = true;
          if (obj.geometry.attributes.uv && obj.geometry.attributes.position.count > 24) {
            roundHasUv = true;
          }
        }
      }
    });
    expect(outdoorBatches).toBeLessThan(30);
    expect(foundOutdoorMat).toBe(true);
    expect(roundHasUv).toBe(true);
    scenery.dispose();

    const toy = makeToyRoom(false, 'ultra');
    let toyPlasticOk = false;
    let toyPlateOk = false;
    toy.root.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        const mat = obj.material as THREE.MeshStandardNodeMaterial;
        if (mat.isMeshStandardNodeMaterial && mat.normalMap && mat.roughnessNode) {
          toyPlasticOk = true;
        }
        if (mat.isMeshStandardNodeMaterial && !mat.normalMap && mat.roughnessNode && mat.metalness === 0.04) {
          toyPlateOk = true;
        }
      }
    });
    expect(toyPlasticOk).toBe(true);
    expect(toyPlateOk).toBe(true);
    toy.dispose();

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const world = new WorldCollider();
    const builder = new ArenaBuilder(geom, palette);
    builder.setQuality('ultra');
    builder.build(bp, world);
    let floorNodeOk = false;
    builder.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshPhysicalNodeMaterial) {
        if (obj.material.aoNode) floorNodeOk = true;
      }
    });
    expect(floorNodeOk).toBe(true);
    builder.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('Phase 4 LUCES EMISIVAS: routes only lamps, neons, windows, and gunfire into MRT emissive while keeping bricks non-emissive', () => {
    const bp = createArenaBlueprint('cargoShip');
    const scenery = makeOutdoorScenery(bp, false);
    let emissiveLedFound = false;
    let nonEmissiveBrickFound = false;
    scenery.root.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        const mat = obj.material as THREE.MeshStandardNodeMaterial;
        if (mat.isMeshStandardNodeMaterial) {
          if (mat.emissiveNode) emissiveLedFound = true;
          else if (mat.normalMap) nonEmissiveBrickFound = true;
        }
      }
    });
    expect(emissiveLedFound).toBe(true);
    expect(nonEmissiveBrickFound).toBe(true);
    scenery.dispose();

    const toy = makeToyRoom(false, 'ultra');
    let toyEmissiveCount = 0;
    let toyPlasticNonEmissive = false;
    toy.root.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        const mat = obj.material as THREE.MeshStandardNodeMaterial;
        if (mat.isMeshStandardNodeMaterial) {
          if (mat.emissiveNode) toyEmissiveCount++;
          else if (mat.normalMap) toyPlasticNonEmissive = true;
        }
      }
    });
    expect(toyEmissiveCount).toBeGreaterThanOrEqual(2);
    expect(toyPlasticNonEmissive).toBe(true);
    toy.dispose();

    const vfx = new CombatVFX();
    let emissiveGunfireCount = 0;
    let nonEmissiveDebrisCount = 0;
    vfx.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !(obj instanceof THREE.InstancedMesh)) {
        const m = obj.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
        if ('emissiveIntensity' in m && m.emissiveIntensity > 1.5) emissiveGunfireCount++;
        else nonEmissiveDebrisCount++;
      }
    });
    expect(emissiveGunfireCount).toBeGreaterThan(20);
    expect(nonEmissiveDebrisCount).toBeGreaterThan(20);
    vfx.dispose();
  });

  it('Phase 5 AIRE: configures per-map volumetric fog presets, Fresnel beams, window sunbeams, embers, and sea mist with low-quality toggling', () => {
    const dummyRenderer = {} as unknown as THREE.WebGPURenderer;
    const dummyScene = new THREE.Scene();
    const dummyCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 400);
    const fx = new PostFXPipeline(dummyRenderer, dummyScene, dummyCam, dummyScene, dummyCam);
    for (const id of ['neonBlocks', 'cargoShip', 'brickHouse'] as const) {
      fx.setAtmospherePreset(id);
      expect(fx.getAtmosphereMapId()).toBe(id);
    }
    fx.dispose();

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const world = new WorldCollider();
    const builder = new ArenaBuilder(geom, palette);

    try {
      // neonBlocks: soft dust + rising warm embers, both hidden on low
      builder.setQuality('ultra');
      builder.build(createArenaBlueprint('neonBlocks'), world);
      const neonDust = builder.root.getObjectByName('arena_golden_dust');
      const neonEmbers = builder.root.getObjectByName('arena_golden_embers');
      expect(neonDust).toBeDefined();
      expect(neonEmbers).toBeDefined();
      expect(neonDust!.visible).toBe(true);
      expect(neonEmbers!.visible).toBe(true);
      builder.setQuality('low');
      expect(neonDust!.visible).toBe(false);
      expect(neonEmbers!.visible).toBe(false);

      // cargoShip: Fresnel-soft volumetric beams + sea mist (preserving rain/splash/light invariants)
      builder.setQuality('ultra');
      builder.build(createArenaBlueprint('cargoShip'), world);
      const shipMist = builder.root.getObjectByName('arena_ship_mist');
      expect(shipMist).toBeDefined();
      expect(shipMist!.visible).toBe(true);
      const beam = builder.root.getObjectByName('ship_floodlight_beam') as THREE.Mesh | undefined;
      expect(beam).toBeDefined();
      expect(beam!.material).toBeInstanceOf(THREE.MeshBasicNodeMaterial);
      const counts = builder.getStormLightCounts();
      expect(counts.beams).toBeGreaterThanOrEqual(6);
      expect(counts.lamps).toBeGreaterThanOrEqual(6);
      expect(counts.beacons).toBeGreaterThanOrEqual(6);
      expect(counts.pointLights).toBeGreaterThanOrEqual(4);
      expect(builder.getRainMesh()!.count).toBe(760);
      expect(builder.getRainSplashMesh()!.count).toBe(140);
      builder.setQuality('high');
      expect(builder.getRainMesh()!.count).toBe(560);
      builder.setQuality('low');
      expect(shipMist!.visible).toBe(false);
      expect(builder.getRainMesh()!.count).toBe(180);
      expect(builder.getRainSplashMesh()!.count).toBe(40);

      // brickHouse: diagonal sunset window sunbeams + sunlit bedroom dust (preserving lamp/light invariants)
      builder.setQuality('ultra');
      builder.build(createArenaBlueprint('brickHouse'), world);
      const houseShafts = builder.root.getObjectByName('brickhouse_sunbeams');
      const houseDust = builder.root.getObjectByName('arena_bedroom_dust');
      expect(houseShafts).toBeDefined();
      expect(houseDust).toBeDefined();
      expect(houseShafts!.visible).toBe(true);
      expect(houseDust!.visible).toBe(true);
      const houseCounts = builder.getStormLightCounts();
      expect(houseCounts.lamps).toBe(2);
      expect(houseCounts.pointLights).toBe(1);
      builder.setQuality('low');
      expect(houseShafts!.visible).toBe(false);
      expect(houseDust!.visible).toBe(false);
    } finally {
      builder.dispose();
      palette.dispose();
      geom.dispose();
    }
  });

  it('Phase 6 LOOK DE CINE: configures per-map cinema color grading, soft glow, and light vignette across all 3 maps', () => {
    const dummyRenderer = {} as unknown as THREE.WebGPURenderer;
    const dummyScene = new THREE.Scene();
    const dummyCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 400);
    const fx = new PostFXPipeline(dummyRenderer, dummyScene, dummyCam, dummyScene, dummyCam);

    fx.setAtmospherePreset('neonBlocks');
    const neon = fx.getCinemaGradePreset();
    fx.setAtmospherePreset('cargoShip');
    const ship = fx.getCinemaGradePreset();
    fx.setAtmospherePreset('brickHouse');
    const house = fx.getCinemaGradePreset();

    for (const p of [neon, ship, house]) {
      expect(p.contrast).toBeGreaterThanOrEqual(1.02);
      expect(p.contrast).toBeLessThanOrEqual(1.15);
      expect(p.saturation).toBeGreaterThanOrEqual(1.04);
      expect(p.saturation).toBeLessThanOrEqual(1.2);
      expect(p.softGlowStrength).toBeGreaterThanOrEqual(0.04);
      expect(p.softGlowStrength).toBeLessThanOrEqual(0.14);
      expect(p.vignetteStrength).toBeGreaterThanOrEqual(0.1);
      expect(p.vignetteStrength).toBeLessThanOrEqual(0.28);
    }
    expect(ship.contrast).toBeGreaterThan(house.contrast);
    expect(ship.vignetteStrength).toBeGreaterThan(house.vignetteStrength);

    fx.setBloomEnabled(false);
    fx.setQuality('high');
    fx.setBloomEnabled(true);
    fx.setQuality('ultra');
    fx.setQuality('low');
    fx.dispose();
  });
});
