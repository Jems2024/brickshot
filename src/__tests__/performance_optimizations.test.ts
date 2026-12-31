import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createArenaBlueprint, MAP_CATALOG } from '../arena/ArenaBlueprint.ts';
import { ArenaBuilder } from '../arena/ArenaBuilder.ts';
import { CitySkylineBuilder } from '../arena/CitySkylineBuilder.ts';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { AdaptivePerformanceGovernor } from '../core/AdaptivePerformance.ts';
import { EventBus } from '../core/EventBus.ts';
import type { MapId } from '../core/Types.ts';
import { BlockCharacterMesh } from '../entities/BlockCharacterMesh.ts';
import { EntityManager } from '../entities/EntityManager.ts';
import { WorldCollider } from '../physics/WorldCollider.ts';
import { LoadingOverlay } from '../ui/LoadingOverlay.ts';
import { MenuController } from '../ui/MenuController.ts';
import { MenuStage3D } from '../ui/MenuStage3D.ts';

function buildMockMeshyRig(): { scene: THREE.Group; animations: THREE.AnimationClip[] } {
  const root = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 1.7, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6 }),
  );
  body.position.y = 0.85;
  root.add(body);

  const hips = new THREE.Object3D();
  hips.name = 'mixamorigHips';
  hips.position.set(0, 0.9, 0);
  const spine1 = new THREE.Object3D();
  spine1.name = 'mixamorigSpine1';
  spine1.position.set(0, 0.2, 0);
  const spine2 = new THREE.Object3D();
  spine2.name = 'mixamorigSpine2';
  spine2.position.set(0, 0.2, 0);
  const neck = new THREE.Object3D();
  neck.name = 'mixamorigNeck';
  neck.position.set(0, 0.18, 0);
  const head = new THREE.Object3D();
  head.name = 'mixamorigHead';
  head.position.set(0, 0.15, 0);
  const rArm = new THREE.Object3D();
  rArm.name = 'mixamorigRightArm';
  rArm.position.set(0.22, 0.1, 0);
  const rFore = new THREE.Object3D();
  rFore.name = 'mixamorigRightForeArm';
  rFore.position.set(0, -0.26, 0);
  const rHand = new THREE.Object3D();
  rHand.name = 'mixamorigRightHand';
  rHand.position.set(0, -0.24, 0);
  const lArm = new THREE.Object3D();
  lArm.name = 'mixamorigLeftArm';
  lArm.position.set(-0.22, 0.1, 0);
  const lFore = new THREE.Object3D();
  lFore.name = 'mixamorigLeftForeArm';
  lFore.position.set(0, -0.26, 0);
  const lHand = new THREE.Object3D();
  lHand.name = 'mixamorigLeftHand';
  lHand.position.set(0, -0.24, 0);

  hips.add(spine1);
  spine1.add(spine2);
  spine2.add(neck, rArm, lArm);
  neck.add(head);
  rArm.add(rFore);
  rFore.add(rHand);
  lArm.add(lFore);
  lFore.add(lHand);
  root.add(hips);

  const clipNames = [
    'idle',
    'walk',
    'walk_rifle',
    'run',
    'run_back',
    'walk_back',
    'strafe_left',
    'strafe_right',
    'crouch_idle',
    'crouch_walk',
    'stand_to_crouch',
    'crouch_to_stand',
    'slide',
    'jump',
    'shoot',
    'death',
    'pistol_idle',
    'pistol_walk',
    'pistol_run',
    'pistol_walk_back',
    'pistol_run_back',
    'pistol_strafe_left',
    'pistol_strafe_right',
    'pistol_crouch_idle',
    'pistol_stand_to_crouch',
    'pistol_crouch_to_stand',
    'pistol_jump',
  ];
  const animations = clipNames.map(
    (name) =>
      new THREE.AnimationClip(name, 0.5, [
        new THREE.NumberKeyframeTrack(`${hips.name}.position[y]`, [0, 0.25, 0.5], [0.9, 0.92, 0.9]),
      ]),
  );

  return { scene: root, animations };
}

