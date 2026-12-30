import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { TeamId, WeaponId } from '../core/Types.ts';

export interface PbrTextureBundle {
  map: THREE.Texture;
  roughnessMap: THREE.Texture;
  normalMap: THREE.Texture;
}

export interface LoadedCharacterAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export interface NormalizedWeaponModel {
  group: THREE.Group;
  muzzleLocal: THREE.Vector3;
}

export const ASSET_PATHS = {
  envHdri: '/assets/env/industrial_sunset_02_puresky_1k.hdr',
  textures: {
    concreteFloor: {
      diff: '/assets/textures/concrete_floor_02_diff_1k.jpg',
      rough: '/assets/textures/concrete_floor_02_rough_1k.jpg',
      normal: '/assets/textures/concrete_floor_02_nor_gl_1k.jpg',
    },
    concreteWall: {
      diff: '/assets/textures/concrete_wall_008_diff_1k.jpg',
      rough: '/assets/textures/concrete_wall_008_rough_1k.jpg',
      normal: '/assets/textures/concrete_wall_008_nor_gl_1k.jpg',
    },
    brushedMetal: {
      diff: '/assets/textures/metal_plate_diff_1k.jpg',
      rough: '/assets/textures/metal_plate_rough_1k.jpg',
      normal: '/assets/textures/metal_plate_nor_gl_1k.jpg',
    },
  },
  weapons: {
    snap9: '/assets/weapons/kenney/blaster-a.glb',
    eagle50: '/assets/weapons/quaternius/Pistol_2.glb',
    arcBlaster: '/assets/weapons/kenney/blaster-d.glb',
    brickP90: '/assets/weapons/quaternius/SMG_2.glb',
    brick8Rail: '/assets/weapons/kenney/blaster-e.glb',
    ak47: '/assets/weapons/quaternius/AR_3.glb',
    brickPump12: '/assets/weapons/kenney/blaster-n.glb',
    auto12: '/assets/weapons/kenney/blaster-p.glb',
    boltAwp: '/assets/weapons/quaternius/Sniper_1.glb',
    block50Cal: '/assets/weapons/quaternius/Sniper_3.glb',
  } as Record<WeaponId, string>,
  attachments: {
    clipSmall: '/assets/weapons/kenney/clip-small.glb',
    clipLarge: '/assets/weapons/kenney/clip-large.glb',
    scopeLarge: '/assets/weapons/kenney/scope-large-a.glb',
    silencerSmall: '/assets/weapons/kenney/silencer-small.glb',
  },
  characters: {
    ualRig: '/assets/characters/quaternius/AnimationLibrary_Godot_Standard.gltf',
    kenneyRed: '/assets/characters/kenney/character-a.glb',
    kenneyBlue: '/assets/characters/kenney/character-d.glb',
    meshyRed: '/assets/characters/meshy/soldier_red.glb',
    meshyBlue: '/assets/characters/meshy/soldier_blue.glb',
  },
  props: {
    crateSmall: '/assets/props/kenney/crate-small.glb',
    crateMedium: '/assets/props/kenney/crate-medium.glb',
    crateWide: '/assets/props/kenney/crate-wide.glb',
    detailTank: '/assets/props/kenney/detail-tank.glb',
    chimneyMedium: '/assets/props/kenney/chimney-medium.glb',
    ac: '/assets/props/quaternius/AC.glb',
    acStacked: '/assets/props/quaternius/AC_Stacked.glb',
    computer: '/assets/props/quaternius/Computer.glb',
    antenna: '/assets/props/quaternius/Antenna_1.glb',
    indBuildingA: '/assets/props/kenney/building-a.glb',
    indBuildingD: '/assets/props/kenney/building-d.glb',
    indBuildingH: '/assets/props/kenney/building-h.glb',
  },
} as const;

export type TextureKey = keyof typeof ASSET_PATHS.textures;
export type AttachmentKey = keyof typeof ASSET_PATHS.attachments;
export type PropKey = keyof typeof ASSET_PATHS.props;

export const WEAPON_TARGET_LENGTH: Record<WeaponId, number> = {
  snap9: 0.28,
  eagle50: 0.30,
  arcBlaster: 0.44,
  brickP90: 0.46,
  brick8Rail: 0.58,
  ak47: 0.60,
  brickPump12: 0.64,
  auto12: 0.62,
  boltAwp: 0.76,
  block50Cal: 0.80,
};

