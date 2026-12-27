import * as THREE from 'three/webgpu';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import { BrickBuilder, type BuiltBrickModel } from '../bricks/BrickBuilder.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import type {
  LoadoutPair,
  PlasticColorName,
  ReloadHudState,
  ReloadPhase,
  WeaponEvolutionLevel,
  WeaponHudSlot,
  WeaponId,
} from '../core/Types.ts';
import { DEFAULT_LOADOUT, sanitizeLoadoutPair } from '../shared/Protocol.ts';
import { FirstPersonHands } from './FirstPersonHands.ts';
import { SpringAnimator } from './SpringAnimator.ts';
import { ALL_WEAPON_IDS, WEAPON_BLUEPRINTS, type WeaponBlueprint } from './WeaponBlueprints.ts';
import {
  getEffectiveStats,
  getEvolutionLevel,
  WEAPON_STATS,
} from './WeaponStats.ts';

export const WEAPON_ORDER: WeaponId[] = ALL_WEAPON_IDS;

const EJECT_COLORS: Record<WeaponId, PlasticColorName> = {
  snap9: 'cyan',
  eagle50: 'darkGray',
  arcBlaster: 'royalBlue',
  brickP90: 'amberTranslucent',
  brick8Rail: 'royalBlue',
  ak47: 'orange',
  brickPump12: 'orange',
  auto12: 'darkGray',
  boltAwp: 'darkGray',
  block50Cal: 'darkGray',
};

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

  private loadout: LoadoutPair = [...DEFAULT_LOADOUT];
  private activeId: WeaponId = DEFAULT_LOADOUT[0];
  private cubes = 0;
  private evolution: WeaponEvolutionLevel = 1;
  private evoPopScale = 1.0;

  private fireCooldown = 0;
  private cycleTimer = 0;
  private cycleDuration = 0;
  private switchDip = 0;
  private adsBlend = 0;
  private inspectActive = false;
  private inspectElapsed = 0;
  private lastFireHeld = false;

  private reload: ClassicReloadState = {
    phase: 'idle',
    elapsed: 0,
    duration: 1.55,
  };

  private pendingEject: EjectEvent | null = null;
  private ejectFiredForReload = false;
  private magInFiredForReload = false;
  private glbMuzzles = new Map<WeaponId, THREE.Vector3>();
  private scratchMuzzle = new THREE.Vector3();

  constructor(brickBuilder: BrickBuilder, bus: EventBus, palette?: PlasticPalette) {
    this.bus = bus;
    this.viewModelRoot.add(this.weaponMount);

    if (palette) {
      this.hands = new FirstPersonHands(palette);
      this.weaponMount.add(this.hands.root);
    }

    for (const id of ALL_WEAPON_IDS) {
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

  getLoadout(): LoadoutPair {
    return [this.loadout[0], this.loadout[1]];
  }

  /** Equips the 2-weapon loadout selected in the pre-match menu. */
  setLoadout(pair: LoadoutPair): void {
    const clean = sanitizeLoadoutPair(pair);
    this.loadout = clean;
    if (!this.loadout.includes(this.activeId)) {
      this.forceSwitch(this.loadout[0]);
    } else {
      const prevModel = this.models.get(this.activeId);
      if (prevModel) prevModel.root.visible = true;
    }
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

  isSniperScopeActive(): boolean {
    return Boolean(
      WEAPON_STATS[this.activeId].sniperScope &&
      this.adsBlend > 0.72 &&
      this.reload.phase === 'idle',
    );
  }

  getSniperScopeTint(): 'olive' | 'gray' {
    return WEAPON_STATS[this.activeId].sniperScope ?? 'gray';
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

  resetForNewMatch(loadout?: LoadoutPair): void {
    if (loadout) {
      this.loadout = sanitizeLoadoutPair(loadout);
    }
    this.cubes = 0;
    this.evolution = 1;
    this.fireCooldown = 0;
    this.cycleTimer = 0;
    this.cycleDuration = 0;
    this.adsBlend = 0;
    this.inspectActive = false;
    this.switchDip = 0.6;
    this.reload = { phase: 'idle', elapsed: 0, duration: 1.55 };
    this.ejectFiredForReload = false;
    this.magInFiredForReload = false;

    for (const id of ALL_WEAPON_IDS) {
      const model = this.models.get(id)!;
      model.root.visible = false;
      model.parts.evo2.visible = false;
      model.parts.evo3.visible = false;
      const eff = getEffectiveStats(id, 1);
      this.states.set(id, { id, ammo: eff.magSize });
    }
    this.forceSwitch(this.loadout[0]);
  }

  switchToSlot(slot: 0 | 1): boolean {
    return this.switchWeapon(this.loadout[slot]);
  }

  cycleEquippedWeapon(): boolean {
    const next = this.activeId === this.loadout[0] ? this.loadout[1] : this.loadout[0];
    return this.switchWeapon(next);
  }

  /** Switches strictly within the player's 2 equipped loadout weapons. */
  switchWeapon(id: WeaponId): boolean {
    if (!this.loadout.includes(id)) return false;
    if (id === this.activeId) return false;
    this.forceSwitch(id);
    return true;
  }

  private forceSwitch(id: WeaponId): void {
    const prevModel = this.models.get(this.activeId);
    if (prevModel) prevModel.root.visible = false;

    this.activeId = id;
    const nextModel = this.models.get(id)!;
    nextModel.root.visible = true;
    this.animator.bindBlueprint(WEAPON_BLUEPRINTS[id], nextModel.parts);
    this.hands?.attachToWeapon(WEAPON_BLUEPRINTS[id]);

    this.switchDip = 1.0;
    this.fireCooldown = Math.max(this.fireCooldown, 0.16);
    this.cycleTimer = 0;
    this.cycleDuration = 0;
    this.inspectActive = false;
    this.reload.phase = 'idle';
    this.reload.elapsed = 0;
  }

  /** Grants cubes from pickups or killstreaks and evolves equipped weapons live. */
  addCubes(amount: number): WeaponEvolutionLevel {
    const prev = this.evolution;
    this.cubes += amount;
    const next = getEvolutionLevel(this.cubes);
    if (next > prev) {
      this.evolution = next;
      this.evoPopScale = 1.65;
      for (const id of ALL_WEAPON_IDS) {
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

  /** Starts a classic reload (interruptible shell-by-shell for BRICK-PUMP 12). */
  triggerReload(): 'started' | 'ignored' {
    const base = WEAPON_STATS[this.activeId];
    if (this.reload.phase !== 'idle' || this.cycleTimer > 0.08) return 'ignored';
    const st = this.states.get(this.activeId)!;
    const eff = getEffectiveStats(this.activeId, this.evolution);
    if (st.ammo >= eff.magSize) return 'ignored';

    this.inspectActive = false;
    this.reload.phase = 'reloading';
    this.reload.elapsed = 0;
    this.reload.duration =
      base.reloadMode === 'shellByShell' ? (base.shellReloadSec ?? 0.42) : base.reloadSec;
    this.ejectFiredForReload = false;
    this.magInFiredForReload = false;
    this.bus.emit('reloadStart', { weaponId: this.activeId });
    return 'started';
  }

  /**
   * Swaps all 10 weapons' visuals with verified CC0 Kenney & Quaternius GLB models
   * adapted to the desaturated Golden Hour cyberpunk PBR palette, attaching Kenney
   * GLB EVO attachments (silencer/mag/scope) and reload spare magazine.
   */
  applyGlbAssets(assets: AssetLibrary): void {
    for (const id of ALL_WEAPON_IDS) {
      const norm = assets.cloneWeaponModel(id);
      if (!norm) continue;
      const model = this.models.get(id)!;
      const bp = WEAPON_BLUEPRINTS[id];

      // Replace procedural brick meshes inside `base` while preserving ADS reticle meshes.
      const keepReticles: THREE.Object3D[] = [];
      model.parts.base.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && model.reticleMaterials.includes(mesh.material as THREE.MeshBasicMaterial)) {
          keepReticles.push(obj);
        }
      });
      for (const child of [...model.parts.base.children]) {
        if (!keepReticles.some((k) => k === child || child.children.includes(k))) {
          child.visible = false;
        }
      }
      for (const grp of [model.parts.magazine, model.parts.slide, model.parts.bolt, model.parts.pump]) {
        grp.visible = false;
      }

      // Normalize GLB into model.root's unscaled local space (undo bp.scale so targetLength is exact meters).
      const invScale = 1 / Math.max(0.001, bp.scale);
      norm.group.scale.setScalar(invScale);
      norm.group.name = `glb_${id}`;
      model.parts.base.add(norm.group);

      const muzzleScaled = norm.muzzleLocal.clone().multiplyScalar(invScale);
      this.glbMuzzles.set(id, muzzleScaled);

      // Replace EVO 2 / EVO 3 sub-groups with real Kenney GLB attachments.
      model.parts.evo2.clear();
      const evo2Att = assets.cloneAttachment(
        id === 'snap9' || id === 'eagle50' ? 'silencerSmall' : 'clipLarge',
        0.12,
      );
      if (evo2Att) {
        evo2Att.scale.setScalar(invScale);
        if (id === 'snap9' || id === 'eagle50') {
          evo2Att.position.set(0, muzzleScaled.y, muzzleScaled.z - 0.05 * invScale);
        } else {
          evo2Att.position.set(0, -0.09 * invScale, 0);
        }
        model.parts.evo2.add(evo2Att);
      }

      model.parts.evo3.clear();
      const evo3Att = assets.cloneAttachment('scopeLarge', 0.16);
      if (evo3Att) {
        evo3Att.scale.setScalar(invScale);
        evo3Att.position.set(0, 0.075 * invScale, -0.02 * invScale);
        model.parts.evo3.add(evo3Att);
      }
    }

    // Upgrade reload spare magazine prop held by the left hand.
    const spareMag = assets.cloneAttachment('clipSmall', 0.075);
    if (spareMag && this.hands) {
      this.hands.setSpareMagModel(spareMag);
    }
  }

  getMuzzleLocalVmPosition(): THREE.Vector3 {
    const bp = WEAPON_BLUEPRINTS[this.activeId];
    const model = this.models.get(this.activeId)!;
    this.viewModelRoot.updateMatrixWorld(true);
    const glbMuzzle = this.glbMuzzles.get(this.activeId);
    if (glbMuzzle) {
      this.scratchMuzzle.copy(glbMuzzle);
    } else {
      this.scratchMuzzle.set(bp.muzzleLocal.x, bp.muzzleLocal.y, bp.muzzleLocal.z);
    }
    model.root.localToWorld(this.scratchMuzzle);
    return this.scratchMuzzle;
  }

  update(
    dt: number,
    time: number,
    opts: {
      fireHeld: boolean;
      autoFireTarget?: boolean;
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
    this.cycleTimer = Math.max(0, this.cycleTimer - dt);
    this.switchDip = Math.max(0, this.switchDip - dt * 4.5);
    this.evoPopScale = THREE.MathUtils.lerp(this.evoPopScale, 1.0, Math.min(1, dt * 11));

    const bp = WEAPON_BLUEPRINTS[this.activeId];
    const base = WEAPON_STATS[this.activeId];
    const st = this.states.get(this.activeId)!;
    const eff = getEffectiveStats(this.activeId, this.evolution);

    if (opts.alive && opts.reloadPressed) {
      this.triggerReload();
    }

    const fireJustPressed = opts.fireHeld && !this.lastFireHeld;

    // Allow firing to interrupt shell-by-shell shotgun reload if at least 1 shell is loaded.
    if (
      opts.alive &&
      this.reload.phase === 'reloading' &&
      base.reloadMode === 'shellByShell' &&
      (fireJustPressed || Boolean(opts.autoFireTarget)) &&
      st.ammo > 0
    ) {
      this.reload.phase = 'idle';
      this.reload.elapsed = 0;
    }

    if (this.reload.phase === 'reloading') {
      this.reload.elapsed += dt;
      const p = this.reload.elapsed / this.reload.duration;

      if (base.reloadMode === 'shellByShell') {
        if (p >= 1.0) {
          st.ammo = Math.min(eff.magSize, st.ammo + 1);
          this.bus.emit('reloadMagIn', { weaponId: this.activeId });
          if (st.ammo < eff.magSize) {
            this.reload.elapsed = 0;
          } else {
            this.reload.phase = 'idle';
            this.reload.elapsed = 0;
            this.bus.emit('reloadComplete', { weaponId: this.activeId });
          }
        }
      } else {
        if (!this.ejectFiredForReload && p >= 0.28) {
          this.ejectFiredForReload = true;
          this.viewModelRoot.updateMatrixWorld(true);
          const pos = new THREE.Vector3(bp.ejectLocal.x, bp.ejectLocal.y, bp.ejectLocal.z);
          this.models.get(this.activeId)!.root.localToWorld(pos);
          this.pendingEject = { positionLocalVm: pos, color: EJECT_COLORS[bp.id] };
        }

        if (!this.magInFiredForReload && p >= 0.72) {
          this.magInFiredForReload = true;
          this.bus.emit('reloadMagIn', { weaponId: this.activeId });
        }

        if (p >= 1.0) {
          st.ammo = eff.magSize;
          this.reload.phase = 'idle';
          this.reload.elapsed = 0;
          this.bus.emit('reloadComplete', { weaponId: this.activeId });
        }
      }
    }

    if (opts.alive && opts.inspectPressed) {
      this.startInspect();
    }
    if (this.inspectActive) {
      this.inspectElapsed += dt;
      if (this.inspectElapsed >= 2.2 || opts.fireHeld || opts.adsHeld || opts.isSprinting) {
        this.inspectActive = false;
      }
    }

    const boltEasingOut = base.cycleAction === 'bolt' && this.cycleTimer > 0.12;
    const wantAds = opts.alive && opts.adsHeld && this.reload.phase === 'idle' && !boltEasingOut;
    const adsStep = dt / base.adsTimeSec;
    this.adsBlend = wantAds
      ? Math.min(1, this.adsBlend + adsStep)
      : Math.max(0, this.adsBlend - adsStep * 1.2);

    let result: FireResult | null = null;
    if (
      opts.alive &&
      this.reload.phase === 'idle' &&
      this.fireCooldown <= 0 &&
      this.cycleTimer <= 0 &&
      this.switchDip < 0.35
    ) {
      const wantFire = (base.auto ? opts.fireHeld : fireJustPressed) || Boolean(opts.autoFireTarget);
      if (wantFire) {
        if (st.ammo > 0) {
          st.ammo--;
          this.fireCooldown = eff.fireIntervalSec;
          const recoilScale = (this.adsBlend > 0.5 ? 0.58 : 1.0) * eff.recoilMult;
          this.animator.addRecoil(
            base.recoilKickZ * recoilScale,
            base.recoilPitchRad * recoilScale,
            base.recoilYawRad * recoilScale,
          );

          if (base.cycleAction !== 'none' && st.ammo > 0) {
            this.cycleTimer = base.cycleSec;
            this.cycleDuration = base.cycleSec;
            this.bus.emit('weaponCycle', { weaponId: this.activeId, kind: base.cycleAction });
          }

          result = {
            fired: true,
            weaponId: this.activeId,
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

    const activeModel = this.models.get(this.activeId)!;
    const reloadProgress =
      this.reload.phase === 'idle' ? 0 : Math.min(1, this.reload.elapsed / this.reload.duration);
    const cycleProgress =
      this.cycleDuration > 0 && this.cycleTimer > 0
        ? Math.min(1, 1 - this.cycleTimer / this.cycleDuration)
        : 0;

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
      reloadMode: base.reloadMode,
      cycleAction: base.cycleAction,
      cycleProgress,
      inspectActive: this.inspectActive,
      inspectProgress: Math.min(1, this.inspectElapsed / 2.2),
      switchDip: this.switchDip,
      evoPopScale: this.evoPopScale,
    });

    const isSniper = Boolean(base.sniperScope);
    const retOpacity = isSniper
      ? 0
      : THREE.MathUtils.clamp((this.adsBlend - 0.15) / 0.65, 0, 1) * 0.95;
    for (const m of activeModel.reticleMaterials) {
      m.opacity = retOpacity;
    }

    this.hands?.update(
      bp,
      activeModel.parts,
      this.reload.phase,
      reloadProgress,
      base.reloadMode,
      base.cycleAction,
      cycleProgress,
      this.adsBlend,
      this.inspectActive,
    );

    return result;
  }

  getReloadHudState(): ReloadHudState {
    if (this.reload.phase === 'idle') return { active: false, progress: 0 };
    const base = WEAPON_STATS[this.activeId];
    if (base.reloadMode === 'shellByShell') {
      const st = this.states.get(this.activeId)!;
      const eff = getEffectiveStats(this.activeId, this.evolution);
      const frac = Math.min(1, this.reload.elapsed / this.reload.duration);
      return {
        active: true,
        progress: Math.min(1, (st.ammo + frac) / eff.magSize),
      };
    }
    return {
      active: true,
      progress: Math.min(1, this.reload.elapsed / this.reload.duration),
    };
  }

  /** Returns strictly the 2 equipped loadout weapons for HUD slots 1 & 2. */
  getSlotsHud(): WeaponHudSlot[] {
    return this.loadout.map((id, idx) => {
      const bp = WEAPON_BLUEPRINTS[id];
      const st = this.states.get(id)!;
      const eff = getEffectiveStats(id, this.evolution);
      return {
        id,
        label: bp.displayName,
        slot: idx + 1,
        ammo: st.ammo,
        maxAmmo: eff.magSize,
        evolution: this.evolution,
      };
    });
  }
}