describe('Performance Optimizations & Adaptive Frame Pacing', () => {
  it('scales DPR down under sustained slow frames, ignores tab spikes, recovers when smooth, and enforces PC/mobile floors', () => {
    const gov = new AdaptivePerformanceGovernor();
    gov.configure(false, 'ultra', 1.5);
    expect(gov.getTier()).toBe(0);
    expect(gov.getTargetDpr()).toBe(1.5);
    expect(gov.shouldDisableBackdropBlur()).toBe(false);
    expect(gov.shouldReduceUltraAo()).toBe(false);

    // Ignore isolated huge tab-switch / pause frame spikes (> 120ms).
    const spike = gov.update(0.5);
    expect(spike.dprChanged).toBe(false);
    expect(gov.getTier()).toBe(0);

    // Drive sustained ~35 FPS (28.5ms frames) past cooldown + lowFpsAccum.
    for (let i = 0; i < 160; i++) {
      gov.update(0.0285);
    }
    expect(gov.getTier()).toBeGreaterThanOrEqual(1);
    expect(gov.getTargetDpr()).toBeLessThan(1.5);
    expect(gov.shouldDisableBackdropBlur()).toBe(true);

    // Push all the way down to max tier and verify PC floor (0.72) and reduced Ultra AO.
    for (let i = 0; i < 400; i++) {
      gov.update(0.032);
    }
    expect(gov.getTier()).toBe(4);
    expect(gov.getTargetDpr()).toBeGreaterThanOrEqual(0.72);
    expect(gov.shouldReduceUltraAo()).toBe(true);

    // Recover upward under steady 60+ FPS (15.5ms frames).
    for (let i = 0; i < 500; i++) {
      gov.update(0.0155);
    }
    expect(gov.getTier()).toBeLessThan(4);

    // Reset via configure() and verify mobile floor (0.65).
    gov.configure(true, 'low', 1.0);
    expect(gov.getTier()).toBe(0);
    expect(gov.shouldDisableBackdropBlur()).toBe(true);
    expect(gov.shouldReduceUltraAo()).toBe(false);
    for (let i = 0; i < 400; i++) {
      gov.update(0.035);
    }
    expect(gov.getTargetDpr()).toBeGreaterThanOrEqual(0.65);
    expect(gov.getTargetDpr()).toBeLessThanOrEqual(1.0);
  });

  it('keeps MenuStage3D spotlight and rim lights visible across all menu tabs to avoid shader recompiles', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const stage = new MenuStage3D(builder, geom, palette, false);
    const lights = stage.getMenuLights();

    for (const page of ['play', 'team', 'arsenal', 'settings'] as const) {
      stage.setPage(page);
      expect(lights.key.visible).toBe(true);
      expect(lights.fill.visible).toBe(true);
      expect(lights.spot.visible).toBe(true);
      expect(lights.rim.visible).toBe(true);
      if (page === 'team') {
        expect(lights.spot.intensity).toBeGreaterThan(0);
        expect(lights.rim.intensity).toBeGreaterThan(0);
      } else {
        expect(lights.spot.intensity).toBe(0);
        expect(lights.rim.intensity).toBe(0);
      }
    }

    stage.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('supports ArenaBuilder backdropOnly mode and repeated build/dispose cycles cleanly', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new ArenaBuilder(geom, palette);
    const world = new WorldCollider();
    const bp = createArenaBlueprint('neonBlocks');

    builder.setBackdropOnly(true);
    builder.build(bp, world);
    expect(builder.isBackdropOnly()).toBe(true);

    // Exactly one child is the hidden arenaGeometryGroup; sky & skyline stay visible at root level.
    const hiddenGroups = builder.root.children.filter((c) => !c.visible);
    expect(hiddenGroups).toHaveLength(1);
    const visibleInstancedAtRoot = builder.root.children.filter(
      (c) => c.visible && (c as THREE.InstancedMesh).isInstancedMesh,
    );
    expect(visibleInstancedAtRoot.length).toBeGreaterThanOrEqual(8);

    builder.setBackdropOnly(false);
    expect(builder.isBackdropOnly()).toBe(false);
    expect(hiddenGroups[0].visible).toBe(true);

    builder.dispose();
    // Second build after dispose must succeed cleanly with cached textures preserved.
    builder.build(bp, world);
    expect(builder.root.children.length).toBeGreaterThan(2);
    builder.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('keeps CitySkylineBuilder direct children as InstancedMesh across repeated build/dispose cycles', () => {
    const bp = createArenaBlueprint('neonBlocks');
    const skyline = new CitySkylineBuilder();
    const parent = new THREE.Group();

    skyline.build(bp.skyscrapers, parent);
    expect(parent.children.length).toBeGreaterThanOrEqual(10);
    for (const c of parent.children) {
      expect(c).toBeInstanceOf(THREE.InstancedMesh);
    }
    skyline.dispose();
    parent.clear();

    skyline.build(bp.skyscrapers, parent);
    expect(parent.children.length).toBeGreaterThanOrEqual(10);
    for (const c of parent.children) {
      expect(c).toBeInstanceOf(THREE.InstancedMesh);
    }
    skyline.dispose();
  });

  it('toggles PlasticPalette clearcoat for low quality mode and preserves module-cached HDRI across dispose', () => {
    const paletteA = new PlasticPalette();
    const envA = paletteA.getEnvironmentTexture();
    expect(envA.image.width).toBe(512);
    expect(envA.image.height).toBe(256);
    expect(envA.type).toBe(THREE.HalfFloatType);

    const orange = paletteA.get('orange');
    const visor = paletteA.get('visor');
    const glass = paletteA.get('adGlass');
    const baseOrangeClearcoat = orange.clearcoat;
    expect(baseOrangeClearcoat).toBeGreaterThan(0);

    paletteA.setLowQualityMode(true);
    expect(orange.clearcoat).toBe(0);
    expect(orange.colorNode).not.toBeNull();
    expect(orange.aoNode).not.toBeNull();
    expect(visor.clearcoat).toBeGreaterThan(0);
    expect(glass.clearcoat).toBeGreaterThan(0);

    // Newly created material while in low quality mode also drops clearcoat.
    const red = paletteA.get('red');
    expect(red.clearcoat).toBe(0);

    paletteA.setLowQualityMode(false);
    expect(orange.clearcoat).toBeCloseTo(baseOrangeClearcoat, 4);
    expect(red.clearcoat).toBeGreaterThan(0);

    paletteA.dispose();

    const paletteB = new PlasticPalette();
    const envB = paletteB.getEnvironmentTexture();
    expect(envB).toBe(envA);
    expect(envB.image.width).toBe(512);
    paletteB.dispose();
  });

  it('lazily binds Meshy AnimationClips on demand and keeps posture/IK transforms finite', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const mockAssets = {
      cloneMeshyCharacter: () => buildMockMeshyRig(),
    } as unknown as AssetLibrary;

    const trooper = new BlockCharacterMesh('blue', 'brick8Rail', builder, palette, mockAssets);
    expect(trooper.isUsingMeshyRig()).toBe(true);
    // Only 'idle' is bound at construction rather than all 27 clips eagerly.
    expect(trooper.getBoundActionCount()).toBe(1);

    trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0.25, 7.5, {
      grounded: true,
      sprinting: true,
      localFwd: 7.5,
      localRight: 0,
      aimPitch: 0.12,
    });
    expect(trooper.getBoundActionCount()).toBe(2);

    // Switch to pistol and verify lazy binding + finite IK hand/weapon transforms.
    trooper.setWeapon('snap9', builder);
    trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0.25, 0, {
      grounded: true,
      aimPitch: -0.1,
    });
    expect(trooper.getActiveClipName()).toBe('pistol_idle');
    expect(trooper.getBoundActionCount()).toBe(3);

    trooper.root.traverse((obj) => {
      expect(Number.isFinite(obj.position.x)).toBe(true);
      expect(Number.isFinite(obj.position.y)).toBe(true);
      expect(Number.isFinite(obj.position.z)).toBe(true);
      expect(Number.isFinite(obj.quaternion.w)).toBe(true);
    });

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('tracks LoadingOverlay state, clamping, modes, hide and headless waitForPaint cleanly', async () => {
    const overlay = new LoadingOverlay();
    expect(overlay.isVisible()).toBe(false);

    overlay.show({
      mode: 'map',
      title: 'CARGO SHIP',
      subtitle: 'CARGANDO VISTA PREVIA',
      detail: 'Construyendo bloques...',
      progress: 140,
    });
    expect(overlay.isVisible()).toBe(true);
    expect(overlay.getMode()).toBe('map');
    expect(overlay.getProgress()).toBe(100);
    expect(overlay.getTitle()).toBe('CARGO SHIP');

    overlay.setProgress(-25, 'Reintentando...');
    expect(overlay.getProgress()).toBe(0);
    expect(overlay.getDetail()).toBe('Reintentando...');

    await LoadingOverlay.waitForPaint();

    overlay.show({ mode: 'full', title: 'BRICKSHOT', progress: 50 });
    expect(overlay.getMode()).toBe('full');
    expect(overlay.getProgress()).toBe(50);

    overlay.hide(true);
    expect(overlay.isVisible()).toBe(false);
  });

  it('toggles MenuStage3D visuals visibility while keeping all 4 lights visible with zeroed intensity', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const stage = new MenuStage3D(builder, geom, palette, false);
    const lights = stage.getMenuLights();

    stage.setPage('team');
    expect(stage.areVisualsVisible()).toBe(true);
    expect(lights.spot.intensity).toBeGreaterThan(0);

    stage.setVisualsVisible(false);
    expect(stage.areVisualsVisible()).toBe(false);
    expect(lights.key.visible).toBe(true);
    expect(lights.fill.visible).toBe(true);
    expect(lights.spot.visible).toBe(true);
    expect(lights.rim.visible).toBe(true);
    expect(lights.key.intensity).toBe(0);
    expect(lights.fill.intensity).toBe(0);
    expect(lights.spot.intensity).toBe(0);
    expect(lights.rim.intensity).toBe(0);

    stage.setVisualsVisible(true);
    expect(stage.areVisualsVisible()).toBe(true);
    expect(lights.spot.intensity).toBeGreaterThan(0);
    expect(lights.rim.intensity).toBeGreaterThan(0);

    stage.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('spawns bots progressively in EntityManager for both TDM (7) and FFA (5) with monotonic progress', async () => {
    const bp = createArenaBlueprint('neonBlocks');
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const bus = new EventBus();
    const world = new WorldCollider();
    const manager = new EntityManager(bp, builder, palette, bus);

    const tdmProgress: number[] = [];
    await manager.setupMatchProgressive('tdm', 'normal', 'blue', world, (p) => tdmProgress.push(p));
    expect(manager.bots).toHaveLength(7);
    expect(tdmProgress.length).toBeGreaterThanOrEqual(3);
    expect(tdmProgress[tdmProgress.length - 1]).toBe(1);
    for (let i = 1; i < tdmProgress.length; i++) {
      expect(tdmProgress[i]).toBeGreaterThanOrEqual(tdmProgress[i - 1]);
    }

    const ffaProgress: number[] = [];
    await manager.setupMatchProgressive('ffa', 'veteran', 'red', world, (p) => ffaProgress.push(p));
    expect(manager.bots).toHaveLength(5);
    expect(ffaProgress[ffaProgress.length - 1]).toBe(1);

    palette.dispose();
    geom.dispose();
  });

  it('does not reset map preview back to neonBlocks when confirming a selected map', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { search: '' },
        addEventListener: () => {},
        removeEventListener: () => {},
        clearTimeout: () => {},
      },
    });

    const handlers = new Map<string, () => void>();
    const mapCards = new Map<string, { dataset: { pickMap: string }; addEventListener: (ev: string, fn: () => void) => void }>();
    for (const id of ['neonBlocks', 'cargoShip', 'brickHouse']) {
      mapCards.set(id, {
        dataset: { pickMap: id },
        addEventListener: (ev, fn) => {
          if (ev === 'click') handlers.set(`pick:${id}`, fn);
        },
      });
    }
    const ruleCards = ['kills', 'time'].map((rule) => ({
      dataset: { rule },
      addEventListener: (ev: string, fn: () => void) => {
        if (ev === 'click') handlers.set(`rule:${rule}`, fn);
      },
    }));

    const fakeRoot = {
      classList: { remove: () => {}, add: () => {} },
      innerHTML: '',
      querySelector: (sel: string) => ({
        addEventListener: (ev: string, fn: () => void) => {
          if (ev === 'click') handlers.set(sel, fn);
        },
      }),
      querySelectorAll: (sel: string) => {
        if (sel === '[data-rule]') return ruleCards;
        if (sel === '[data-pick-map]') return Array.from(mapCards.values());
        return [];
      },
    } as unknown as HTMLElement;

    const previewCalls: Array<MapId | null> = [];
    const startedMaps: MapId[] = [];
    let ctrl: MenuController | null = null;
    try {
      ctrl = new MenuController(
        fakeRoot,
        {
          mode: 'tdm',
          difficulty: 'normal',
          playerTeam: 'blue',
          loadout: ['brick8Rail', 'snap9'],
          scoreLimit: 50,
          timeLimitSec: 0,
          sensitivity: 1,
          volume: 0.7,
        },
        {
          onStart: (cfg) => { startedMaps.push(cfg.mapId ?? 'neonBlocks'); },
          onResume: () => {},
          onSettingsChange: () => {},
          onCreateOnlineRoom: () => {},
          onJoinOnlineRoom: () => {},
          onRefreshRooms: () => {},
          onLeaveToMenu: () => {},
          onMapPreview: (mapId) => { previewCalls.push(mapId); },
        },
      );

      ctrl.showStartMenu();
      handlers.get('rule:kills')?.();
      handlers.get('#btn-play')?.();
      handlers.get('pick:cargoShip')?.();
      previewCalls.length = 0;

      // Confirming cargoShip must NOT invoke onMapPreview(null) before onStart.
      handlers.get('#btn-map-confirm')?.();
      expect(previewCalls).toEqual([]);
      expect(startedMaps).toEqual(['cargoShip']);
    } finally {
      ctrl?.dispose();
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    }
  });

  it('renders live 3D map picker over the orbiting drone camera without opaque panorama layers', () => {
    expect(MAP_CATALOG).toHaveLength(3);
    const engineSrc = fs.readFileSync(path.join(process.cwd(), 'src/game/GameEngine.ts'), 'utf8');
    expect(engineSrc).toContain('positionMapPreviewCamera(mapId: MapId)');
    expect(engineSrc).toContain('this.positionMapPreviewCamera(this.mapPreviewId);');
    expect(engineSrc).toContain("const orbitR = mapId === 'cargoShip' ? 24.0 : 21.0;");

    const prevWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { search: '' },
        addEventListener: () => {},
        removeEventListener: () => {},
        clearTimeout: () => {},
      },
    });
    const listeners = new Map<string, () => void>();
    const previewCalls: Array<string | null> = [];
    const fakeRoot = {
      classList: { remove: () => {}, add: () => {} },
      innerHTML: '',
      querySelector: (sel: string) => ({
        addEventListener: (ev: string, fn: () => void) => {
          if (ev === 'click') listeners.set(sel, fn);
        },
      }),
      querySelectorAll: (sel: string) => {
        if (sel === '[data-rule]') {
          return [{
            dataset: { rule: 'kills' },
            addEventListener: (_ev: string, fn: () => void) => listeners.set('rule:kills', fn),
          }];
        }
        return [];
      },
    } as unknown as HTMLElement;
    let ctrl: MenuController | null = null;
    try {
      ctrl = new MenuController(
        fakeRoot,
        {
          mode: 'tdm',
          difficulty: 'normal',
          playerTeam: 'blue',
          loadout: ['brick8Rail', 'snap9'],
          scoreLimit: 50,
          timeLimitSec: 0,
          sensitivity: 1,
          volume: 0.7,
        },
        {
          onStart: () => {},
          onResume: () => {},
          onSettingsChange: () => {},
          onCreateOnlineRoom: () => {},
          onJoinOnlineRoom: () => {},
          onRefreshRooms: () => {},
          onLeaveToMenu: () => {},
          onMapPreview: (mapId) => previewCalls.push(mapId),
        },
      );
      ctrl.showStartMenu();
      listeners.get('rule:kills')?.();
      listeners.get('#btn-play')?.();
      expect(fakeRoot.innerHTML).not.toContain('mp-pano-stage');
      for (const id of ['neonBlocks', 'cargoShip', 'brickHouse']) {
        expect(fakeRoot.innerHTML).toContain(`data-pick-map="${id}"`);
      }
      expect(previewCalls.length).toBeGreaterThanOrEqual(1);
    } finally {
      ctrl?.dispose();
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    }
  });

  it('detaches cargoShip PointLights on low quality and attaches them on high while preserving storm light counts', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new ArenaBuilder(geom, palette);
    const world = new WorldCollider();
    const bp = createArenaBlueprint('cargoShip');

    builder.setQuality('low');
    builder.build(bp, world);
    const counts = builder.getStormLightCounts();
    expect(counts.beams).toBeGreaterThanOrEqual(6);
    expect(counts.beacons).toBeGreaterThanOrEqual(6);
    expect(counts.pointLights).toBeGreaterThanOrEqual(4);

    let attachedPointLights = 0;
    builder.root.traverse((obj) => {
      if ((obj as THREE.PointLight).isPointLight) attachedPointLights++;
    });
    expect(attachedPointLights).toBe(0);

    builder.setQuality('high');
    attachedPointLights = 0;
    builder.root.traverse((obj) => {
      if ((obj as THREE.PointLight).isPointLight) attachedPointLights++;
    });
    expect(attachedPointLights).toBe(counts.pointLights);

    builder.dispose();
    palette.dispose();
    geom.dispose();
  });
});