/**
 * Desaturated Golden Hour Cyberpunk PBR palette (graphite, concrete, sand,
 * soft amber, and single muted cyan accent; zero intense magenta/rainbow).
 */
export const ART_DIR_COLORS = {
  graphite: 0x2b3038,
  gunmetal: 0x4e545c,
  concrete: 0x787670,
  sand: 0xa89a85,
  softAmber: 0xc8894b,
  mutedCyan: 0x4e8d9e,
} as const;

/**
 * Replaces raw GLB/GLTF material slots with cohesive desaturated Golden Hour PBR
 * materials while preserving slot luminance & role contrast (body/trim/accent/visor).
 */
export function adaptModelToArtDirection(
  root: THREE.Object3D,
  role: 'weapon' | 'character' | 'prop' | 'building',
  brushedMetalTex?: PbrTextureBundle | null,
  team?: TeamId,
  concreteTex?: PbrTextureBundle | null,
  sharedMatCache?: Map<string, THREE.MeshStandardMaterial>,
): THREE.Material[] {
  const created: THREE.Material[] = [];
  const matCache = sharedMatCache ?? new Map<string, THREE.MeshStandardMaterial>();
  const keyPrefix = sharedMatCache ? `${role}:${team ?? ''}:` : '';

  const makeSlotMat = (slotKey: string): THREE.MeshStandardMaterial => {
    const cacheKey = `${keyPrefix}${slotKey}`;
    const existing = matCache.get(cacheKey);
    if (existing) return existing;

    let mat: THREE.MeshStandardMaterial;
    if (slotKey === 'graphite') {
      mat = new THREE.MeshStandardMaterial({
        color: ART_DIR_COLORS.graphite,
        roughness: role === 'weapon' ? 0.36 : 0.46,
        metalness: 0.62,
        roughnessMap: brushedMetalTex?.roughnessMap ?? null,
        normalMap: brushedMetalTex?.normalMap ?? null,
        normalScale: new THREE.Vector2(0.32, 0.32),
      });
    } else if (slotKey === 'gunmetal') {
      mat = new THREE.MeshStandardMaterial({
        color: ART_DIR_COLORS.gunmetal,
        roughness: 0.48,
        metalness: 0.46,
        roughnessMap: brushedMetalTex?.roughnessMap ?? null,
      });
    } else if (slotKey === 'concrete') {
      mat = new THREE.MeshStandardMaterial({
        color: ART_DIR_COLORS.concrete,
        roughness: 0.80,
        metalness: 0.10,
        roughnessMap: concreteTex?.roughnessMap ?? null,
        normalMap: concreteTex?.normalMap ?? null,
        normalScale: new THREE.Vector2(0.32, 0.32),
      });
    } else if (slotKey === 'sand') {
      mat = new THREE.MeshStandardMaterial({
        color: ART_DIR_COLORS.sand,
        roughness: 0.76,
        metalness: 0.08,
        roughnessMap: concreteTex?.roughnessMap ?? null,
        normalMap: concreteTex?.normalMap ?? null,
        normalScale: new THREE.Vector2(0.32, 0.32),
      });
    } else if (slotKey === 'amber') {
      mat = new THREE.MeshStandardMaterial({
        color: ART_DIR_COLORS.softAmber,
        roughness: 0.44,
        metalness: 0.18,
      });
    } else if (slotKey === 'cyan') {
      mat = new THREE.MeshStandardMaterial({
        color: ART_DIR_COLORS.mutedCyan,
        roughness: 0.40,
        metalness: 0.24,
        emissive: ART_DIR_COLORS.mutedCyan,
        emissiveIntensity: role === 'character' ? 0.42 : 0.28,
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        color: ART_DIR_COLORS.concrete,
        roughness: 0.74,
        metalness: 0.18,
      });
    }
    matCache.set(cacheKey, mat);
    created.push(mat);
    return mat;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    mesh.castShadow = role !== 'building';
    mesh.receiveShadow = true;

    const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const matName = (origMat?.name ?? '').toLowerCase();
    const meshName = (mesh.name ?? '').toLowerCase();
    const std = origMat as THREE.MeshStandardMaterial | undefined;
    const c = std?.color;
    const lum = c ? c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722 : 0.4;

    let slot: string;
    if (role === 'character') {
      if (matName.includes('joint') || meshName.includes('joint')) {
        slot = 'graphite';
      } else if (matName.includes('visor') || matName.includes('eye') || meshName.includes('visor')) {
        slot = team === 'red' ? 'amber' : 'cyan';
      } else if (team === 'red') {
        slot = lum < 0.18 ? 'graphite' : lum > 0.55 ? 'sand' : 'amber';
      } else {
        slot = lum < 0.18 ? 'graphite' : lum > 0.55 ? 'concrete' : 'cyan';
      }
    } else if (role === 'weapon') {
      if (matName.includes('black') || matName.includes('dark') || lum < 0.08) {
        slot = 'graphite';
      } else if (matName.includes('main') || matName.includes('orange') || (c && c.r > c.b * 1.6)) {
        slot = 'amber';
      } else if (matName.includes('blue') || matName.includes('cyan') || (c && c.b > c.r * 1.4)) {
        slot = 'cyan';
      } else if (matName.includes('white') || lum > 0.34) {
        slot = 'sand';
      } else {
        slot = 'gunmetal';
      }
    } else if (role === 'building') {
      slot = lum < 0.18 ? 'graphite' : lum > 0.55 ? 'sand' : 'concrete';
    } else {
      // Tactical arena props
      if (matName.includes('orange') || matName.includes('accent') || meshName.includes('lid')) {
        slot = 'amber';
      } else if (matName.includes('black') || lum < 0.09) {
        slot = 'graphite';
      } else if (matName.includes('light') || lum > 0.42) {
        slot = 'sand';
      } else {
        slot = 'concrete';
      }
    }

    mesh.material = makeSlotMat(slot);
  });

  return created;
}

