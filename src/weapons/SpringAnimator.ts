import * as THREE from 'three/webgpu';
import type { BrickPartGroup, SnapReloadPhase, WeaponId } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';

interface Spring3 {
  val: THREE.Vector3;
  vel: THREE.Vector3;
  target: THREE.Vector3;
}

function stepSpring3(s: Spring3, stiffness: number, damping: number, dt: number): void {
  const fx = (s.target.x - s.val.x) * stiffness - s.vel.x * damping;
  const fy = (s.target.y - s.val.y) * stiffness - s.vel.y * damping;
  const fz = (s.target.z - s.val.z) * stiffness - s.vel.z * damping;
  s.vel.x += fx * dt;
  s.vel.y += fy * dt;
  s.vel.z += fz * dt;
  s.val.x += s.vel.x * dt;
  s.val.y += s.vel.y * dt;
  s.val.z += s.vel.z * dt;
}

export interface AnimatorContext {
  dt: number;
  time: number;
  blueprint: WeaponBlueprint;
  parts: Record<BrickPartGroup, THREE.Group>;
  speedRatio: number;
  isGrounded: boolean;
  isSprinting: boolean;
  isSliding: boolean;
  isAds: boolean;
  adsBlend: number;
  yawDelta: number;
  pitchDelta: number;
  reloadPhase: SnapReloadPhase;
  reloadProgress: number;
  inspectActive: boolean;
  inspectProgress: number;
  meleeSwingProgress: number;
  meleeHeavy: boolean;
  switchDip: number;
  evoPopScale: number;
}

export class SpringAnimator {
  private posSpring: Spring3 = {
    val: new THREE.Vector3(0.165, -0.145, -0.28),
    vel: new THREE.Vector3(),
    target: new THREE.Vector3(0.165, -0.145, -0.28),
  };
  private rotSpring: Spring3 = {
    val: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    target: new THREE.Vector3(),
  };
  private kickPosSpring: Spring3 = {
    val: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    target: new THREE.Vector3(),
  };
  private kickRotSpring: Spring3 = {
    val: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    target: new THREE.Vector3(),
  };
  private bobPhase = 0;

  // Saved rest offsets for movable sub-parts.
  private sightHingeNode = new THREE.Group();
  private boundWeaponId: WeaponId | null = null;

  bindBlueprint(bp: WeaponBlueprint, parts: Record<BrickPartGroup, THREE.Group>): void {
    this.boundWeaponId = bp.id;
    this.resetSubParts(parts);

    // Mount curved yellow sight inside a hinge pivot for Weapon 2 reload flip.
    if (bp.id === 'blaster' && bp.sightHingePivot && parts.sightHinge.parent) {
      const parent = parts.sightHinge.parent;
      if (parts.sightHinge.parent !== this.sightHingeNode) {
        this.sightHingeNode.clear();
        this.sightHingeNode.position.set(
          bp.sightHingePivot.x,
          bp.sightHingePivot.y,
          bp.sightHingePivot.z,
        );
        parts.sightHinge.position.set(
          -bp.sightHingePivot.x,
          -bp.sightHingePivot.y,
          -bp.sightHingePivot.z,
        );
        parent.add(this.sightHingeNode);
        this.sightHingeNode.add(parts.sightHinge);
      }
      this.sightHingeNode.rotation.set(0, 0, 0);
    }
  }

  addRecoil(kickZ: number, pitchRad: number, yawSpreadRad: number): void {
    this.kickPosSpring.vel.z += kickZ * 26;
    this.kickPosSpring.vel.y += kickZ * 3.5;
    this.kickRotSpring.vel.x += pitchRad * 26;
    this.kickRotSpring.vel.y += (Math.random() - 0.5) * yawSpreadRad * 18;
    this.kickRotSpring.vel.z += (Math.random() - 0.5) * pitchRad * 10;
  }

  addLandingDip(strength: number): void {
    this.kickPosSpring.vel.y -= Math.min(1.8, strength * 0.45);
    this.kickRotSpring.vel.x -= Math.min(1.5, strength * 0.35);
  }

  addSnapPunch(): void {
    this.kickPosSpring.vel.y += 1.1;
    this.kickPosSpring.vel.z -= 0.7;
    this.kickRotSpring.vel.z += 2.6;
  }

