import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import { BlockCharacterMesh, raycastCharacter, TEAM_ARMOR_COLORS } from '../entities/BlockCharacterMesh.ts';
import { RemoteCombatants } from '../net/RemoteCombatants.ts';
import { DebrisPhysics } from '../physics/DebrisPhysics.ts';
import type { NetCombatantSnapshot } from '../shared/Protocol.ts';
import { ALL_WEAPON_IDS, WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';

function buildMockUalRig(): { scene: THREE.Group; animations: THREE.AnimationClip[] } {
  const root = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 1.8, 0.3),
    new THREE.MeshStandardMaterial({
      color: 0xc8894b,
      emissive: 0x221105,
      emissiveIntensity: 0.4,
    }),
  );
  body.position.y = 0.9;
  const spine = new THREE.Object3D();
  spine.name = 'DEF-spine.003';
  spine.position.set(0, 1.25, 0);
  const head = new THREE.Object3D();
  head.name = 'DEF-head';
  head.position.set(0, 0.35, 0);
  const handR = new THREE.Object3D();
  handR.name = 'DEF-hand.R';
  handR.position.set(0.32, 0.05, 0.25);
  spine.add(head, handR);
  root.add(body, spine);

  const clipNames = [
    'Pistol_Idle_Loop',
    'Walk_Loop',
    'Jog_Fwd_Loop',
    'Sprint_Loop',
    'Crouch_Idle_Loop',
    'Crouch_Fwd_Loop',
    'Jump_Start',
    'Jump_Loop',
    'Jump_Land',
    'Pistol_Shoot',
    'Hit_Head',
    'Death01',
  ];
  const animations = clipNames.map(
    (name) =>
      new THREE.AnimationClip(name, 0.5, [
        new THREE.NumberKeyframeTrack(`${spine.name}.position[y]`, [0, 0.25, 0.5], [1.25, 1.28, 1.25]),
      ]),
  );

  return { scene: root, animations };
}

function makeSnapshot(partial: Partial<NetCombatantSnapshot>): NetCombatantSnapshot {
  return {
    id: 'remote_1',
    name: 'NOVA-7',
    team: 'blue',
    isBot: false,
    alive: true,
    hp: 100,
    maxHp: 100,
    pos: { x: 0, y: 0, z: -5 },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    eyeHeight: 1.62,
    height: 1.82,
    grounded: true,
    sliding: false,
    sprinting: false,
    weaponId: 'brick8Rail',
    evolution: 1,
    cubes: 0,
    kills: 0,
    deaths: 0,
    streak: 0,
    lastInputSeq: 1,
    pingMs: 32,
    hitFlashSeq: 0,
    respawnTimer: 0,
    ...partial,
  };
}

