import * as THREE from 'three/webgpu';
import type { BrickPartGroup, ReloadPhase, WeaponId } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';
import type { CycleAction, ReloadMode } from './WeaponStats.ts';

interface Spring3 {
  val: THREE.Vector3;
  vel: THREE.Vector3;
  target: THREE.Vector3;
}

function stepSpring3(s: Spring3, stiffness: number, damping: number, rawDt: number): void {
  const dt = Math.min(0.033, Math.max(0.001, rawDt));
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

function easeOutCubic(t: number): number {
  const k = 1 - Math.max(0, Math.min(1, t));
  return 1 - k * k * k;
}

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export interface AnimatorContext {
  dt: number;
  time: number;
  blueprint: WeaponBlueprint;
  parts: Record<BrickPartGroup, THREE.Group>;
  speedRatio: number;
  strafeRatio?: number;
  velY?: number;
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
  isDryReload?: boolean;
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
  private swayYaw = 0;
  private swayPitch = 0;
  private blowbackAmt = 0;
  private strafeSmooth = 0;
  private airLagY = 0;
  private boundWeaponId: WeaponId | null = null;

  bindBlueprint(bp: WeaponBlueprint, parts: Record<BrickPartGroup, THREE.Group>): void {
    this.boundWeaponId = bp.id;
    this.resetSubParts(parts);
  }

  addRecoil(kickZ: number, pitchRad: number, yawSpreadRad: number): void {
    this.kickPosSpring.vel.z += kickZ * 30;
    this.kickPosSpring.vel.y += kickZ * 4.2;
    this.kickRotSpring.vel.x += pitchRad * 29;
    this.kickRotSpring.vel.y += (Math.random() - 0.5) * yawSpreadRad * 20;
    this.kickRotSpring.vel.z += (Math.random() - 0.5) * pitchRad * 14;
  }

  /** Triggers crisp mechanical blowback slide/bolt kick on shot fire. */
  triggerShotBlowback(): void {
    this.blowbackAmt = 1.0;
  }

  /** Injects weighted physical bump impulse for mag-out, mag-in, slap, or slide rack. */
  addReloadBump(ix: number, iy: number, iz: number, rx: number, rz: number): void {
    this.kickPosSpring.vel.x += ix * 22;
    this.kickPosSpring.vel.y += iy * 22;
    this.kickPosSpring.vel.z += iz * 22;
    this.kickRotSpring.vel.x += rx * 14;
    this.kickRotSpring.vel.z += rz * 14;
  }

  addLandingDip(strength: number): void {
    this.kickPosSpring.vel.y -= Math.min(2.0, strength * 0.48);
    this.kickRotSpring.vel.x -= Math.min(1.6, strength * 0.36);
  }

  addSlideCancelPop(): void {
    this.kickPosSpring.vel.y += 0.24;
    this.kickPosSpring.vel.z -= 0.18;
    this.kickRotSpring.vel.x -= 0.42;
    this.kickRotSpring.vel.z -= 0.55;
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
      time,
      blueprint,
      parts,
      speedRatio,
      strafeRatio = 0,
      velY = 0,
      isGrounded,
      isSprinting,
      isSliding,
      adsBlend,
      yawDelta,
      pitchDelta,
      reloadPhase,
      reloadProgress,
      reloadMode,
      isDryReload = true,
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

    // Organic dual-frequency idle breathing (rock-steady in ADS).
    const idleScale = 1 - adsBlend * 0.88;
    tx += Math.cos(time * 0.72) * 0.0016 * idleScale;
    ty += Math.sin(time * 1.45) * 0.0024 * idleScale;

    // Asymmetric CoD figure-8 locomotion bob.
    if (isGrounded && speedRatio > 0.05) {
      this.bobPhase += dt * (isSprinting ? 13.8 : 8.6);
    } else {
      this.bobPhase += dt * 1.6;
    }
    const bobScale = (1 - adsBlend * 0.85) * (isGrounded ? Math.min(1, speedRatio + 0.08) : 0.14);
    const bobAmp = isSprinting ? 0.017 : 0.008;
    tx += Math.sin(this.bobPhase) * bobAmp * bobScale;
    ty -= Math.abs(Math.cos(this.bobPhase)) * bobAmp * 1.25 * bobScale;
    rz += Math.cos(this.bobPhase) * (isSprinting ? 0.042 : 0.018) * bobScale;
    rx += Math.sin(this.bobPhase * 2) * (isSprinting ? 0.02 : 0.008) * bobScale;

    // Strafe banking & airborne inertia lag.
    const smoothStrafeRate = 1 - Math.exp(-dt * 12);
    this.strafeSmooth += (THREE.MathUtils.clamp(strafeRatio, -1, 1) - this.strafeSmooth) * smoothStrafeRate;
    const strafeScale = 1 - adsBlend * 0.75;
    tx -= this.strafeSmooth * 0.012 * strafeScale;
    rz -= this.strafeSmooth * 0.062 * strafeScale;

    const targetAirLag = isGrounded ? 0 : THREE.MathUtils.clamp(-velY * 0.0045, -0.028, 0.028);
    this.airLagY += (targetAirLag - this.airLagY) * (1 - Math.exp(-dt * 10));
    ty += this.airLagY * (1 - adsBlend * 0.65);

    if (isSliding && adsBlend < 0.5) {
      ty -= 0.025;
      rz += 0.36;
      ry += 0.08;
    }

    if (isSprinting && !isSliding && adsBlend < 0.2 && !inspectActive && reloadPhase === 'idle' && cycleProgress === 0) {
      tx -= 0.055;
      ty += 0.028;
      tz += 0.018;
      rx += 0.4;
      ry += 0.36;
      rz -= 0.22;
    }

    // Framerate-independent exponentially smoothed look sway.
    const invDt = 1 / Math.max(0.004, dt);
    const rateYaw = THREE.MathUtils.clamp(yawDelta * invDt, -8, 8);
    const ratePitch = THREE.MathUtils.clamp(pitchDelta * invDt, -8, 8);
    const swayAlpha = 1 - Math.exp(-dt * 14);
    this.swayYaw += (rateYaw - this.swayYaw) * swayAlpha;
    this.swayPitch += (ratePitch - this.swayPitch) * swayAlpha;

    const swayAmt = 1 - adsBlend * 0.76;
    tx += this.swayYaw * 0.0052 * swayAmt;
    ty += -this.swayPitch * 0.0042 * swayAmt;
    ry += this.swayYaw * 0.0135 * swayAmt;
    rx += this.swayPitch * 0.0105 * swayAmt;
    rz += -this.swayYaw * 0.0075 * swayAmt;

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

    // Snappy mechanical blowback kick on slides during recoil (in unscaled brick-stud units).
    this.blowbackAmt *= Math.exp(-dt * 24);
    if (this.blowbackAmt < 0.001) this.blowbackAmt = 0;
    const blowback = Math.max(this.blowbackAmt * 1.65, (this.kickPosSpring.val.z / Math.max(0.01, s)) * 0.45);
    if (blowback > 0.01 && cycleAction === 'none') {
      parts.slide.position.z = blowback;
    }

    // Post-shot cycle animations (real stud-scale travel: ~5-6.5 cm!).
    if (cycleAction === 'pump' && cycleProgress > 0) {
      const p = cycleProgress;
      // Brief anticipation nudge before pulling pump hard back and slamming forward.
      const stroke =
        p < 0.14
          ? -easeOutCubic(p / 0.14) * 0.18
          : p < 0.56
            ? easeInOutCubic((p - 0.14) / 0.42)
            : 1 - easeOutBack((p - 0.56) / 0.44);
      parts.pump.position.z = stroke * 2.5;
      parts.pump.position.y = -Math.max(0, stroke) * 0.14;
      rx += Math.max(0, stroke) * 0.11;
      rz += Math.max(0, stroke) * 0.12;
    } else if (cycleAction === 'bolt' && cycleProgress > 0) {
      const p = cycleProgress;
      const pull =
        p < 0.22
          ? 0
          : p < 0.52
            ? easeInOutCubic((p - 0.22) / 0.3)
            : p < 0.78
              ? 1 - easeInOutCubic((p - 0.52) / 0.26)
              : 0;
      const lift =
        p < 0.22
          ? easeOutCubic(p / 0.22)
          : p < 0.78
            ? 1
            : 1 - easeInOutCubic((p - 0.78) / 0.22);
      parts.bolt.position.z = pull * 2.4;
      parts.bolt.position.y = lift * 0.55;
      parts.bolt.rotation.z = -lift * 0.58;
      rz -= lift * 0.2;
      rx += pull * 0.08;
    }

    // Distinct weighted eased reload choreographies in REAL brick-stud units (~10-16 cm travel!).
    // Includes anticipation wind-up, hand-locked mag out/in, overshoot & elastic settle.
    if (reloadPhase === 'reloading') {
      const p = reloadProgress;
      const cant = Math.sin(easeInOutCubic(p) * Math.PI);
      // Brief anticipation lift/tense right before pulling the mag free (p = 0..0.10).
      const windUp = p < 0.10 ? Math.sin((p / 0.10) * Math.PI) : 0;

      if (reloadMode === 'topMag') {
        rz -= cant * 0.36;
        rx += cant * 0.2 - windUp * 0.06;
        ty -= cant * 0.022 - windUp * 0.014;
        if (p < 0.10) {
          parts.magazine.position.y = windUp * 0.35;
        } else if (p < 0.38) {
          const k = easeInOutCubic((p - 0.10) / 0.28);
          parts.magazine.position.y = k * 4.8;
          parts.magazine.position.z = -k * 1.15;
          parts.magazine.visible = true;
        } else if (p < 0.52) {
          parts.magazine.position.y = 6.0;
          parts.magazine.position.z = -1.5;
          parts.magazine.visible = false;
        } else if (p < 0.80) {
          const ins = easeOutBack((p - 0.52) / 0.28);
          parts.magazine.visible = true;
          parts.magazine.position.y = (1 - Math.min(1.06, ins)) * 5.0;
          parts.magazine.position.z = -(1 - Math.min(1.0, ins)) * 0.8;
        } else {
          const slap = Math.sin(easeOutCubic((p - 0.80) / 0.20) * Math.PI);
          ty -= slap * 0.032;
          if (isDryReload) parts.bolt.position.z = slap * 2.0;
        }
      } else if (reloadMode === 'drum') {
        rz += cant * 0.58;
        ry += cant * 0.26;
        tx -= cant * 0.048;
        ty += windUp * 0.015;
        if (p < 0.10) {
          parts.magazine.position.y = windUp * 0.22;
        } else if (p < 0.38) {
          const drop = easeInOutCubic((p - 0.10) / 0.28);
          parts.magazine.position.y = -drop * 6.8;
          parts.magazine.visible = true;
        } else if (p < 0.52) {
          parts.magazine.position.y = -7.6;
          parts.magazine.visible = false;
        } else if (p < 0.82) {
          const ins = easeOutBack((p - 0.52) / 0.30);
          parts.magazine.visible = true;
          parts.magazine.position.y = -(1 - Math.min(1.06, ins)) * 6.5;
        } else if (isDryReload) {
          const rack = Math.sin(easeOutCubic((p - 0.82) / 0.18) * Math.PI);
          parts.bolt.position.z = rack * 2.2;
          ty -= rack * 0.02;
        } else {
          const seat = Math.sin(easeOutCubic((p - 0.82) / 0.18) * Math.PI);
          ty += seat * 0.016;
        }
      } else if (reloadMode === 'shellByShell') {
        const wave = Math.sin(easeInOutCubic(p) * Math.PI);
        rz += 0.52;
        ry += 0.18;
        tx -= 0.032;
        ty -= 0.018 + wave * 0.022;
        rx += wave * 0.12;
      } else {
        // Classic & AK rock-and-lock magazine reload: real 13-16cm mag travel + snappy bolt/slide rack!
        rz += cant * (blueprint.id === 'ak47' ? 0.56 : 0.64);
        ry += cant * 0.36;
        tx -= cant * 0.05;
        ty += cant * 0.018 + windUp * 0.016;
        rx -= windUp * 0.07;

        const outEnd = 0.36;
        const grabEnd = isDryReload ? 0.48 : 0.52;
        const inEnd = isDryReload ? 0.74 : 0.84;

        if (p < 0.10) {
          // Anticipation tension before mag drops
          parts.magazine.position.y = windUp * 0.18;
        } else if (p < outEnd) {
          const drop = easeInOutCubic((p - 0.10) / (outEnd - 0.10));
          parts.magazine.position.y = -drop * 6.2;
          if (blueprint.id === 'ak47') parts.magazine.rotation.x = -drop * 0.72;
          parts.magazine.visible = true;
        } else if (p < grabEnd) {
          parts.magazine.position.y = -7.2;
          parts.magazine.visible = false;
        } else if (p < inEnd) {
          const ins = easeOutBack((p - grabEnd) / (inEnd - grabEnd));
          parts.magazine.visible = true;
          parts.magazine.position.y = -(1 - Math.min(1.06, ins)) * 5.8;
          if (blueprint.id === 'ak47') parts.magazine.rotation.x = -(1 - Math.min(1.0, ins)) * 0.56;
        } else if (isDryReload) {
          // Brief anticipation forward push before hard bolt/slide pull & snap release.
          const u = (p - inEnd) / (1 - inEnd);
          const rack = u < 0.18 ? -Math.sin((u / 0.18) * Math.PI) * 0.15 : Math.sin(easeOutCubic((u - 0.18) / 0.82) * Math.PI);
          parts.slide.position.z = rack * 2.1;
          parts.bolt.position.z = rack * 2.4;
          rx += Math.max(0, rack) * 0.055;
        } else {
          // Tactical settle bump after seating the fresh mag.
          const settle = Math.sin(easeOutCubic((p - inEnd) / (1 - inEnd)) * Math.PI);
          ty += settle * 0.015;
          rx -= settle * 0.035;
        }
      }
    }

    // Weighted weapon draw arc.
    const dip = easeInOutCubic(switchDip);
    ty -= dip * 0.24;
    rx -= dip * 0.56;
    rz += dip * 0.28;

    this.posSpring.target.set(tx, ty, tz);
    this.rotSpring.target.set(rx, ry, rz);

    stepSpring3(this.posSpring, adsBlend > 0.3 ? 310 : 195, adsBlend > 0.3 ? 30 : 22, dt);
    stepSpring3(this.rotSpring, 200, 22, dt);
    stepSpring3(this.kickPosSpring, 255, 24, dt);
    stepSpring3(this.kickRotSpring, 240, 20, dt);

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
    if (parts.evo3.visible) {
      const pulse = evoPopScale * (1 + Math.sin(time * 5.2) * 0.022);
      parts.evo3.scale.setScalar(pulse);
    }
    if (parts.evo4.visible) {
      const pulse4 = evoPopScale * (1 + Math.sin(time * 8.4) * 0.036);
      parts.evo4.scale.setScalar(pulse4);
    }
  }
}
