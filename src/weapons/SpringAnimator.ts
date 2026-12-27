import * as THREE from 'three/webgpu';
import type { BrickPartGroup, ReloadPhase, WeaponId } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';
import type { CycleAction, ReloadMode } from './WeaponStats.ts';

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
  reloadMode: ReloadMode;
  cycleAction: CycleAction;
  cycleProgress: number;
  inspectActive: boolean;
  inspectProgress: number;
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
  private boundWeaponId: WeaponId | null = null;

  bindBlueprint(bp: WeaponBlueprint, parts: Record<BrickPartGroup, THREE.Group>): void {
    this.boundWeaponId = bp.id;
    this.resetSubParts(parts);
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
    parts.slide.rotation.set(0, 0, 0);
    parts.bolt.position.set(0, 0, 0);
    parts.bolt.rotation.set(0, 0, 0);
    parts.pump.position.set(0, 0, 0);
    parts.pump.rotation.set(0, 0, 0);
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
      reloadMode,
      cycleAction,
      cycleProgress,
      inspectActive,
      inspectProgress,
      switchDip,
      evoPopScale,
    } = ctx;

    if (this.boundWeaponId !== blueprint.id) {
      this.bindBlueprint(blueprint, parts);
    }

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

    if (isGrounded && speedRatio > 0.05) {
      this.bobPhase += dt * (isSprinting ? 13.5 : 8.5);
    } else {
      this.bobPhase += dt * 1.9;
    }
    const bobScale = (1 - adsBlend * 0.85) * (isGrounded ? Math.min(1, speedRatio + 0.12) : 0.2);
    const bobAmp = isSprinting ? 0.016 : 0.0075;
    tx += Math.sin(this.bobPhase) * bobAmp * bobScale;
    ty += Math.abs(Math.cos(this.bobPhase)) * bobAmp * 1.15 * bobScale;

    if (isSprinting && !isSliding && adsBlend < 0.2 && !inspectActive && reloadPhase === 'idle' && cycleProgress === 0) {
      tx -= 0.055;
      ty += 0.028;
      tz += 0.018;
      rx += 0.4;
      ry += 0.36;
      rz -= 0.22;
    }

    if (isSliding && adsBlend < 0.5) {
      ty -= 0.025;
      rz += 0.36;
      ry += 0.08;
    }

    const swayAmt = 1 - adsBlend * 0.72;
    tx += THREE.MathUtils.clamp(yawDelta * 1.8, -0.042, 0.042) * swayAmt;
    ty += THREE.MathUtils.clamp(-pitchDelta * 1.8, -0.032, 0.032) * swayAmt;
    ry += THREE.MathUtils.clamp(yawDelta * 2.2, -0.095, 0.095) * swayAmt;
    rx += THREE.MathUtils.clamp(pitchDelta * 1.6, -0.075, 0.075) * swayAmt;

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

    this.resetSubParts(parts);

    // Subtle blowback kick on slides during recoil.
    const blowback = Math.max(0, this.kickPosSpring.val.z * 0.55);
    if (blowback > 0.001 && cycleAction === 'none') {
      parts.slide.position.z = blowback * 2.2;
    }

    // Post-shot cycle animations (shotgun pump & sniper bolt).
    if (cycleAction === 'pump' && cycleProgress > 0) {
      const pumpWave = Math.sin(cycleProgress * Math.PI);
      parts.pump.position.z = pumpWave * 0.068;
      parts.pump.position.y = -pumpWave * 0.004;
      rx += pumpWave * 0.09;
      rz += pumpWave * 0.1;
    } else if (cycleAction === 'bolt' && cycleProgress > 0) {
      const p = cycleProgress;
      const pull = p < 0.22 ? 0 : p < 0.52 ? (p - 0.22) / 0.3 : p < 0.78 ? 1 - (p - 0.52) / 0.26 : 0;
      const lift = p < 0.22 ? p / 0.22 : p < 0.78 ? 1 : 1 - (p - 0.78) / 0.22;
      parts.bolt.position.z = pull * 0.06;
      parts.bolt.position.y = lift * 0.012;
      parts.bolt.rotation.z = -lift * 0.52;
      rz -= lift * 0.18;
      rx += pull * 0.06;
    }

    // Distinct reload choreographies by reloadMode.
    if (reloadPhase === 'reloading') {
      const p = reloadProgress;
      const cant = Math.sin(Math.min(1, p) * Math.PI);

      if (reloadMode === 'topMag') {
        rz -= cant * 0.26;
        rx += cant * 0.14;
        ty -= cant * 0.018;
        if (p < 0.32) {
          const k = p / 0.32;
          parts.magazine.position.y = k * 0.11;
          parts.magazine.position.z = -k * 0.03;
          parts.magazine.visible = k < 0.88;
        } else if (p < 0.68) {
          parts.magazine.visible = false;
        } else if (p < 0.86) {
          const ins = (p - 0.68) / 0.18;
          parts.magazine.visible = true;
          parts.magazine.position.y = (1 - ins) * 0.11;
        } else {
          const slap = Math.sin(((p - 0.86) / 0.14) * Math.PI);
          ty -= slap * 0.022;
        }
      } else if (reloadMode === 'drum') {
        rz += cant * 0.48;
        ry += cant * 0.2;
        tx -= cant * 0.038;
        if (p < 0.34) {
          const drop = p / 0.34;
          parts.magazine.position.y = -drop * 0.16;
          parts.magazine.visible = drop < 0.88;
        } else if (p < 0.68) {
          parts.magazine.visible = false;
        } else if (p < 0.88) {
          const ins = (p - 0.68) / 0.2;
          parts.magazine.visible = true;
          parts.magazine.position.y = -(1 - ins) * 0.14;
        } else {
          const rack = Math.sin(((p - 0.88) / 0.12) * Math.PI);
          parts.bolt.position.z = rack * 0.045;
          ty -= rack * 0.014;
        }
      } else if (reloadMode === 'shellByShell') {
        rz += 0.44;
        ry += 0.14;
        tx -= 0.028;
        ty -= 0.018 + Math.sin(p * Math.PI) * 0.016;
        rx += Math.sin(p * Math.PI) * 0.08;
      } else {
        // Classic magazine reload (pistols, SMGs, rifles, snipers).
        rz += cant * (blueprint.id === 'ak47' ? 0.44 : 0.54);
        ry += cant * 0.28;
        tx -= cant * 0.04;
        ty += cant * 0.012;
        if (p < 0.28) {
          const drop = p / 0.28;
          parts.magazine.position.y = -drop * 0.14;
          if (blueprint.id === 'ak47') parts.magazine.rotation.x = -drop * 0.72;
          parts.magazine.visible = drop < 0.85;
        } else if (p < 0.72) {
          parts.magazine.visible = false;
        } else if (p < 0.84) {
          const ins = (p - 0.72) / 0.12;
          parts.magazine.visible = true;
          parts.magazine.position.y = -(1 - ins) * 0.1;
          if (blueprint.id === 'ak47') parts.magazine.rotation.x = -(1 - ins) * 0.52;
        } else {
          const rack = Math.sin(((p - 0.84) / 0.16) * Math.PI);
          parts.slide.position.z = rack * 0.04;
          parts.bolt.position.z = rack * 0.045;
        }
      }
    }

    ty -= switchDip * 0.26;
    rx -= switchDip * 0.6;

    this.posSpring.target.set(tx, ty, tz);
    this.rotSpring.target.set(rx, ry, rz);

    stepSpring3(this.posSpring, adsBlend > 0.3 ? 290 : 190, adsBlend > 0.3 ? 29 : 22, dt);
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

    if (parts.evo2.visible) parts.evo2.scale.setScalar(evoPopScale);
    if (parts.evo3.visible) parts.evo3.scale.setScalar(evoPopScale);
  }
}
