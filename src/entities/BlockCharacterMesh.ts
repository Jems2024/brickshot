import * as THREE from 'three/webgpu';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import type { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { createRoundedBoxGeometry } from '../bricks/BrickGeometryFactory.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { TeamId, WeaponEvolutionLevel, WeaponId } from '../core/Types.ts';
import { WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';
import { WEAPON_STATS } from '../weapons/WeaponStats.ts';

export interface CharacterHitTest {
  hit: boolean;
  headshot: boolean;
  distance: number;
  point: THREE.Vector3;
}

export interface CharacterMotionState {
  grounded?: boolean;
  crouching?: boolean;
  sprinting?: boolean;
  sliding?: boolean;
  velY?: number;
  localFwd?: number;
  localRight?: number;
  aimPitch?: number;
}

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'crouch_idle'
  | 'crouch_move'
  | 'jump'
  | 'dead';

export type CharacterShowcasePose = 'combat' | 'lobby' | 'team';

interface FlashableMaterial {
  mat: THREE.MeshStandardMaterial;
  baseEmissiveHex: number;
  baseEmissiveIntensity: number;
}

const sharedBoxGeoms = new Map<string, THREE.BufferGeometry>();
function sharedRoundedBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `${w.toFixed(3)}x${h.toFixed(3)}x${d.toFixed(3)}`;
  let g = sharedBoxGeoms.get(key);
  if (!g) {
    g = createRoundedBoxGeometry(w, h, d, Math.min(w, h, d) * 0.14, 2);
    sharedBoxGeoms.set(key, g);
  }
  return g;
}

let sharedStudGeom: THREE.CylinderGeometry | null = null;
function getStudGeom(): THREE.CylinderGeometry {
  if (!sharedStudGeom) {
    sharedStudGeom = new THREE.CylinderGeometry(0.025, 0.027, 0.015, 10);
  }
  return sharedStudGeom;
}

let sharedContactShadowGeom: THREE.PlaneGeometry | null = null;
let sharedContactShadowTex: THREE.DataTexture | null = null;
function getContactShadowResources(): { geom: THREE.PlaneGeometry; tex: THREE.DataTexture } {
  if (!sharedContactShadowGeom) {
    sharedContactShadowGeom = new THREE.PlaneGeometry(1.24, 1.24);
    sharedContactShadowGeom.rotateX(-Math.PI / 2);
  }
  if (!sharedContactShadowTex) {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    const half = (size - 1) * 0.5;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.hypot((x - half) / half, (y - half) / half);
        const a = Math.exp(-d * d * 3.1) * Math.max(0, 1 - Math.max(0, d - 0.72) / 0.28);
        const idx = (y * size + x) * 4;
        data[idx] = 8;
        data[idx + 1] = 10;
        data[idx + 2] = 16;
        data[idx + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    sharedContactShadowTex = tex;
  }
  return { geom: sharedContactShadowGeom, tex: sharedContactShadowTex };
}

const rayHeadCenter = new THREE.Vector3();
const rayOc = new THREE.Vector3();
const rayHitMiss = new THREE.Vector3();

class StudCollector {
  private entries = new Map<THREE.Material, THREE.Matrix4[]>();
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler();
  private tmpScale = new THREE.Vector3(1, 1, 1);

  add(
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    scale = 1,
  ): void {
    let list = this.entries.get(mat);
    if (!list) {
      list = [];
      this.entries.set(mat, list);
    }
    this.tmpPos.set(x, y, z);
    this.tmpEuler.set(rx, ry, rz);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpScale.setScalar(scale);
    list.push(new THREE.Matrix4().compose(this.tmpPos, this.tmpQuat, this.tmpScale));
  }

  addGridFront(
    mat: THREE.Material,
    cx: number,
    cy: number,
    zFront: number,
    cols: number,
    rows: number,
    stepX: number,
    stepY: number,
    scale = 0.85,
  ): void {
    const startX = -((cols - 1) * stepX) * 0.5;
    const startY = -((rows - 1) * stepY) * 0.5;
    for (let ix = 0; ix < cols; ix++) {
      for (let iy = 0; iy < rows; iy++) {
        this.add(mat, cx + startX + ix * stepX, cy + startY + iy * stepY, zFront, -Math.PI * 0.5, 0, 0, scale);
      }
    }
  }

  addGridTop(
    mat: THREE.Material,
    cx: number,
    yTop: number,
    cz: number,
    cols: number,
    rows: number,
    stepX: number,
    stepZ: number,
    scale = 0.9,
  ): void {
    const startX = -((cols - 1) * stepX) * 0.5;
    const startZ = -((rows - 1) * stepZ) * 0.5;
    for (let ix = 0; ix < cols; ix++) {
      for (let iz = 0; iz < rows; iz++) {
        this.add(mat, cx + startX + ix * stepX, yTop, cz + startZ + iz * stepZ, 0, 0, 0, scale);
      }
    }
  }

  addGridSide(
    mat: THREE.Material,
    xSide: number,
    cy: number,
    cz: number,
    cols: number,
    rows: number,
    stepZ: number,
    stepY: number,
    dir: -1 | 1,
    scale = 0.85,
  ): void {
    const startZ = -((cols - 1) * stepZ) * 0.5;
    const startY = -((rows - 1) * stepY) * 0.5;
    for (let iz = 0; iz < cols; iz++) {
      for (let iy = 0; iy < rows; iy++) {
        this.add(
          mat,
          xSide,
          cy + startY + iy * stepY,
          cz + startZ + iz * stepZ,
          0,
          0,
          dir * Math.PI * 0.5,
          scale,
        );
      }
    }
  }

  flushInto(parent: THREE.Object3D): number {
    const geom = getStudGeom();
    let count = 0;
    for (const [mat, mats] of this.entries.entries()) {
      const inst = new THREE.InstancedMesh(geom, mat, mats.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.name = 'trooper_studs';
      for (let i = 0; i < mats.length; i++) {
        inst.setMatrixAt(i, mats[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      parent.add(inst);
      count += mats.length;
    }
    this.entries.clear();
    return count;
  }
}

export const TEAM_ARMOR_COLORS = {
  red: {
    armor: 0xd92626,
    trim: 0x8b1818,
    visor: 0xffae22,
    visorEmissive: 0xff9e18,
    visorIntensity: 1.55,
  },
  blue: {
    armor: 0x1e78ff,
    trim: 0x1348a8,
    visor: 0x00f0ff,
    visorEmissive: 0x00e5ff,
    visorIntensity: 1.65,
  },
} as const;

interface SharedTrooperMats {
  undersuit: THREE.MeshStandardMaterial;
  harness: THREE.MeshStandardMaterial;
  buckle: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  visor: Record<TeamId, THREE.MeshStandardMaterial>;
  armor: Record<TeamId, THREE.MeshStandardMaterial>;
  trim: Record<TeamId, THREE.MeshStandardMaterial>;
}

let sharedTrooperMats: SharedTrooperMats | null = null;
function getSharedTrooperMats(): SharedTrooperMats {
  if (sharedTrooperMats) return sharedTrooperMats;
  sharedTrooperMats = {
    undersuit: new THREE.MeshStandardMaterial({ color: 0x1a1f28, roughness: 0.78, metalness: 0.08 }),
    harness: new THREE.MeshStandardMaterial({ color: 0x252c38, roughness: 0.65, metalness: 0.16 }),
    buckle: new THREE.MeshStandardMaterial({ color: 0x7b8698, roughness: 0.32, metalness: 0.78 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xd6a584, roughness: 0.62, metalness: 0.02 }),
    visor: {
      red: new THREE.MeshStandardMaterial({
        color: TEAM_ARMOR_COLORS.red.visor,
        emissive: TEAM_ARMOR_COLORS.red.visorEmissive,
        emissiveIntensity: TEAM_ARMOR_COLORS.red.visorIntensity,
        roughness: 0.12,
        metalness: 0.25,
      }),
      blue: new THREE.MeshStandardMaterial({
        color: TEAM_ARMOR_COLORS.blue.visor,
        emissive: TEAM_ARMOR_COLORS.blue.visorEmissive,
        emissiveIntensity: TEAM_ARMOR_COLORS.blue.visorIntensity,
        roughness: 0.12,
        metalness: 0.25,
      }),
    },
    armor: {
      red: new THREE.MeshStandardMaterial({
        color: TEAM_ARMOR_COLORS.red.armor,
        roughness: 0.3,
        metalness: 0.16,
      }),
      blue: new THREE.MeshStandardMaterial({
        color: TEAM_ARMOR_COLORS.blue.armor,
        roughness: 0.3,
        metalness: 0.16,
      }),
    },
    trim: {
      red: new THREE.MeshStandardMaterial({
        color: TEAM_ARMOR_COLORS.red.trim,
        roughness: 0.38,
        metalness: 0.18,
      }),
      blue: new THREE.MeshStandardMaterial({
        color: TEAM_ARMOR_COLORS.blue.trim,
        roughness: 0.38,
        metalness: 0.18,
      }),
    },
  };
  return sharedTrooperMats;
}

/**
 * BRICKSHOT Modular Studded Brick Tactical Soldier:
 * - Default (preferSkeletal = false): high-detail 100% studded brick armor over matte charcoal
 *   tactical undersuit for Equipo Rojo (#d92626 + orange-gold visor) and Equipo Azul
 *   (#1e78ff + electric cyan visor). Uses shared rounded boxes + InstancedMesh studs.
 * - Optional skeletal mode (preferSkeletal = true): keeps Quaternius UAL 53-bone compatibility.
 */
export class BlockCharacterMesh {
  readonly root = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private torsoGroup = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private weaponAnchor = new THREE.Group();
  private weaponMount = new THREE.Group();
  private weaponRecoilGroup = new THREE.Group();

  private team: TeamId;
  private weaponId: WeaponId;
  private currentEvoLevel: WeaponEvolutionLevel = 1;
  private currentEvoParts: { evo2: THREE.Group; evo3: THREE.Group; evo4: THREE.Group } | null = null;
  private glbMuzzleAnchor: THREE.Object3D | null = null;
  private muzzleScratch = new THREE.Vector3();

  private showcasePose: CharacterShowcasePose = 'combat';
  private walkPhase = 0;
  private idleTime = 0;
  private hitFlashTimer = 0;
  private flinchPitch = 0;
  private flinchRoll = 0;
  private flinchDir = 1;
  private shootKick = 0;
  private landDip = 0;
  private deathProgress = 0;
  private wasGrounded = true;
  private wasCrouching = false;
  private animState: CharacterAnimState = 'idle';
  private studCount = 0;

  private flashMaterials: FlashableMaterial[] = [];
  private baseColors = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  private ownedMaterials: THREE.Material[] = [];
  private contactShadow: THREE.Mesh;
  private contactShadowMat: THREE.MeshBasicMaterial;
  private lastGroundY = 0;
  private hasGroundY = false;
  private visorMat: THREE.MeshStandardMaterial;
  private sharedArmor = false;
  private stageDim = 0;
  private nightRimEnabled = false;
  private weaponVisiblePref = true;
  private presentationTimer = 0;
  private readonly presentationDuration = 0.95;
  private tmpEuler = new THREE.Euler();
  private tmpQuat = new THREE.Quaternion();
  private meshyBones = new Map<string, THREE.Object3D>();
  private meshyRestQuats = new Map<string, THREE.Quaternion>();
  private meshyRestPositions = new Map<string, THREE.Vector3>();
  private meshyPostureSavedQuats = new Map<string, THREE.Quaternion>();
  private readonly postureQuatPool: THREE.Quaternion[] = [];
  private meshyRightHand: THREE.Object3D | null = null;
  private meshyLeftHand: THREE.Object3D | null = null;
  private meshyPalmLocalY = 5.5;
  private tmpInvRoot = new THREE.Matrix4();
  private tmpPalmR = new THREE.Vector3();
  private tmpPalmL = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpX = new THREE.Vector3();
  private tmpY = new THREE.Vector3();
  private tmpZ = new THREE.Vector3();
  private tmpBasis = new THREE.Matrix4();
  private tmpGripOffset = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private tmpRootWorldQ = new THREE.Quaternion();
  private tmpRootWorldQInv = new THREE.Quaternion();
  private tmpParentWorldQ = new THREE.Quaternion();
  private tmpBoneWorldQ = new THREE.Quaternion();
  private tmpBoneInRootQ = new THREE.Quaternion();
  private tmpDeltaQ = new THREE.Quaternion();
  private tmpHalfQ = new THREE.Quaternion();
  private tmpLocalPreQ = new THREE.Quaternion();
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();
  private readonly axisX = new THREE.Vector3(1, 0, 0);
  private readonly axisY = new THREE.Vector3(0, 1, 0);
  private readonly axisNegZ = new THREE.Vector3(0, 0, -1);
  // Orthonormalized right-handed (det = +1) local hand bases for V2 Mixamo soldiers.
  // Built from bind-pose vectors: X = palm (inward for R, outward -palm for L), Y = thumb, Z = finger.
  private readonly meshyRightHandBasisLocalQ = (() => {
    const x = new THREE.Vector3(0.264, 0.094, 0.960).normalize();
    const y = new THREE.Vector3(0.894, 0.351, -0.280).normalize();
    const z = new THREE.Vector3().crossVectors(x, y).normalize();
    y.crossVectors(z, x).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  })();
  private readonly meshyLeftHandBasisLocalQ = (() => {
    // Negated palmL gives right-handed det = +1 matching target basis (-palmW, thumbW, fingerW).
    const x = new THREE.Vector3(0.878, 0.275, -0.390).normalize();
    const y = new THREE.Vector3(-0.478, 0.510, -0.715).normalize();
    const z = new THREE.Vector3().crossVectors(x, y).normalize();
    y.crossVectors(z, x).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  })();
  private tmpHandBasisW = new THREE.Quaternion();
  private tmpTargetBasisW = new THREE.Quaternion();
  private tmpHandTwistQ = new THREE.Quaternion();
  private tmpForeAxis = new THREE.Vector3();
  private tmpHandX = new THREE.Vector3();
  private tmpHandY = new THREE.Vector3();
  private tmpHandZ = new THREE.Vector3();
  private tmpHandBasisMat = new THREE.Matrix4();
  private tmpWeaponWorldQ = new THREE.Quaternion();
  private ikPosA = new THREE.Vector3();
  private ikPosB = new THREE.Vector3();
  private ikPosC = new THREE.Vector3();
  private ikToTarget = new THREE.Vector3();
  private ikBendDir = new THREE.Vector3();
  private ikDesiredElbow = new THREE.Vector3();
  private ikDesiredHand = new THREE.Vector3();
  private ikTargetWorld = new THREE.Vector3();
  private ikPoleWorld = new THREE.Vector3();
  private ikChestLocal = new THREE.Vector3();
  private locoHoldTimer = 0;
  private smoothedAimPitch = 0;

  private mixer: THREE.AnimationMixer | null = null;
  private clips = new Map<string, THREE.AnimationClip>();
  private actions = new Map<string, THREE.AnimationAction>();
  private currentClipName = '';
  private activeOverlay: { action: THREE.AnimationAction; remaining: number } | null = null;
  private isDead = false;
  private isSkeletal = false;
  private isMeshy = false;
  private lastMoveSpeed = 0;

  constructor(
    team: TeamId,
    weaponId: WeaponId,
    brickBuilder: BrickBuilder,
    palette: PlasticPalette,
    assets?: AssetLibrary,
    preferSkeletal = false,
    sharedArmor = false,
  ) {
    this.team = team;
    this.weaponId = weaponId;
    this.sharedArmor = sharedArmor;
    this.weaponMount.name = 'trooper_weapon_mount';

    const shared = getSharedTrooperMats();
    this.visorMat = shared.visor[team];

    const csRes = getContactShadowResources();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: csRes.tex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.contactShadow = new THREE.Mesh(csRes.geom, this.contactShadowMat);
    this.contactShadow.name = 'trooper_contact_shadow';
    this.contactShadow.castShadow = false;
    this.contactShadow.receiveShadow = false;
    this.contactShadow.renderOrder = 1;
    this.contactShadow.position.set(0, 0.022, 0);

    // Primary character path: user-owned rigged Meshy+Mixamo soldiers (red & blue).
    const meshy = !preferSkeletal ? assets?.cloneMeshyCharacter?.(team, sharedArmor) : null;
    if (meshy) {
      this.buildMeshyTrooper(meshy, weaponId, brickBuilder);
      this.root.add(this.contactShadow);
      return;
    }

    // Optional Quaternius CC0 skeletal path when explicitly requested.
    const ual = preferSkeletal ? assets?.cloneAnimatedCharacter(team) : null;
    if (ual) {
      this.buildSkeletalTrooper(ual, weaponId, brickBuilder, palette);
      this.root.add(this.contactShadow);
      return;
    }

    this.buildModularBrickTrooper(weaponId, brickBuilder);
    this.root.add(this.contactShadow);
  }

  private buildMeshyTrooper(
    meshy: { scene: THREE.Object3D; animations: THREE.AnimationClip[] },
    weaponId: WeaponId,
    brickBuilder: BrickBuilder,
  ): void {
    this.isSkeletal = true;
    this.isMeshy = true;
    const charRoot = meshy.scene;
    // Mixamo exports face +Z; BRICKSHOT characters face -Z at yaw = 0.
    charRoot.rotation.y = Math.PI;
    this.root.add(charRoot);
    this.root.updateMatrixWorld(true);

    const seenMats = new Set<THREE.MeshStandardMaterial>();
    charRoot.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material && !Array.isArray(mesh.material)) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (!seenMats.has(mat)) {
          seenMats.add(mat);
          if (!this.sharedArmor) {
            this.ownedMaterials.push(mat);
          }
          this.flashMaterials.push({
            mat,
            baseEmissiveHex: mat.emissive ? mat.emissive.getHex() : 0x000000,
            baseEmissiveIntensity: mat.emissiveIntensity ?? 0,
          });
          this.baseColors.set(mat, mat.color.clone());
        }
      }
      if (o.name && o.name.startsWith('mixamorig')) {
        this.meshyBones.set(o.name, o);
        this.meshyRestQuats.set(o.name, o.quaternion.clone());
        this.meshyRestPositions.set(o.name, o.position.clone());
      }
      if (!this.meshyRightHand && /mixamorigRightHand$|hand[._-]?r$|right.*hand/i.test(o.name)) {
        this.meshyRightHand = o;
      }
      if (!this.meshyLeftHand && /mixamorigLeftHand$|hand[._-]?l$|left.*hand/i.test(o.name)) {
        this.meshyLeftHand = o;
      }
    });

    if (this.meshyRightHand) {
      this.meshyRightHand.updateWorldMatrix(true, false);
      const handScale = new THREE.Vector3().setFromMatrixScale(this.meshyRightHand.matrixWorld).y;
      const safeScale = Number.isFinite(handScale) && handScale > 1e-4 ? handScale : 1;
      const rIdx = this.meshyBones.get('mixamorigRightHandIndex1');
      if (rIdx) {
        const idxDist = rIdx.position.length();
        this.meshyPalmLocalY = THREE.MathUtils.clamp(idxDist * 0.55, 0.035, 6.0);
      } else {
        this.meshyPalmLocalY = THREE.MathUtils.clamp(0.052 / safeScale, 0.035, 6.0);
      }
    }

    this.mixer = new THREE.AnimationMixer(charRoot);
    for (const clip of meshy.animations) {
      this.clips.set(clip.name, clip);
    }
    this.playLoopClip(1.0, 'idle');

    // Attach weaponMount directly to root so exact dynamic two-hand alignment
    // between mixamorigRightHand and mixamorigLeftHand stays distortion-free.
    this.weaponMount.scale.set(1, 1, 1);
    this.weaponMount.add(this.weaponRecoilGroup);
    this.weaponMount.position.set(0.32, 1.18, -0.35);
    this.root.add(this.weaponMount);
    this.buildAndMountWeapon(weaponId, brickBuilder);
    this.alignMeshyWeaponToHands();
  }

  private solveTwoBoneArmWorld(
    upperArm: THREE.Object3D,
    upperName: string,
    foreArm: THREE.Object3D,
    foreName: string,
    hand: THREE.Object3D,
    targetWorld: THREE.Vector3,
    poleWorld: THREE.Vector3,
  ): void {
    if (!upperArm.parent || !foreArm.parent) return;
    this.saveMeshyBoneQuat(upperName);
    this.saveMeshyBoneQuat(foreName);

    hand.updateWorldMatrix(true, false);
    upperArm.getWorldPosition(this.ikPosA);
    foreArm.getWorldPosition(this.ikPosB);
    hand.getWorldPosition(this.ikPosC);

    const len1 = this.ikPosA.distanceTo(this.ikPosB);
    const len2 = this.ikPosB.distanceTo(this.ikPosC);
    if (len1 < 1e-4 || len2 < 1e-4) return;

    this.ikToTarget.copy(targetWorld).sub(this.ikPosA);
    const maxReach = (len1 + len2) * 0.992;
    const minReach = Math.abs(len1 - len2) + 0.02;
    const dist = THREE.MathUtils.clamp(this.ikToTarget.length(), minReach, maxReach);
    if (this.ikToTarget.lengthSq() < 1e-8) return;
    this.ikToTarget.normalize();

    const cosAlpha = THREE.MathUtils.clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    this.ikBendDir.copy(poleWorld).sub(this.ikPosA);
    this.ikBendDir.addScaledVector(this.ikToTarget, -this.ikBendDir.dot(this.ikToTarget));
    if (this.ikBendDir.lengthSq() < 1e-6) {
      this.ikBendDir.set(0, -1, 0);
    }
    this.ikBendDir.normalize();

    this.ikDesiredElbow
      .copy(this.ikPosA)
      .addScaledVector(this.ikToTarget, len1 * cosAlpha)
      .addScaledVector(this.ikBendDir, len1 * sinAlpha);
    this.ikDesiredHand.copy(this.ikPosA).addScaledVector(this.ikToTarget, dist);

    // 1. Swing upperArm in parent-local space toward desired elbow.
    this.tmpVecA.copy(this.ikPosB).sub(this.ikPosA);
    this.tmpVecB.copy(this.ikDesiredElbow).sub(this.ikPosA);
    if (this.setDeltaBetweenUnitVectors(this.tmpVecA, this.tmpVecB, this.tmpDeltaQ)) {
      upperArm.parent.getWorldQuaternion(this.tmpParentWorldQ);
      this.tmpRootWorldQInv.copy(this.tmpParentWorldQ).invert();
      this.tmpLocalPreQ.copy(this.tmpRootWorldQInv).multiply(this.tmpDeltaQ).multiply(this.tmpParentWorldQ);
      upperArm.quaternion.premultiply(this.tmpLocalPreQ);
    }

    // 2. Recompute foreArm -> hand and swing foreArm toward desired hand.
    hand.updateWorldMatrix(true, false);
    foreArm.getWorldPosition(this.ikPosB);
    hand.getWorldPosition(this.ikPosC);
    this.tmpVecA.copy(this.ikPosC).sub(this.ikPosB);
    this.tmpVecB.copy(this.ikDesiredHand).sub(this.ikPosB);
    if (this.setDeltaBetweenUnitVectors(this.tmpVecA, this.tmpVecB, this.tmpDeltaQ)) {
      foreArm.parent.getWorldQuaternion(this.tmpParentWorldQ);
      this.tmpRootWorldQInv.copy(this.tmpParentWorldQ).invert();
      this.tmpLocalPreQ.copy(this.tmpRootWorldQInv).multiply(this.tmpDeltaQ).multiply(this.tmpParentWorldQ);
      foreArm.quaternion.premultiply(this.tmpLocalPreQ);
    }
  }

  private isPistolEquipped(): boolean {
    return WEAPON_STATS[this.weaponId].category === 'pistol';
  }

  private isPistolClipActive(): boolean {
    return this.currentClipName.startsWith('pistol_');
  }

  private applyMeshyPistolGrip(aimPitch = 0): void {
    if (!this.isMeshy || !this.weaponMount.visible || !this.isPistolEquipped()) return;
    const spine2 = this.meshyBones.get('mixamorigSpine2');
    const rArm = this.meshyBones.get('mixamorigRightArm');
    const rFore = this.meshyBones.get('mixamorigRightForeArm');
    const rHand = this.meshyBones.get('mixamorigRightHand');
    const lArm = this.meshyBones.get('mixamorigLeftArm');
    const lFore = this.meshyBones.get('mixamorigLeftForeArm');
    const lHand = this.meshyBones.get('mixamorigLeftHand');
    if (!spine2 || !rArm || !rFore || !rHand || !lArm || !lFore || !lHand) return;

    spine2.updateWorldMatrix(true, false);
    spine2.getWorldPosition(this.ikChestLocal);
    this.root.worldToLocal(this.ikChestLocal);

    if (this.isPistolClipActive()) {
      // Keep the authentic Mixamo right shooting arm untouched; pull only left support arm beside/under rHand.
      // Anatomical hand orientation is applied right after weapon alignment in alignMeshyWeaponToHands().
      rHand.updateWorldMatrix(true, false);
      this.tmpVecA.set(0, 0, 0);
      rHand.getWorldPosition(this.tmpVecA);
      this.root.worldToLocal(this.tmpVecA);
      this.ikTargetWorld.set(this.tmpVecA.x - 0.032, this.tmpVecA.y - 0.012, this.tmpVecA.z - 0.022);
      this.root.localToWorld(this.ikTargetWorld);
      this.ikPoleWorld.set(-0.28, this.ikChestLocal.y - 0.28, this.ikChestLocal.z - 0.04);
      this.root.localToWorld(this.ikPoleWorld);
      this.solveTwoBoneArmWorld(lArm, 'mixamorigLeftArm', lFore, 'mixamorigLeftForeArm', lHand, this.ikTargetWorld, this.ikPoleWorld);
      return;
    }

    const fwdDist = 0.28;
    const dy = Math.sin(aimPitch) * fwdDist - 0.04;
    const dz = -Math.cos(aimPitch) * fwdDist;

    // Right dominant shooting hand
    this.ikTargetWorld.set(0.035, this.ikChestLocal.y + dy, this.ikChestLocal.z + dz);
    this.root.localToWorld(this.ikTargetWorld);
    this.ikPoleWorld.set(0.28, this.ikChestLocal.y - 0.28, this.ikChestLocal.z - 0.04);
    this.root.localToWorld(this.ikPoleWorld);
    this.solveTwoBoneArmWorld(rArm, 'mixamorigRightArm', rFore, 'mixamorigRightForeArm', rHand, this.ikTargetWorld, this.ikPoleWorld);

    // Left support cup hand tucked neatly beside/under the right grip
    this.ikTargetWorld.set(-0.005, this.ikChestLocal.y + dy - 0.012, this.ikChestLocal.z + dz - 0.01);
    this.root.localToWorld(this.ikTargetWorld);
    this.ikPoleWorld.set(-0.28, this.ikChestLocal.y - 0.28, this.ikChestLocal.z - 0.04);
    this.root.localToWorld(this.ikPoleWorld);
    this.solveTwoBoneArmWorld(lArm, 'mixamorigLeftArm', lFore, 'mixamorigLeftForeArm', lHand, this.ikTargetWorld, this.ikPoleWorld);
  }

  /**
   * Smoothly twists forearm (55% of pronation/supination roll) and finishes at the wrist
   * so V2 gloved hands always hold handles/handguards palm-inward, thumb-up with zero candy-wrapper twist.
   */
  private orientMeshyHandAnatomical(
    foreArm: THREE.Object3D,
    foreName: string,
    hand: THREE.Object3D,
    handName: string,
    localBasisQ: THREE.Quaternion,
    targetBasisW: THREE.Quaternion,
    maxWristAngleRad = 0.92,
  ): void {
    if (!foreArm.parent || !hand.parent) return;
    foreArm.updateWorldMatrix(true, false);
    hand.updateWorldMatrix(true, false);

    hand.getWorldPosition(this.ikPosC);
    foreArm.getWorldPosition(this.ikPosB);
    this.tmpForeAxis.copy(this.ikPosC).sub(this.ikPosB);
    if (this.tmpForeAxis.lengthSq() < 1e-6) return;
    this.tmpForeAxis.normalize();

    hand.getWorldQuaternion(this.tmpBoneWorldQ);
    this.tmpHandBasisW.copy(this.tmpBoneWorldQ).multiply(localBasisQ);
    this.tmpDeltaQ.copy(targetBasisW).multiply(this.tmpHandBasisW.invert());
    if (this.tmpDeltaQ.w < 0) {
      this.tmpDeltaQ.set(-this.tmpDeltaQ.x, -this.tmpDeltaQ.y, -this.tmpDeltaQ.z, -this.tmpDeltaQ.w);
    }

    // Swing-twist decomposition: extract twist around forearm axis and share 55% onto foreArm (clamped ±55°).
    const dot =
      this.tmpDeltaQ.x * this.tmpForeAxis.x +
      this.tmpDeltaQ.y * this.tmpForeAxis.y +
      this.tmpDeltaQ.z * this.tmpForeAxis.z;
    this.tmpHandTwistQ.set(
      this.tmpForeAxis.x * dot,
      this.tmpForeAxis.y * dot,
      this.tmpForeAxis.z * dot,
      this.tmpDeltaQ.w,
    );
    const twistLen = this.tmpHandTwistQ.length();
    if (twistLen > 1e-5) {
      this.tmpHandTwistQ.normalize();
      if (this.tmpHandTwistQ.w < 0) {
        this.tmpHandTwistQ.set(-this.tmpHandTwistQ.x, -this.tmpHandTwistQ.y, -this.tmpHandTwistQ.z, -this.tmpHandTwistQ.w);
      }
      const twistAng = 2 * Math.acos(THREE.MathUtils.clamp(this.tmpHandTwistQ.w, -1, 1));
      const clampedTwist = Math.min(twistAng, 0.96) * 0.55;
      if (twistAng > 1e-4 && clampedTwist > 1e-4) {
        this.tmpHalfQ.setFromAxisAngle(
          this.tmpForeAxis,
          dot >= 0 ? clampedTwist : -clampedTwist,
        );
        this.saveMeshyBoneQuat(foreName);
        foreArm.parent.getWorldQuaternion(this.tmpParentWorldQ);
        this.tmpRootWorldQInv.copy(this.tmpParentWorldQ).invert();
        this.tmpLocalPreQ.copy(this.tmpRootWorldQInv).multiply(this.tmpHalfQ).multiply(this.tmpParentWorldQ);
        foreArm.quaternion.premultiply(this.tmpLocalPreQ);
      }
    }

    // Apply clamped remaining orientation at the wrist so palm & thumb lock cleanly onto the weapon grip.
    hand.updateWorldMatrix(true, false);
    hand.getWorldQuaternion(this.tmpBoneWorldQ);
    this.tmpHandBasisW.copy(this.tmpBoneWorldQ).multiply(localBasisQ);
    this.tmpDeltaQ.copy(targetBasisW).multiply(this.tmpHandBasisW.invert());
    if (this.tmpDeltaQ.w < 0) {
      this.tmpDeltaQ.set(-this.tmpDeltaQ.x, -this.tmpDeltaQ.y, -this.tmpDeltaQ.z, -this.tmpDeltaQ.w);
    }
    const remAng = 2 * Math.acos(THREE.MathUtils.clamp(this.tmpDeltaQ.w, -1, 1));
    if (remAng > 1e-4) {
      const frac = Math.min(1, maxWristAngleRad / remAng);
      this.tmpHalfQ.identity().slerp(this.tmpDeltaQ, frac);
      this.saveMeshyBoneQuat(handName);
      hand.parent.getWorldQuaternion(this.tmpParentWorldQ);
      this.tmpRootWorldQInv.copy(this.tmpParentWorldQ).invert();
      this.tmpLocalPreQ.copy(this.tmpRootWorldQInv).multiply(this.tmpHalfQ).multiply(this.tmpParentWorldQ);
      hand.quaternion.premultiply(this.tmpLocalPreQ);
    }
  }

  /**
   * Aligns the equipped brick weapon directly between right and left Mixamo palms
   * in root-local space, snaps the left hand onto the weapon's exact foregrip/handguard,
   * and anatomically orients both hands/forearms onto every firearm's grip.
   */
  private alignMeshyWeaponToHands(): void {
    if (!this.isMeshy || !this.meshyRightHand || !this.weaponMount.visible) return;
    this.meshyRightHand.updateWorldMatrix(true, false);
    this.tmpInvRoot.copy(this.root.matrixWorld).invert();

    this.tmpPalmR
      .set(0, this.meshyPalmLocalY, 0)
      .applyMatrix4(this.meshyRightHand.matrixWorld)
      .applyMatrix4(this.tmpInvRoot);

    const bp = WEAPON_BLUEPRINTS[this.weaponId];
    const ws = bp.worldScale;
    const isPistol = WEAPON_STATS[this.weaponId].category === 'pistol';
    const rFore = this.meshyBones.get('mixamorigRightForeArm');
    const lArm = this.meshyBones.get('mixamorigLeftArm');
    const lFore = this.meshyBones.get('mixamorigLeftForeArm');
    const lHand = this.meshyLeftHand;

    // Lower the dominant arm from the shoulder. The support arm follows the final grip
    // through IK. Keep the two original palm samples for the clip's barrel direction.
    const rArm = this.meshyBones.get('mixamorigRightArm');
    const showcase = this.showcasePose !== 'combat' && !!(rArm && rFore && lArm && lFore && lHand);
    if (showcase) {
      this.tmpHalfQ.setFromAxisAngle(this.axisX, isPistol ? -0.32 : -0.20);
      this.rotateMeshyBoneInRootSpace(rArm, 'mixamorigRightArm', this.tmpHalfQ);
    }

    const snapWeaponToPalmR = (yMult: number, zMult: number): void => {
      this.meshyRightHand!.updateWorldMatrix(true, false);
      this.tmpInvRoot.copy(this.root.matrixWorld).invert();
      this.tmpPalmR
        .set(0, this.meshyPalmLocalY, 0)
        .applyMatrix4(this.meshyRightHand!.matrixWorld)
        .applyMatrix4(this.tmpInvRoot);
      // Offset the palm toward the outside of the grip to leave space for the curled fingers.
      this.tmpGripOffset
        .set(bp.handRightLocal.x * ws * (showcase ? 1.10 : 0.85), bp.handRightLocal.y * ws * yMult, bp.handRightLocal.z * ws * zMult)
        .applyQuaternion(this.weaponMount.quaternion);
      this.weaponMount.position.copy(this.tmpPalmR).sub(this.tmpGripOffset);
    };

    const applyAnatomicalGrips = (): void => {
      if (!rFore || !lFore || !lHand) return;
      this.weaponMount.updateWorldMatrix(true, false);
      this.weaponMount.getWorldQuaternion(this.tmpWeaponWorldQ);

      // Right dominant hand (all 10 weapons): palm faces weapon -X, thumb +Y, fingers forward -Z.
      this.tmpHandX.set(-1, 0, 0).applyQuaternion(this.tmpWeaponWorldQ).normalize();
      this.tmpHandY.set(0, 1, 0).applyQuaternion(this.tmpWeaponWorldQ).normalize();
      this.tmpHandZ.set(0, 0, -1).applyQuaternion(this.tmpWeaponWorldQ).normalize();
      this.tmpHandBasisMat.makeBasis(this.tmpHandX, this.tmpHandY, this.tmpHandZ);
      this.tmpTargetBasisW.setFromRotationMatrix(this.tmpHandBasisMat);
      this.orientMeshyHandAnatomical(
        rFore,
        'mixamorigRightForeArm',
        this.meshyRightHand!,
        'mixamorigRightHand',
        this.meshyRightHandBasisLocalQ,
        this.tmpTargetBasisW,
      );

      // Left support hand: cups pistol grip vertically, cradles rifle/SMG/shotgun/sniper handguard underneath.
      if (isPistol) {
        // Negated palm target (-1,0,0) matches negated palmL local basis so det = +1.
        this.tmpHandX.set(-1, 0, 0).applyQuaternion(this.tmpWeaponWorldQ).normalize();
        this.tmpHandY.set(0, 1, 0).applyQuaternion(this.tmpWeaponWorldQ).normalize();
        this.tmpHandZ.set(0, 0, -1).applyQuaternion(this.tmpWeaponWorldQ).normalize();
      } else if (showcase) {
        // The glove wraps around the side of the guard, with the thumb alongside the barrel.
        this.tmpHandX.set(-0.88, -0.47, 0).applyQuaternion(this.tmpWeaponWorldQ).normalize();
        this.tmpHandY.set(-0.38, 0.71, -0.58).applyQuaternion(this.tmpWeaponWorldQ).normalize();
        this.tmpHandZ.crossVectors(this.tmpHandX, this.tmpHandY).normalize();
        this.tmpHandY.crossVectors(this.tmpHandZ, this.tmpHandX).normalize();
      } else {
        // Cradle handguard from below-left: palm faces (+0.50, +0.86, 0), negated = (-0.50, -0.86, 0).
        this.tmpHandX.set(-0.50, -0.86, 0).applyQuaternion(this.tmpWeaponWorldQ).normalize();
        this.tmpHandY.set(-0.50, 0.29, -0.82).applyQuaternion(this.tmpWeaponWorldQ).normalize();
        this.tmpHandZ.crossVectors(this.tmpHandX, this.tmpHandY).normalize();
        this.tmpHandY.crossVectors(this.tmpHandZ, this.tmpHandX).normalize();
      }
      this.tmpHandBasisMat.makeBasis(this.tmpHandX, this.tmpHandY, this.tmpHandZ);
      this.tmpTargetBasisW.setFromRotationMatrix(this.tmpHandBasisMat);
      this.orientMeshyHandAnatomical(
        lFore,
        'mixamorigLeftForeArm',
        lHand,
        'mixamorigLeftHand',
        this.meshyLeftHandBasisLocalQ,
        this.tmpTargetBasisW,
      );
      if (showcase) {
        // This Mixamo rig uses the index chain for all four gloved fingers.
        this.poseGloveJoint('mixamorigRightHandIndex1', 0.20, 0.14, -1);
        this.poseGloveJoint('mixamorigRightHandIndex2', -0.8, 0, -0.6);
        this.poseGloveJoint('mixamorigRightHandIndex3', -0.88, 0, 0.45);
        if (!isPistol) {
          this.poseGloveJoint('mixamorigLeftHandIndex1', 0.9, -0.25, -0.36);
          this.poseGloveJoint('mixamorigLeftHandIndex2', 0.6, 0.8, 0);
          this.poseGloveJoint('mixamorigLeftHandIndex3', -0.42, 0.9, 0);
          this.poseGloveJoint('mixamorigLeftHandThumb1', 0, 0.95, -0.3);
        }
      }
    };

    // Seat the palm below and behind the foregrip so the curled fingertips rest on it.
    const seatSupportWrist = (): void => {
      if (!lArm || !lFore || !lHand) return;
      this.weaponMount.updateWorldMatrix(true, false);
      this.ikTargetWorld.set(
        bp.handLeftLocal.x * ws - (showcase ? 0.014 : isPistol ? 0.009 : 0),
        bp.handLeftLocal.y * ws - (isPistol ? 0.044 : showcase ? 0.04 : 0.025),
        bp.handLeftLocal.z * ws + (isPistol ? 0.056 : 0.042),
      );
      this.ikTargetWorld.applyMatrix4(this.weaponMount.matrixWorld);
      // Aim left wrist behind palm target along hand->wrist offset so palm center lands on foregrip.
      const spine2 = this.meshyBones.get('mixamorigSpine2');
      if (spine2) {
        spine2.updateWorldMatrix(true, false);
        spine2.getWorldPosition(this.ikChestLocal);
        this.root.worldToLocal(this.ikChestLocal);
        this.ikPoleWorld.set(-0.34, this.ikChestLocal.y - 0.30, this.ikChestLocal.z - 0.06);
      } else {
        this.ikPoleWorld.set(-0.34, 1.0, 0.0);
      }
      this.root.localToWorld(this.ikPoleWorld);
      this.solveTwoBoneArmWorld(
        lArm,
        'mixamorigLeftArm',
        lFore,
        'mixamorigLeftForeArm',
        lHand,
        this.ikTargetWorld,
        this.ikPoleWorld,
      );
    };

    if (isPistol) {
      // Compact two-handed Weaver pistol stance aims straight forward along root -Z (+ smoothed pitch),
      // seated solidly inside the right hand palm with left hand cupping the grip.
      this.tmpEuler.set(this.showcasePose === 'combat' ? this.smoothedAimPitch : showcase ? -0.15 : 0, 0, 0, 'YXZ');
      this.weaponMount.quaternion.setFromEuler(this.tmpEuler);
      snapWeaponToPalmR(1.42, 0.80);
      seatSupportWrist();
      applyAnatomicalGrips();
      snapWeaponToPalmR(1.42, 0.80);
      return;
    }

    if (lHand) {
      lHand.updateWorldMatrix(true, false);
      this.tmpPalmL
        .set(0, this.meshyPalmLocalY, 0)
        .applyMatrix4(lHand.matrixWorld)
        .applyMatrix4(this.tmpInvRoot);

      const gripToForeY = (bp.handLeftLocal.y - bp.handRightLocal.y) * ws;

      this.tmpDir.set(
        this.tmpPalmL.x - this.tmpPalmR.x,
        this.tmpPalmL.y - gripToForeY - this.tmpPalmR.y,
        this.tmpPalmL.z - this.tmpPalmR.z,
      );

      if (this.tmpDir.lengthSq() > 1e-4) {
        this.tmpDir.normalize();
        this.tmpZ.copy(this.tmpDir).negate();
        this.tmpX.crossVectors(this.worldUp, this.tmpZ);
        if (this.tmpX.lengthSq() < 1e-4) {
          this.tmpX.set(1, 0, 0);
        } else {
          this.tmpX.normalize();
        }
        this.tmpY.crossVectors(this.tmpZ, this.tmpX).normalize();
        this.tmpBasis.makeBasis(this.tmpX, this.tmpY, this.tmpZ);
        this.weaponMount.quaternion.setFromRotationMatrix(this.tmpBasis);
        if (showcase) {
          this.tmpQuat.setFromAxisAngle(this.axisX, -0.16);
          this.weaponMount.quaternion.multiply(this.tmpQuat);
        }

        snapWeaponToPalmR(1.0, 1.0);

        seatSupportWrist();

        applyAnatomicalGrips();
        snapWeaponToPalmR(1.0, 1.0);
        return;
      }
    }

    this.weaponMount.position.copy(this.tmpPalmR);
    this.weaponMount.quaternion.identity();
  }

  private poseGloveJoint(name: string, x: number, y: number, z: number): void {
    const joint = this.meshyBones.get(name);
    const child = joint?.children[0];
    if (!joint || !child) return;
    joint.getWorldQuaternion(this.tmpBoneWorldQ);
    this.tmpVecA.copy(child.position).normalize();
    this.tmpVecB.set(x, y, z).normalize().applyQuaternion(this.tmpWeaponWorldQ).applyQuaternion(this.tmpBoneWorldQ.invert());
    this.tmpDeltaQ.setFromUnitVectors(this.tmpVecA, this.tmpVecB);
    this.saveMeshyBoneQuat(name);
    joint.quaternion.multiply(this.tmpHalfQ.identity().rotateTowards(this.tmpDeltaQ, 0.56));
  }

  private buildSkeletalTrooper(
    ual: { scene: THREE.Object3D; animations: THREE.AnimationClip[] },
    weaponId: WeaponId,
    brickBuilder: BrickBuilder,
    palette: PlasticPalette,
  ): void {
    this.isSkeletal = true;
    const charRoot = ual.scene;
    charRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(charRoot);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = 1.82 / Math.max(0.1, size.y);
    const invScale = 1 / scale;
    charRoot.scale.setScalar(scale);
    charRoot.position.y = -box.min.y * scale;
    charRoot.rotation.y = Math.PI;
    this.root.add(charRoot);

    let headBone: THREE.Object3D | null = null;
    let spineBone: THREE.Object3D | null = null;
    let handBone: THREE.Object3D | null = null;

    charRoot.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material && !Array.isArray(mesh.material)) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (!this.flashMaterials.some((entry) => entry.mat === mat)) {
          this.flashMaterials.push({
            mat,
            baseEmissiveHex: mat.emissive ? mat.emissive.getHex() : 0x000000,
            baseEmissiveIntensity: mat.emissiveIntensity ?? 0,
          });
        }
      }
      if (!headBone && /DEF-head$|\bhead\b/i.test(o.name)) {
        headBone = o;
      }
      if (!spineBone && /DEF-spine\.003$|chest|upperchest/i.test(o.name)) {
        spineBone = o;
      }
      if (!handBone && /hand[._-]?r$|right.*hand/i.test(o.name)) {
        handBone = o;
      }
    });

    this.attachSkeletalArmor(headBone, spineBone, invScale, palette);

    this.mixer = new THREE.AnimationMixer(charRoot);
    for (const clip of ual.animations) {
      this.clips.set(clip.name, clip);
    }
    this.playLoopClip(1.0, 'Pistol_Idle_Loop', 'Idle_Loop');

    this.weaponMount.scale.setScalar(invScale);
    this.weaponMount.add(this.weaponRecoilGroup);
    if (handBone) {
      this.weaponMount.rotation.set(Math.PI * 0.5, Math.PI, 0);
      (handBone as THREE.Object3D).add(this.weaponMount);
    } else {
      this.weaponMount.position.set(0.32, 1.15, -0.35);
      this.root.add(this.weaponMount);
    }
    this.buildAndMountWeapon(weaponId, brickBuilder);
  }

  private buildModularBrickTrooper(weaponId: WeaponId, brickBuilder: BrickBuilder): void {
    const shared = getSharedTrooperMats();
    const undersuitMat = shared.undersuit;
    const harnessMat = shared.harness;
    const buckleMat = shared.buckle;
    const skinMat = shared.skin;

    const armorMat = this.sharedArmor ? shared.armor[this.team] : shared.armor[this.team].clone();
    const trimMat = this.sharedArmor ? shared.trim[this.team] : shared.trim[this.team].clone();

    if (!this.sharedArmor) {
      this.ownedMaterials.push(armorMat, trimMat);
      this.flashMaterials.push(
        {
          mat: armorMat,
          baseEmissiveHex: armorMat.emissive.getHex(),
          baseEmissiveIntensity: armorMat.emissiveIntensity,
        },
        {
          mat: trimMat,
          baseEmissiveHex: trimMat.emissive.getHex(),
          baseEmissiveIntensity: trimMat.emissiveIntensity,
        },
      );
    }

    const addBox = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0,
      castShadow = true,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(sharedRoundedBox(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // ==================== LEGS (Hip pivot y = 0.78) ====================
    const buildLeg = (pivot: THREE.Group, hipX: number, hasHolster: boolean): void => {
      pivot.position.set(hipX, 0.78, 0);
      const studs = new StudCollector();

      // Charcoal tactical thigh & shin
      addBox(pivot, 0.24, 0.38, 0.25, undersuitMat, 0, -0.19, 0);
      addBox(pivot, 0.22, 0.34, 0.23, undersuitMat, 0, -0.5, 0);

      // Thigh side utility pouch or holster + straps
      if (hasHolster) {
        addBox(pivot, 0.08, 0.2, 0.14, trimMat, -0.14, -0.18, 0.01);
        addBox(pivot, 0.26, 0.04, 0.27, harnessMat, 0, -0.13, 0, 0, 0, 0, false);
        addBox(pivot, 0.26, 0.04, 0.27, harnessMat, 0, -0.24, 0, 0, 0, 0, false);
      } else {
        addBox(pivot, 0.06, 0.15, 0.15, harnessMat, 0.13, -0.21, 0);
      }

      // Studded team-color knee pad (2x2 front studs!)
      addBox(pivot, 0.21, 0.16, 0.09, armorMat, 0, -0.37, -0.13);
      addBox(pivot, 0.23, 0.045, 0.08, trimMat, 0, -0.37, -0.115, 0, 0, 0, false);
      studs.addGridFront(armorMat, 0, -0.37, -0.175, 2, 2, 0.08, 0.075, 0.85);

      // Shin guard plate
      addBox(pivot, 0.2, 0.2, 0.06, armorMat, 0, -0.55, -0.115);

      // Chunky combat boot (ankle + sole + toe cap)
      addBox(pivot, 0.23, 0.16, 0.26, harnessMat, 0, -0.68, -0.01);
      addBox(pivot, 0.22, 0.11, 0.15, trimMat, 0, -0.71, -0.14);
      addBox(pivot, 0.245, 0.06, 0.38, undersuitMat, 0, -0.75, -0.05);

      this.studCount += studs.flushInto(pivot);
    };
    buildLeg(this.leftLeg, -0.165, false);
    buildLeg(this.rightLeg, 0.165, true);

    // ==================== PELVIS & TORSO ====================
    this.torsoGroup.position.set(0, 0.78, 0);
    const torsoStuds = new StudCollector();

    // Pelvis + waist undersuit
    addBox(this.torsoGroup, 0.56, 0.16, 0.32, undersuitMat, 0, 0.0, 0);
    // Tactical belt + metallic buckle + side hip ammo pouches
    addBox(this.torsoGroup, 0.61, 0.085, 0.37, harnessMat, 0, 0.09, 0);
    addBox(this.torsoGroup, 0.11, 0.07, 0.05, buckleMat, 0, 0.09, -0.195, 0, 0, 0, false);
    addBox(this.torsoGroup, 0.11, 0.13, 0.09, armorMat, -0.22, 0.09, -0.195);
    addBox(this.torsoGroup, 0.11, 0.13, 0.09, armorMat, 0.22, 0.09, -0.195);
    addBox(this.torsoGroup, 0.09, 0.13, 0.12, trimMat, -0.31, 0.09, 0);
    addBox(this.torsoGroup, 0.09, 0.13, 0.12, trimMat, 0.31, 0.09, 0);

    // Undersuit torso core + collar
    addBox(this.torsoGroup, 0.56, 0.52, 0.31, undersuitMat, 0, 0.34, 0);
    addBox(this.torsoGroup, 0.28, 0.12, 0.28, undersuitMat, 0, 0.62, 0, 0, 0, 0, false);

    // Layered modular team chest vest
    addBox(this.torsoGroup, 0.62, 0.44, 0.39, armorMat, 0, 0.37, 0);
    // Upper chest sternum plate + shoulder straps
    addBox(this.torsoGroup, 0.42, 0.19, 0.08, trimMat, 0, 0.48, -0.2);
    addBox(this.torsoGroup, 0.12, 0.09, 0.42, trimMat, -0.19, 0.59, 0, 0, 0, 0, false);
    addBox(this.torsoGroup, 0.12, 0.09, 0.42, trimMat, 0.19, 0.59, 0, 0, 0, 0, false);
    // Subtle glowing team indicator bar on chest
    addBox(this.torsoGroup, 0.14, 0.032, 0.03, this.visorMat, 0, 0.51, -0.245, 0, 0, 0, false);

    // 3 modular studded front ammo pouches
    for (const px of [-0.175, 0, 0.175]) {
      addBox(this.torsoGroup, 0.145, 0.17, 0.095, armorMat, px, 0.27, -0.215);
      addBox(this.torsoGroup, 0.145, 0.05, 0.1, trimMat, px, 0.34, -0.22, 0, 0, 0, false);
      torsoStuds.addGridFront(armorMat, px, 0.245, -0.265, 2, 1, 0.068, 0.06, 0.72);
    }
    // Chest top-front studs
    torsoStuds.addGridFront(armorMat, 0, 0.44, -0.245, 2, 1, 0.24, 0.06, 0.75);

    // Studded modular backpack + glowing vertical team bar
    addBox(this.torsoGroup, 0.42, 0.38, 0.17, armorMat, 0, 0.38, 0.25);
    addBox(this.torsoGroup, 0.34, 0.08, 0.08, trimMat, 0, 0.53, 0.31);
    addBox(this.torsoGroup, 0.075, 0.22, 0.03, this.visorMat, 0, 0.37, 0.34, 0, 0, 0, false);
    torsoStuds.add(armorMat, -0.11, 0.43, 0.335, Math.PI * 0.5, 0, 0, 0.85);
    torsoStuds.add(armorMat, 0.11, 0.43, 0.335, Math.PI * 0.5, 0, 0, 0.85);
    torsoStuds.add(armorMat, -0.11, 0.31, 0.335, Math.PI * 0.5, 0, 0, 0.85);
    torsoStuds.add(armorMat, 0.11, 0.31, 0.335, Math.PI * 0.5, 0, 0, 0.85);

    this.studCount += torsoStuds.flushInto(this.torsoGroup);

    // ==================== HEAD & STUDDED HELMET ====================
    this.headGroup.position.set(0, 0.65, 0);
    const headStuds = new StudCollector();

    // Stylized warm skin face/jaw peek beneath visor (matches Refs 3 & 4!)
    addBox(this.headGroup, 0.29, 0.24, 0.26, skinMat, 0, 0.14, -0.02);
    // Dark neck balaclava / chin strap
    addBox(this.headGroup, 0.32, 0.09, 0.29, harnessMat, 0, 0.04, 0.0);

    // Multi-plate tactical brick helmet shell (team color)
    addBox(this.headGroup, 0.4, 0.2, 0.4, armorMat, 0, 0.25, 0.02);
    addBox(this.headGroup, 0.38, 0.22, 0.14, armorMat, 0, 0.15, 0.15);
    addBox(this.headGroup, 0.42, 0.075, 0.42, trimMat, 0, 0.27, 0.02);
    // Brow rim above visor
    addBox(this.headGroup, 0.36, 0.055, 0.08, trimMat, 0, 0.22, -0.185);
    // Helmet comms side ears
    addBox(this.headGroup, 0.085, 0.16, 0.19, trimMat, -0.22, 0.18, 0.02);
    addBox(this.headGroup, 0.085, 0.16, 0.19, trimMat, 0.22, 0.18, 0.02);
    // 2x2 top studs on helmet crown!
    headStuds.addGridTop(armorMat, 0, 0.355, 0.02, 2, 2, 0.13, 0.13, 0.95);

    // Bright glowing visor bar across eyes (team color)
    addBox(this.headGroup, 0.32, 0.095, 0.07, this.visorMat, 0, 0.165, -0.165, 0, 0, 0, false);

    // Small rear-right tactical antenna
    addBox(this.headGroup, 0.028, 0.18, 0.028, harnessMat, 0.19, 0.33, 0.14, 0, 0, 0, false);
    addBox(this.headGroup, 0.044, 0.044, 0.044, this.visorMat, 0.19, 0.425, 0.14, 0, 0, 0, false);

    this.studCount += headStuds.flushInto(this.headGroup);
    this.torsoGroup.add(this.headGroup);

    // ==================== ARMS & STUDDED PAULDRONS ====================
    const buildArm = (pivot: THREE.Group, side: -1 | 1): void => {
      pivot.position.set(side * 0.4, 0.52, 0);
      const studs = new StudCollector();

      // Angled studded shoulder pauldron (2x2 studs on outer face!)
      const pauldronTilt = -side * 0.22;
      addBox(pivot, 0.22, 0.24, 0.31, armorMat, side * 0.04, -0.02, 0, 0, 0, pauldronTilt);
      addBox(pivot, 0.23, 0.055, 0.32, trimMat, side * 0.04, 0.07, 0, 0, 0, pauldronTilt, false);
      studs.addGridSide(armorMat, side * 0.155, -0.025, 0, 2, 2, 0.11, 0.095, side, 0.85);

      // Charcoal upper sleeve + elbow joint
      addBox(pivot, 0.18, 0.25, 0.19, undersuitMat, side * 0.03, -0.16, 0);
      addBox(pivot, 0.17, 0.09, 0.18, harnessMat, side * 0.03, -0.29, 0);

      // Studded team-color forearm bracer
      addBox(pivot, 0.2, 0.22, 0.21, armorMat, side * 0.03, -0.4, 0);
      studs.addGridSide(armorMat, side * 0.135, -0.4, 0, 1, 2, 0.08, 0.085, side, 0.72);

      // Armored matte-black tactical glove
      addBox(pivot, 0.16, 0.13, 0.18, harnessMat, side * 0.03, -0.54, 0);
      addBox(pivot, 0.168, 0.04, 0.09, armorMat, side * 0.03, -0.53, -0.06, 0, 0, 0, false);

      this.studCount += studs.flushInto(pivot);
    };

    buildArm(this.leftArm, -1);
    buildArm(this.rightArm, 1);

    // Weapon anchor attached to right tactical glove with recoil group.
    this.weaponAnchor.position.set(-0.02, -0.52, -0.05);
    this.weaponAnchor.rotation.set(-Math.PI * 0.44, 0, 0);
    this.weaponAnchor.add(this.weaponMount);
    this.weaponMount.add(this.weaponRecoilGroup);
    this.rightArm.add(this.weaponAnchor);
    this.buildAndMountWeapon(weaponId, brickBuilder);

    this.torsoGroup.add(this.leftArm, this.rightArm);
    this.bodyGroup.add(this.leftLeg, this.rightLeg, this.torsoGroup);
    this.root.add(this.bodyGroup);
  }

  private attachSkeletalArmor(
    headBone: THREE.Object3D | null,
    spineBone: THREE.Object3D | null,
    invScale: number,
    palette: PlasticPalette,
  ): void {
    const armorMat = getSharedTrooperMats().armor[this.team];
    const trimMat = palette.get('adConcreteDark');

    if (headBone) {
      const helm = new THREE.Group();
      helm.scale.setScalar(invScale);
      const helmetTop = new THREE.Mesh(sharedRoundedBox(0.26, 0.14, 0.27), armorMat);
      helmetTop.position.set(0, 0.15, 0);
      helmetTop.castShadow = true;
      const visorBar = new THREE.Mesh(sharedRoundedBox(0.21, 0.055, 0.045), this.visorMat);
      visorBar.position.set(0, 0.105, 0.13);
      helm.add(helmetTop, visorBar);
      headBone.add(helm);
    }

    if (spineBone) {
      const rig = new THREE.Group();
      rig.scale.setScalar(invScale);
      const chestPlate = new THREE.Mesh(sharedRoundedBox(0.3, 0.22, 0.1), armorMat);
      chestPlate.position.set(0, 0.05, 0.12);
      const backPack = new THREE.Mesh(sharedRoundedBox(0.24, 0.24, 0.11), trimMat);
      backPack.position.set(0, 0.04, -0.14);
      rig.add(chestPlate, backPack);
      spineBone.add(rig);
    }
  }

  private buildAndMountWeapon(weaponId: WeaponId, brickBuilder: BrickBuilder): void {
    this.weaponRecoilGroup.clear();
    const bp = WEAPON_BLUEPRINTS[weaponId];
    const model = brickBuilder.buildModel(bp.specs, bp.worldScale);
    model.parts.evo2.visible = this.currentEvoLevel >= 2;
    model.parts.evo3.visible = this.currentEvoLevel >= 3;
    model.parts.evo4.visible = this.currentEvoLevel >= 4;
    this.currentEvoParts = { evo2: model.parts.evo2, evo3: model.parts.evo3, evo4: model.parts.evo4 };

    const tip = new THREE.Object3D();
    tip.position.set(bp.muzzleLocal.x, bp.muzzleLocal.y, bp.muzzleLocal.z);
    model.root.add(tip);
    this.glbMuzzleAnchor = tip;
    this.weaponRecoilGroup.add(model.root);
    this.weaponId = weaponId;
  }

  setWeapon(weaponId: WeaponId, brickBuilder: BrickBuilder): void {
    if (weaponId === this.weaponId) return;
    const wasPistol = this.isPistolEquipped();
    this.buildAndMountWeapon(weaponId, brickBuilder);
    if (wasPistol !== this.isPistolEquipped()) {
      this.locoHoldTimer = 0;
    }
  }

  getWeaponId(): WeaponId {
    return this.weaponId;
  }

  setWeaponVisible(visible: boolean): void {
    this.weaponVisiblePref = visible;
    this.weaponMount.visible = visible;
  }

  isWeaponVisible(): boolean {
    return this.weaponMount.visible;
  }

  setShowcasePose(pose: CharacterShowcasePose): void {
    this.showcasePose = pose;
    this.weaponMount.visible = this.weaponVisiblePref;
  }

  triggerPresentationPose(): void {
    this.presentationTimer = this.presentationDuration;
  }

  getPresentationProgress(): number {
    return this.presentationTimer > 0 ? 1 - this.presentationTimer / this.presentationDuration : 1;
  }

  setStageDim(dim: number): void {
    this.stageDim = Math.max(0, Math.min(1, dim));
    if (this.hitFlashTimer > 0) return;
    this.applyBaseMaterialState();
  }

  setNightRimBoost(enabled: boolean): void {
    this.nightRimEnabled = enabled;
    if (this.hitFlashTimer > 0) return;
    this.applyBaseMaterialState();
  }

  isNightRimEnabled(): boolean {
    return this.nightRimEnabled;
  }

  private applyBaseMaterialState(): void {
    const bright = 1 - this.stageDim * 0.74;
    const emBright = 1 - this.stageDim * 0.78;
    const rimHex = this.team === 'red' ? 0xd93829 : 0x1e9be0;
    for (const entry of this.flashMaterials) {
      let baseCol = this.baseColors.get(entry.mat);
      if (!baseCol) {
        baseCol = entry.mat.color.clone();
        this.baseColors.set(entry.mat, baseCol);
      }
      entry.mat.color.setRGB(baseCol.r * bright, baseCol.g * bright, baseCol.b * bright);
      if (this.nightRimEnabled && this.stageDim === 0) {
        if (entry.baseEmissiveHex !== 0) {
          entry.mat.emissive.setHex(entry.baseEmissiveHex);
          entry.mat.emissiveIntensity = Math.max(entry.baseEmissiveIntensity, 0.045);
        } else {
          entry.mat.emissive.setHex(rimHex);
          entry.mat.emissiveIntensity = 0.045;
        }
      } else {
        entry.mat.emissive.setHex(entry.baseEmissiveHex);
        entry.mat.emissiveIntensity = entry.baseEmissiveIntensity * emBright;
      }
    }
    if (!this.isSkeletal) {
      const baseVisor = TEAM_ARMOR_COLORS[this.team].visorIntensity;
      this.visorMat.emissiveIntensity = this.nightRimEnabled ? Math.max(baseVisor, 1.85) : baseVisor;
    }
  }

  getStageDim(): number {
    return this.stageDim;
  }

  private applyMeshyBoneDelta(name: string, rx: number, ry: number, rz: number): void {
    const bone = this.meshyBones.get(name);
    const rest = this.meshyRestQuats.get(name);
    if (!bone || !rest) return;
    this.tmpEuler.set(rx, ry, rz, 'XYZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    bone.quaternion.copy(rest).multiply(this.tmpQuat);
  }

  getTeam(): TeamId {
    return this.team;
  }

  getStudCount(): number {
    return this.studCount;
  }

  private getOrCreateAction(name: string): THREE.AnimationAction | null {
    if (!this.mixer) return null;
    const existing = this.actions.get(name);
    if (existing) return existing;
    const clip = this.clips.get(name);
    if (!clip) return null;
    const act = this.mixer.clipAction(clip);
    this.actions.set(name, act);
    return act;
  }

  getBoundActionCount(): number {
    return this.actions.size;
  }

  private playLoopClip(timeScale = 1.0, ...candidates: string[]): void {
    if (!this.mixer) return;
    for (const name of candidates) {
      const act = this.getOrCreateAction(name);
      if (!act) continue;
      if (this.currentClipName === name) {
        act.setEffectiveTimeScale(timeScale);
        return;
      }
      const prevName = this.currentClipName;
      const prev = this.actions.get(prevName);
      const isDeathTarget = name === 'death' || name === 'Death01';
      for (const [k, a] of this.actions.entries()) {
        if (k === name || a === this.activeOverlay?.action) continue;
        if (!isDeathTarget && (k === 'death' || k === 'Death01')) {
          a.stop();
          continue;
        }
        if (k !== prevName && a.paused) {
          a.stop();
        }
      }
      if (prev && prevName !== 'death' && prevName !== 'Death01') {
        prev.fadeOut(0.18);
        act.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveTimeScale(timeScale).fadeIn(0.18).play();
      } else {
        // First clip on startup (or exiting death) plays directly without fading from bind/corpse pose.
        act.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveTimeScale(timeScale).play();
      }
      this.currentClipName = name;
      return;
    }
  }

  private playOneShotClip(name: string, duration = 0.25, timeScale = 1.0): void {
    if (!this.mixer) return;
    const act = this.getOrCreateAction(name);
    if (!act) return;
    if (this.activeOverlay) {
      this.activeOverlay.action.fadeOut(0.08);
    }
    act.reset().setLoop(THREE.LoopOnce, 1).setEffectiveTimeScale(timeScale);
    act.clampWhenFinished = false;
    act.fadeIn(0.05).play();
    this.activeOverlay = { action: act, remaining: duration };
  }

  private restoreMeshyPostureOverrides(): void {
    if (this.meshyPostureSavedQuats.size === 0) return;
    for (const [name, savedQ] of this.meshyPostureSavedQuats.entries()) {
      const bone = this.meshyBones.get(name);
      if (bone) bone.quaternion.copy(savedQ);
    }
    this.meshyPostureSavedQuats.clear();
  }

  private saveMeshyBoneQuat(name: string): void {
    const bone = this.meshyBones.get(name);
    if (!bone) return;
    if (!this.meshyPostureSavedQuats.has(name)) {
      const index = this.meshyPostureSavedQuats.size;
      const saved = this.postureQuatPool[index] ??= new THREE.Quaternion();
      this.meshyPostureSavedQuats.set(name, saved.copy(bone.quaternion));
    }
  }

  private applyMeshyPostureDelta(name: string, rx: number): void {
    const bone = this.meshyBones.get(name);
    if (!bone) return;
    this.saveMeshyBoneQuat(name);
    this.tmpEuler.set(rx, 0, 0, 'XYZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    bone.quaternion.multiply(this.tmpQuat);
  }

  private rotateMeshyBoneInRootSpace(bone: THREE.Object3D, name: string, qRootDelta: THREE.Quaternion): void {
    if (!bone.parent) return;
    this.saveMeshyBoneQuat(name);
    bone.parent.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(this.tmpRootWorldQ);
    bone.parent.getWorldQuaternion(this.tmpParentWorldQ);
    // T = qParent^-1 * qRoot; localPre = T * qRootDelta * T^-1
    this.tmpLocalPreQ.copy(this.tmpParentWorldQ).invert().multiply(this.tmpRootWorldQ);
    this.tmpBoneInRootQ.copy(this.tmpLocalPreQ).invert();
    this.tmpLocalPreQ.multiply(qRootDelta).multiply(this.tmpBoneInRootQ);
    bone.quaternion.premultiply(this.tmpLocalPreQ);
  }

  private setDeltaBetweenUnitVectors(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Quaternion): boolean {
    if (from.lengthSq() < 1e-6 || to.lengthSq() < 1e-6) {
      out.identity();
      return false;
    }
    this.tmpVecA.copy(from).normalize();
    this.tmpVecB.copy(to).normalize();
    if (this.tmpVecA.dot(this.tmpVecB) < -0.999) {
      out.identity();
      return false;
    }
    out.setFromUnitVectors(this.tmpVecA, this.tmpVecB);
    return true;
  }

  /**
   * Root-space upper-body posture & aim solver for rigged Meshy soldiers.
   * Restores clean mixer quaternions before each update so 1-keyframe tracks never accumulate.
   * Levels spine roll/hunch, aligns rifle palm-to-palm yaw straight forward (-Z), tracks
   * vertical aimPitch, and keeps head gaze & helmet roll level with the horizon.
   */
  private applyMeshyUprightPosture(isRun: boolean, aimPitch = 0, isCrouch = false): void {
    if (this.currentClipName === 'walk_rifle') {
      // Keep the walk cycle, but open the shoulders slightly for the menu camera.
      const s1 = this.meshyBones.get('mixamorigSpine1');
      const s2 = this.meshyBones.get('mixamorigSpine2');
      if (
        s1 &&
        s2 &&
        WEAPON_STATS[this.weaponId].category !== 'pistol' &&
        this.meshyRightHand &&
        this.meshyLeftHand &&
        this.weaponMount.visible
      ) {
        this.meshyRightHand.updateWorldMatrix(true, false);
        this.meshyLeftHand.updateWorldMatrix(true, false);
        this.tmpInvRoot.copy(this.root.matrixWorld).invert();
        this.tmpPalmR.set(0, this.meshyPalmLocalY, 0).applyMatrix4(this.meshyRightHand.matrixWorld).applyMatrix4(this.tmpInvRoot);
        this.tmpPalmL.set(0, this.meshyPalmLocalY, 0).applyMatrix4(this.meshyLeftHand.matrixWorld).applyMatrix4(this.tmpInvRoot);
        const dx = this.tmpPalmL.x - this.tmpPalmR.x;
        const dz = this.tmpPalmL.z - this.tmpPalmR.z;
        if (dx * dx + dz * dz > 1e-4) {
          const curYaw = THREE.MathUtils.clamp(Math.atan2(-dx, -dz), -0.95, 0.95);
          const fixYaw = -curYaw * 0.92 + (this.showcasePose === 'combat' ? 0 : 0.17);
          this.tmpHalfQ.setFromAxisAngle(this.axisY, fixYaw * 0.5);
          this.rotateMeshyBoneInRootSpace(s1, 'mixamorigSpine1', this.tmpHalfQ);
          this.rotateMeshyBoneInRootSpace(s2, 'mixamorigSpine2', this.tmpHalfQ);
        }
      }
      if (this.shootKick > 0.01) {
        this.applyMeshyPostureDelta('mixamorigSpine2', -this.shootKick * 0.06);
      }
      const neck = this.meshyBones.get('mixamorigNeck');
      const head = this.meshyBones.get('mixamorigHead');
      if (this.showcasePose !== 'combat' && neck && head) this.alignMeshyGaze(neck, head, aimPitch);
      return;
    }

    const spine1 = this.meshyBones.get('mixamorigSpine1');
    const spine2 = this.meshyBones.get('mixamorigSpine2');
    const neck = this.meshyBones.get('mixamorigNeck');
    const head = this.meshyBones.get('mixamorigHead');

    // Fallback for simplified mock test rigs without full spine bones.
    if (!spine1 || !spine2 || !neck || !head) {
      this.applyMeshyPostureDelta('mixamorigNeck', -0.2);
      this.applyMeshyPostureDelta('mixamorigHead', -0.2);
      if (isRun) {
        this.applyMeshyPostureDelta('mixamorigSpine1', -0.1);
      }
      if (this.shootKick > 0.01) {
        this.applyMeshyPostureDelta('mixamorigSpine2', -this.shootKick * 0.06);
      }
      return;
    }

    spine2.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(this.tmpRootWorldQ);
    this.tmpRootWorldQInv.copy(this.tmpRootWorldQ).invert();

    // 1. Level spine lateral roll & excessive forward hunch (fixes strafe_right lean & crouch_walk dive).
    spine2.getWorldQuaternion(this.tmpBoneWorldQ);
    this.tmpBoneInRootQ.copy(this.tmpRootWorldQInv).multiply(this.tmpBoneWorldQ);
    const sUpX = this.tmpVecA.set(0, 1, 0).applyQuaternion(this.tmpBoneInRootQ).x;
    const sUpY = this.tmpVecA.y;
    const sUpZ = this.tmpVecA.z;
    const keepZ = isCrouch ? (this.currentClipName === 'crouch_idle' ? 0.55 : 0.25) : isRun ? 0.3 : 0.22;
    this.tmpVecB.set(sUpX * 0.22, Math.max(0.25, sUpY > 0 ? 1 : sUpY + 1), sUpZ * keepZ).normalize();
    if (this.setDeltaBetweenUnitVectors(this.tmpVecA, this.tmpVecB, this.tmpDeltaQ)) {
      this.tmpHalfQ.identity().slerp(this.tmpDeltaQ, 0.5);
      this.rotateMeshyBoneInRootSpace(spine1, 'mixamorigSpine1', this.tmpHalfQ);
      this.rotateMeshyBoneInRootSpace(spine2, 'mixamorigSpine2', this.tmpHalfQ);
    }

    // 2. Align chest yaw so the palm-to-palm weapon line points straight forward (-Z).
    // Skip for compact pistols whose palms cup side-by-side in Weaver stance.
    if (
      WEAPON_STATS[this.weaponId].category !== 'pistol' &&
      this.meshyRightHand &&
      this.meshyLeftHand &&
      this.weaponMount.visible
    ) {
      this.meshyRightHand.updateWorldMatrix(true, false);
      this.meshyLeftHand.updateWorldMatrix(true, false);
      this.tmpInvRoot.copy(this.root.matrixWorld).invert();
      this.tmpPalmR.set(0, this.meshyPalmLocalY, 0).applyMatrix4(this.meshyRightHand.matrixWorld).applyMatrix4(this.tmpInvRoot);
      this.tmpPalmL.set(0, this.meshyPalmLocalY, 0).applyMatrix4(this.meshyLeftHand.matrixWorld).applyMatrix4(this.tmpInvRoot);
      const dx = this.tmpPalmL.x - this.tmpPalmR.x;
      const dz = this.tmpPalmL.z - this.tmpPalmR.z;
      if (dx * dx + dz * dz > 1e-4) {
        const curYaw = THREE.MathUtils.clamp(Math.atan2(-dx, -dz), -0.78, 0.78);
        const fixYaw = -curYaw * 0.85;
        this.tmpHalfQ.setFromAxisAngle(this.axisY, fixYaw * 0.5);
        this.rotateMeshyBoneInRootSpace(spine1, 'mixamorigSpine1', this.tmpHalfQ);
        this.rotateMeshyBoneInRootSpace(spine2, 'mixamorigSpine2', this.tmpHalfQ);
      }
    }

    // 3. Apply vertical aimPitch & shoot recoil kick across spine1 + spine2 (+X pitches -Z up).
    const chestPitch = aimPitch * 0.55 + this.shootKick * 0.07;
    if (Math.abs(chestPitch) > 1e-4) {
      this.tmpHalfQ.setFromAxisAngle(this.axisX, chestPitch * 0.5);
      this.rotateMeshyBoneInRootSpace(spine1, 'mixamorigSpine1', this.tmpHalfQ);
      this.rotateMeshyBoneInRootSpace(spine2, 'mixamorigSpine2', this.tmpHalfQ);
    }

    this.alignMeshyGaze(neck, head, aimPitch);
  }

  private alignMeshyGaze(neck: THREE.Object3D, head: THREE.Object3D, aimPitch: number): void {
    // Aim relative to the character, so dragging the team preview still turns the whole model.
    const showcase = this.showcasePose !== 'combat' && this.meshyBones.has('mixamorigSpine2');
    const gazeYaw = showcase ? (this.showcasePose === 'lobby' ? -0.5 : -0.31) + 0.055 * Math.sin(this.idleTime * 0.86) : 0;
    head.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(this.tmpRootWorldQ);
    this.tmpRootWorldQInv.copy(this.tmpRootWorldQ).invert();
    head.getWorldQuaternion(this.tmpBoneWorldQ);
    this.tmpBoneInRootQ.copy(this.tmpRootWorldQInv).multiply(this.tmpBoneWorldQ);
    // Mixamo head local +Z is face forward.
    this.tmpVecA.set(0, 0, 1).applyQuaternion(this.tmpBoneInRootQ);
    this.tmpVecB.set(-Math.sin(gazeYaw) * Math.cos(aimPitch), Math.sin(aimPitch), -Math.cos(gazeYaw) * Math.cos(aimPitch));
    if (this.setDeltaBetweenUnitVectors(this.tmpVecA, this.tmpVecB, this.tmpDeltaQ)) {
      this.tmpHalfQ.identity().slerp(this.tmpDeltaQ, showcase ? 0.49 : 0.46);
      this.rotateMeshyBoneInRootSpace(neck, 'mixamorigNeck', this.tmpHalfQ);
      this.rotateMeshyBoneInRootSpace(head, 'mixamorigHead', this.tmpHalfQ);
    }

    // 5. Level residual helmet roll against the horizon.
    head.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(this.tmpRootWorldQ);
    this.tmpRootWorldQInv.copy(this.tmpRootWorldQ).invert();
    head.getWorldQuaternion(this.tmpBoneWorldQ);
    this.tmpBoneInRootQ.copy(this.tmpRootWorldQInv).multiply(this.tmpBoneWorldQ);
    this.tmpVecA.set(1, 0, 0).applyQuaternion(this.tmpBoneInRootQ);
    const rollFix = THREE.MathUtils.clamp(this.tmpVecA.y * (showcase ? -0.85 : 0.75), -0.35, 0.35);
    if (Math.abs(rollFix) > 1e-4) {
      this.tmpDeltaQ.setFromAxisAngle(this.axisNegZ, rollFix);
      this.rotateMeshyBoneInRootSpace(head, 'mixamorigHead', this.tmpDeltaQ);
    }
  }

  triggerShoot(): void {
    this.shootKick = 1.0;
    if (!this.isDead && this.isSkeletal) {
      // Avoid full-body rifle shoot overlay fighting moving leg locomotion or pistol stance on Meshy rigs.
      if (this.isMeshy && (this.lastMoveSpeed > 0.65 || this.wasCrouching || this.isPistolEquipped())) return;
      this.playOneShotClip(this.isMeshy ? 'shoot' : 'Pistol_Shoot', this.isMeshy ? 0.22 : 0.16);
    }
  }

  triggerDeath(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.deathProgress = 0;
    this.animState = 'dead';
    if (this.isSkeletal && this.mixer) {
      const prev = this.actions.get(this.currentClipName);
      if (prev) prev.fadeOut(0.1);
      const deathClip = this.isMeshy ? 'death' : 'Death01';
      const d = this.getOrCreateAction(deathClip);
      if (d) {
        d.reset().setLoop(THREE.LoopOnce, 1);
        d.clampWhenFinished = true;
        d.fadeIn(0.08).play();
        this.currentClipName = deathClip;
      }
    }
  }

  resetAlive(): void {
    this.restoreMeshyPostureOverrides();
    this.isDead = false;
    this.deathProgress = 0;
    this.wasCrouching = false;
    this.animState = 'idle';
    this.flinchPitch = 0;
    this.flinchRoll = 0;
    this.shootKick = 0;
    this.landDip = 0;
    this.locoHoldTimer = 0;
    this.smoothedAimPitch = 0;
    this.activeOverlay = null;
    this.root.rotation.set(0, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0);
    this.rightArm.rotation.set(0, 0, 0);
    this.weaponRecoilGroup.position.set(0, 0, 0);
    this.weaponRecoilGroup.rotation.set(0, 0, 0);
    if (this.isSkeletal && this.mixer) {
      this.mixer.stopAllAction();
      this.currentClipName = '';
      if (this.isMeshy) {
        if (this.isPistolEquipped()) {
          this.playLoopClip(1.0, 'pistol_idle', 'idle');
        } else {
          this.playLoopClip(1.0, 'idle');
        }
      } else {
        this.playLoopClip(1.0, 'Pistol_Idle_Loop', 'Idle_Loop');
      }
      this.mixer.update(0.001);
      if (this.isMeshy) {
        this.applyMeshyUprightPosture(false, 0, false);
        this.applyMeshyPistolGrip(0);
        this.alignMeshyWeaponToHands();
      }
    }
  }

  triggerHitFlash(headshot = false): void {
    this.hitFlashTimer = 0.095;
    this.flinchDir = -this.flinchDir;
    this.flinchPitch = headshot ? -0.26 : -0.13;
    this.flinchRoll = this.flinchDir * (headshot ? 0.14 : 0.07);
    if (this.isSkeletal && !this.isMeshy && !this.isDead) {
      this.playOneShotClip(headshot ? 'Hit_Head' : 'Hit_Chest', 0.3);
    }
    for (const entry of this.flashMaterials) {
      entry.mat.emissive.setHex(0xffffff);
      entry.mat.emissiveIntensity = this.isSkeletal ? 0.55 : 1.05;
    }
  }

  setEvolutionVisual(level: WeaponEvolutionLevel): void {
    this.currentEvoLevel = level;
    if (!this.currentEvoParts) return;
    this.currentEvoParts.evo2.visible = level >= 2;
    this.currentEvoParts.evo3.visible = level >= 3;
    this.currentEvoParts.evo4.visible = level >= 4;
  }

  getAnimState(): CharacterAnimState {
    return this.animState;
  }

  getShootKick(): number {
    return this.shootKick;
  }

  getDeathProgress(): number {
    return this.deathProgress;
  }

  isUsingSkeletalRig(): boolean {
    return this.isSkeletal;
  }

  isUsingMeshyRig(): boolean {
    return this.isMeshy;
  }

  getActiveClipName(): string {
    return this.currentClipName;
  }

  updateVisual(
    rawDt: number,
    pos: { x: number; y: number; z: number },
    yaw: number,
    speed: number,
    motion?: CharacterMotionState,
  ): void {
    const dt = Math.min(0.05, Math.max(0, rawDt));
    this.idleTime += dt;
    this.lastMoveSpeed = speed;

    const decay = Math.exp(-dt * 18);
    this.flinchPitch *= decay;
    this.flinchRoll *= decay;
    if (Math.abs(this.flinchPitch) < 1e-4) this.flinchPitch = 0;
    if (Math.abs(this.flinchRoll) < 1e-4) this.flinchRoll = 0;

    this.shootKick *= Math.exp(-dt * 16);
    if (this.shootKick < 1e-3) this.shootKick = 0;

    this.landDip *= Math.exp(-dt * 14);
    if (this.landDip < 1e-4) this.landDip = 0;

    this.weaponRecoilGroup.position.set(0, 0, this.shootKick * 0.08);
    this.weaponRecoilGroup.rotation.set(this.shootKick * 0.24, 0, 0);

    // Showcase poses for rigged Meshy soldiers (Menu JUGAR lobby & EQUIPO spotlight)
    if (this.isMeshy && this.mixer && this.showcasePose !== 'combat') {
      this.updateContactShadow(pos, true, false);
      this.animState = 'idle';
      this.smoothedAimPitch = 0;
      this.locoHoldTimer = 0;
      this.weaponMount.visible = this.weaponVisiblePref;
      if (this.showcasePose === 'team') {
        if (this.presentationTimer > 0) {
          this.presentationTimer = Math.max(0, this.presentationTimer - dt);
        }
        const pProg = this.getPresentationProgress();
        const pEnv = this.presentationTimer > 0 ? Math.sin(Math.min(1, pProg) * Math.PI) : 0;
        const breath = Math.sin(this.idleTime * 1.8);

        if (this.weaponVisiblePref) {
          // Selected center hero: aiming rifle walk in-place with weapon aligned across both hands.
          this.weaponRecoilGroup.rotation.set(0, 0, 0);
          this.root.position.set(pos.x, pos.y, pos.z);
          this.root.rotation.order = 'YXZ';
          this.root.rotation.set(0, yaw + pEnv * 0.16, 0);
          if (this.isPistolEquipped()) {
            this.playLoopClip(0.95, 'pistol_walk', 'pistol_idle', 'walk_rifle', 'idle');
          } else {
            this.playLoopClip(0.95, 'walk_rifle', 'walk', 'idle');
          }
          this.restoreMeshyPostureOverrides();
          this.mixer.update(dt);
          this.applyMeshyUprightPosture(false);
          this.applyMeshyPistolGrip(0);
          this.alignMeshyWeaponToHands();
          return;
        }

        // Unselected darkened rear opponent: calm relaxed upright unarmed pose.
        if (this.currentClipName !== '') {
          this.mixer.stopAllAction();
          this.currentClipName = '';
        }
        this.meshyPostureSavedQuats.clear();
        this.root.position.set(pos.x, pos.y + breath * 0.006, pos.z);
        this.root.rotation.order = 'YXZ';
        this.root.rotation.set(0, yaw, 0);

        for (const [name, bone] of this.meshyBones.entries()) {
          const restQ = this.meshyRestQuats.get(name);
          if (restQ) bone.quaternion.copy(restQ);
          const restP = this.meshyRestPositions.get(name);
          if (restP) bone.position.copy(restP);
        }

        const hipsBone = this.meshyBones.get('mixamorigHips');
        if (hipsBone) {
          const restHips = this.meshyRestPositions.get('mixamorigHips');
          if (restHips) {
            hipsBone.position.copy(restHips);
          } else {
            hipsBone.position.set(0, 0.925, 0);
          }
          hipsBone.quaternion.set(0, 0, 0, 1);
        }

        this.applyMeshyBoneDelta('mixamorigSpine', breath * 0.014, 0, 0);
        this.applyMeshyBoneDelta('mixamorigSpine1', breath * 0.016, 0, 0);
        this.applyMeshyBoneDelta('mixamorigSpine2', breath * 0.012, 0, 0);
        this.applyMeshyBoneDelta('mixamorigNeck', -breath * 0.01, Math.sin(this.idleTime * 0.62) * 0.05, 0);
        this.applyMeshyBoneDelta('mixamorigHead', 0, Math.sin(this.idleTime * 0.62) * 0.04, 0);
        this.applyMeshyBoneDelta('mixamorigLeftArm', 0.04, 0, -0.14 - breath * 0.01);
        this.applyMeshyBoneDelta('mixamorigLeftForeArm', 0.12, 0, 0.06);
        this.applyMeshyBoneDelta('mixamorigRightArm', 0.04, 0, 0.14 + breath * 0.01);
        this.applyMeshyBoneDelta('mixamorigRightForeArm', 0.12, 0, -0.06);
        return;
      }

      // Lobby aiming walk in-place with weapon aligned across both hands.
      this.weaponRecoilGroup.rotation.set(0, 0, 0);
      this.root.position.set(pos.x, pos.y, pos.z);
      this.root.rotation.order = 'YXZ';
      this.root.rotation.set(0, yaw, 0);
      if (this.isPistolEquipped()) {
        this.playLoopClip(0.90, 'pistol_walk', 'pistol_idle', 'walk_rifle', 'idle');
      } else {
        this.playLoopClip(0.90, 'walk_rifle', 'walk', 'idle');
      }
      this.restoreMeshyPostureOverrides();
      this.mixer.update(dt);
      this.applyMeshyUprightPosture(false);
      this.applyMeshyPistolGrip(0);
      this.alignMeshyWeaponToHands();
      return;
    }

    // Showcase poses (Menu JUGAR lobby & EQUIPO spotlight)
    if (!this.isSkeletal && this.showcasePose !== 'combat') {
      this.updateContactShadow(pos, true, false);
      const breath = Math.sin(this.idleTime * 1.9);
      this.animState = 'idle';
      this.root.position.set(pos.x, pos.y, pos.z);
      this.root.rotation.set(0, yaw, 0);

      if (this.showcasePose === 'team') {
        if (this.presentationTimer > 0) {
          this.presentationTimer = Math.max(0, this.presentationTimer - dt);
        }
        const pProg = this.getPresentationProgress();
        const pEnv = this.presentationTimer > 0 ? Math.sin(Math.min(1, pProg) * Math.PI) : 0;

        this.torsoGroup.position.set(0, 0.78 + breath * 0.008 + pEnv * 0.016, 0);
        this.headGroup.rotation.set(breath * 0.015 - pEnv * 0.06, Math.sin(this.idleTime * 0.65) * 0.05, 0);
        this.leftLeg.rotation.set(0.03, 0, 0.045);
        this.rightLeg.rotation.set(-0.03, 0, -0.045);
        if (this.weaponVisiblePref) {
          // Battle pose: in-place walk stride with two-handed rifle hold across the chest.
          const stride = Math.sin(this.idleTime * 4.8);
          this.leftLeg.rotation.set(stride * 0.34, 0, 0.03);
          this.rightLeg.rotation.set(-stride * 0.34, 0, -0.03);
          this.rightArm.rotation.set(0.68 - pEnv * 0.14, -0.32, -0.08);
          this.leftArm.rotation.set(0.84 - pEnv * 0.14, 0.56, 0.16);
          this.weaponAnchor.position.set(-0.08, -0.5, -0.05);
          this.weaponAnchor.rotation.set(-0.34, 0.92, -0.22);
        } else {
          // Unarmed relaxed rear stance.
          this.leftLeg.rotation.set(0.03, 0, 0.045);
          this.rightLeg.rotation.set(-0.03, 0, -0.045);
          this.leftArm.rotation.set(0.04, 0, 0.10 + breath * 0.012);
          this.rightArm.rotation.set(0.04, 0, -0.10 - breath * 0.012);
        }
        this.weaponMount.visible = this.weaponVisiblePref;
      } else {
        const stride = Math.sin(this.idleTime * 4.8);
        this.torsoGroup.position.set(0, 0.78 + breath * 0.008 + Math.abs(stride) * 0.015, 0);
        this.headGroup.rotation.set(breath * 0.015, Math.sin(this.idleTime * 0.7) * 0.04, 0);
        this.leftLeg.rotation.set(stride * 0.34, 0, 0.03);
        this.rightLeg.rotation.set(-stride * 0.34, 0, -0.03);
        // Lobby ready pose: weapon held diagonally across chest.
        this.weaponMount.visible = true;
        this.rightArm.rotation.set(0.68, -0.32, -0.08);
        this.leftArm.rotation.set(0.84, 0.56, 0.16);
        this.weaponAnchor.position.set(-0.08, -0.5, -0.05);
        this.weaponAnchor.rotation.set(-0.34, 0.92, -0.22);
      }
      return;
    }

    // Restore combat weapon grip if returning from showcase pose.
    if (!this.isSkeletal && this.showcasePose === 'combat') {
      this.weaponAnchor.position.set(-0.02, -0.52, -0.05);
      this.weaponAnchor.rotation.set(-Math.PI * 0.44, 0, 0);
    }

    const grounded = motion?.grounded ?? true;
    const sliding = motion?.sliding ?? false;
    const crouching = motion?.crouching ?? false;
    const sprinting = motion?.sprinting ?? speed > 6.9;
    const velY = motion?.velY ?? 0;
    const localFwd = motion?.localFwd ?? speed;
    const localRight = motion?.localRight ?? 0;
    const targetPitch = THREE.MathUtils.clamp(motion?.aimPitch ?? 0, -0.45, 0.45);
    this.smoothedAimPitch += (targetPitch - this.smoothedAimPitch) * Math.min(1, dt * 14);
    this.locoHoldTimer = Math.max(0, this.locoHoldTimer - dt);

    if (this.isDead) {
      this.animState = 'dead';
      this.deathProgress = Math.min(1, this.deathProgress + dt / 0.42);
    } else if (!grounded) {
      this.animState = 'jump';
    } else if (sliding || crouching) {
      this.animState = speed > 0.55 ? 'crouch_move' : 'crouch_idle';
    } else if (sprinting && speed > 5.0) {
      this.animState = 'sprint';
    } else if (speed > 3.2) {
      this.animState = 'jog';
    } else if (speed > 0.55) {
      this.animState = 'walk';
    } else {
      this.animState = 'idle';
    }

    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = yaw;
    this.root.rotation.z = this.flinchRoll;

    if (this.isSkeletal && this.mixer) {
      this.root.position.set(pos.x, pos.y - this.landDip, pos.z);
      this.root.rotation.x = this.flinchPitch;

      if (!this.isDead) {
        if (this.isMeshy) {
          const pistol = this.isPistolEquipped();
          if (!grounded) {
            this.wasCrouching = false;
            if (pistol) {
              this.playLoopClip(1.0, 'pistol_jump', 'jump', 'idle');
            } else {
              this.playLoopClip(1.0, 'jump', 'idle');
            }
          } else {
            if (!this.wasGrounded) {
              this.landDip = 0.08;
            }
            if (sliding) {
              this.wasCrouching = false;
              this.playLoopClip(1.0, 'slide', 'run', 'idle');
            } else {
              if (!this.wasCrouching && crouching && speed <= 0.55) {
                const enterClip = pistol && this.clips.has('pistol_stand_to_crouch') ? 'pistol_stand_to_crouch' : 'stand_to_crouch';
                this.playOneShotClip(enterClip, 0.28, 2.4);
              } else if (this.wasCrouching && !crouching) {
                const exitClip = pistol && this.clips.has('pistol_crouch_to_stand') ? 'pistol_crouch_to_stand' : 'crouch_to_stand';
                this.playOneShotClip(exitClip, 0.28, 2.4);
              }
              if (crouching && speed <= 0.55) {
                if (pistol) {
                  this.playLoopClip(1.0, 'pistol_crouch_idle', 'crouch_idle', 'idle');
                } else {
                  this.playLoopClip(1.0, 'crouch_idle', 'idle');
                }
              } else if (crouching && speed > 0.55) {
                this.playLoopClip(
                  THREE.MathUtils.clamp(speed / 3.4, 0.78, 1.38),
                  'crouch_walk',
                  pistol ? 'pistol_walk' : 'walk',
                  'walk',
                  'run',
                );
              } else if (speed > 0.55) {
                let desiredBase = 'walk';
                let desiredScale = THREE.MathUtils.clamp(speed / 3.4, 0.82, 1.48);
                if (Math.abs(localRight) > Math.abs(localFwd) * 1.55 && Math.abs(localRight) > 1.05) {
                  desiredBase = localRight > 0 ? 'strafe_right' : 'strafe_left';
                  desiredScale = THREE.MathUtils.clamp(speed / 5.0, 0.78, 1.35);
                } else if (localFwd < -0.55) {
                  if (speed > 4.2) {
                    desiredBase = 'run_back';
                    desiredScale = THREE.MathUtils.clamp(speed / 6.2, 0.8, 1.35);
                  } else {
                    desiredBase = 'walk_back';
                    desiredScale = THREE.MathUtils.clamp(speed / 3.0, 0.75, 1.35);
                  }
                } else if (sprinting && speed > 5.8 && localFwd > 3.5) {
                  desiredBase = 'run';
                  desiredScale = THREE.MathUtils.clamp(speed / 7.2, 0.85, 1.32);
                }

                const pistolDesired = `pistol_${desiredBase}`;
                const desiredClip = pistol && this.clips.has(pistolDesired) ? pistolDesired : desiredBase;

                const cur = this.currentClipName;
                const isLateralFlicker =
                  (cur === 'walk' && (desiredClip === 'strafe_left' || desiredClip === 'strafe_right')) ||
                  ((cur === 'strafe_left' || cur === 'strafe_right') && desiredClip === 'walk') ||
                  (cur === 'pistol_walk' && (desiredClip === 'pistol_strafe_left' || desiredClip === 'pistol_strafe_right')) ||
                  ((cur === 'pistol_strafe_left' || cur === 'pistol_strafe_right') && desiredClip === 'pistol_walk');
                if (this.locoHoldTimer > 0 && isLateralFlicker) {
                  this.playLoopClip(desiredScale, cur, pistol ? 'pistol_walk' : 'walk', 'walk', 'run');
                } else {
                  if (cur !== desiredClip) {
                    this.locoHoldTimer = 0.14;
                  }
                  const fallback =
                    desiredBase === 'walk_back'
                      ? 'run_back'
                      : desiredBase === 'run_back'
                        ? 'walk_back'
                        : 'walk';
                  this.playLoopClip(desiredScale, desiredClip, desiredBase, fallback, 'run');
                }
              } else {
                if (pistol) {
                  this.playLoopClip(1.0, 'pistol_idle', 'idle');
                } else {
                  this.playLoopClip(1.0, 'idle');
                }
              }
              this.wasCrouching = crouching;
            }
          }
          this.wasGrounded = grounded;
        } else {
          if (!grounded) {
            if (this.wasGrounded && velY > 1.2) {
              this.playOneShotClip('Jump_Start', 0.22);
            }
            this.playLoopClip(1.0, 'Jump_Loop', 'Idle_Loop');
          } else {
            if (!this.wasGrounded) {
              this.playOneShotClip('Jump_Land', 0.22);
              this.landDip = 0.09;
            }
            if (this.animState === 'crouch_move') {
              this.playLoopClip(THREE.MathUtils.clamp(speed / 3.4, 0.7, 1.5), 'Crouch_Fwd_Loop', 'Walk_Loop');
            } else if (this.animState === 'crouch_idle') {
              this.playLoopClip(1.0, 'Crouch_Idle_Loop', 'Pistol_Idle_Loop');
            } else if (this.animState === 'sprint') {
              this.playLoopClip(THREE.MathUtils.clamp(speed / 8.5, 0.85, 1.35), 'Sprint_Loop', 'Jog_Fwd_Loop', 'Walk_Loop');
            } else if (this.animState === 'jog') {
              this.playLoopClip(THREE.MathUtils.clamp(speed / 5.4, 0.78, 1.35), 'Jog_Fwd_Loop', 'Walk_Loop');
            } else if (this.animState === 'walk') {
              this.playLoopClip(THREE.MathUtils.clamp(speed / 2.6, 0.75, 1.45), 'Walk_Loop', 'Jog_Fwd_Loop');
            } else {
              this.playLoopClip(1.0, 'Pistol_Idle_Loop', 'Idle_Loop');
            }
          }
          this.wasGrounded = grounded;
        }
      }

      if (this.activeOverlay) {
        this.activeOverlay.remaining -= dt;
        if (this.activeOverlay.remaining <= 0) {
          this.activeOverlay.action.fadeOut(0.1);
          this.activeOverlay = null;
        }
      }

      if (this.isMeshy) {
        this.restoreMeshyPostureOverrides();
      }
      this.mixer.update(dt);
      if (this.isMeshy) {
        if (!this.isDead && grounded && !sliding) {
          this.applyMeshyUprightPosture(this.currentClipName === 'run', this.smoothedAimPitch, crouching);
        }
        if (!this.isDead) {
          this.applyMeshyPistolGrip(this.smoothedAimPitch);
        }
        this.alignMeshyWeaponToHands();
      }
    } else {
      if (this.isDead) {
        const eased = 1 - Math.pow(1 - this.deathProgress, 3);
        this.root.position.set(pos.x, pos.y + eased * 0.22, pos.z);
        this.root.rotation.x = -eased * 1.42;
        this.leftLeg.rotation.x = eased * 0.35;
        this.rightLeg.rotation.x = -eased * 0.28;
        this.leftArm.rotation.z = 0.12 + eased * 0.95;
        this.rightArm.rotation.z = -eased * 0.85;
      } else {
        this.torsoGroup.position.set(0, 0.78, 0);
        this.headGroup.rotation.set(0, 0, 0);
        if (!grounded) {
          this.root.position.set(pos.x, pos.y - this.landDip, pos.z);
          this.root.rotation.x = this.flinchPitch;
          this.leftLeg.rotation.x = 0.42;
          this.rightLeg.rotation.x = -0.28;
          this.leftArm.rotation.x = Math.PI * 0.2;
          this.leftArm.rotation.z = 0.16;
        } else {
          if (!this.wasGrounded) {
            this.landDip = 0.08;
          }
          const crouchOffset = crouching ? -0.24 : 0;
          const forwardLean = this.animState === 'sprint' ? -0.11 : crouching ? -0.14 : 0;
          let bob = 0;

          if (speed > 0.55) {
            this.walkPhase += dt * Math.min(13.5, speed * 1.9);
            const amp = this.animState === 'sprint' ? 0.72 : crouching ? 0.38 : 0.56;
            const swing = Math.sin(this.walkPhase) * amp;
            bob = Math.abs(Math.sin(this.walkPhase)) * (this.animState === 'sprint' ? 0.055 : 0.035);
            this.leftLeg.rotation.x = swing;
            this.rightLeg.rotation.x = -swing;
            this.leftArm.rotation.x = Math.PI * 0.28 - swing * 0.24;
            this.leftArm.rotation.z = 0.12;
          } else {
            this.leftLeg.rotation.x = crouching ? 0.38 : this.leftLeg.rotation.x * 0.82;
            this.rightLeg.rotation.x = crouching ? -0.32 : this.rightLeg.rotation.x * 0.82;
            this.leftArm.rotation.x = Math.PI * 0.28;
            this.leftArm.rotation.z = 0.12;
          }

          this.root.position.set(pos.x, pos.y + crouchOffset + bob - this.landDip, pos.z);
          this.root.rotation.x = this.flinchPitch + forwardLean;
        }
        this.rightArm.rotation.x = Math.PI * 0.44 + this.shootKick * 0.18;
        this.rightArm.rotation.z = 0;
        this.wasGrounded = grounded;
      }
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      if (this.hitFlashTimer === 0) {
        this.applyBaseMaterialState();
      }
    }

    this.updateContactShadow(pos, grounded, crouching);
  }

  private updateContactShadow(
    pos: { x: number; y: number; z: number },
    grounded: boolean,
    crouching: boolean,
  ): void {
    if (this.showcasePose === 'team') {
      this.contactShadow.visible = this.stageDim < 0.25;
      this.contactShadow.position.set(0, 0.022 - (this.root.position.y - pos.y), 0);
      this.contactShadow.scale.setScalar(1.0);
      this.contactShadowMat.opacity = 0.35;
      return;
    }
    if (this.showcasePose === 'lobby') {
      this.contactShadow.visible = true;
      this.contactShadow.position.set(0, 0.022 - (this.root.position.y - pos.y), 0);
      this.contactShadow.scale.setScalar(1.0);
      this.contactShadowMat.opacity = 0.48;
      return;
    }
    if (grounded || !this.hasGroundY) {
      this.lastGroundY = pos.y;
      this.hasGroundY = true;
    }
    const elev = Math.max(0, pos.y - this.lastGroundY);
    const fade = grounded ? 1.0 : Math.max(0.0, 1.0 - elev * 0.45);
    this.contactShadow.visible = fade > 0.02;
    this.contactShadow.position.set(0, 0.022 - (this.root.position.y - this.lastGroundY), 0);
    const scale = this.isDead ? 1.28 : crouching ? 1.14 : grounded ? 1.0 : 0.78 + fade * 0.22;
    this.contactShadow.scale.set(scale, 1, scale);
    this.contactShadowMat.opacity = (this.isDead ? 0.56 : 0.62) * fade;
  }

  getMuzzleWorldPos(): THREE.Vector3 {
    if (this.glbMuzzleAnchor) {
      this.glbMuzzleAnchor.getWorldPosition(this.muzzleScratch);
      return this.muzzleScratch;
    }
    this.muzzleScratch.set(0, 0.05, -0.35);
    this.weaponAnchor.localToWorld(this.muzzleScratch);
    return this.muzzleScratch;
  }

  dispose(): void {
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.actions.clear();
    this.clips.clear();
    this.activeOverlay = null;
    this.flashMaterials.length = 0;
    this.contactShadowMat.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedMaterials.length = 0;
  }
}

/**
 * Ray-vs-character hitbox test with separate head sphere (headshot!)
 * and torso/leg AABB check.
 */
export function raycastCharacter(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
  charPos: { x: number; y: number; z: number },
  charHeight: number,
): CharacterHitTest {
  const headY = charPos.y + charHeight - 0.24;
  const headRadius = 0.29;
  rayHeadCenter.set(charPos.x, headY, charPos.z);

  rayOc.subVectors(origin, rayHeadCenter);
  const b = rayOc.dot(dir);
  const c = rayOc.dot(rayOc) - headRadius * headRadius;
  const disc = b * b - c;
  if (disc >= 0) {
    const t = -b - Math.sqrt(disc);
    if (t >= 0 && t <= maxDist) {
      return {
        hit: true,
        headshot: true,
        distance: t,
        point: origin.clone().addScaledVector(dir, t),
      };
    }
  }

  const halfW = 0.42;
  const minX = charPos.x - halfW;
  const maxX = charPos.x + halfW;
  const minY = charPos.y;
  const maxY = charPos.y + charHeight - 0.44;
  const minZ = charPos.z - halfW;
  const maxZ = charPos.z + halfW;

  const invX = Math.abs(dir.x) > 1e-8 ? 1 / dir.x : Infinity;
  const invY = Math.abs(dir.y) > 1e-8 ? 1 / dir.y : Infinity;
  const invZ = Math.abs(dir.z) > 1e-8 ? 1 / dir.z : Infinity;

  const tx1 = (minX - origin.x) * invX;
  const tx2 = (maxX - origin.x) * invX;
  const ty1 = (minY - origin.y) * invY;
  const ty2 = (maxY - origin.y) * invY;
  const tz1 = (minZ - origin.z) * invZ;
  const tz2 = (maxZ - origin.z) * invZ;

  const tmin = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2), Math.min(tz1, tz2));
  const tmax = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2), Math.max(tz1, tz2));

  if (tmax >= Math.max(0, tmin) && tmin >= 0 && tmin <= maxDist) {
    return {
      hit: true,
      headshot: false,
      distance: tmin,
      point: origin.clone().addScaledVector(dir, tmin),
    };
  }

  return { hit: false, headshot: false, distance: maxDist, point: rayHitMiss };
}
