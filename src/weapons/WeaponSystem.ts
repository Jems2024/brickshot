import * as THREE from 'three/webgpu';
import { BrickBuilder, type BuiltBrickModel } from '../bricks/BrickBuilder.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import type {
  PlasticColorName,
  ReloadHudState,
  SnapReloadPhase,
  WeaponEvolutionLevel,
  WeaponHudSlot,
  WeaponId,
} from '../core/Types.ts';
import { FirstPersonHands } from './FirstPersonHands.ts';
import { SpringAnimator } from './SpringAnimator.ts';
import { WEAPON_BLUEPRINTS, type WeaponBlueprint } from './WeaponBlueprints.ts';
import {
  getEffectiveStats,
  getEvolutionLevel,
  WEAPON_STATS,
} from './WeaponStats.ts';

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'blaster', 'rifle', 'sword'];

export interface WeaponRuntimeState {
  id: WeaponId;
  ammo: number;
  overclockCharges: number;
}

export interface SnapReloadState {
  phase: SnapReloadPhase;
  elapsed: number;
  duration: number;
  attempted: boolean;
  feedback: 'none' | 'perfect' | 'jammed';
  feedbackTimer: number;
}

export interface FireResult {
  fired: boolean;
  weaponId: WeaponId;
  isMelee: boolean;
  isHeavy: boolean;
  overclock: boolean;
  damage: number;
  headshotMult: number;
  pellets: number;
  spreadDeg: number;
  range: number;
  muzzleWorld: THREE.Vector3;
  tracerColor: number;
}

export interface EjectEvent {
  positionWorld: THREE.Vector3;
  color: PlasticColorName;
}

export class WeaponSystem {
  readonly viewModelRoot = new THREE.Group();
  readonly weaponMount = new THREE.Group();

  private bus: EventBus;
  private models = new Map<WeaponId, BuiltBrickModel>();
  private states = new Map<WeaponId, WeaponRuntimeState>();
  private animator = new SpringAnimator();
  private hands: FirstPersonHands | null = null;

  private activeId: WeaponId = 'pistol';
  private cubes = 0;
  private evolution: WeaponEvolutionLevel = 1;
  private evoPopScale = 1.0;

  private fireCooldown = 0;
  private switchDip = 0;
  private adsBlend = 0;
  private inspectActive = false;
  private inspectElapsed = 0;
  private meleeSwingElapsed = -1;
  private meleeHeavy = false;
  private snapReloadCount = 0;
  private lastFireHeld = false;
  private lastRightHeld = false;

  private reload: SnapReloadState = {
    phase: 'idle',
    elapsed: 0,
    duration: 1.5,
    attempted: false,
    feedback: 'none',
    feedbackTimer: 0,
  };

  private pendingEject: EjectEvent | null = null;
  private ejectFiredForReload = false;

  constructor(brickBuilder: BrickBuilder, bus: EventBus, palette?: PlasticPalette) {
    this.bus = bus;
    this.viewModelRoot.add(this.weaponMount);

    if (palette) {
      this.hands = new FirstPersonHands(palette);
      this.weaponMount.add(this.hands.root);
    }

    for (const id of WEAPON_ORDER) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = brickBuilder.buildModel(bp.specs, bp.scale);
      model.root.visible = id === this.activeId;
      this.models.set(id, model);
      this.weaponMount.add(model.root);

      const eff = getEffectiveStats(id, 1, false);
      this.states.set(id, {
        id,
        ammo: eff.magSize,
        overclockCharges: 0,
      });
    }