/**
 * Normalizes any Kenney/Quaternius weapon GLB (including Quaternius 100x node scale)
 * so its barrel points down `-Z`, grip/body centers near origin, total length matches
 * `targetLength`, and returns the barrel tip coordinate in local group space.
 */
export function normalizeWeaponModel(
  sourceScene: THREE.Object3D,
  _weaponId: WeaponId,
  targetLength: number,
  brushedMetalTex?: PbrTextureBundle | null,
): NormalizedWeaponModel {
  const clone = sourceScene.clone(true);
  clone.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(clone);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const inner = new THREE.Group();
  inner.add(clone);

  // Align longest horizontal axis to Z (barrel facing -Z).
  if (rawSize.x > rawSize.z * 1.15) {
    inner.rotation.y = Math.PI * 0.5;
  }

  const group = new THREE.Group();
  group.add(inner);
  group.updateMatrixWorld(true);

  const rotBox = new THREE.Box3().setFromObject(inner);
  const rotSize = new THREE.Vector3();
  const rotCenter = new THREE.Vector3();
  rotBox.getSize(rotSize);
  rotBox.getCenter(rotCenter);

  const maxHoriz = Math.max(0.001, rotSize.x, rotSize.z);
  const scale = targetLength / maxHoriz;
  inner.scale.setScalar(scale);
  inner.position.set(
    -rotCenter.x * scale,
    -rotCenter.y * scale,
    -rotCenter.z * scale,
  );
  group.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(group);
  const muzzleLocal = new THREE.Vector3(
    0,
    finalBox.min.y + (finalBox.max.y - finalBox.min.y) * 0.68,
    finalBox.min.z - 0.01,
  );

  adaptModelToArtDirection(group, 'weapon', brushedMetalTex);
  return { group, muzzleLocal };
}

export class AssetLibrary {
  private envTex: THREE.DataTexture | null = null;
  private textures = new Map<TextureKey, PbrTextureBundle>();
  private weapons = new Map<WeaponId, THREE.Object3D>();
  private attachments = new Map<AttachmentKey, THREE.Object3D>();
  private props = new Map<PropKey, THREE.Object3D>();
  private sharedPropMats = new Map<string, THREE.MeshStandardMaterial>();
  private ualCharacter: LoadedCharacterAsset | null = null;
  private kenneyCharacters = new Map<TeamId, LoadedCharacterAsset>();
  private meshyCharacters = new Map<TeamId, LoadedCharacterAsset>();
  private ownedResources: { dispose: () => void }[] = [];
  private loaded = false;
  private charactersLoaded = false;
  private envLoaded = false;

