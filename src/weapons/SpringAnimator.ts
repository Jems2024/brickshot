import * as THREE from 'three/webgpu';
import type { BrickPartGroup, ReloadPhase, WeaponId } from '../core/Types.ts';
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
  reloadPhase: ReloadPhase;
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
    val: new THREE.Vector3(0.145, -0.125, -0.255),
    vel: new THREE.Vector3(),
    target: new THREE.Vector3(0.145, -0.125, -0.255),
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

  private sightHingeNode = new THREE.Group();
  private boundWeaponId: WeaponId | null = null;

  bindBlueprint(bp: WeaponBlueprint, parts: Record<BrickPartGroup, THREE.Group>): void {
    this.boundWeaponId = bp.id;
    this.resetSubParts(parts);

    // Mount curved yellow sight inside a hinge pivot for ARC-BLASTER classic reload flip.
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

  addEvoPunch(): void {
    this.kickPosSpring.vel.y += 1.1;
    this.kickPosSpring.vel.z -= 0.7;
    this.kickRotSpring.vel.z += 2.2;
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

    // Smooth blend between comfortable hip-fire and real-stud ADS alignment.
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

    // Subtle breathing / walk bobbing (greatly dampened in ADS).
    if (isGrounded && speedRatio > 0.05) {
      this.bobPhase += dt * (isSprinting ? 13.5 : 8.5);
    } else {
      this.bobPhase += dt * 1.9;
    }
    const bobScale = (1 - adsBlend * 0.85) * (isGrounded ? Math.min(1, speedRatio + 0.12) : 0.2);
    const bobAmp = isSprinting ? 0.016 : 0.0075;
    tx += Math.sin(this.bobPhase) * bobAmp * bobScale;
    ty += Math.abs(Math.cos(this.bobPhase)) * bobAmp * 1.15 * bobScale;

    // Tactical sprint cant.
    if (isSprinting && !isSliding && adsBlend < 0.2 && !inspectActive && reloadPhase === 'idle') {
      if (blueprint.isMelee) {
        tx -= 0.045;
        ty -= 0.02;
        rx += 0.22;
        ry += 0.35;
      } else {
        tx -= 0.055;
        ty += 0.028;
        tz += 0.018;
        rx += 0.4;
        ry += 0.36;
        rz -= 0.22;
      }
    }

    // Slide tactical tilt.
    if (isSliding && adsBlend < 0.5) {
      ty -= 0.025;
      rz += 0.36;
      ry += 0.08;
    }

    // Mouse inertia sway.
    const swayAmt = 1 - adsBlend * 0.72;
    tx += THREE.MathUtils.clamp(yawDelta * 1.8, -0.042, 0.042) * swayAmt;
    ty += THREE.MathUtils.clamp(-pitchDelta * 1.8, -0.032, 0.032) * swayAmt;
    ry += THREE.MathUtils.clamp(yawDelta * 2.2, -0.095, 0.095) * swayAmt;
    rx += THREE.MathUtils.clamp(pitchDelta * 1.6, -0.075, 0.075) * swayAmt;

    // Weapon inspection (F).
    if (inspectActive) {
      const p = inspectProgress;
      const bell = Math.sin(p * Math.PI);
      tx = THREE.MathUtils.lerp(tx, 0.02, bell);
      ty = THREE.MathUtils.lerp(ty, -0.04, bell);
      tz = THREE.MathUtils.lerp(tz, -0.24, bell);
      ry += Math.sin(p * Math.PI * 2) * 0.9;
      rz += bell * 0.54;
      rx += Math.sin(p * Math.PI) * 0.2;
    }

    // Melee slash arc choreography (BLOK-BLADE).
    if (blueprint.isMelee && meleeSwingProgress > 0) {
      const p = meleeSwingProgress;
      const slashCurve = Math.sin(p * Math.PI);
      if (meleeHeavy) {
        tx -= slashCurve * 0.26;
        ty += Math.sin(p * Math.PI * 2) * 0.05;
        tz -= slashCurve * 0.14;
        rx -= slashCurve * 1.1;
        ry += slashCurve * 1.0;
        rz += slashCurve * 0.9;
      } else {
        tx -= slashCurve * 0.3;
        ty -= Math.sin(p * Math.PI) * 0.04;
        tz -= slashCurve * 0.07;
        rx -= slashCurve * 0.5;
        ry += slashCurve * 1.1;
        rz += slashCurve * 0.68;
      }
    }

    // Classic reload foreground choreography (unmistakable & readable like Reference Image 3!).
    this.resetSubParts(parts);
    if (reloadPhase === 'reloading') {
      const p = reloadProgress;
      const cant = Math.sin(Math.min(1, p) * Math.PI);

      if (blueprint.id === 'pistol') {
        rz += cant * 0.58;
        ry += cant * 0.34;
        tx -= cant * 0.045;
        ty += cant * 0.015;
        if (p < 0.28) {
          const drop = p / 0.28;
          parts.magazine.position.y = -drop * 7.8;
          parts.magazine.visible = drop < 0.85;
        } else if (p < 0.72) {
          parts.magazine.visible = false;
        } else if (p < 0.82) {
          const ins = (p - 0.72) / 0.10;
          parts.magazine.visible = true;
          parts.magazine.position.y = -(1 - ins) * 4.5;
        } else {
          // Firm rack of the orange/red top slide.
          const rack = Math.sin(((p - 0.82) / 0.18) * Math.PI);
          parts.slide.position.z = rack * 1.45;
        }
      } else if (blueprint.id === 'blaster') {
        rz += cant * 0.44;
        tx -= cant * 0.032;
        const openAmt = p < 0.25 ? p / 0.25 : p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
        this.sightHingeNode.rotation.x = openAmt * 1.32;
        parts.energyCore.visible = openAmt > 0.15;
        if (p > 0.22 && p < 0.78) {
          const coreCycle = (p - 0.22) / 0.56;
          parts.energyCore.position.y = Math.sin(coreCycle * Math.PI) * 3.2;
          parts.energyCore.rotation.y = coreCycle * Math.PI * 2;
        }
      } else if (blueprint.id === 'rifle') {
        rz += cant * 0.38;
        ry -= cant * 0.18;
        ty -= cant * 0.02;
        const pumpCycle = p < 0.35 ? p / 0.35 : p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
        parts.pump.position.z = pumpCycle * 1.75;
        parts.pump.position.y = -pumpCycle * 0.16;
      }
    }

    // Equip/switch dip.
    ty -= switchDip * 0.26;
    rx -= switchDip * 0.6;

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
    if (parts.evo2.visible) parts.evo2.scale.setScalar(evoPopScale);
    if (parts.evo3.visible) parts.evo3.scale.setScalar(evoPopScale);
  }
}