  private resetSubParts(parts: Record<BrickPartGroup, THREE.Group>): void {
    parts.magazine.position.set(0, 0, 0);
    parts.magazine.rotation.set(0, 0, 0);
    parts.magazine.visible = true;
    parts.slide.position.set(0, 0, 0);
    parts.pump.position.set(0, 0, 0);
    parts.bladeUpper.position.set(0, 0, 0);
    parts.energyCore.position.set(0, 0, 0);
    parts.energyCore.rotation.set(0, 0, 0);
    parts.energyCore.visible = false;
    this.sightHingeNode.rotation.set(0, 0, 0);
  }

  update(weaponMount: THREE.Group, ctx: AnimatorContext): void {
    const {
      dt,
      time,
      blueprint,
      parts,
      speedRatio,
      isGrounded,
      isSprinting,
      isSliding,
      adsBlend,
      yawDelta,
      pitchDelta,
      reloadPhase,
      reloadProgress,
      inspectActive,
      inspectProgress,
      meleeSwingProgress,
      meleeHeavy,
      switchDip,
      evoPopScale,
    } = ctx;

    if (this.boundWeaponId !== blueprint.id) {
      this.bindBlueprint(blueprint, parts);
    }

    // Target position: lerp smoothly between Hip and real-stud ADS alignment.
    const s = blueprint.scale;
    const adsPosX = -blueprint.adsSightLocal.x * s;
    const adsPosY = -blueprint.adsSightLocal.y * s;
    const adsPosZ = -blueprint.adsSightLocal.z * s;

    let tx = THREE.MathUtils.lerp(blueprint.hipPos.x, adsPosX, adsBlend);
    let ty = THREE.MathUtils.lerp(blueprint.hipPos.y, adsPosY, adsBlend);
    let tz = THREE.MathUtils.lerp(blueprint.hipPos.z, adsPosZ, adsBlend);

    let rx = THREE.MathUtils.lerp(blueprint.hipRot.x, blueprint.adsRot.x, adsBlend);
    let ry = THREE.MathUtils.lerp(blueprint.hipRot.y, blueprint.adsRot.y, adsBlend);
    let rz = THREE.MathUtils.lerp(blueprint.hipRot.z, blueprint.adsRot.z, adsBlend);

    // Subtle breathing / walk bobbing (greatly dampened when aiming down studs!).
    if (isGrounded && speedRatio > 0.05) {
      this.bobPhase += dt * (isSprinting ? 13.5 : 8.5);
    } else {
      this.bobPhase += dt * 1.9;
    }
    const bobScale = (1 - adsBlend * 0.85) * (isGrounded ? Math.min(1, speedRatio + 0.12) : 0.2);
    const bobAmp = isSprinting ? 0.018 : 0.008;
    tx += Math.sin(this.bobPhase) * bobAmp * bobScale;
    ty += Math.abs(Math.cos(this.bobPhase)) * bobAmp * 1.15 * bobScale;

    // Tactical Sprint cant (CoD style!).
    if (isSprinting && !isSliding && adsBlend < 0.2 && !inspectActive && reloadPhase === 'idle') {
      if (blueprint.isMelee) {
        tx -= 0.05;
        ty -= 0.02;
        rx += 0.22;
        ry += 0.35;
      } else {
        tx -= 0.065;
        ty += 0.032;
        tz += 0.02;
        rx += 0.42;
        ry += 0.38;
        rz -= 0.24;
      }
    }

    // Slide tactical tilt.
    if (isSliding && adsBlend < 0.5) {
      ty -= 0.03;
      rz += 0.38;
      ry += 0.1;
    }

    // Mouse inertia sway.
    const swayAmt = 1 - adsBlend * 0.72;
    tx += THREE.MathUtils.clamp(yawDelta * 1.8, -0.045, 0.045) * swayAmt;
    ty += THREE.MathUtils.clamp(-pitchDelta * 1.8, -0.035, 0.035) * swayAmt;
    ry += THREE.MathUtils.clamp(yawDelta * 2.2, -0.1, 0.1) * swayAmt;
    rx += THREE.MathUtils.clamp(pitchDelta * 1.6, -0.08, 0.08) * swayAmt;

    // Weapon inspection (F) rotating showcase similar to user photos.
    if (inspectActive) {
      const p = inspectProgress;
      const bell = Math.sin(p * Math.PI);
      tx = THREE.MathUtils.lerp(tx, 0.02, bell);
      ty = THREE.MathUtils.lerp(ty, -0.05, bell);
      tz = THREE.MathUtils.lerp(tz, -0.25, bell);
      ry += Math.sin(p * Math.PI * 2) * 0.95;
      rz += bell * 0.58;
      rx += Math.sin(p * Math.PI) * 0.22;
    }

    // Melee slash arc choreography (Weapon 4).
    if (blueprint.isMelee && meleeSwingProgress > 0) {
      const p = meleeSwingProgress;
      const slashCurve = Math.sin(p * Math.PI);
      if (meleeHeavy) {
        tx -= slashCurve * 0.28;
        ty += Math.sin(p * Math.PI * 2) * 0.06;
        tz -= slashCurve * 0.16;
        rx -= slashCurve * 1.15;
        ry += slashCurve * 1.05;
        rz += slashCurve * 0.95;
      } else {
        tx -= slashCurve * 0.34;
        ty -= Math.sin(p * Math.PI) * 0.04;
        tz -= slashCurve * 0.08;
        rx -= slashCurve * 0.52;
        ry += slashCurve * 1.15;
        rz += slashCurve * 0.72;
      }
    }

    // Reload whole-weapon cant & sub-part choreography!
    this.resetSubParts(parts);
    if (reloadPhase !== 'idle') {
      const p = reloadProgress;
      const cant = Math.sin(Math.min(1, p) * Math.PI);
      const jamJitter = reloadPhase === 'jammed' ? Math.sin(time * 55) * 0.035 : 0;

      if (blueprint.id === 'pistol') {
        rz += cant * 0.62 + jamJitter;
        ry += cant * 0.25;
        ty -= cant * 0.035;
        if (p < 0.36) {
          const drop = p / 0.36;
          parts.magazine.position.y = -drop * 7.5;
          parts.magazine.visible = drop < 0.85;
        } else if (p < 0.72) {
          const ins = (p - 0.36) / 0.36;
          parts.magazine.position.y = -(1 - ins) * 6.5;
        } else {
          // Rack the orange/red top slide back and slam forward!
          const rack = Math.sin(((p - 0.72) / 0.28) * Math.PI);
          parts.slide.position.z = rack * 1.45;
        }
      } else if (blueprint.id === 'blaster') {
        rz += cant * 0.42 + jamJitter;
        tx -= cant * 0.03;
        const openAmt = p < 0.25 ? p / 0.25 : p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
        this.sightHingeNode.rotation.x = openAmt * 1.32;
        parts.energyCore.visible = openAmt > 0.15;
        if (p > 0.22 && p < 0.78) {
          const coreCycle = (p - 0.22) / 0.56;
          parts.energyCore.position.y = Math.sin(coreCycle * Math.PI) * 3.2;
          parts.energyCore.rotation.y = coreCycle * Math.PI * 2;
        }
      } else if (blueprint.id === 'rifle') {
        rz += cant * 0.36 + jamJitter;
        ry -= cant * 0.18;
        ty -= cant * 0.025;
        const pumpCycle = p < 0.35 ? p / 0.35 : p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
        parts.pump.position.z = pumpCycle * 1.65;
        parts.pump.position.y = -pumpCycle * 0.16;
      } else if (blueprint.id === 'sword') {
        // Dramatic spin to tighten blocks and charge an empowered slash!
        ry += p * Math.PI * 2;
        rz += Math.sin(p * Math.PI) * 0.48;
        const sep = Math.sin(p * Math.PI) * 1.05;
        parts.bladeUpper.position.y = sep;
      }
    }

    // Equip/switch vertical dip.
    ty -= switchDip * 0.28;
    rx -= switchDip * 0.65;

    this.posSpring.target.set(tx, ty, tz);
    this.rotSpring.target.set(rx, ry, rz);

    stepSpring3(this.posSpring, adsBlend > 0.3 ? 280 : 190, adsBlend > 0.3 ? 28 : 22, dt);
    stepSpring3(this.rotSpring, 195, 22, dt);
    stepSpring3(this.kickPosSpring, 240, 24, dt);
    stepSpring3(this.kickRotSpring, 230, 20, dt);

    weaponMount.position.set(
      this.posSpring.val.x + this.kickPosSpring.val.x,
      this.posSpring.val.y + this.kickPosSpring.val.y,
      this.posSpring.val.z + this.kickPosSpring.val.z,
    );
    weaponMount.rotation.set(
      this.rotSpring.val.x + this.kickRotSpring.val.x,
      this.rotSpring.val.y + this.kickRotSpring.val.y,
      this.rotSpring.val.z + this.kickRotSpring.val.z,
    );

    // Pop animation on newly unlocked Evo Lv2 / Lv3 bricks.
    if (parts.evo2.visible) {
      parts.evo2.scale.setScalar(evoPopScale);
    }
    if (parts.evo3.visible) {
      parts.evo3.scale.setScalar(evoPopScale);
    }
  }
}
