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
 * Voxel Cyberpunk Tactical Trooper (inspired by Panel 03):
 * Angular layered helmet with glowing horizontal visor bar, dark carbon undersuit,
 * metallic gunmetal joints/boots, team-colored chest rig & pauldrons.
 */
export class BlockCharacterMesh {
  readonly root = new THREE.Group();
  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private weaponAnchor = new THREE.Group();
  private walkPhase = 0;
  private hitFlashTimer = 0;
  private flinchPitch = 0;
  private flinchRoll = 0;
  private bodyMaterials: THREE.MeshPhysicalNodeMaterial[] = [];
  private currentEvoParts: { evo2: THREE.Group; evo3: THREE.Group } | null = null;
  private muzzleScratch = new THREE.Vector3();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentClipName = '';
  private glbMuzzleAnchor: THREE.Object3D | null = null;
  private isDead = false;
  private isSkeletal = false;

  constructor(
    team: TeamId,
    weaponId: WeaponId,
    brickBuilder: BrickBuilder,
    palette: PlasticPalette,
    assets?: AssetLibrary,
  ) {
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
      charRoot.scale.setScalar(scale);
      charRoot.position.y = -box.min.y * scale;
      // Quaternius UAL faces +Z by default; rotate 180° so front aligns with -Z.
      charRoot.rotation.y = Math.PI;
      this.root.add(charRoot);

      // Collect cloned Standard materials for crisp hit flash feedback.
      charRoot.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.material && !Array.isArray(mesh.material)) {
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (!this.bodyMaterials.includes(mat as unknown as THREE.MeshPhysicalNodeMaterial)) {
            this.bodyMaterials.push(mat as unknown as THREE.MeshPhysicalNodeMaterial);
          }
        }
      });

      this.mixer = new THREE.AnimationMixer(charRoot);
      for (const clip of ual.animations) {
        const act = this.mixer.clipAction(clip);
        this.actions.set(clip.name, act);
      }
      this.playLoopClip('Pistol_Idle_Loop', 'Idle_Loop');

      // Attach BRICKSHOT's colored modular brick-and-stud weapon to the right-hand bone.
      let handBone: THREE.Object3D | null = null;
      charRoot.traverse((o) => {
        if (!handBone && /hand[._-]?r$|right.*hand/i.test(o.name)) {
          handBone = o;
        }
      });
      const bp = WEAPON_BLUEPRINTS[weaponId];
      const brickW = brickBuilder.buildModel(bp.specs, bp.worldScale);
      brickW.parts.evo2.visible = false;
      brickW.parts.evo3.visible = false;
      this.currentEvoParts = { evo2: brickW.parts.evo2, evo3: brickW.parts.evo3 };
      brickW.root.scale.multiplyScalar(1 / scale);
      if (handBone) {
        brickW.root.rotation.set(Math.PI * 0.5, Math.PI, 0);
        (handBone as THREE.Object3D).add(brickW.root);
      } else {
        brickW.root.position.set(0.32, 1.15, -0.35);
        this.root.add(brickW.root);
      }
      const tip = new THREE.Object3D();
      tip.position.set(bp.muzzleLocal.x, bp.muzzleLocal.y, bp.muzzleLocal.z);
      brickW.root.add(tip);
      this.glbMuzzleAnchor = tip;
      return;
    }

    const primaryColor: PlasticColorName = team === 'red' ? 'red' : 'slate';
    const accentColor: PlasticColorName = team === 'red' ? 'orange' : 'darkBlue';
    const visorColor: PlasticColorName = team === 'red' ? 'neonOrange' : 'neonCyan';

    // Clone team armor material so individual hit flash doesn't tint allies.
    const armorMat = palette.get(primaryColor).clone();
    const accentMat = palette.get(accentColor).clone();
    const gunmetalMat = palette.get('gunmetal');
    const carbonMat = palette.get('carbon');
    const visorMat = palette.get(visorColor);
    const chestCoreMat = palette.get(team === 'red' ? 'neonOrange' : 'neonCyan');
    this.bodyMaterials.push(armorMat, accentMat);

    // --- Legs (pivoted at hip y = 0.72) ---
    this.buildLeg(this.leftLeg, -0.17, carbonMat, armorMat, gunmetalMat);
    this.buildLeg(this.rightLeg, 0.17, carbonMat, armorMat, gunmetalMat);

    // --- Pelvis & Waist Undersuit ---
    const pelvis = new THREE.Mesh(sharedRoundedBox(0.54, 0.16, 0.34), carbonMat);
    pelvis.position.y = 0.72;

    const belt = new THREE.Mesh(sharedRoundedBox(0.58, 0.08, 0.38), gunmetalMat);
    belt.position.y = 0.80;

    // --- Layered Tactical Torso ---
    const torsoCore = new THREE.Mesh(sharedRoundedBox(0.58, 0.56, 0.34), carbonMat);
    torsoCore.position.y = 1.08;

    const chestArmor = new THREE.Mesh(sharedRoundedBox(0.66, 0.44, 0.42), armorMat);
    chestArmor.position.y = 1.14;
    chestArmor.castShadow = true;
    chestArmor.receiveShadow = true;

    // Front tactical plate + glowing energy core pip + pouches.
    const sternumPlate = new THREE.Mesh(sharedRoundedBox(0.42, 0.24, 0.08), gunmetalMat);
    sternumPlate.position.set(0, 1.18, -0.22);

    const corePip = new THREE.Mesh(sharedRoundedBox(0.14, 0.06, 0.04), chestCoreMat);
    corePip.position.set(0, 1.21, -0.27);

    const pouchGeom = sharedRoundedBox(0.13, 0.14, 0.08);
    const pouchL = new THREE.Mesh(pouchGeom, accentMat);
    pouchL.position.set(-0.18, 0.94, -0.20);
    const pouchR = new THREE.Mesh(pouchGeom, accentMat);
    pouchR.position.set(0.18, 0.94, -0.20);

    // Back tactical reactor pack.
    const pack = new THREE.Mesh(sharedRoundedBox(0.40, 0.40, 0.16), gunmetalMat);
    pack.position.set(0, 1.14, 0.24);
    const packLed = new THREE.Mesh(sharedRoundedBox(0.08, 0.24, 0.04), chestCoreMat);
    packLed.position.set(0, 1.14, 0.33);

    // Angular layered shoulder pauldrons.
    const pauldronGeom = sharedRoundedBox(0.24, 0.22, 0.42);
    const leftPauldron = new THREE.Mesh(pauldronGeom, armorMat);
    leftPauldron.position.set(-0.45, 1.32, 0);
    leftPauldron.rotation.z = 0.18;

    const rightPauldron = new THREE.Mesh(pauldronGeom, armorMat);
    rightPauldron.position.set(0.45, 1.32, 0);
    rightPauldron.rotation.z = -0.18;

    const trimGeom = sharedRoundedBox(0.26, 0.05, 0.44);
    const leftTrim = new THREE.Mesh(trimGeom, chestCoreMat);
    leftTrim.position.set(-0.45, 1.39, 0);
    leftTrim.rotation.z = 0.18;
    const rightTrim = new THREE.Mesh(trimGeom, chestCoreMat);
    rightTrim.position.set(0.45, 1.39, 0);
    rightTrim.rotation.z = -0.18;

    // --- Articulated Tactical Arms ---
    const lUpper = new THREE.Mesh(sharedRoundedBox(0.20, 0.28, 0.22), carbonMat);
    lUpper.position.y = -0.12;
    const lBracer = new THREE.Mesh(sharedRoundedBox(0.22, 0.26, 0.24), armorMat);
    lBracer.position.y = -0.38;
    const lGlove = new THREE.Mesh(sharedRoundedBox(0.18, 0.14, 0.20), gunmetalMat);
    lGlove.position.y = -0.54;
    this.leftArm.position.set(-0.46, 1.24, 0);
    this.leftArm.rotation.x = Math.PI * 0.28;
    this.leftArm.rotation.z = 0.12;
    this.leftArm.add(lUpper, lBracer, lGlove);

    const rUpper = new THREE.Mesh(sharedRoundedBox(0.20, 0.28, 0.22), carbonMat);
    rUpper.position.y = -0.12;
    const rBracer = new THREE.Mesh(sharedRoundedBox(0.22, 0.26, 0.24), armorMat);
    rBracer.position.y = -0.36;
    const rGlove = new THREE.Mesh(sharedRoundedBox(0.18, 0.14, 0.20), gunmetalMat);
    rGlove.position.y = -0.50;
    this.rightArm.position.set(0.46, 1.24, 0);
    this.rightArm.rotation.x = Math.PI * 0.44;
    this.rightArm.add(rUpper, rBracer, rGlove);

    // Weapon anchor attached to right tactical glove.
    this.weaponAnchor.position.set(-0.04, -0.44, 0.04);
    this.weaponAnchor.rotation.x = -Math.PI * 0.44;
    this.rightArm.add(this.weaponAnchor);

    const bp = WEAPON_BLUEPRINTS[weaponId];
    const miniModel = brickBuilder.buildModel(bp.specs, bp.worldScale);
    miniModel.parts.evo2.visible = false;
    miniModel.parts.evo3.visible = false;
    this.currentEvoParts = { evo2: miniModel.parts.evo2, evo3: miniModel.parts.evo3 };
    this.weaponAnchor.add(miniModel.root);

    // --- Tactical Armored Helmet + Glowing Horizontal Visor (Head center ~y 1.60) ---
    const neck = new THREE.Mesh(sharedRoundedBox(0.26, 0.14, 0.26), carbonMat);
    neck.position.y = 1.40;

    const headCore = new THREE.Mesh(sharedRoundedBox(0.40, 0.38, 0.40), carbonMat);
    headCore.position.y = 1.60;

    const helmetTop = new THREE.Mesh(sharedRoundedBox(0.48, 0.22, 0.48), armorMat);
    helmetTop.position.y = 1.72;
    helmetTop.castShadow = true;

    const helmetCrest = new THREE.Mesh(sharedRoundedBox(0.18, 0.08, 0.44), accentMat);
    helmetCrest.position.set(0, 1.85, 0.02);

    const commsEarGeom = sharedRoundedBox(0.08, 0.18, 0.22);
    const earL = new THREE.Mesh(commsEarGeom, gunmetalMat);
    earL.position.set(-0.26, 1.60, 0);
    const earR = new THREE.Mesh(commsEarGeom, gunmetalMat);
    earR.position.set(0.26, 1.60, 0);

    const mandible = new THREE.Mesh(sharedRoundedBox(0.42, 0.14, 0.18), gunmetalMat);
    mandible.position.set(0, 1.47, -0.16);

    // Signature glowing horizontal visor bar (crisp target readability in twilight alleys!).
    const visor = new THREE.Mesh(sharedRoundedBox(0.39, 0.095, 0.06), visorMat);
    visor.position.set(0, 1.61, -0.22);

    // Small shoulder comms antenna.
    const antenna = new THREE.Mesh(sharedRoundedBox(0.03, 0.24, 0.03), gunmetalMat);
    antenna.position.set(0.22, 1.86, 0.16);
    const antTip = new THREE.Mesh(sharedRoundedBox(0.05, 0.05, 0.05), chestCoreMat);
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

  private buildLeg(
    pivot: THREE.Group,
    offsetX: number,
    carbon: THREE.MeshPhysicalNodeMaterial,
    armor: THREE.MeshPhysicalNodeMaterial,
    gunmetal: THREE.MeshPhysicalNodeMaterial,
  ): void {
    pivot.position.set(offsetX, 0.72, 0);
    const thigh = new THREE.Mesh(sharedRoundedBox(0.24, 0.34, 0.26), carbon);
    thigh.position.y = -0.17;

    const kneePad = new THREE.Mesh(sharedRoundedBox(0.22, 0.12, 0.12), gunmetal);
    kneePad.position.set(0, -0.34, -0.13);

    const shin = new THREE.Mesh(sharedRoundedBox(0.26, 0.28, 0.28), armor);
    shin.position.y = -0.48;
    shin.castShadow = true;

    const boot = new THREE.Mesh(sharedRoundedBox(0.27, 0.14, 0.36), gunmetal);
    boot.position.set(0, -0.65, -0.04);

    pivot.add(thigh, kneePad, shin, boot);
  }

  private playLoopClip(...preferred: string[]): void {
    if (!this.mixer || this.isDead) return;
    let targetName = '';
    for (const name of preferred) {
      if (this.actions.has(name)) {
        targetName = name;
        break;
      }
    }
    if (!targetName || targetName === this.currentClipName) return;
    const next = this.actions.get(targetName)!;
    const prev = this.currentClipName ? this.actions.get(this.currentClipName) : undefined;
    next.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.16).play();
    if (prev && prev !== next) prev.fadeOut(0.16);
    this.currentClipName = targetName;
  }

  private playOneShotClip(preferred: string, durationClamp?: number): void {
    if (!this.mixer || this.isDead) return;
    const act = this.actions.get(preferred);
    if (!act) return;
    act.reset().setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = false;
    act.fadeIn(0.06).play();
    if (durationClamp) {
      act.setEffectiveTimeScale(Math.max(0.8, act.getClip().duration / durationClamp));
    }
  }

  triggerShoot(): void {
    if (this.isSkeletal && !this.isDead) {
      this.playOneShotClip('Pistol_Shoot', 0.24);
    }
  }

  triggerDeath(): void {
    if (!this.isSkeletal || this.isDead) return;
    this.isDead = true;
    const death = this.actions.get('Death01');
    if (death) {
      this.mixer?.stopAllAction();
      death.reset().setLoop(THREE.LoopOnce, 1);
      death.clampWhenFinished = true;
      death.fadeIn(0.08).play();
      this.currentClipName = 'Death01';
    }
  }

  resetAlive(): void {
    this.isDead = false;
    if (this.isSkeletal) {
      this.currentClipName = '';
      this.playLoopClip('Pistol_Idle_Loop', 'Idle_Loop');
    }
  }

  triggerHitFlash(headshot = false): void {
    this.hitFlashTimer = 0.11;
    // Physical pain-frame flinch jolt!
    this.flinchPitch = headshot ? -0.32 : -0.18;
    this.flinchRoll = (Math.random() > 0.5 ? 1 : -1) * (headshot ? 0.18 : 0.11);
    if (this.isSkeletal && !this.isDead) {
      this.playOneShotClip(headshot ? 'Hit_Head' : 'Hit_Chest', 0.32);
    }
    for (const m of this.bodyMaterials) {
      m.emissive.setHex(0xffffff);
      m.emissiveIntensity = this.isSkeletal ? 0.55 : 1.1;
    }
  }

  setEvolutionVisual(level: WeaponEvolutionLevel): void {
    if (!this.currentEvoParts) return;
    this.currentEvoParts.evo2.visible = level >= 2;
    this.currentEvoParts.evo3.visible = level >= 3;
  }

  updateVisual(dt: number, pos: { x: number; y: number; z: number }, yaw: number, speed: number): void {
    this.root.position.set(pos.x, pos.y, pos.z);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = yaw;
    this.root.rotation.x = this.flinchPitch;
    this.root.rotation.z = this.flinchRoll;

    const decay = Math.exp(-dt * 18);
    this.flinchPitch *= decay;
    this.flinchRoll *= decay;
    if (Math.abs(this.flinchPitch) < 1e-4) this.flinchPitch = 0;
    if (Math.abs(this.flinchRoll) < 1e-4) this.flinchRoll = 0;

    if (this.isSkeletal && this.mixer) {
      if (!this.isDead) {
        if (speed > 7.4) this.playLoopClip('Sprint_Loop', 'Jog_Fwd_Loop', 'Walk_Loop');
        else if (speed > 1.0) this.playLoopClip('Jog_Fwd_Loop', 'Walk_Loop');
        else this.playLoopClip('Pistol_Idle_Loop', 'Idle_Loop');
      }
      this.mixer.update(dt);
    } else if (speed > 0.35) {
      this.walkPhase += dt * Math.min(13, speed * 1.9);
      const swing = Math.sin(this.walkPhase) * 0.62;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      if (this.hitFlashTimer === 0) {
        for (const m of this.bodyMaterials) {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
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
    for (const m of this.bodyMaterials) m.dispose();
    this.bodyMaterials.length = 0;
  }
}

/**
 * Ray-vs-character hitbox test with crisp separate head sphere (1.75x headshot!)
 * and torso/leg capsule-like cylinder check.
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
