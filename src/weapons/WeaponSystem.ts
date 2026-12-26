import * as THREE from 'three/webgpu';
import { BrickBuilder, type BuiltBrickModel } from '../bricks/BrickBuilder.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import type {
  PlasticColorName,
  ReloadHudState,
  ReloadPhase,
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
}

export interface ClassicReloadState {
  phase: ReloadPhase;
  elapsed: number;
  duration: number;
}

export interface FireResult {
  fired: boolean;
  weaponId: WeaponId;
  isMelee: boolean;
  isHeavy: boolean;
  damage: number;
  headshotMult: number;
  pellets: number;
  spreadDeg: number;
  range: number;
  muzzleLocalVm: THREE.Vector3;
  tracerColor: number;
}

export interface EjectEvent {
  positionLocalVm: THREE.Vector3;
  color: PlasticColorName;
}

export class WeaponSystem {
  readonly viewModelRoot = new THREE.Group();
  readonly weaponMount = new THREE.Group();
  readonly hands: FirstPersonHands | null = null;

  private bus: EventBus;
  private models = new Map<WeaponId, BuiltBrickModel>();
  private states = new Map<WeaponId, WeaponRuntimeState>();
  private animator = new SpringAnimator();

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
  private lastFireHeld = false;
  private lastRightHeld = false;

  private reload: ClassicReloadState = {
    phase: 'idle',
    elapsed: 0,
    duration: 1.55,
  };

  private pendingEject: EjectEvent | null = null;
  private ejectFiredForReload = false;
  private magInFiredForReload = false;
  private scratchMuzzle = new THREE.Vector3();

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

      const eff = getEffectiveStats(id, 1);
      this.states.set(id, { id, ammo: eff.magSize });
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

  getAdsBlend(): number {
    return this.adsBlend;
  }

  getReticleOpacity(id: WeaponId = this.activeId): number {
    const mats = this.models.get(id)?.reticleMaterials;
    return mats && mats.length > 0 ? mats[0].opacity : 0;
  }

  consumeEjectEvent(): EjectEvent | null {
    const ev = this.pendingEject;
    this.pendingEject = null;
    return ev;
  }

