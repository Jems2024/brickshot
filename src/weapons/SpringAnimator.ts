import { magOffset, magTravel, PICKUP, RACK, rackPull, RELEASE, smoothPhase, pulse, RELOAD_POSE, DRY_SEAT, TACTICAL_SEAT } from './ReloadMotion.ts';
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
  isTacticalSprinting?: boolean;
  isSliding: boolean;
  isMantling?: boolean;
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
  meleeActive?: boolean;
  meleeProgress?: number;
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
  private normalSprintBlend = 0;
  private tacSprintBlend = 0;
  private slideBlend = 0;
  private mantleBlend = 0;
  private magazineBumper?: THREE.Object3D;
  private boundWeaponId: WeaponId | null = null;

  getBobPhase(): number {
    return this.bobPhase;
  }

  getTacSprintBlend(): number {
    return this.tacSprintBlend;
  }

  bindBlueprint(bp: WeaponBlueprint, parts: Record<BrickPartGroup, THREE.Group>): void {
    this.boundWeaponId = bp.id;
    this.magazineBumper = parts.evo2.getObjectByName('magazineBumper');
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

  addMeleeHitKick(): void {
    this.kickPosSpring.vel.z += 1.6;
    this.kickRotSpring.vel.x += 1.2;
    this.kickRotSpring.vel.z -= 1.8;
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
      isTacticalSprinting = false,
      isSliding,
      isMantling = false,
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
      meleeActive = false,
      meleeProgress = 0,
      switchDip,
      evoPopScale,
    } = ctx;

    if (this.boundWeaponId !== blueprint.id) {
      this.bindBlueprint(blueprint, parts);
    }

    const s = blueprint.scale;
    const adsPosX = -blueprint.adsSightLocal.x * s;
    const adsPosY = -blueprint.adsSightLocal.y * s;
    // Leave room between the eye and the back of the sight at full ADS.
    const adsPosZ = -blueprint.adsSightLocal.z * s - 0.049;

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

    const isPistol = blueprint.id === 'snap9' || blueprint.id === 'eagle50';
    const isSniper = blueprint.id === 'boltAwp' || blueprint.id === 'block50Cal';
    const isHeavy = isSniper || blueprint.id === 'brickPump12' || blueprint.id === 'auto12';

    const canSprintPose =
      !isSliding &&
      !isMantling &&
      !meleeActive &&
      adsBlend < 0.2 &&
      !inspectActive &&
      reloadPhase === 'idle' &&
      cycleProgress === 0;
    const wantTacSprint = isTacticalSprinting && canSprintPose;
    const wantNormalSprint = isSprinting && !isTacticalSprinting && canSprintPose;

    this.tacSprintBlend +=
      ((wantTacSprint ? 1 : 0) - this.tacSprintBlend) *
      (1 - Math.exp(-dt * (wantTacSprint ? 13 : meleeActive ? 36 : 22)));
    if (this.tacSprintBlend < 1e-4) this.tacSprintBlend = 0;

    this.normalSprintBlend +=
      ((wantNormalSprint ? 1 : 0) - this.normalSprintBlend) *
      (1 - Math.exp(-dt * (wantNormalSprint ? 14 : meleeActive ? 36 : 21)));
    if (this.normalSprintBlend < 1e-4) this.normalSprintBlend = 0;

    this.slideBlend +=
      ((isSliding ? 1 : 0) - this.slideBlend) *
      (1 - Math.exp(-dt * (isSliding ? 16 : 20)));
    if (this.slideBlend < 1e-4) this.slideBlend = 0;

    this.mantleBlend +=
      ((isMantling ? 1 : 0) - this.mantleBlend) *
      (1 - Math.exp(-dt * (isMantling ? 18 : 16)));
    if (this.mantleBlend < 1e-4) this.mantleBlend = 0;

    // Asymmetric CoD figure-8 locomotion bob (distinct walk / sprint / tactical sprint cadences).
    if (isGrounded && speedRatio > 0.05) {
      const cadence = wantTacSprint ? 14.8 : isSprinting ? 11.4 : 8.4;
      this.bobPhase += dt * cadence;
    } else {
      this.bobPhase += dt * 1.5;
    }
    const bobScale = (1 - adsBlend * 0.88) * (isGrounded ? Math.min(1, speedRatio + 0.06) : 0.12);
    const bobAmp = wantTacSprint ? 0.0155 : isSprinting ? 0.0115 : 0.0068;
    tx += Math.sin(this.bobPhase) * bobAmp * bobScale;
    ty -= Math.abs(Math.cos(this.bobPhase)) * bobAmp * (wantTacSprint ? 1.35 : 1.15) * bobScale;
    rz += Math.cos(this.bobPhase) * (wantTacSprint ? 0.052 : isSprinting ? 0.028 : 0.014) * bobScale;
    rx += Math.sin(this.bobPhase * 2) * (wantTacSprint ? 0.026 : isSprinting ? 0.014 : 0.007) * bobScale;

    // Strafe banking & airborne inertia lag.
    const smoothStrafeRate = 1 - Math.exp(-dt * 12);
    this.strafeSmooth += (THREE.MathUtils.clamp(strafeRatio, -1, 1) - this.strafeSmooth) * smoothStrafeRate;
    const strafeScale = 1 - adsBlend * 0.78;
    tx -= this.strafeSmooth * 0.011 * strafeScale;
    rz -= this.strafeSmooth * 0.055 * strafeScale;

    const targetAirLag = isGrounded ? 0 : THREE.MathUtils.clamp(-velY * 0.0042, -0.026, 0.026);
    this.airLagY += (targetAirLag - this.airLagY) * (1 - Math.exp(-dt * 10));
    ty += this.airLagY * (1 - adsBlend * 0.7);

    // CoD Tactical Stance Slide: smooth diagonal cant that lets players fire or ADS mid-slide.
    if (this.slideBlend > 0) {
      const slideVis = this.slideBlend * (1 - adsBlend * 0.72);
      tx -= 0.015 * slideVis;
      ty -= 0.026 * slideVis;
      tz -= 0.014 * slideVis;
      rx -= 0.03 * slideVis;
      ry += 0.065 * slideVis;
      rz += 0.44 * slideVis;
    }

    // CoD Normal Sprint: clean low-ready diagonal carry in lower-right corner (keeps center wide open).
    if (this.normalSprintBlend > 0) {
      const sb = this.normalSprintBlend * (1 - adsBlend);
      tx += (isPistol ? 0.012 : 0.004) * sb;
      ty -= (isPistol ? 0.044 : 0.048) * sb;
      tz -= 0.016 * sb;
      rx -= (isPistol ? 0.16 : 0.14) * sb;
      ry += (isPistol ? 0.34 : 0.44) * sb;
      rz += (isPistol ? 0.14 : 0.2) * sb;
    }

    // CoD Tactical Sprint: iconic high-ready one-handed raised barrel tucked on the FAR RIGHT
    // so the entire center sightline stays 100% open while pumping athletically.
    if (this.tacSprintBlend > 0) {
      const tb = this.tacSprintBlend * (1 - adsBlend);
      tx += (isPistol ? 0.036 : isSniper ? 0.056 : 0.048) * tb;
      ty -= (isPistol ? 0.014 : isHeavy ? 0.036 : 0.024) * tb;
      tz -= (isPistol ? 0.022 : 0.018) * tb;
      rx += (isPistol ? 0.98 : isSniper ? 0.84 : 0.94) * tb;
      ry += (isPistol ? 0.11 : 0.15) * tb + Math.cos(this.bobPhase) * 0.03 * tb;
      rz += (isPistol ? 0.17 : 0.23) * tb;
    }

    // CoD Ledge Mantle vault dip.
    if (this.mantleBlend > 0) {
      const mb = this.mantleBlend * (1 - adsBlend * 0.5);
      tx += 0.035 * mb;
      ty -= 0.095 * mb;
      rx -= 0.42 * mb;
      rz += 0.28 * mb;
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

    // Call of Duty Weapon Melee Bash: quick back-right wind-up -> violent cross-body whip -> smooth recovery.
    if (meleeActive) {
      const p = Math.max(0, Math.min(1, meleeProgress));
      const windX = 0.045;
      const windY = -0.022;
      const windZ = 0.042;
      const windRx = 0.14;
      const windRy = -0.3;
      const windRz = -0.26;
      const bashX = -0.23;
      const bashY = 0.04;
      const bashZ = -0.17;
      const bashRx = -0.26;
      const bashRy = 1.08;
      const bashRz = 0.94;
      if (p < 0.16) {
        const w = easeOutCubic(p / 0.16);
        tx += windX * w;
        ty += windY * w;
        tz += windZ * w;
        rx += windRx * w;
        ry += windRy * w;
        rz += windRz * w;
      } else if (p < 0.38) {
        const sT = easeOutCubic((p - 0.16) / 0.22);
        tx += THREE.MathUtils.lerp(windX, bashX, sT);
        ty += THREE.MathUtils.lerp(windY, bashY, sT);
        tz += THREE.MathUtils.lerp(windZ, bashZ, sT);
        rx += THREE.MathUtils.lerp(windRx, bashRx, sT);
        ry += THREE.MathUtils.lerp(windRy, bashRy, sT);
        rz += THREE.MathUtils.lerp(windRz, bashRz, sT);
      } else {
        const rec = 1 - easeInOutCubic((p - 0.38) / 0.62);
        tx += bashX * rec;
        ty += bashY * rec;
        tz += bashZ * rec;
        rx += bashRx * rec;
        ry += bashRy * rec;
        rz += bashRz * rec;
      }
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

    // Lift and turn the receiver before the magazine leaves the well. Keep the
    // normal world camera and reticle fixed throughout the interaction.
    if (reloadPhase === 'reloading') {
      const p = reloadProgress;
      const shell = reloadMode === 'shellByShell';
      const top = reloadMode === 'topMag';
      const pistol = blueprint.id === 'snap9' || blueprint.id === 'eagle50';
      const pose = RELOAD_POSE[blueprint.id];
      const seat = isDryReload ? DRY_SEAT : TACTICAL_SEAT;
      const lift = shell ? 1 : smoothPhase(p, 0, 0.09 + pose.weight * 0.04) * (1 - smoothPhase(p, 0.83, 0.985));
      // Return the receiver toward the firing line as the magazine seats.
      // Lead the springs so the support hand stays below eye level on closure.
      const close = shell ? 0 : smoothPhase(p, 0.58, 0.78);
      const release = shell ? 0 : pulse(p, 0.1, 0.23, RELEASE);
      const dip = shell ? 0 : pulse(p, 0.25, 0.44, 0.6);
      const press = pulse(p, seat - 0.09, seat, seat + 0.055);
      const recover = shell ? 0 : pulse(p, 0.84, 0.925, 1);
      tx = THREE.MathUtils.lerp(tx, pistol ? 0.075 : 0.105, lift);
      ty = THREE.MathUtils.lerp(ty, top ? -0.064 : shell ? -0.022 : pistol ? 0.062 : 0.07, lift);
      tz = THREE.MathUtils.lerp(tz, -pose.reach, lift);
      rx = THREE.MathUtils.lerp(rx, pose.pitch, lift);
      ry = THREE.MathUtils.lerp(ry, pose.yaw, lift);
      rz = THREE.MathUtils.lerp(rz, pose.cant, lift);

      const settle = close * lift;
      ty -= (top ? 0.012 : pistol ? 0.105 : 0.11) * settle;
      ry -= (top ? 0.14 : 0.19) * settle;
      rz += (top ? -0.12 : 0.35) * settle;
      // Counter-movement at release, slight drop while reaching, positive seating stop.
      tx += 0.017 * dip - 0.038 * settle + 0.015 * recover;
      ty += 0.008 * release - 0.026 * dip + 0.011 * press - 0.018 * recover;
      tz += (0.023 * dip - 0.012 * press + 0.007 * release) / pose.weight;
      rx += 0.038 * release - 0.058 * dip + 0.032 * press - 0.035 * recover;
      ry += 0.055 * dip - 0.086 * recover;
      rz += (top ? -1 : 1) * (0.09 * release - 0.09 * dip + 0.048 * press) / pose.weight;
      if (shell) {
        ty += 0.009 * Math.sin(p * Math.PI);
      } else {
        const travel = magOffset(p, isDryReload);
        // Carry the same mesh out of frame and back, avoiding a visible pop or a duplicate prop.
        const exchange = smoothPhase(p, RELEASE - 0.04, 0.42) * (1 - smoothPhase(p, 0.42, PICKUP + 0.06));
        parts.magazine.position.x = -(top ? 9 : 3.2) * exchange;
        parts.magazine.position.y = travel * (pistol ? -3.8 : magTravel(reloadMode)) - (top ? 12 : pistol ? 6.4 : 7.25) * exchange;
        // Two separate arcs around the belt line, so the incoming magazine
        // does not just rewind the outgoing animation.
        const insert = pulse(p, 0.42, 0.56, seat);
        const turn = pulse(p, 0.16, RELEASE, PICKUP) - pulse(p, 0.42, 0.55, seat);
        parts.magazine.rotation.y = pose.twist * turn;
        parts.magazine.position.z = top ? -travel * 1.15 : -0.18 * exchange - 0.65 * insert;
        if (top) parts.magazine.rotation.x = -0.09 * turn;
        if (reloadMode === 'drum') parts.magazine.rotation.z = 0.18 * turn;
        if (blueprint.id === 'ak47') parts.magazine.rotation.x = -travel * 0.58;

        if (isDryReload) {
          const pull = rackPull(p);
          if (pistol) {
            // Slide stays open on an empty magazine until the thumb releases it.
            parts.slide.position.z = 1.4 * smoothPhase(p, 0, 0.09) * (1 - smoothPhase(p, RACK - 0.025, RACK + 0.015));
          } else if (parts.bolt.children.length) parts.bolt.position.z = pull * 2.4;
          else parts.slide.position.z = pull * 2.1;
          rx += pull * 0.046;
        }
      }
    }

    if (this.magazineBumper) {
      this.magazineBumper.position.copy(parts.magazine.position);
      this.magazineBumper.quaternion.copy(parts.magazine.quaternion);
    }

    const dip = easeInOutCubic(switchDip);
    ty -= dip * 0.24;
    rx -= dip * 0.56;
    rz += dip * 0.28;

    this.posSpring.target.set(tx, ty, tz);
    this.rotSpring.target.set(rx, ry, rz);

    stepSpring3(this.posSpring, adsBlend > 0.3 ? 340 : 225, adsBlend > 0.3 ? 32 : 24, dt);
    stepSpring3(this.rotSpring, 235, 24, dt);
    stepSpring3(this.kickPosSpring, 285, 26, dt);
    stepSpring3(this.kickRotSpring, 265, 22, dt);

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