  isLoaded(): boolean {
    return this.loaded;
  }

  hasCharacterAssets(): boolean {
    return this.charactersLoaded;
  }

  hasEnvironmentAssets(): boolean {
    return this.envLoaded;
  }

  getEnvironmentTexture(): THREE.DataTexture | null {
    return this.envTex;
  }

  getPbrTexture(key: TextureKey): PbrTextureBundle | null {
    return this.textures.get(key) ?? null;
  }

  getUalCharacter(): LoadedCharacterAsset | null {
    return this.ualCharacter;
  }

  getKenneyCharacter(team: TeamId): LoadedCharacterAsset | null {
    return this.kenneyCharacters.get(team) ?? null;
  }

  getMeshyCharacter(team: TeamId): LoadedCharacterAsset | null {
    return this.meshyCharacters.get(team) ?? null;
  }

  /**
   * Clones the rigged Meshy+Mixamo soldier for the requested team while preserving
   * its embedded 1024x1024 albedo texture. When `shareMaterials` is false, clones
   * each material (reusing the GPU texture map) so per-bot hit flashes stay isolated.
   */
  cloneMeshyCharacter(team: TeamId, shareMaterials = false): LoadedCharacterAsset | null {
    const asset = this.meshyCharacters.get(team);
    if (!asset) return null;
    const cloned = SkeletonUtils.clone(asset.scene);
    const matMap = new Map<THREE.Material, THREE.Material>();

    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      if (!shareMaterials && mesh.material && !Array.isArray(mesh.material)) {
        let nextMat = matMap.get(mesh.material);
        if (!nextMat) {
          nextMat = mesh.material.clone();
          matMap.set(mesh.material, nextMat);
        }
        mesh.material = nextMat;
      }
    });

    return { scene: cloned, animations: asset.animations };
  }

  cloneWeaponModel(id: WeaponId): NormalizedWeaponModel | null {
    const src = this.weapons.get(id);
    if (!src) return null;
    return normalizeWeaponModel(
      src,
      id,
      WEAPON_TARGET_LENGTH[id],
      this.getPbrTexture('brushedMetal'),
    );
  }

  cloneAttachment(key: AttachmentKey, targetLength: number): THREE.Group | null {
    const src = this.attachments.get(key);
    if (!src) return null;
    const norm = normalizeWeaponModel(
      src,
      'snap9',
      targetLength,
      this.getPbrTexture('brushedMetal'),
    );
    return norm.group;
  }

  cloneProp(
    key: PropKey,
    targetMaxDim: number,
    role: 'prop' | 'building' = 'prop',
  ): THREE.Group | null {
    const src = this.props.get(key);
    if (!src) return null;
    const clone = src.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(0.001, size.x, size.y, size.z);
    const scale = targetMaxDim / maxDim;
    const group = new THREE.Group();
    clone.scale.setScalar(scale);
    clone.position.set(
      -center.x * scale,
      -box.min.y * scale,
      -center.z * scale,
    );
    group.add(clone);
    adaptModelToArtDirection(
      group,
      role,
      this.getPbrTexture('brushedMetal'),
      undefined,
      this.getPbrTexture('concreteWall'),
      this.sharedPropMats,
    );
    return group;
  }

  cloneAnimatedCharacter(team: TeamId): { scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    const ual = this.ualCharacter;
    if (!ual) return null;
    const cloned = SkeletonUtils.clone(ual.scene);
    adaptModelToArtDirection(cloned, 'character', this.getPbrTexture('brushedMetal'), team);
    return { scene: cloned, animations: ual.animations };
  }

  /**
   * Loads only the rigged Meshy+Mixamo red & blue soldiers (idempotent).
   */
  async loadCharacters(): Promise<void> {
    if (this.charactersLoaded || typeof window === 'undefined') return;
    this.charactersLoaded = true;

    const gltfLoader = new GLTFLoader();
    const loadGltf = (url: string): Promise<GLTF> =>
      new Promise((resolve, reject) => {
        gltfLoader.load(url, resolve, undefined, reject);
      });

    const meshyEntries: Array<[TeamId, string]> = [
      ['red', ASSET_PATHS.characters.meshyRed],
      ['blue', ASSET_PATHS.characters.meshyBlue],
    ];
    const tasks = meshyEntries.map(([team, url]) =>
      loadGltf(url)
        .then((gltf) => {
          this.meshyCharacters.set(team, {
            scene: gltf.scene,
            animations: gltf.animations,
          });
        })
        .catch(() => {
          // Keep modular brick soldier fallback if GLB fails to load.
        }),
    );

    await Promise.allSettled(tasks);
  }

  /**
   * Loads desktop CC0 HDRI, 1K PBR textures, and arena props (idempotent).
   */
  async loadEnvironmentAndProps(): Promise<void> {
    if (this.envLoaded || typeof window === 'undefined') return;
    this.envLoaded = true;

    const gltfLoader = new GLTFLoader();
    const hdrLoader = new HDRLoader();
    const texLoader = new THREE.TextureLoader();

    const loadGltf = (url: string): Promise<GLTF> =>
      new Promise((resolve, reject) => {
        gltfLoader.load(url, resolve, undefined, reject);
      });

    const loadTex = (url: string, isColor: boolean): Promise<THREE.Texture> =>
      new Promise((resolve, reject) => {
        texLoader.load(
          url,
          (tex) => {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = 4;
            this.ownedResources.push(tex);
            resolve(tex);
          },
          undefined,
          reject,
        );
      });

    const tasks: Promise<void>[] = [];

    // 1. Poly Haven Golden Hour HDRI
    tasks.push(
      new Promise<void>((resolve) => {
        hdrLoader.load(
          ASSET_PATHS.envHdri,
          (tex) => {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            tex.magFilter = THREE.LinearFilter;
            tex.minFilter = THREE.LinearFilter;
            tex.needsUpdate = true;
            this.envTex = tex;
            this.ownedResources.push(tex);
            resolve();
          },
          undefined,
          () => resolve(),
        );
      }),
    );

    // 2. Poly Haven 1k PBR texture bundles
    for (const key of Object.keys(ASSET_PATHS.textures) as TextureKey[]) {
      const entry = ASSET_PATHS.textures[key];
      tasks.push(
        Promise.all([
          loadTex(entry.diff, true),
          loadTex(entry.rough, false),
          loadTex(entry.normal, false),
        ])
          .then(([map, roughnessMap, normalMap]) => {
            this.textures.set(key, { map, roughnessMap, normalMap });
          })
          .catch(() => {
            // Keep procedural fallback if any texture fails to load.
          }),
      );
    }

    // 3. Kenney + Quaternius arena props & mid-ground industrial buildings
    for (const key of Object.keys(ASSET_PATHS.props) as PropKey[]) {
      tasks.push(
        loadGltf(ASSET_PATHS.props[key])
          .then((gltf) => {
            this.props.set(key, gltf.scene);
          })
          .catch(() => {}),
      );
    }

    await Promise.allSettled(tasks);
  }

  /**
   * Loads actively rendered assets in parallel. Always loads the rigged Meshy+Mixamo
   * red & blue soldiers on both desktop and mobile; mobile skips heavy 1K HDRI/PBR
   * environment maps & building props to keep startup fast and 60 FPS stable.
   */
  async loadAll(opts?: { mobile?: boolean }): Promise<void> {
    if (this.loaded || typeof window === 'undefined') return;
    await this.loadCharacters();
    if (!opts?.mobile) {
      await this.loadEnvironmentAndProps();
    }
    this.loaded = true;
  }

  dispose(): void {
    for (const r of this.ownedResources) r.dispose();
    this.ownedResources.length = 0;
    for (const m of this.sharedPropMats.values()) m.dispose();
    this.sharedPropMats.clear();
    this.textures.clear();
    this.weapons.clear();
    this.attachments.clear();
    this.props.clear();
    this.kenneyCharacters.clear();
    this.meshyCharacters.clear();
    this.ualCharacter = null;
    this.envTex = null;
    this.loaded = false;
    this.charactersLoaded = false;
    this.envLoaded = false;
  }
}