  resetForNewMatch(): void {
    this.cubes = 0;
    this.evolution = 1;
    this.fireCooldown = 0;
    this.adsBlend = 0;
    this.inspectActive = false;
    this.meleeSwingElapsed = -1;
    this.switchDip = 0.6;
    this.reload = { phase: 'idle', elapsed: 0, duration: 1.55 };
    this.ejectFiredForReload = false;
    this.magInFiredForReload = false;

    for (const id of WEAPON_ORDER) {
      const model = this.models.get(id)!;
      model.parts.evo2.visible = false;
      model.parts.evo3.visible = false;
      const eff = getEffectiveStats(id, 1);
      this.states.set(id, { id, ammo: eff.magSize });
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
        const eff = getEffectiveStats(id, next);
        st.ammo = eff.magSize;
      }
      this.animator.addEvoPunch();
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

  /** Starts a classic magazine reload (no active-reload minigame). */
  triggerReload(): 'started' | 'ignored' {
    const base = WEAPON_STATS[this.activeId];
    if (base.isMelee || this.reload.phase !== 'idle') return 'ignored';
    const st = this.states.get(this.activeId)!;
    const eff = getEffectiveStats(this.activeId, this.evolution);
    if (st.ammo >= eff.magSize) return 'ignored';

    this.inspectActive = false;
    this.reload.phase = 'reloading';
    this.reload.elapsed = 0;
    this.reload.duration = base.reloadSec;
    this.ejectFiredForReload = false;
    this.magInFiredForReload = false;
    this.bus.emit('reloadStart', { weaponId: this.activeId });
    return 'started';
  }

  /** Returns muzzle position in viewmodel-camera local space (transformed to world by GameEngine). */
  getMuzzleLocalVmPosition(): THREE.Vector3 {
    const bp = WEAPON_BLUEPRINTS[this.activeId];
    const model = this.models.get(this.activeId)!;
    this.viewModelRoot.updateMatrixWorld(true);
    this.scratchMuzzle.set(bp.muzzleLocal.x, bp.muzzleLocal.y, bp.muzzleLocal.z);
    model.root.localToWorld(this.scratchMuzzle);
    return this.scratchMuzzle;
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

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.switchDip = Math.max(0, this.switchDip - dt * 4.5);
    this.evoPopScale = THREE.MathUtils.lerp(this.evoPopScale, 1.0, Math.min(1, dt * 11));

    const bp = WEAPON_BLUEPRINTS[this.activeId];
    const base = WEAPON_STATS[this.activeId];
    const st = this.states.get(this.activeId)!;

    if (opts.alive && opts.reloadPressed) {
      this.triggerReload();
    }

    const fireJustPressed = opts.fireHeld && !this.lastFireHeld;
    const rightJustPressed = opts.adsHeld && !this.lastRightHeld;

    // Classic reload timeline: eject spent block (0.26) -> snap fresh block in (0.72) -> finish (1.0).
    if (this.reload.phase === 'reloading') {
      this.reload.elapsed += dt;
      const p = this.reload.elapsed / this.reload.duration;

      if (!this.ejectFiredForReload && p >= 0.26 && !bp.isMelee) {
        this.ejectFiredForReload = true;
        this.viewModelRoot.updateMatrixWorld(true);
        const pos = new THREE.Vector3(bp.ejectLocal.x, bp.ejectLocal.y, bp.ejectLocal.z);
        this.models.get(this.activeId)!.root.localToWorld(pos);
        const ejectColor: PlasticColorName =
          bp.id === 'pistol' ? 'cyan' : bp.id === 'blaster' ? 'energyGold' : 'purple';
        this.pendingEject = { positionLocalVm: pos, color: ejectColor };
      }

      if (!this.magInFiredForReload && p >= 0.72 && !bp.isMelee) {
        this.magInFiredForReload = true;
        this.bus.emit('reloadMagIn', { weaponId: this.activeId });
      }

      if (p >= 1.0) {
        const eff = getEffectiveStats(this.activeId, this.evolution);
        if (!base.isMelee) {
          st.ammo = eff.magSize;
        }
        this.reload.phase = 'idle';
        this.reload.elapsed = 0;
        this.bus.emit('reloadComplete', { weaponId: this.activeId });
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
        const eff = getEffectiveStats(this.activeId, this.evolution);

        this.meleeSwingElapsed = 0;
        this.meleeHeavy = isHeavy;
        this.fireCooldown = isHeavy ? (base.heavyCooldownSec ?? 0.78) : eff.fireIntervalSec;
        this.animator.addRecoil(base.recoilKickZ, base.recoilPitchRad, base.recoilYawRad);

        result = {
          fired: true,
          weaponId: this.activeId,
          isMelee: true,
          isHeavy,
          damage: isHeavy ? Math.round((base.heavyDamage ?? 110) * (this.evolution === 3 ? 1.24 : this.evolution === 2 ? 1.12 : 1)) : eff.damage,
          headshotMult: base.headshotMult,
          pellets: 1,
          spreadDeg: 0,
          range: isHeavy ? (base.heavyRange ?? 4.1) + (this.evolution - 1) * 0.45 : eff.reach,
          muzzleLocalVm: this.getMuzzleLocalVmPosition().clone(),
          tracerColor: base.tracerColor,
        };
      } else if (!bp.isMelee && wantFire) {
        if (st.ammo > 0) {
          st.ammo--;
          const eff = getEffectiveStats(this.activeId, this.evolution);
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
            damage: eff.damage,
            headshotMult: base.headshotMult,
            pellets: base.pellets,
            spreadDeg: THREE.MathUtils.lerp(base.hipSpreadDeg, base.adsSpreadDeg, this.adsBlend),
            range: base.range,
            muzzleLocalVm: this.getMuzzleLocalVmPosition().clone(),
            tracerColor: this.evolution === 3 ? 0x22e8ff : base.tracerColor,
          };
        } else {
          this.triggerReload();
        }
      }
    }

    this.lastFireHeld = opts.fireHeld;
    this.lastRightHeld = opts.adsHeld;

    const swingDur = this.meleeHeavy ? 0.42 : 0.28;
    const activeModel = this.models.get(this.activeId)!;
    const reloadProgress = this.reload.phase === 'idle' ? 0 : Math.min(1, this.reload.elapsed / this.reload.duration);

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
      reloadProgress,
      inspectActive: this.inspectActive,
      inspectProgress: Math.min(1, this.inspectElapsed / 2.2),
      meleeSwingProgress: this.meleeSwingElapsed >= 0 ? Math.min(1, this.meleeSwingElapsed / swingDur) : 0,
      meleeHeavy: this.meleeHeavy,
      switchDip: this.switchDip,
      evoPopScale: this.evoPopScale,
    });

    // Smoothly fade floating cyan ADS holographic reticle (0 in hip-fire -> 0.95 in ADS).
    const retOpacity = THREE.MathUtils.clamp((this.adsBlend - 0.15) / 0.65, 0, 1) * 0.95;
    for (const m of activeModel.reticleMaterials) {
      m.opacity = retOpacity;
    }

    this.hands?.update(
      bp,
      activeModel.parts,
      this.reload.phase,
      reloadProgress,
      this.adsBlend,
      this.inspectActive,
    );

    return result;
  }

  getReloadHudState(): ReloadHudState {
    return {
      active: this.reload.phase !== 'idle',
      progress: this.reload.phase === 'idle' ? 0 : Math.min(1, this.reload.elapsed / this.reload.duration),
    };
  }

  getSlotsHud(): WeaponHudSlot[] {
    return WEAPON_ORDER.map((id) => {
      const bp = WEAPON_BLUEPRINTS[id];
      const st = this.states.get(id)!;
      const eff = getEffectiveStats(id, this.evolution);
      return {
        id,
        label: bp.displayName,
        slot: bp.slot,
        ammo: st.ammo,
        maxAmmo: eff.magSize,
        evolution: this.evolution,
      };
    });
  }
}