    const activeBp = WEAPON_BLUEPRINTS[this.activeId];
    this.animator.bindBlueprint(activeBp, this.models.get(this.activeId)!.parts);
    this.hands?.attachToWeapon(activeBp);
  }

  getActiveId(): WeaponId {
    return this.activeId;
  }

  getActiveBlueprint(): WeaponBlueprint {
    return WEAPON_BLUEPRINTS[this.activeId];
  }

  getActiveState(): WeaponRuntimeState {
    return this.states.get(this.activeId)!;
  }

  getEvolutionLevel(): WeaponEvolutionLevel {
    return this.evolution;
  }

  getCubes(): number {
    return this.cubes;
  }

  getSnapReloadCount(): number {
    return this.snapReloadCount;
  }

  getAdsBlend(): number {
    return this.adsBlend;
  }

  consumeEjectEvent(): EjectEvent | null {
    const ev = this.pendingEject;
    this.pendingEject = null;
    return ev;
  }

  resetForNewMatch(): void {
    this.cubes = 0;
    this.evolution = 1;
    this.snapReloadCount = 0;
    this.fireCooldown = 0;
    this.adsBlend = 0;
    this.inspectActive = false;
    this.meleeSwingElapsed = -1;
    this.switchDip = 0.65;
    this.reload = {
      phase: 'idle',
      elapsed: 0,
      duration: 1.5,
      attempted: false,
      feedback: 'none',
      feedbackTimer: 0,
    };

    for (const id of WEAPON_ORDER) {
      const model = this.models.get(id)!;
      model.parts.evo2.visible = false;
      model.parts.evo3.visible = false;
      const eff = getEffectiveStats(id, 1, false);
      this.states.set(id, { id, ammo: eff.magSize, overclockCharges: 0 });
    }
    this.switchWeapon('pistol');
  }

  switchWeapon(id: WeaponId): boolean {
    if (id === this.activeId) return false;
    const prevModel = this.models.get(this.activeId);
    if (prevModel) prevModel.root.visible = false;

    this.activeId = id;
    const nextModel = this.models.get(id)!;
    nextModel.root.visible = true;
    this.animator.bindBlueprint(WEAPON_BLUEPRINTS[id], nextModel.parts);
    this.hands?.attachToWeapon(WEAPON_BLUEPRINTS[id]);

    this.switchDip = 1.0;
    this.fireCooldown = Math.max(this.fireCooldown, 0.16);
    this.inspectActive = false;
    this.meleeSwingElapsed = -1;
    this.reload.phase = 'idle';
    this.reload.elapsed = 0;
    this.reload.attempted = false;
    return true;
  }

  /** Grants cubes from pickups or killstreaks and evolves weapons live. */
  addCubes(amount: number): WeaponEvolutionLevel {
    const prev = this.evolution;
    this.cubes += amount;
    const next = getEvolutionLevel(this.cubes);
    if (next > prev) {
      this.evolution = next;
      this.evoPopScale = 1.65;
      for (const id of WEAPON_ORDER) {
        const model = this.models.get(id)!;
        model.parts.evo2.visible = next >= 2;
        model.parts.evo3.visible = next >= 3;
        const st = this.states.get(id)!;
        const eff = getEffectiveStats(id, next, false);
        st.ammo = eff.magSize;
      }
      this.animator.addSnapPunch();
      this.bus.emit('weaponEvolve', {
        weaponId: this.activeId,
        level: next,
        isPlayer: true,
      });
    }
    return this.evolution;
  }

  addLandingDip(speed: number): void {
    this.animator.addLandingDip(speed);
  }

  startInspect(): void {
    if (this.reload.phase !== 'idle') return;
    this.inspectActive = true;
    this.inspectElapsed = 0;
  }

  /** Starts a Snap Reload or resolves the active-reload snap attempt. */
  triggerReloadOrSnap(): 'started' | 'perfect' | 'jammed' | 'ignored' {
    const base = WEAPON_STATS[this.activeId];
    const st = this.states.get(this.activeId)!;
    const eff = getEffectiveStats(this.activeId, this.evolution, false);

    if (this.reload.phase === 'idle') {
      if (!base.isMelee && st.ammo >= eff.magSize) return 'ignored';
      if (base.isMelee && st.overclockCharges >= 3) return 'ignored';

      this.inspectActive = false;
      this.reload.phase = 'disassembling';
      this.reload.elapsed = 0;
      this.reload.duration = base.reloadSec;
      this.reload.attempted = false;
      this.ejectFiredForReload = false;
      this.bus.emit('reloadStart', { weaponId: this.activeId });
      return 'started';
    }

    if (this.reload.attempted) return 'ignored';

    const progress = this.reload.elapsed / this.reload.duration;
    // Ignore accidental instant double-tap during the first 12%.
    if (progress < 0.12) return 'ignored';

    this.reload.attempted = true;
    if (progress >= base.snapWindowStart && progress <= base.snapWindowEnd) {
      // PERFECT ¡SNAP! Halves remaining reload time and grants Overclock charges!
      this.reload.feedback = 'perfect';
      this.reload.feedbackTimer = 1.25;
      this.reload.phase = 'finishing';
      this.reload.duration = Math.max(0.25, this.reload.elapsed + (this.reload.duration - this.reload.elapsed) * 0.2);
      st.overclockCharges = base.isMelee ? 3 : Math.min(eff.magSize, Math.max(4, Math.ceil(eff.magSize * 0.35)));
      this.snapReloadCount++;
      this.animator.addSnapPunch();
      this.bus.emit('reloadSnap', { weaponId: this.activeId, result: 'perfect' });
      return 'perfect';
    }

    // Missed snap window -> brief jam penalty.
    this.reload.feedback = 'jammed';
    this.reload.feedbackTimer = 0.9;
    this.reload.phase = 'jammed';
    this.reload.duration += 0.42;
    this.bus.emit('reloadSnap', { weaponId: this.activeId, result: 'jammed' });
    return 'jammed';
  }

  getMuzzleWorldPosition(): THREE.Vector3 {
    const bp = WEAPON_BLUEPRINTS[this.activeId];
    const model = this.models.get(this.activeId)!;
    const v = new THREE.Vector3(bp.muzzleLocal.x, bp.muzzleLocal.y, bp.muzzleLocal.z);
    model.root.localToWorld(v);
    return v;
  }

  update(
    dt: number,
    time: number,
    opts: {
      fireHeld: boolean;
      adsHeld: boolean;
      reloadPressed: boolean;
      inspectPressed: boolean;
      switchTo: WeaponId | null;
      speedRatio: number;
      isGrounded: boolean;
      isSprinting: boolean;
      isSliding: boolean;
      yawDelta: number;
      pitchDelta: number;
      alive: boolean;
    },
  ): FireResult | null {
    if (opts.switchTo && opts.alive) {
      this.switchWeapon(opts.switchTo);
    }

    if (this.reload.feedbackTimer > 0) {
      this.reload.feedbackTimer = Math.max(0, this.reload.feedbackTimer - dt);
      if (this.reload.feedbackTimer === 0) this.reload.feedback = 'none';
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.switchDip = Math.max(0, this.switchDip - dt * 4.5);
    this.evoPopScale = THREE.MathUtils.lerp(this.evoPopScale, 1.0, Math.min(1, dt * 11));

    const bp = WEAPON_BLUEPRINTS[this.activeId];
    const base = WEAPON_STATS[this.activeId];
    const st = this.states.get(this.activeId)!;

    // Reload / Snap progression.
    if (opts.alive && opts.reloadPressed) {
      this.triggerReloadOrSnap();
    }

    const fireJustPressed = opts.fireHeld && !this.lastFireHeld;
    const rightJustPressed = opts.adsHeld && !this.lastRightHeld;

    // Clicking Left Mouse during the active reload window also triggers ¡SNAP!
    if (
      opts.alive &&
      fireJustPressed &&
      this.reload.phase !== 'idle' &&
      !this.reload.attempted &&
      this.reload.elapsed / this.reload.duration >= 0.14
    ) {
      this.triggerReloadOrSnap();
    }

    if (this.reload.phase !== 'idle') {
      this.reload.elapsed += dt;
      const p = this.reload.elapsed / this.reload.duration;

      if (!this.ejectFiredForReload && p >= 0.24 && !bp.isMelee) {
        this.ejectFiredForReload = true;
        const pos = new THREE.Vector3(bp.ejectLocal.x, bp.ejectLocal.y, bp.ejectLocal.z);
        this.models.get(this.activeId)!.root.localToWorld(pos);
        const ejectColor: PlasticColorName =
          bp.id === 'pistol' ? 'cyan' : bp.id === 'blaster' ? 'energyGold' : 'purple';
        this.pendingEject = { positionWorld: pos, color: ejectColor };
      }

      if (this.reload.phase !== 'jammed' && this.reload.phase !== 'finishing') {
        if (p >= base.snapWindowStart && p <= base.snapWindowEnd) {
          this.reload.phase = 'snapWindow';
        } else if (p > base.snapWindowEnd) {
          this.reload.phase = 'finishing';
        }
      }

      if (p >= 1.0) {
        const eff = getEffectiveStats(this.activeId, this.evolution, false);
        const hadOverclock = st.overclockCharges > 0;
        if (!base.isMelee) {
          st.ammo = eff.magSize;
        }
        this.reload.phase = 'idle';
        this.reload.elapsed = 0;
        this.reload.attempted = false;
        this.bus.emit('reloadComplete', { weaponId: this.activeId, overclock: hadOverclock });
      }
    }

    // Weapon inspection (F).
    if (opts.alive && opts.inspectPressed) {
      this.startInspect();
    }
    if (this.inspectActive) {
      this.inspectElapsed += dt;
      if (this.inspectElapsed >= 2.2 || opts.fireHeld || opts.adsHeld || opts.isSprinting) {
        this.inspectActive = false;
      }
    }

    // ADS blend.
    const wantAds = opts.alive && opts.adsHeld && this.reload.phase === 'idle' && !bp.isMelee;
    const adsStep = dt / base.adsTimeSec;
    this.adsBlend = wantAds
      ? Math.min(1, this.adsBlend + adsStep)
      : Math.max(0, this.adsBlend - adsStep * 1.15);

    // Melee swing progression.
    if (this.meleeSwingElapsed >= 0) {
      this.meleeSwingElapsed += dt;
      const swingDur = this.meleeHeavy ? 0.42 : 0.28;
      if (this.meleeSwingElapsed >= swingDur) {
        this.meleeSwingElapsed = -1;
      }
    }

    // Fire / Slash execution.
    let result: FireResult | null = null;
    if (opts.alive && this.reload.phase === 'idle' && this.fireCooldown <= 0 && this.switchDip < 0.35) {
      const wantFire = base.auto ? opts.fireHeld : fireJustPressed;
      const wantHeavyMelee = bp.isMelee && rightJustPressed;

      if (bp.isMelee && (wantFire || wantHeavyMelee)) {
        const isHeavy = wantHeavyMelee;
        const oc = st.overclockCharges > 0;
        if (oc) st.overclockCharges--;
        const eff = getEffectiveStats(this.activeId, this.evolution, oc);

        this.meleeSwingElapsed = 0;
        this.meleeHeavy = isHeavy;
        this.fireCooldown = isHeavy ? (base.heavyCooldownSec ?? 0.78) : eff.fireIntervalSec;
        this.animator.addRecoil(base.recoilKickZ, base.recoilPitchRad, base.recoilYawRad);

        result = {
          fired: true,
          weaponId: this.activeId,
          isMelee: true,
          isHeavy,
          overclock: oc,
          damage: isHeavy ? Math.round((base.heavyDamage ?? 110) * (this.evolution === 3 ? 1.24 : this.evolution === 2 ? 1.12 : 1) * (oc ? 1.45 : 1)) : eff.damage,
          headshotMult: base.headshotMult,
          pellets: 1,
          spreadDeg: 0,
          range: isHeavy ? (base.heavyRange ?? 4.1) + (this.evolution - 1) * 0.45 : eff.reach,
          muzzleWorld: this.getMuzzleWorldPosition(),
          tracerColor: oc ? 0xffd029 : base.tracerColor,
        };
      } else if (!bp.isMelee && wantFire) {
        if (st.ammo > 0) {
          const oc = st.overclockCharges > 0;
          if (oc) st.overclockCharges--;
          st.ammo--;

          const eff = getEffectiveStats(this.activeId, this.evolution, oc);
          this.fireCooldown = eff.fireIntervalSec;
          const recoilScale = (this.adsBlend > 0.5 ? 0.58 : 1.0) * eff.recoilMult;
          this.animator.addRecoil(
            base.recoilKickZ * recoilScale,
            base.recoilPitchRad * recoilScale,
            base.recoilYawRad * recoilScale,
          );

          result = {
            fired: true,
            weaponId: this.activeId,
            isMelee: false,
            isHeavy: false,
            overclock: oc,
            damage: eff.damage,
            headshotMult: base.headshotMult,
            pellets: base.pellets,
            spreadDeg: THREE.MathUtils.lerp(base.hipSpreadDeg, base.adsSpreadDeg, this.adsBlend),
            range: base.range,
            muzzleWorld: this.getMuzzleWorldPosition(),
            tracerColor: oc ? 0xffd029 : this.evolution === 3 ? 0x22e8ff : base.tracerColor,
          };
        } else {
          this.triggerReloadOrSnap();
        }
      }
    }

    this.lastFireHeld = opts.fireHeld;
    this.lastRightHeld = opts.adsHeld;

    const swingDur = this.meleeHeavy ? 0.42 : 0.28;
    const activeModel = this.models.get(this.activeId)!;
    this.animator.update(this.weaponMount, {
      dt,
      time,
      blueprint: bp,
      parts: activeModel.parts,
      speedRatio: opts.speedRatio,
      isGrounded: opts.isGrounded,
      isSprinting: opts.isSprinting,
      isSliding: opts.isSliding,
      isAds: wantAds,
      adsBlend: this.adsBlend,
      yawDelta: opts.yawDelta,
      pitchDelta: opts.pitchDelta,
      reloadPhase: this.reload.phase,
      reloadProgress: this.reload.phase === 'idle' ? 0 : Math.min(1, this.reload.elapsed / this.reload.duration),
      inspectActive: this.inspectActive,
      inspectProgress: Math.min(1, this.inspectElapsed / 2.2),
      meleeSwingProgress: this.meleeSwingElapsed >= 0 ? Math.min(1, this.meleeSwingElapsed / swingDur) : 0,
      meleeHeavy: this.meleeHeavy,
      switchDip: this.switchDip,
      evoPopScale: this.evoPopScale,
    });

    this.hands?.update(
      bp,
      activeModel.parts,
      this.reload.phase,
      this.reload.phase === 'idle' ? 0 : Math.min(1, this.reload.elapsed / this.reload.duration),
      this.adsBlend,
      this.inspectActive,
    );

    return result;
  }

  getReloadHudState(): ReloadHudState {
    const base = WEAPON_STATS[this.activeId];
    return {
      active: this.reload.phase !== 'idle',
      phase: this.reload.phase,
      progress: this.reload.phase === 'idle' ? 0 : Math.min(1, this.reload.elapsed / this.reload.duration),
      windowStart: base.snapWindowStart,
      windowEnd: base.snapWindowEnd,
      feedback: this.reload.feedback,
      feedbackTimer: this.reload.feedbackTimer,
    };
  }

  getSlotsHud(): WeaponHudSlot[] {
    return WEAPON_ORDER.map((id) => {
      const bp = WEAPON_BLUEPRINTS[id];
      const st = this.states.get(id)!;
      const eff = getEffectiveStats(id, this.evolution, false);
      return {
        id,
        label: bp.displayName,
        slot: bp.slot,
        ammo: st.ammo,
        maxAmmo: eff.magSize,
        evolution: this.evolution,
        overclock: st.overclockCharges,
      };
    });
  }
}