describe('Paso 3.5 BlockCharacterMesh & RemoteCombatants animations', () => {
  it('builds modular studded brick red & blue troopers with exact team colors and glowing visors', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    for (const team of ['red', 'blue'] as const) {
      const trooper = new BlockCharacterMesh(team, 'snap9', builder, palette);
      expect(trooper.isUsingSkeletalRig()).toBe(false);
      expect(trooper.getTeam()).toBe(team);
      expect(trooper.getStudCount()).toBeGreaterThanOrEqual(20);
      expect(trooper.root.children.length).toBeGreaterThan(0);

      let foundArmor = false;
      let foundVisor = false;
      let instancedStudGroups = 0;
      const expectedArmor = TEAM_ARMOR_COLORS[team].armor;
      const expectedVisor = TEAM_ARMOR_COLORS[team].visor;

      const walkArmor = (obj: THREE.Object3D): void => {
        if (obj.name === 'trooper_weapon_mount') return;
        const inst = obj as THREE.InstancedMesh;
        if (inst.isInstancedMesh && obj.name === 'trooper_studs') {
          instancedStudGroups++;
        }
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (mat.color && mat.color.getHex() === expectedArmor) foundArmor = true;
          if (mat.color && mat.color.getHex() === expectedVisor && mat.emissiveIntensity > 1.0) {
            foundVisor = true;
          }
          if (mat.emissive && mat.emissive.getHex() !== 0 && mat.emissiveIntensity > 0.01) {
            // No magenta anywhere on armor/visors.
            expect(mat.emissive.r > 0.85 && mat.emissive.b > 0.55 && mat.emissive.g < 0.45).toBe(false);
          }
        }
        for (const child of obj.children) walkArmor(child);
      };
      walkArmor(trooper.root);

      expect(foundArmor).toBe(true);
      expect(foundVisor).toBe(true);
      expect(instancedStudGroups).toBeGreaterThanOrEqual(4);

      // Verify lobby & team showcase poses update cleanly with finite transforms.
      trooper.setShowcasePose('lobby');
      trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0, 0);
      expect(trooper.root.getObjectByName('trooper_weapon_mount')?.visible).toBe(true);

      trooper.setShowcasePose('team');
      trooper.setWeaponVisible(true);
      trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0.3, 0);
      expect(trooper.root.getObjectByName('trooper_weapon_mount')?.visible).toBe(true);

      trooper.setWeaponVisible(false);
      trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0.3, 0);
      expect(trooper.root.getObjectByName('trooper_weapon_mount')?.visible).toBe(false);

      trooper.dispose();
    }

    palette.dispose();
    geom.dispose();
  });

  it('drives all procedural locomotion, crouch, jump, shoot, hit-flash, death, and respawn states', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const trooper = new BlockCharacterMesh('red', 'brick8Rail', builder, palette);
    const pos = { x: 1, y: 0, z: -2 };

    trooper.updateVisual(0.016, pos, 0, 0, { grounded: true, crouching: false, sprinting: false, velY: 0 });
    expect(trooper.getAnimState()).toBe('idle');

    trooper.updateVisual(0.016, pos, 0, 2.0, { grounded: true });
    expect(trooper.getAnimState()).toBe('walk');

    trooper.updateVisual(0.016, pos, 0, 5.0, { grounded: true });
    expect(trooper.getAnimState()).toBe('jog');

    trooper.updateVisual(0.016, pos, 0, 8.2, { grounded: true, sprinting: true });
    expect(trooper.getAnimState()).toBe('sprint');

    trooper.updateVisual(0.016, pos, 0, 0, { grounded: true, crouching: true });
    expect(trooper.getAnimState()).toBe('crouch_idle');

    trooper.updateVisual(0.016, pos, 0, 2.8, { grounded: true, crouching: true });
    expect(trooper.getAnimState()).toBe('crouch_move');

    trooper.updateVisual(0.016, pos, 0, 4.0, { grounded: false, velY: 5.0 });
    expect(trooper.getAnimState()).toBe('jump');

    trooper.triggerShoot();
    expect(trooper.getShootKick()).toBe(1.0);
    for (let i = 0; i < 40; i++) {
      trooper.updateVisual(0.016, pos, 0, 0, { grounded: true });
    }
    expect(trooper.getShootKick()).toBe(0);

    trooper.triggerDeath();
    expect(trooper.getAnimState()).toBe('dead');
    for (let i = 0; i < 40; i++) {
      trooper.updateVisual(0.02, pos, 0, 0);
    }
    expect(trooper.getDeathProgress()).toBeCloseTo(1.0, 2);

    trooper.resetAlive();
    expect(trooper.getAnimState()).toBe('idle');
    expect(trooper.getDeathProgress()).toBe(0);

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('attaches blocky armor & colored brick weapon to skeletal rig and restores emissive after hit flash', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const mockAssets = {
      cloneAnimatedCharacter: () => buildMockUalRig(),
    } as unknown as AssetLibrary;

    const trooper = new BlockCharacterMesh('blue', 'ak47', builder, palette, mockAssets, true);
    expect(trooper.isUsingSkeletalRig()).toBe(true);

    const head = trooper.root.getObjectByName('DEF-head');
    const spine = trooper.root.getObjectByName('DEF-spine.003');
    expect(head?.children.length).toBeGreaterThan(0);
    expect(spine?.children.length).toBeGreaterThan(0);

    const pos = { x: 0, y: 0, z: 0 };
    const bodyMesh = trooper.root.children[0].children[0] as THREE.Mesh;
    const bodyMat = bodyMesh.material as THREE.MeshStandardMaterial;
    const origHex = bodyMat.emissive.getHex();
    const origIntensity = bodyMat.emissiveIntensity;

    // Hit-flash regression test (Bug #4): must restore original emissive, not wipe to 0.
    trooper.triggerHitFlash(true);
    expect(bodyMat.emissive.getHex()).toBe(0xffffff);
    for (let i = 0; i < 12; i++) {
      trooper.updateVisual(0.02, pos, 0, 0, { grounded: true });
    }
    expect(bodyMat.emissive.getHex()).toBe(origHex);
    expect(bodyMat.emissiveIntensity).toBeCloseTo(origIntensity, 3);

    // Cycle skeletal states including shoot, jump, crouch, weapon swap, and death.
    trooper.setWeapon('block50Cal', builder);
    trooper.triggerShoot();
    expect(trooper.getShootKick()).toBe(1.0);
    trooper.updateVisual(0.03, pos, 0, 8.0, { grounded: true, sprinting: true });
    trooper.updateVisual(0.03, pos, 0, 3.0, { grounded: false, velY: 4.5 });
    trooper.updateVisual(0.03, pos, 0, 1.5, { grounded: true, crouching: true });
    trooper.triggerDeath();
    for (let i = 0; i < 15; i++) {
      trooper.updateVisual(0.03, pos, 0, 0);
    }
    expect(trooper.getAnimState()).toBe('dead');
    expect(trooper.getDeathProgress()).toBeGreaterThan(0.5);

    trooper.root.traverse((obj) => {
      expect(Number.isFinite(obj.position.x)).toBe(true);
      expect(Number.isFinite(obj.position.y)).toBe(true);
      expect(Number.isFinite(obj.position.z)).toBe(true);
    });

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('keeps advancing dead remote player animation and triggers remote shoot recoil', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const bus = new EventBus();
    const debris = new DebrisPhysics(geom, palette, bus);
    const remotes = new RemoteCombatants(builder, palette);

    remotes.pushSnapshot([makeSnapshot({ alive: true })], 'local', debris, 1000);
    remotes.triggerShoot('remote_1');
    expect(remotes.getAll()[0].mesh.getShootKick()).toBe(1.0);

    remotes.pushSnapshot([makeSnapshot({ alive: false })], 'local', debris, 1100);
    expect(remotes.getAll()[0].mesh.root.visible).toBe(true);

    // All instanced debris/cube/halo/beam meshes must disable frustum culling so dropped cubes never vanish.
    const instancedMeshes = debris.group.children.filter(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh,
    );
    expect(instancedMeshes.length).toBeGreaterThanOrEqual(4);
    for (const im of instancedMeshes) {
      expect(im.frustumCulled).toBe(false);
    }

    // Spawn local cubes and verify active state, then sync online cubes.
    debris.spawnEvoCubes({ x: 2, y: 0.5, z: -3 }, 3);
    expect(debris.getActiveCubes().filter((c) => c.active).length).toBeGreaterThanOrEqual(3);

    debris.syncNetCubes(
      [
        { id: 101, pos: { x: 4, y: 0.4, z: -2 }, colorIndex: 0 },
        { id: 102, pos: { x: -1, y: 0.4, z: 5 }, colorIndex: 2 },
      ],
      0.016,
    );
    expect(debris.getActiveCubes().filter((c) => c.active).length).toBe(2);

    // Dead remote animation regression test (Bug #1).
    for (let i = 0; i < 10; i++) {
      remotes.update(0.03, 1200 + i * 30);
    }
    expect(remotes.getAll()[0].mesh.getAnimState()).toBe('dead');
    expect(remotes.getAll()[0].mesh.getDeathProgress()).toBeGreaterThan(0.5);

    remotes.clear();
    debris.clear();
    palette.dispose();
    geom.dispose();
  });

  it('detects headshot and torso hits cleanly via raycastCharacter', () => {
    const headHit = raycastCharacter(
      new THREE.Vector3(0, 1.58, 4),
      new THREE.Vector3(0, 0, -1),
      20,
      { x: 0, y: 0, z: 0 },
      1.82,
    );
    expect(headHit.hit).toBe(true);
    expect(headHit.headshot).toBe(true);

    const bodyHit = raycastCharacter(
      new THREE.Vector3(0, 1.0, 4),
      new THREE.Vector3(0, 0, -1),
      20,
      { x: 0, y: 0, z: 0 },
      1.82,
    );
    expect(bodyHit.hit).toBe(true);
    expect(bodyHit.headshot).toBe(false);
  });

  it('ships valid red & blue Meshy+Mixamo GLBs with 34 joints and 15 animations', () => {
    const expectedClips = [
      'idle',
      'walk',
      'walk_back',
      'run',
      'run_back',
      'shoot',
      'jump',
      'strafe_right',
      'strafe_left',
      'death',
      'slide',
      'crouch_idle',
      'crouch_walk',
      'crouch_to_stand',
      'stand_to_crouch',
      'walk_rifle',
      'pistol_idle',
      'pistol_walk',
      'pistol_walk_back',
      'pistol_run',
      'pistol_run_back',
      'pistol_strafe_left',
      'pistol_strafe_right',
      'pistol_jump',
      'pistol_crouch_idle',
      'pistol_stand_to_crouch',
      'pistol_crouch_to_stand',
    ];
    for (const file of ['soldier_red.glb', 'soldier_blue.glb']) {
      const fullPath = path.resolve(process.cwd(), 'public/assets/characters/meshy', file);
      expect(fs.existsSync(fullPath), `Missing ${file}`).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.toString('ascii', 0, 4)).toBe('glTF');
      expect(buf.readUInt32LE(4)).toBe(2);
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
        meshes?: unknown[];
        skins?: { joints?: unknown[] }[];
        images?: unknown[];
        animations?: { name: string }[];
      };
      expect(gltf.meshes?.length).toBe(1);
      expect(gltf.skins?.length).toBe(1);
      expect(gltf.skins?.[0]?.joints?.length).toBe(34);
      expect(gltf.images?.length).toBe(3);
      const animNames = (gltf.animations ?? []).map((a) => a.name);
      for (const name of expectedClips) {
        expect(animNames, `${file} missing clip ${name}`).toContain(name);
      }
    }
  });

  it('wires Meshy+Mixamo mock rig animations, weapon mount, hit flash, and directional movement', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    const makeMockMeshy = () => {
      const scene = new THREE.Group();
      scene.scale.setScalar(0.0182);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(20, 100, 20),
        new THREE.MeshStandardMaterial({ color: 0xffffff }),
      );
      const hand = new THREE.Object3D();
      hand.name = 'mixamorigRightHand';
      hand.position.set(-10, 40, 10);
      scene.add(mesh, hand);
      const clips = [
        'idle',
        'walk',
        'walk_back',
        'run',
        'run_back',
        'shoot',
        'jump',
        'strafe_left',
        'strafe_right',
        'slide',
        'death',
        'crouch_idle',
        'crouch_walk',
        'crouch_to_stand',
        'stand_to_crouch',
      ].map(
        (name) =>
          new THREE.AnimationClip(name, 0.6, [
            new THREE.NumberKeyframeTrack('mixamorigRightHand.position[y]', [0, 0.3, 0.6], [40, 42, 40]),
          ]),
      );
      return { scene, animations: clips };
    };

    const mockAssets = {
      cloneMeshyCharacter: () => makeMockMeshy(),
    } as unknown as AssetLibrary;

    const trooper = new BlockCharacterMesh('blue', 'ak47', builder, palette, mockAssets, false);
    expect(trooper.isUsingMeshyRig()).toBe(true);
    expect(trooper.isUsingSkeletalRig()).toBe(true);

    const mount = trooper.root.getObjectByName('trooper_weapon_mount');
    expect(mount).toBeDefined();
    expect(mount!.parent).toBe(trooper.root);
    expect(mount!.scale.x).toBe(1); // Attached directly to root with dynamic two-hand alignment

    const pos = { x: 0, y: 0, z: 0 };
    trooper.updateVisual(0.02, pos, 0, 0, { grounded: true });
    expect(trooper.getActiveClipName()).toBe('idle');

    trooper.updateVisual(0.02, pos, 0, 3.0, { grounded: true, localFwd: 3.0, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('walk');

    // Non-sprinting combat jog uses upright 'walk' instead of hunched 'run'.
    trooper.updateVisual(0.02, pos, 0, 4.8, { grounded: true, localFwd: 4.8, localRight: 0, sprinting: false });
    expect(trooper.getActiveClipName()).toBe('walk');

    trooper.updateVisual(0.02, pos, 0, 6.0, { grounded: true, localFwd: 6.0, localRight: 0, sprinting: true });
    expect(trooper.getActiveClipName()).toBe('run');

    // Shooting while moving triggers recoil kick without interrupting leg locomotion.
    trooper.triggerShoot();
    expect(trooper.getShootKick()).toBe(1.0);
    expect(trooper.getActiveClipName()).toBe('run');

    trooper.updateVisual(0.02, pos, 0, 5.0, { grounded: true, localFwd: -5.0, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('run_back');

    trooper.updateVisual(0.02, pos, 0, 2.5, { grounded: true, localFwd: -2.5, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('walk_back');

    trooper.updateVisual(0.02, pos, 0, 5.0, { grounded: true, localFwd: 0, localRight: 5.0 });
    expect(trooper.getActiveClipName()).toBe('strafe_right');

    trooper.updateVisual(0.02, pos, 0, 5.0, { grounded: true, localFwd: 0, localRight: -5.0 });
    expect(trooper.getActiveClipName()).toBe('strafe_left');

    trooper.updateVisual(0.02, pos, 0, 9.0, { grounded: true, sliding: true });
    expect(trooper.getActiveClipName()).toBe('slide');

    trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, crouching: true });
    expect(trooper.getActiveClipName()).toBe('crouch_idle');

    trooper.updateVisual(0.02, pos, 0, 2.8, { grounded: true, crouching: true, localFwd: 2.8, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('crouch_walk');

    trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, crouching: false });
    expect(trooper.getActiveClipName()).toBe('idle');

    trooper.updateVisual(0.02, pos, 0, 3.0, { grounded: false, velY: 4.0 });
    expect(trooper.getActiveClipName()).toBe('jump');

    trooper.triggerShoot();
    expect(trooper.getShootKick()).toBe(1.0);

    const meshMat = ((trooper.root.children[0] as THREE.Group).children[0] as THREE.Mesh)
      .material as THREE.MeshStandardMaterial;
    trooper.triggerHitFlash(true);
    expect(meshMat.emissive.getHex()).toBe(0xffffff);
    for (let i = 0; i < 10; i++) trooper.updateVisual(0.02, pos, 0, 0, { grounded: true });
    expect(meshMat.emissive.getHex()).toBe(0x000000);

    // Night-rain enemy rim boost applies subtle team rim tint and survives hit-flash decay.
    trooper.setNightRimBoost(true);
    expect(trooper.isNightRimEnabled()).toBe(true);
    expect(meshMat.emissive.getHex()).toBe(0x1e9be0);
    expect(meshMat.emissiveIntensity).toBeCloseTo(0.045, 3);
    trooper.triggerHitFlash(false);
    expect(meshMat.emissive.getHex()).toBe(0xffffff);
    for (let i = 0; i < 10; i++) trooper.updateVisual(0.02, pos, 0, 0, { grounded: true });
    expect(meshMat.emissive.getHex()).toBe(0x1e9be0);
    expect(meshMat.emissiveIntensity).toBeCloseTo(0.045, 3);
    trooper.setNightRimBoost(false);
    expect(meshMat.emissive.getHex()).toBe(0x000000);

    trooper.triggerDeath();
    expect(trooper.getActiveClipName()).toBe('death');
    trooper.resetAlive();
    expect(trooper.getActiveClipName()).toBe('idle');

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('aligns Meshy two-handed weapon forward from right hand toward left hand', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    const scene = new THREE.Group();
    // Simulate Mixamo soldier scaled into meters with hands in aiming rifle stance
    scene.scale.setScalar(0.0182);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(20, 100, 20),
      new THREE.MeshStandardMaterial({ color: 0xffffff }),
    );
    const rHand = new THREE.Object3D();
    rHand.name = 'mixamorigRightHand';
    // Remember charRoot is rotated Y=PI, so local +Z maps to world -Z (forward)!
    rHand.position.set(-8.2, 69.8, 1.6);
    const lHand = new THREE.Object3D();
    lHand.name = 'mixamorigLeftHand';
    lHand.position.set(-3.3, 72.0, 19.2);
    scene.add(mesh, rHand, lHand);

    const idleClip = new THREE.AnimationClip('idle', 0.5, [
      new THREE.NumberKeyframeTrack('mixamorigRightHand.position[y]', [0, 0.5], [69.8, 69.8]),
    ]);
    const walkClip = new THREE.AnimationClip('walk', 0.5, [
      new THREE.NumberKeyframeTrack('mixamorigRightHand.position[y]', [0, 0.5], [69.8, 69.8]),
    ]);
    const assets = {
      cloneMeshyCharacter: () => ({ scene, animations: [idleClip, walkClip] }),
    } as unknown as AssetLibrary;

    const trooper = new BlockCharacterMesh('red', 'brick8Rail', builder, palette, assets);
    trooper.setShowcasePose('team');
    trooper.setWeaponVisible(true);
    trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0, 0);

    const mount = trooper.root.getObjectByName('trooper_weapon_mount')!;
    expect(mount.parent).toBe(trooper.root);

    const barrelDir = new THREE.Vector3(0, 0, -1).applyQuaternion(mount.quaternion).normalize();
    const pR = new THREE.Vector3(); rHand.getWorldPosition(pR);
    const pL = new THREE.Vector3(); lHand.getWorldPosition(pL);
    const expectedDir = pL.clone().sub(pR).normalize();
    expect(barrelDir.dot(expectedDir)).toBeGreaterThan(0.96);
    expect(barrelDir.z).toBeLessThan(-0.8);

    const muzzle = trooper.getMuzzleWorldPos();
    expect(muzzle.z).toBeLessThan(pL.z);

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('prevents head-rotation accumulation on 1-keyframe walk tracks and picks upright walk_rifle in menu', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);

    const scene = new THREE.Group();
    scene.scale.setScalar(0.0182);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(20, 100, 20),
      new THREE.MeshStandardMaterial({ color: 0xffffff }),
    );
    const neck = new THREE.Object3D();
    neck.name = 'mixamorigNeck';
    const head = new THREE.Object3D();
    head.name = 'mixamorigHead';
    neck.add(head);
    const rHand = new THREE.Object3D();
    rHand.name = 'mixamorigRightHand';
    const lHand = new THREE.Object3D();
    lHand.name = 'mixamorigLeftHand';
    scene.add(mesh, neck, rHand, lHand);

    const walkClip = new THREE.AnimationClip('walk', 0.6, [
      new THREE.QuaternionKeyframeTrack('mixamorigHead.quaternion', [0], [0, 0, 0, 1]),
      new THREE.QuaternionKeyframeTrack('mixamorigNeck.quaternion', [0, 0.6], [0, 0, 0, 1, 0, 0, 0, 1]),
    ]);
    const walkRifleClip = new THREE.AnimationClip('walk_rifle', 0.6, [
      new THREE.QuaternionKeyframeTrack('mixamorigHead.quaternion', [0, 0.6], [0, 0, 0, 1, 0, 0, 0, 1]),
      new THREE.QuaternionKeyframeTrack('mixamorigNeck.quaternion', [0, 0.6], [0, 0, 0, 1, 0, 0, 0, 1]),
    ]);
    const idleClip = new THREE.AnimationClip('idle', 0.6, [
      new THREE.QuaternionKeyframeTrack('mixamorigHead.quaternion', [0, 0.6], [0, 0, 0, 1, 0, 0, 0, 1]),
    ]);
    const assets = {
      cloneMeshyCharacter: () => ({ scene, animations: [idleClip, walkClip, walkRifleClip] }),
    } as unknown as AssetLibrary;

    const trooper = new BlockCharacterMesh('blue', 'brick8Rail', builder, palette, assets);

    // Combat walk: 60 frames must NOT accumulate head pitch past a single -0.2 rad offset.
    trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0, 3.0, { grounded: true, localFwd: 3.0, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('walk');
    const expectedHeadQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0, 0, 'XYZ'));
    for (let f = 0; f < 60; f++) {
      trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, 0, 3.0, { grounded: true, localFwd: 3.0, localRight: 0 });
    }
    expect(head.quaternion.angleTo(expectedHeadQ)).toBeLessThan(1e-4);

    // Lobby showcase selects upright walk_rifle and leaves head un-tilted (no upward crank).
    trooper.setShowcasePose('lobby');
    trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, Math.PI, 0);
    expect(trooper.getActiveClipName()).toBe('walk_rifle');
    for (let f = 0; f < 25; f++) {
      trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, Math.PI, 0);
    }
    expect(head.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(1e-4);
    expect(neck.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(1e-4);

    // Team hero showcase also selects walk_rifle.
    trooper.setShowcasePose('team');
    trooper.setWeaponVisible(true);
    trooper.updateVisual(0.016, { x: 0, y: 0, z: 0 }, Math.PI, 0);
    expect(trooper.getActiveClipName()).toBe('walk_rifle');

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('stops clamped death blend on respawn and aligns spine, rifle yaw, and aimPitch in root space on real Meshy GLB', () => {
    const fullPath = path.resolve(process.cwd(), 'public/assets/characters/meshy/soldier_blue.glb');
    const buf = fs.readFileSync(fullPath);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
      nodes: { name?: string; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }[];
      accessors: { bufferView: number; byteOffset?: number; count: number; type: string }[];
      bufferViews: { byteOffset?: number }[];
      animations: {
        name: string;
        samplers: { input: number; output: number }[];
        channels: { sampler: number; target: { node: number; path: string } }[];
      }[];
    };
    const bin = buf.subarray(20 + jsonLen + 8);
    const readAccessor = (idx: number): Float32Array => {
      const acc = gltf.accessors[idx];
      const bv = gltf.bufferViews[acc.bufferView];
      const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      const comps = acc.type === 'VEC4' ? 4 : acc.type === 'VEC3' ? 3 : 1;
      const arr = new Float32Array(acc.count * comps);
      for (let i = 0; i < arr.length; i++) arr[i] = bin.readFloatLE(off + i * 4);
      return arr;
    };

    const objs = gltf.nodes.map((n) => {
      const o = new THREE.Object3D();
      o.name = n.name ?? '';
      if (n.translation) o.position.fromArray(n.translation);
      if (n.rotation) o.quaternion.fromArray(n.rotation);
      if (n.scale) o.scale.fromArray(n.scale);
      return o;
    });
    gltf.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => objs[i].add(objs[c])));
    const rigRoot = new THREE.Group();
    objs.filter((o) => !o.parent).forEach((r) => rigRoot.add(r));

    const clips = gltf.animations.map((anim) => {
      const tracks: THREE.KeyframeTrack[] = [];
      for (const ch of anim.channels) {
        const samp = anim.samplers[ch.sampler];
        const times = Array.from(readAccessor(samp.input));
        const vals = Array.from(readAccessor(samp.output));
        const nodeName = gltf.nodes[ch.target.node].name ?? '';
        if (ch.target.path === 'rotation') {
          tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, vals));
        } else if (ch.target.path === 'translation') {
          tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, vals));
        }
      }
      return new THREE.AnimationClip(anim.name, -1, tracks);
    });

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const assets = {
      cloneMeshyCharacter: () => ({ scene: rigRoot, animations: clips }),
    } as unknown as AssetLibrary;

    const trooper = new BlockCharacterMesh('blue', 'brick8Rail', builder, palette, assets);
    const pos = { x: 0, y: 0, z: 0 };
    const head = trooper.root.getObjectByName('mixamorigHead')!;
    const hips = trooper.root.getObjectByName('mixamorigHips')!;
    const spine2 = trooper.root.getObjectByName('mixamorigSpine2')!;
    const mount = trooper.root.getObjectByName('trooper_weapon_mount')!;

    // 1. Death -> Respawn must completely clear clamped death corpse weight (zero zombie-crab pose).
    trooper.updateVisual(0.016, pos, 0, 3.5, { grounded: true, localFwd: 3.5, localRight: 0 });
    trooper.triggerDeath();
    for (let i = 0; i < 180; i++) trooper.updateVisual(0.02, pos, 0, 0);
    trooper.resetAlive();
    for (let i = 0; i < 60; i++) {
      trooper.updateVisual(0.016, pos, 0, 3.5, { grounded: true, localFwd: 3.5, localRight: 0 });
    }
    trooper.root.updateMatrixWorld(true);
    const headP = new THREE.Vector3();
    const hipsP = new THREE.Vector3();
    const spineQ = new THREE.Quaternion();
    head.getWorldPosition(headP);
    hips.getWorldPosition(hipsP);
    spine2.getWorldQuaternion(spineQ);
    const spineUp = new THREE.Vector3(0, 1, 0).applyQuaternion(spineQ);
    const tiltDeg = (Math.acos(Math.max(-1, Math.min(1, spineUp.y))) * 180) / Math.PI;
    expect(hipsP.y).toBeGreaterThan(0.78);
    expect(headP.y).toBeGreaterThan(1.35);
    expect(tiltDeg).toBeLessThan(15);

    // 2. Root-space posture & rifle yaw solver across idle, walk, strafe_right, and crouch_walk.
    const checkCases: [string, number, { grounded: boolean; crouching?: boolean; localFwd: number; localRight: number }][] = [
      ['idle', 0, { grounded: true, localFwd: 0, localRight: 0 }],
      ['walk', 3.5, { grounded: true, localFwd: 3.5, localRight: 0 }],
      ['strafe_right', 4.5, { grounded: true, localFwd: 0, localRight: 4.5 }],
      ['crouch_walk', 2.8, { grounded: true, crouching: true, localFwd: 2.8, localRight: 0 }],
    ];
    for (const [label, spd, motion] of checkCases) {
      for (let i = 0; i < 20; i++) trooper.updateVisual(0.02, pos, 0.7, spd, motion);
      trooper.root.updateMatrixWorld(true);
      const qRootInv = trooper.root.getWorldQuaternion(new THREE.Quaternion()).invert();
      const sUpInRoot = new THREE.Vector3(0, 1, 0).applyQuaternion(
        qRootInv.clone().multiply(spine2.getWorldQuaternion(new THREE.Quaternion())),
      );
      const barrelInRoot = new THREE.Vector3(0, 0, -1).applyQuaternion(
        qRootInv.clone().multiply(mount.getWorldQuaternion(new THREE.Quaternion())),
      );
      const yawErrDeg = Math.abs((Math.atan2(-barrelInRoot.x, -barrelInRoot.z) * 180) / Math.PI);
      expect(sUpInRoot.y, `${label} spineUp.y`).toBeGreaterThan(0.94);
      expect(yawErrDeg, `${label} barrel yawErrDeg`).toBeLessThan(8);
    }

    // 3. aimPitch visibly pitches both head gaze and rifle barrel up/down.
    for (let i = 0; i < 30; i++) {
      trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, localFwd: 0, localRight: 0, aimPitch: 0.3 });
    }
    trooper.root.updateMatrixWorld(true);
    const barrelUp = new THREE.Vector3(0, 0, -1).applyQuaternion(mount.getWorldQuaternion(new THREE.Quaternion()));
    const headUp = new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));

    for (let i = 0; i < 30; i++) {
      trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, localFwd: 0, localRight: 0, aimPitch: -0.3 });
    }
    trooper.root.updateMatrixWorld(true);
    const barrelDown = new THREE.Vector3(0, 0, -1).applyQuaternion(mount.getWorldQuaternion(new THREE.Quaternion()));
    const headDown = new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));

    expect(barrelUp.y - barrelDown.y).toBeGreaterThan(0.2);
    expect(headUp.y - headDown.y).toBeGreaterThan(0.3);

    // 4. Switching to compact pistol activates real Mixamo pistol_* clips, keeps left cup hand on palmR,
    // keeps head upright forward, and switching back to rifle restores wide two-handed rifle hold.
    const rHand = trooper.root.getObjectByName('mixamorigRightHand')!;
    const lHand = trooper.root.getObjectByName('mixamorigLeftHand')!;
    const pR = new THREE.Vector3();
    const pL = new THREE.Vector3();

    trooper.setWeapon('snap9', builder);
    trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, localFwd: 0, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('pistol_idle');
    trooper.triggerShoot();
    expect(trooper.getShootKick()).toBe(1.0);
    expect(trooper.getActiveClipName()).toBe('pistol_idle');

    for (let i = 0; i < 15; i++) {
      trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, localFwd: 0, localRight: 0, aimPitch: 0 });
    }
    trooper.root.updateMatrixWorld(true);
    rHand.getWorldPosition(pR);
    lHand.getWorldPosition(pL);
    const pistolBarrel = new THREE.Vector3(0, 0, -1).applyQuaternion(mount.getWorldQuaternion(new THREE.Quaternion()));
    const pistolHeadFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    expect(pR.distanceTo(pL)).toBeLessThan(0.10);
    expect(pistolBarrel.z).toBeLessThan(-0.95);
    expect(pistolHeadFwd.z).toBeLessThan(-0.9);
    expect(Math.abs(pistolHeadFwd.y)).toBeLessThan(0.2);

    // Check full combat pistol locomotion clip selection (advance 0.16s past lateral hysteresis when needed).
    trooper.updateVisual(0.02, pos, 0, 3.0, { grounded: true, localFwd: 3.0, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('pistol_walk');
    trooper.updateVisual(0.02, pos, 0, 6.5, { grounded: true, localFwd: 6.5, localRight: 0, sprinting: true });
    expect(trooper.getActiveClipName()).toBe('pistol_run');
    trooper.updateVisual(0.02, pos, 0, 4.5, { grounded: true, localFwd: 0, localRight: 4.5 });
    expect(trooper.getActiveClipName()).toBe('pistol_strafe_right');
    trooper.updateVisual(0.02, pos, 0, 4.5, { grounded: true, localFwd: 0, localRight: -4.5 });
    expect(trooper.getActiveClipName()).toBe('pistol_strafe_left');
    trooper.updateVisual(0.02, pos, 0, 2.5, { grounded: true, localFwd: -2.5, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('pistol_walk_back');
    trooper.updateVisual(0.02, pos, 0, 5.0, { grounded: true, localFwd: -5.0, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('pistol_run_back');
    trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, crouching: true });
    expect(trooper.getActiveClipName()).toBe('pistol_crouch_idle');
    trooper.updateVisual(0.02, pos, 0, 3.0, { grounded: false, velY: 4.0 });
    expect(trooper.getActiveClipName()).toBe('pistol_jump');

    // Menu showcases use pistol_walk when pistol is equipped.
    trooper.setShowcasePose('lobby');
    trooper.updateVisual(0.02, pos, Math.PI, 0);
    expect(trooper.getActiveClipName()).toBe('pistol_walk');
    trooper.setShowcasePose('team');
    trooper.setWeaponVisible(true);
    trooper.updateVisual(0.02, pos, Math.PI, 0);
    expect(trooper.getActiveClipName()).toBe('pistol_walk');

    // Switching back to rifle returns cleanly to idle/walk with wide two-handed hold.
    trooper.setShowcasePose('combat');
    trooper.setWeapon('ak47', builder);
    trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, localFwd: 0, localRight: 0 });
    expect(trooper.getActiveClipName()).toBe('idle');
    for (let i = 0; i < 15; i++) {
      trooper.updateVisual(0.02, pos, 0, 0, { grounded: true, localFwd: 0, localRight: 0, aimPitch: 0 });
    }
    trooper.root.updateMatrixWorld(true);
    rHand.getWorldPosition(pR);
    lHand.getWorldPosition(pL);
    expect(pR.distanceTo(pL)).toBeGreaterThan(0.25);

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('keeps arms raised across repeated team swaps and grips all 10 weapons within hand tolerances', () => {
    const fullPath = path.resolve(process.cwd(), 'public/assets/characters/meshy/soldier_blue.glb');
    const buf = fs.readFileSync(fullPath);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
      nodes: { name?: string; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }[];
      accessors: { bufferView: number; byteOffset?: number; count: number; type: string }[];
      bufferViews: { byteOffset?: number }[];
      animations: {
        name: string;
        samplers: { input: number; output: number }[];
        channels: { sampler: number; target: { node: number; path: string } }[];
      }[];
    };
    const bin = buf.subarray(20 + jsonLen + 8);
    const readAccessor = (idx: number): Float32Array => {
      const acc = gltf.accessors[idx];
      const bv = gltf.bufferViews[acc.bufferView];
      const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      const comps = acc.type === 'VEC4' ? 4 : acc.type === 'VEC3' ? 3 : 1;
      const arr = new Float32Array(acc.count * comps);
      for (let i = 0; i < arr.length; i++) arr[i] = bin.readFloatLE(off + i * 4);
      return arr;
    };

    const buildRig = () => {
      const objs = gltf.nodes.map((n) => {
        const o = new THREE.Object3D();
        o.name = n.name ?? '';
        if (n.translation) o.position.fromArray(n.translation);
        if (n.rotation) o.quaternion.fromArray(n.rotation);
        if (n.scale) o.scale.fromArray(n.scale);
        return o;
      });
      gltf.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => objs[i].add(objs[c])));
      const rigRoot = new THREE.Group();
      objs.filter((o) => !o.parent).forEach((r) => rigRoot.add(r));
      const clips = gltf.animations.map((anim) => {
        const tracks: THREE.KeyframeTrack[] = [];
        for (const ch of anim.channels) {
          const samp = anim.samplers[ch.sampler];
          const times = Array.from(readAccessor(samp.input));
          const vals = Array.from(readAccessor(samp.output));
          const nodeName = gltf.nodes[ch.target.node].name ?? '';
          if (ch.target.path === 'rotation') {
            tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, vals));
          } else if (ch.target.path === 'translation') {
            tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, vals));
          }
        }
        return new THREE.AnimationClip(anim.name, -1, tracks);
      });
      return { scene: rigRoot, animations: clips };
    };

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const zeroPos = { x: 0, y: 0, z: 0 };

    // 1. Repeated team selection swaps (6 cycles): no A-pose lock and no 48m hips jump.
    const swapTrooper = new BlockCharacterMesh('blue', 'brick8Rail', builder, palette, {
      cloneMeshyCharacter: () => buildRig(),
    } as unknown as AssetLibrary);
    swapTrooper.setShowcasePose('team');
    const hips = swapTrooper.root.getObjectByName('mixamorigHips')!;
    const rHand = swapTrooper.root.getObjectByName('mixamorigRightHand')!;
    const lHand = swapTrooper.root.getObjectByName('mixamorigLeftHand')!;
    const mount = swapTrooper.root.getObjectByName('trooper_weapon_mount')!;

    for (let cycle = 0; cycle < 6; cycle++) {
      swapTrooper.setWeaponVisible(true);
      for (let i = 0; i < 8; i++) swapTrooper.updateVisual(0.02, zeroPos, 0, 0);
      swapTrooper.root.updateMatrixWorld(true);
      const rY = rHand.getWorldPosition(new THREE.Vector3()).y;
      const lY = lHand.getWorldPosition(new THREE.Vector3()).y;
      const barrel = new THREE.Vector3(0, 0, -1).applyQuaternion(mount.getWorldQuaternion(new THREE.Quaternion()));
      expect(swapTrooper.getActiveClipName(), `cycle ${cycle} clip`).toBe('walk_rifle');
      expect(rY, `cycle ${cycle} rHandY`).toBeGreaterThan(1.15);
      expect(lY, `cycle ${cycle} lHandY`).toBeGreaterThan(1.15);
      expect(barrel.z, `cycle ${cycle} barrel.z`).toBeLessThan(-0.85);

      swapTrooper.setWeaponVisible(false);
      for (let i = 0; i < 8; i++) swapTrooper.updateVisual(0.02, zeroPos, 0, 0);
      swapTrooper.root.updateMatrixWorld(true);
      const hipsY = hips.getWorldPosition(new THREE.Vector3()).y;
      expect(hipsY, `cycle ${cycle} background hipsY`).toBeLessThan(1.5);
    }
    // The exported head points along +Z. Test the actual menu yaw, not just
    // individual neck angles, since the rifle clip also rotates the spine.
    for (const [page, yaw, eye] of [
      ['team', Math.PI + 0.34, new THREE.Vector3(0, 0, 1)],
      ['lobby', Math.PI + 0.37, new THREE.Vector3(-0.42, 0, 2.04).normalize()],
    ] as const) {
      swapTrooper.setShowcasePose(page);
      swapTrooper.setWeaponVisible(true);
      const visor = swapTrooper.root.getObjectByName('mixamorigHead')!;
      for (let frame = 0; frame < 80; frame++) {
        swapTrooper.updateVisual(0.02, zeroPos, yaw, 0);
        if (frame < 12) continue;
        const gaze = new THREE.Vector3(0, 0, 1).applyQuaternion(visor.getWorldQuaternion(new THREE.Quaternion()));
        expect(gaze.dot(eye), `${page} visor frame ${frame}`).toBeGreaterThan(0.96);
      }
    }
    swapTrooper.dispose();

    // 2. All 10 weapons stay physically gripped by both right and left palms in team showcase.
    for (const wid of ALL_WEAPON_IDS) {
      const trooper = new BlockCharacterMesh('blue', wid, builder, palette, {
        cloneMeshyCharacter: () => buildRig(),
      } as unknown as AssetLibrary);
      trooper.setShowcasePose('team');
      trooper.setWeaponVisible(true);
      for (let i = 0; i < 15; i++) trooper.updateVisual(0.02, zeroPos, 0, 0);
      trooper.root.updateMatrixWorld(true);

      const bp = WEAPON_BLUEPRINTS[wid];
      const ws = bp.worldScale;
      const wMount = trooper.root.getObjectByName('trooper_weapon_mount')!;
      const rH = trooper.root.getObjectByName('mixamorigRightHand')!;
      const lH = trooper.root.getObjectByName('mixamorigLeftHand')!;
      const palmY = (trooper as unknown as { meshyPalmLocalY: number }).meshyPalmLocalY;
      const rPalm = new THREE.Vector3(0, palmY, 0).applyMatrix4(rH.matrixWorld);
      const lPalm = new THREE.Vector3(0, palmY, 0).applyMatrix4(lH.matrixWorld);
      const gR = new THREE.Vector3(bp.handRightLocal.x * ws, bp.handRightLocal.y * ws, bp.handRightLocal.z * ws).applyMatrix4(wMount.matrixWorld);
      const gL = new THREE.Vector3(bp.handLeftLocal.x * ws, bp.handLeftLocal.y * ws, bp.handLeftLocal.z * ws).applyMatrix4(wMount.matrixWorld);

      expect(rPalm.distanceTo(gR), `${wid} rPalm->gripR`).toBeLessThan(0.06);
      expect(lPalm.distanceTo(gL), `${wid} lPalm->gripL`).toBeLessThan(0.08);
      // The support fingers wrap under long weapons rather than pointing past the muzzle.
      if (wid !== 'snap9' && wid !== 'eagle50') {
        const joint = (name: string) => wMount.worldToLocal(
          trooper.root.getObjectByName('mixamorigLeftHandIndex' + name)!.getWorldPosition(new THREE.Vector3()),
        );
        const knuckle = joint('2');
        const fingertip = joint('4');
        expect(fingertip.y, `${wid} support fingers`).toBeGreaterThan(knuckle.y);
        expect(Math.abs(fingertip.z - knuckle.z), `${wid} finger reach`).toBeLessThan(0.055);
      }
      trooper.dispose();
    }

    palette.dispose();
    geom.dispose();
  });
});
