import * as THREE from 'three/webgpu';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import type { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { createRoundedBoxGeometry } from '../bricks/BrickGeometryFactory.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { PlasticColorName, TeamId, WeaponEvolutionLevel, WeaponId } from '../core/Types.ts';
import { WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';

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
  velY?: number;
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

interface FlashableMaterial {
  mat: THREE.MeshStandardMaterial;
  baseEmissiveHex: number;
  baseEmissiveIntensity: number;
}

const sharedBoxGeoms = new Map<string, THREE.BufferGeometry>();
function sharedRoundedBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `${w}x${h}x${d}`;
  let g = sharedBoxGeoms.get(key);
  if (!g) {
    g = createRoundedBoxGeometry(w, h, d, Math.min(w, h, d) * 0.14, 2);
    sharedBoxGeoms.set(key, g);
  }
  return g;
}

const rayHeadCenter = new THREE.Vector3();
const rayOc = new THREE.Vector3();
const rayHitMiss = new THREE.Vector3();

/**
 * Golden Hour tactical blocky trooper:
 * - Supports Quaternius UAL 53-bone skeletal rig with attached blocky 3D helmet,
 *   horizontal team visor, chest rig, pauldrons, and colored modular brick weapons.
 * - Full animation state machine (idle, walk, jog, sprint, crouch, jump/land,
 *   shoot recoil, hit flinch, death & respawn) on both skeletal & procedural rigs.
 */
export class BlockCharacterMesh {
  readonly root = new THREE.Group();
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

  private walkPhase = 0;
  private hitFlashTimer = 0;
  private flinchPitch = 0;
  private flinchRoll = 0;
  private flinchDir = 1;
  private shootKick = 0;
  private landDip = 0;
  private deathProgress = 0;
  private wasGrounded = true;
  private animState: CharacterAnimState = 'idle';

  private flashMaterials: FlashableMaterial[] = [];
  private visorMat: THREE.MeshPhysicalNodeMaterial;
  private visorBaseEmissive = 0.72;

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentClipName = '';
  private activeOverlay: { action: THREE.AnimationAction; remaining: number } | null = null;
  private isDead = false;
  private isSkeletal = false;

  constructor(
    team: TeamId,
    weaponId: WeaponId,
    brickBuilder: BrickBuilder,
    palette: PlasticPalette,
    assets?: AssetLibrary,
  ) {
    this.team = team;
    this.weaponId = weaponId;
    this.weaponMount.name = 'trooper_weapon_mount';

    // Cohesive desaturated team visor accent (zero bright neon / magenta).
    const visorSource: PlasticColorName = team === 'red' ? 'adAmber' : 'adCyanMuted';
    this.visorMat = palette.get(visorSource).clone();
    this.visorBaseEmissive = team === 'red' ? 0.68 : 0.78;
    this.visorMat.emissive.setHex(team === 'red' ? 0xc8894b : 0x4e8d9e);
    this.visorMat.emissiveIntensity = this.visorBaseEmissive;

    // Prefer Quaternius CC0 Universal Animation Library (53 bones, 46 clips) when loaded.
    const ual = assets?.cloneAnimatedCharacter(team);
    if (ual) {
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
      // Quaternius UAL faces +Z by default; rotate 180° so front aligns with -Z.
      charRoot.rotation.y = Math.PI;
      this.root.add(charRoot);

      let headBone: THREE.Object3D | null = null;
      let spineBone: THREE.Object3D | null = null;
      let handBone: THREE.Object3D | null = null;

      charRoot.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.material && !Array.isArray(mesh.material)) {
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
        const act = this.mixer.clipAction(clip);
        this.actions.set(clip.name, act);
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
      return;
    }

    // Procedural blocky tactical trooper (desaturated Golden Hour Art Direction).
    const primaryColor: PlasticColorName = team === 'red' ? 'adConcreteDark' : 'adGraphite';
    const accentColor: PlasticColorName = team === 'red' ? 'adAmber' : 'adConcrete';
    const trimColor: PlasticColorName = 'adSand';
    this.visorBaseEmissive = team === 'red' ? 0.72 : 0.78;
    this.visorMat.emissiveIntensity = this.visorBaseEmissive;

    const armorMat = palette.get(primaryColor).clone();
    const accentMat = palette.get(accentColor).clone();
    const jointsMat = palette.get('adConcreteDark');
    const undersuitMat = palette.get('adGraphite');
    const trimMat = palette.get(trimColor);
    const visorMat = this.visorMat;

    this.flashMaterials.push(
      {
        mat: armorMat as unknown as THREE.MeshStandardMaterial,
        baseEmissiveHex: armorMat.emissive.getHex(),
        baseEmissiveIntensity: armorMat.emissiveIntensity,
      },
      {
        mat: accentMat as unknown as THREE.MeshStandardMaterial,
        baseEmissiveHex: accentMat.emissive.getHex(),
        baseEmissiveIntensity: accentMat.emissiveIntensity,
      },
    );

    // --- Legs (pivoted at hip y = 0.72) ---
    this.buildLeg(this.leftLeg, -0.17, undersuitMat, armorMat, jointsMat);
    this.buildLeg(this.rightLeg, 0.17, undersuitMat, armorMat, jointsMat);

    // --- Pelvis & Waist Undersuit ---
    const pelvis = new THREE.Mesh(sharedRoundedBox(0.54, 0.16, 0.34), undersuitMat);
    pelvis.position.y = 0.72;

    const belt = new THREE.Mesh(sharedRoundedBox(0.58, 0.08, 0.38), jointsMat);
    belt.position.y = 0.80;

    // --- Layered Tactical Torso ---
    const torsoCore = new THREE.Mesh(sharedRoundedBox(0.58, 0.56, 0.34), undersuitMat);
    torsoCore.position.y = 1.08;

    const chestArmor = new THREE.Mesh(sharedRoundedBox(0.66, 0.44, 0.42), armorMat);
    chestArmor.position.y = 1.14;
    chestArmor.castShadow = true;
    chestArmor.receiveShadow = true;

    const sternumPlate = new THREE.Mesh(sharedRoundedBox(0.42, 0.24, 0.08), jointsMat);
    sternumPlate.position.set(0, 1.18, -0.22);

    const corePip = new THREE.Mesh(sharedRoundedBox(0.14, 0.06, 0.04), visorMat);
    corePip.position.set(0, 1.21, -0.27);

    const pouchGeom = sharedRoundedBox(0.13, 0.14, 0.08);
    const pouchL = new THREE.Mesh(pouchGeom, accentMat);
    pouchL.position.set(-0.18, 0.94, -0.20);
    const pouchR = new THREE.Mesh(pouchGeom, accentMat);
    pouchR.position.set(0.18, 0.94, -0.20);

    // Back tactical pack.
    const pack = new THREE.Mesh(sharedRoundedBox(0.40, 0.40, 0.16), jointsMat);
    pack.position.set(0, 1.14, 0.24);
    const packLed = new THREE.Mesh(sharedRoundedBox(0.08, 0.22, 0.04), visorMat);
    packLed.position.set(0, 1.14, 0.33);

    // Angular layered shoulder pauldrons.
    const pauldronGeom = sharedRoundedBox(0.24, 0.22, 0.42);
    const leftPauldron = new THREE.Mesh(pauldronGeom, accentMat);
    leftPauldron.position.set(-0.45, 1.32, 0);
    leftPauldron.rotation.z = 0.18;

    const rightPauldron = new THREE.Mesh(pauldronGeom, accentMat);
    rightPauldron.position.set(0.45, 1.32, 0);
    rightPauldron.rotation.z = -0.18;

    const trimGeom = sharedRoundedBox(0.26, 0.04, 0.44);
    const leftTrim = new THREE.Mesh(trimGeom, trimMat);
    leftTrim.position.set(-0.45, 1.39, 0);
    leftTrim.rotation.z = 0.18;
    const rightTrim = new THREE.Mesh(trimGeom, trimMat);
    rightTrim.position.set(0.45, 1.39, 0);
    rightTrim.rotation.z = -0.18;

    // --- Articulated Tactical Arms ---
    const lUpper = new THREE.Mesh(sharedRoundedBox(0.20, 0.28, 0.22), undersuitMat);
    lUpper.position.y = -0.12;
    const lBracer = new THREE.Mesh(sharedRoundedBox(0.22, 0.26, 0.24), armorMat);
    lBracer.position.y = -0.38;
    const lGlove = new THREE.Mesh(sharedRoundedBox(0.18, 0.14, 0.20), jointsMat);
    lGlove.position.y = -0.54;
    this.leftArm.position.set(-0.46, 1.24, 0);
    this.leftArm.rotation.x = Math.PI * 0.28;
    this.leftArm.rotation.z = 0.12;
    this.leftArm.add(lUpper, lBracer, lGlove);

    const rUpper = new THREE.Mesh(sharedRoundedBox(0.20, 0.28, 0.22), undersuitMat);
    rUpper.position.y = -0.12;
    const rBracer = new THREE.Mesh(sharedRoundedBox(0.22, 0.26, 0.24), armorMat);
    rBracer.position.y = -0.36;
    const rGlove = new THREE.Mesh(sharedRoundedBox(0.18, 0.14, 0.20), jointsMat);
    rGlove.position.y = -0.50;
    this.rightArm.position.set(0.46, 1.24, 0);
    this.rightArm.rotation.x = Math.PI * 0.44;
    this.rightArm.add(rUpper, rBracer, rGlove);

    // Weapon anchor attached to right tactical glove with recoil group.
    this.weaponAnchor.position.set(-0.04, -0.44, 0.04);
    this.weaponAnchor.rotation.x = -Math.PI * 0.44;
    this.weaponAnchor.add(this.weaponMount);
    this.weaponMount.add(this.weaponRecoilGroup);
    this.rightArm.add(this.weaponAnchor);
    this.buildAndMountWeapon(weaponId, brickBuilder);

    // --- Tactical Armored Helmet + Horizontal Visor Bar (Head center ~y 1.60) ---
    const neck = new THREE.Mesh(sharedRoundedBox(0.26, 0.14, 0.26), undersuitMat);
    neck.position.y = 1.40;

    const headCore = new THREE.Mesh(sharedRoundedBox(0.40, 0.38, 0.40), undersuitMat);
    headCore.position.y = 1.60;

    const helmetTop = new THREE.Mesh(sharedRoundedBox(0.48, 0.22, 0.48), armorMat);
    helmetTop.position.y = 1.72;
    helmetTop.castShadow = true;

    const helmetCrest = new THREE.Mesh(sharedRoundedBox(0.18, 0.08, 0.44), accentMat);
    helmetCrest.position.set(0, 1.85, 0.02);

    const commsEarGeom = sharedRoundedBox(0.08, 0.18, 0.22);
    const earL = new THREE.Mesh(commsEarGeom, jointsMat);
    earL.position.set(-0.26, 1.60, 0);
    const earR = new THREE.Mesh(commsEarGeom, jointsMat);
    earR.position.set(0.26, 1.60, 0);

    const mandible = new THREE.Mesh(sharedRoundedBox(0.42, 0.14, 0.18), jointsMat);
    mandible.position.set(0, 1.47, -0.16);

    const visor = new THREE.Mesh(sharedRoundedBox(0.39, 0.095, 0.06), visorMat);
    visor.position.set(0, 1.61, -0.22);

    const antenna = new THREE.Mesh(sharedRoundedBox(0.03, 0.24, 0.03), jointsMat);
    antenna.position.set(0.22, 1.86, 0.16);
    const antTip = new THREE.Mesh(sharedRoundedBox(0.05, 0.05, 0.05), visorMat);
    antTip.position.set(0.22, 1.98, 0.16);

    this.root.add(
      this.leftLeg,
      this.rightLeg,
      pelvis,
      belt,
      torsoCore,
      chestArmor,
      sternumPlate,
      corePip,
      pouchL,
      pouchR,
      pack,
      packLed,
      leftPauldron,
      rightPauldron,
      leftTrim,
      rightTrim,
      this.leftArm,
      this.rightArm,
      neck,
      headCore,
      helmetTop,
      helmetCrest,
      earL,
      earR,
      mandible,
      visor,
      antenna,
      antTip,
    );
  }

  private attachSkeletalArmor(
    headBone: THREE.Object3D | null,
    spineBone: THREE.Object3D | null,
    invScale: number,
    palette: PlasticPalette,
  ): void {
    const graphite = palette.get('adGraphite');
    const concreteDark = palette.get('adConcreteDark');
    const pauldronMat = palette.get(this.team === 'red' ? 'adAmber' : 'adConcrete');
    const crestMat = palette.get(this.team === 'red' ? 'adAmber' : 'adSand');

    if (headBone) {
      const helm = new THREE.Group();
      helm.scale.setScalar(invScale);

      const helmetTop = new THREE.Mesh(sharedRoundedBox(0.26, 0.14, 0.27), graphite);
      helmetTop.position.set(0, 0.15, 0);
      helmetTop.castShadow = true;

      const helmetCrest = new THREE.Mesh(sharedRoundedBox(0.08, 0.045, 0.24), crestMat);
      helmetCrest.position.set(0, 0.23, -0.01);

      const cheekGeom = sharedRoundedBox(0.055, 0.12, 0.17);
      const cheekL = new THREE.Mesh(cheekGeom, concreteDark);
      cheekL.position.set(-0.115, 0.075, 0.01);
      const cheekR = new THREE.Mesh(cheekGeom, concreteDark);
      cheekR.position.set(0.115, 0.075, 0.01);

      const visorBar = new THREE.Mesh(sharedRoundedBox(0.21, 0.055, 0.045), this.visorMat);
      visorBar.position.set(0, 0.105, 0.13);

      helm.add(helmetTop, helmetCrest, cheekL, cheekR, visorBar);
      headBone.add(helm);
    }

    if (spineBone) {
      const rig = new THREE.Group();
      rig.scale.setScalar(invScale);

      const chestPlate = new THREE.Mesh(sharedRoundedBox(0.30, 0.22, 0.10), graphite);
      chestPlate.position.set(0, 0.05, 0.12);
      chestPlate.castShadow = true;

      const chestAccent = new THREE.Mesh(sharedRoundedBox(0.09, 0.032, 0.03), this.visorMat);
      chestAccent.position.set(0, 0.08, 0.175);

      const backPack = new THREE.Mesh(sharedRoundedBox(0.24, 0.24, 0.11), concreteDark);
      backPack.position.set(0, 0.04, -0.14);
      backPack.castShadow = true;

      const pauldronGeom = sharedRoundedBox(0.13, 0.11, 0.20);
      const pauldronL = new THREE.Mesh(pauldronGeom, pauldronMat);
      pauldronL.position.set(-0.22, 0.08, 0);
      pauldronL.rotation.z = 0.22;
      const pauldronR = new THREE.Mesh(pauldronGeom, pauldronMat);
      pauldronR.position.set(0.22, 0.08, 0);
      pauldronR.rotation.z = -0.22;

      rig.add(chestPlate, chestAccent, backPack, pauldronL, pauldronR);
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
    this.buildAndMountWeapon(weaponId, brickBuilder);
  }

  private buildLeg(
    pivot: THREE.Group,
    offsetX: number,
    undersuit: THREE.MeshPhysicalNodeMaterial,
    armor: THREE.MeshPhysicalNodeMaterial,
    joints: THREE.MeshPhysicalNodeMaterial,
  ): void {
    pivot.position.set(offsetX, 0.72, 0);
    const thigh = new THREE.Mesh(sharedRoundedBox(0.24, 0.34, 0.26), undersuit);
    thigh.position.y = -0.17;

    const kneePad = new THREE.Mesh(sharedRoundedBox(0.22, 0.12, 0.12), joints);
    kneePad.position.set(0, -0.34, -0.13);

    const shin = new THREE.Mesh(sharedRoundedBox(0.26, 0.28, 0.28), armor);
    shin.position.y = -0.48;
    shin.castShadow = true;

    const boot = new THREE.Mesh(sharedRoundedBox(0.27, 0.14, 0.36), joints);
    boot.position.set(0, -0.65, -0.04);

    pivot.add(thigh, kneePad, shin, boot);
  }

  private playLoopClip(timeScale: number, ...preferred: string[]): void {
    if (!this.mixer || this.isDead) return;
    let targetName = '';
    for (const name of preferred) {
      if (this.actions.has(name)) {
        targetName = name;
        break;
      }
    }
    if (!targetName) return;
    const next = this.actions.get(targetName)!;
    next.setEffectiveTimeScale(timeScale);
    if (targetName === this.currentClipName) return;
    const prev = this.currentClipName ? this.actions.get(this.currentClipName) : undefined;
    next.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(1).fadeIn(0.14).play();
    if (prev && prev !== next) prev.fadeOut(0.14);
    this.currentClipName = targetName;
  }

  private playOneShotClip(preferred: string, durationClamp: number): void {
    if (!this.mixer || this.isDead) return;
    const act = this.actions.get(preferred);
    if (!act) return;
    if (this.activeOverlay && this.activeOverlay.action !== act) {
      this.activeOverlay.action.fadeOut(0.06);
    }
    act.reset().setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = false;
    act.setEffectiveWeight(1);
    act.setEffectiveTimeScale(Math.max(0.8, act.getClip().duration / durationClamp));
    act.fadeIn(0.05).play();
    this.activeOverlay = { action: act, remaining: durationClamp };
  }

  triggerShoot(): void {
    if (this.isDead) return;
    this.shootKick = 1.0;
    if (this.isSkeletal) {
      this.playOneShotClip('Pistol_Shoot', 0.2);
    }
  }

  triggerDeath(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.animState = 'dead';
    this.deathProgress = 0;
    this.shootKick = 0;
    this.activeOverlay = null;
    this.visorMat.emissiveIntensity = 0.05;

    if (this.isSkeletal && this.mixer) {
      const death = this.actions.get('Death01');
      if (death) {
        this.mixer.stopAllAction();
        death.reset().setLoop(THREE.LoopOnce, 1);
        death.clampWhenFinished = true;
        death.setEffectiveWeight(1);
        death.setEffectiveTimeScale(1.0);
        death.fadeIn(0.08).play();
        this.currentClipName = 'Death01';
      }
    }
  }

  resetAlive(): void {
    this.isDead = false;
    this.animState = 'idle';
    this.deathProgress = 0;
    this.shootKick = 0;
    this.flinchPitch = 0;
    this.flinchRoll = 0;
    this.landDip = 0;
    this.wasGrounded = true;
    this.activeOverlay = null;
    this.visorMat.emissiveIntensity = this.visorBaseEmissive;

    this.weaponRecoilGroup.position.set(0, 0, 0);
    this.weaponRecoilGroup.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(Math.PI * 0.28, 0, 0.12);
    this.rightArm.rotation.set(Math.PI * 0.44, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);

    if (this.isSkeletal) {
      this.mixer?.stopAllAction();
      this.currentClipName = '';
      this.playLoopClip(1.0, 'Pistol_Idle_Loop', 'Idle_Loop');
    }
  }

  triggerHitFlash(headshot = false): void {
    this.hitFlashTimer = 0.11;
    this.flinchPitch = headshot ? -0.30 : -0.17;
    this.flinchRoll = this.flinchDir * (headshot ? 0.17 : 0.10);
    this.flinchDir = -this.flinchDir;
    if (this.isSkeletal && !this.isDead) {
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

  updateVisual(
    rawDt: number,
    pos: { x: number; y: number; z: number },
    yaw: number,
    speed: number,
    motion?: CharacterMotionState,
  ): void {
    const dt = Math.min(0.05, Math.max(0, rawDt));

    const decay = Math.exp(-dt * 18);
    this.flinchPitch *= decay;
    this.flinchRoll *= decay;
    if (Math.abs(this.flinchPitch) < 1e-4) this.flinchPitch = 0;
    if (Math.abs(this.flinchRoll) < 1e-4) this.flinchRoll = 0;

    this.shootKick *= Math.exp(-dt * 16);
    if (this.shootKick < 1e-3) this.shootKick = 0;

    this.landDip *= Math.exp(-dt * 14);
    if (this.landDip < 1e-4) this.landDip = 0;

    // Weapon brick kickback works on both skeletal and procedural rigs.
    this.weaponRecoilGroup.position.set(0, 0, this.shootKick * 0.08);
    this.weaponRecoilGroup.rotation.set(this.shootKick * 0.24, 0, 0);

    const grounded = motion?.grounded ?? true;
    const crouching = motion?.crouching ?? false;
    const sprinting = motion?.sprinting ?? speed > 6.9;
    const velY = motion?.velY ?? 0;

    if (this.isDead) {
      this.animState = 'dead';
      this.deathProgress = Math.min(1, this.deathProgress + dt / 0.42);
    } else if (!grounded) {
      this.animState = 'jump';
    } else if (crouching) {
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

      if (this.activeOverlay) {
        this.activeOverlay.remaining -= dt;
        if (this.activeOverlay.remaining <= 0) {
          this.activeOverlay.action.fadeOut(0.1);
          this.activeOverlay = null;
        }
      }

      this.mixer.update(dt);
    } else {
      // Procedural articulated fallback animation.
      if (this.isDead) {
        const eased = 1 - Math.pow(1 - this.deathProgress, 3);
        this.root.position.set(pos.x, pos.y + eased * 0.22, pos.z);
        this.root.rotation.x = -eased * 1.42;
        this.leftLeg.rotation.x = eased * 0.35;
        this.rightLeg.rotation.x = -eased * 0.28;
        this.leftArm.rotation.z = 0.12 + eased * 0.95;
        this.rightArm.rotation.z = -eased * 0.85;
      } else {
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
        for (const entry of this.flashMaterials) {
          entry.mat.emissive.setHex(entry.baseEmissiveHex);
          entry.mat.emissiveIntensity = entry.baseEmissiveIntensity;
        }
      }
    }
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
    this.activeOverlay = null;
    for (const entry of this.flashMaterials) entry.mat.dispose();
    this.flashMaterials.length = 0;
    this.visorMat.dispose();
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
