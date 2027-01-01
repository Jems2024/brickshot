import { DRY_SEAT, RACK, SHELL_SEAT, TACTICAL_SEAT } from './ReloadMotion.ts';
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
  TeamId,
  WeaponEvolutionLevel,
  WeaponHudSlot,
  WeaponId,
} from '../core/Types.ts';
import { DEFAULT_LOADOUT, sanitizeLoadoutPair } from '../shared/Protocol.ts';
import { FirstPersonHands } from './FirstPersonHands.ts';
import { SpringAnimator } from './SpringAnimator.ts';
import { ALL_WEAPON_IDS, WEAPON_BLUEPRINTS, type WeaponBlueprint } from './WeaponBlueprints.ts';
import {
  computeEvolutionAfterDeath,
  getEffectiveStats,
  getEvolutionLevel,
  getUpgradedWeaponName,
  WEAPON_STATS,
} from './WeaponStats.ts';

export const WEAPON_ORDER: WeaponId[] = ALL_WEAPON_IDS;

export const MELEE_DURATION_SEC = 0.44;
export const MELEE_COOLDOWN_SEC = 0.52;
export const MELEE_IMPACT_PROGRESS = 0.28;
export const MELEE_RANGE_M = 2.45;
export const MELEE_BASE_DAMAGE = 65;
export const MELEE_BRICK_DAMAGE = 100;

export function getMeleeDamage(evolution: WeaponEvolutionLevel): number {
  if (evolution === 4) return 95;
  if (evolution === 3) return 82;
  if (evolution === 2) return 72;
  return MELEE_BASE_DAMAGE;
}

export interface MeleeResult {
  hitCheck: true;
  weaponId: WeaponId;
  evolution: WeaponEvolutionLevel;
  damage: number;
  brickDamage: number;
  range: number;
}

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
  evolution: WeaponEvolutionLevel;
  damage: number;
  headshotMult: number;
  pellets: number;
  spreadDeg: number;
  range: number;
  muzzleLocalVm: THREE.Vector3;
  tracerColor: number;
  streakLenMult: number;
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
  private sprintOutTimer = 0;
  private shotBloomDeg = 0;
  private cycleTimer = 0;
  private cycleDuration = 0;
  private switchDip = 0;
  private adsProgress = 0;
  private adsBlend = 0;
  private lastWantAds = false;
  private inspectActive = false;
  private inspectElapsed = 0;
  private lastFireHeld = false;

  private meleeActive = false;
  private meleeElapsed = 0;
  private meleeCooldown = 0;
  private meleeImpactFired = false;
  private pendingMeleeImpact: MeleeResult | null = null;
  private pendingMeleeSwingStarted = false;

  private reload: ClassicReloadState = {
    phase: 'idle',
    elapsed: 0,
    duration: 1.55,
  };

  private pendingEject: EjectEvent | null = null;
  private pendingCycleShell: WeaponId | null = null;
  private cycleShellEjected = false;
  private isDryReload = false;
  private ejectFiredForReload = false;
  private magInFiredForReload = false;
  private rackImpulseFiredForReload = false;
  private scratchMuzzle = new THREE.Vector3();
  private scratchBreech = new THREE.Vector3();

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
    const activeModel = this.models.get(this.activeId)!;
    this.animator.bindBlueprint(activeBp, activeModel.parts);
    this.hands?.attachToWeapon(activeBp, activeModel.parts);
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

  setTeam(team: TeamId): void {
    this.hands?.setTeam(team);
  }

  isCurrentReloadDry(): boolean {
    return this.reload.phase === 'reloading' && this.isDryReload;
  }

  getActiveId(): WeaponId {
    return this.activeId;
  }

  getActiveBlueprint(): WeaponBlueprint {
    return WEAPON_BLUEPRINTS[this.activeId];
  }

  getActiveDisplayName(): string {
    return getUpgradedWeaponName(this.activeId, this.evolution);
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

  getSprintBobPhase(): number {
    return this.animator.getBobPhase();
  }

  getTacSprintBlend(): number {
    return this.animator.getTacSprintBlend();
  }

  getSprintOutTimer(): number {
    return this.sprintOutTimer;
  }

  /**
   * Computes dynamic CoD hipfire crosshair spread in pixels based on weapon base
   * spread, locomotion speed, sprint/tac-sprint, airborne state, shot bloom, and ADS.
   */
  getCrosshairSpreadPx(
    speedRatio: number,
    isGrounded: boolean,
    isSprinting: boolean,
    isTacticalSprinting: boolean,
    isSliding: boolean,
  ): number {
    const base = WEAPON_STATS[this.activeId];
    const eff = getEffectiveStats(this.activeId, this.evolution);
    let deg = base.hipSpreadDeg * eff.spreadMult;
    deg += Math.min(1, speedRatio) * 1.15;
    if (isSliding) deg += 0.9;
    else if (isTacticalSprinting) deg += 2.35;
    else if (isSprinting) deg += 1.45;
    if (!isGrounded) deg += 2.1;
    deg += this.shotBloomDeg;
    // Smoothly tighten ticks inward as the player enters ADS.
    const tightened = THREE.MathUtils.lerp(deg, base.adsSpreadDeg * eff.spreadMult, this.adsBlend);
    return THREE.MathUtils.clamp(6 + tightened * 3.8, 5, 42);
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

  consumeCycleShellEvent(): WeaponId | null {
    const wId = this.pendingCycleShell;
    this.pendingCycleShell = null;
    return wId;
  }

  consumeMeleeImpact(): MeleeResult | null {
    const ev = this.pendingMeleeImpact;
    this.pendingMeleeImpact = null;
    return ev;
  }

  consumeMeleeSwingStarted(): boolean {
    const started = this.pendingMeleeSwingStarted;
    this.pendingMeleeSwingStarted = false;
    return started;
  }

  isMeleeActive(): boolean {
    return this.meleeActive;
  }

  getMeleeProgress(): number {
    return this.meleeActive ? Math.min(1, this.meleeElapsed / MELEE_DURATION_SEC) : 0;
  }

  addMeleeHitKick(): void {
    this.animator.addMeleeHitKick();
  }

  getBreechLocalVmPosition(): THREE.Vector3 {
    const bp = WEAPON_BLUEPRINTS[this.activeId];
    const model = this.models.get(this.activeId)!;
    this.viewModelRoot.updateMatrixWorld(true);
    this.scratchBreech.set(bp.ejectLocal.x + 0.07, bp.ejectLocal.y + 0.05, bp.ejectLocal.z);
    model.root.localToWorld(this.scratchBreech);
    return this.scratchBreech;
  }

  resetForNewMatch(loadout?: LoadoutPair): void {
    if (loadout) {
      this.loadout = sanitizeLoadoutPair(loadout);
    }
    this.cubes = 0;
    this.evolution = 1;
    this.fireCooldown = 0;
    this.sprintOutTimer = 0;
    this.shotBloomDeg = 0;
    this.cycleTimer = 0;
    this.cycleDuration = 0;
    this.cycleShellEjected = false;
    this.pendingCycleShell = null;
    this.adsProgress = 0;
    this.adsBlend = 0;
    this.lastWantAds = false;
    this.inspectActive = false;
    this.meleeActive = false;
    this.meleeElapsed = 0;
    this.meleeCooldown = 0;
    this.meleeImpactFired = false;
    this.pendingMeleeImpact = null;
    this.pendingMeleeSwingStarted = false;
    this.switchDip = 0.6;
    this.reload = { phase: 'idle', elapsed: 0, duration: 1.55 };
    this.ejectFiredForReload = false;
    this.magInFiredForReload = false;
    this.rackImpulseFiredForReload = false;

    for (const id of ALL_WEAPON_IDS) {
      const model = this.models.get(id)!;
      model.root.visible = false;
      model.parts.evo2.visible = false;
      model.parts.evo3.visible = false;
      model.parts.evo4.visible = false;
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
    this.hands?.attachToWeapon(WEAPON_BLUEPRINTS[id], nextModel.parts);

    this.switchDip = 1.0;
    this.fireCooldown = Math.max(this.fireCooldown, 0.16);
    this.sprintOutTimer = 0;
    this.shotBloomDeg = 0;
    this.cycleTimer = 0;
    this.cycleDuration = 0;
    this.cycleShellEjected = false;
    this.pendingCycleShell = null;
    this.lastWantAds = false;
    this.inspectActive = false;
    this.meleeActive = false;
    this.meleeElapsed = 0;
    this.meleeImpactFired = false;
    this.pendingMeleeImpact = null;
    this.pendingMeleeSwingStarted = false;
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
        model.parts.evo4.visible = next >= 4;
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

  /** Sets cube count directly (used on death resets and online snapshot reconciliation). */
  setCubes(totalCubes: number, refillAmmo = true): WeaponEvolutionLevel {
    this.cubes = Math.max(0, totalCubes);
    const next = getEvolutionLevel(this.cubes);
    this.evolution = next;
    for (const id of ALL_WEAPON_IDS) {
      const model = this.models.get(id)!;
      model.parts.evo2.visible = next >= 2;
      model.parts.evo3.visible = next >= 3;
      model.parts.evo4.visible = next >= 4;
      const st = this.states.get(id)!;
      const eff = getEffectiveStats(id, next);
      st.ammo = refillAmmo ? eff.magSize : Math.min(st.ammo, eff.magSize);
    }
    return this.evolution;
  }

  /** Resets weapon evolution on death (normally Lv.1, or drops 1 tier if totalKills >= 8). */
  applyDeathReset(totalKills: number): {
    prevLevel: WeaponEvolutionLevel;
    level: WeaponEvolutionLevel;
    cubes: number;
    keptTier: boolean;
  } {
    const prevLevel = this.evolution;
    const res = computeEvolutionAfterDeath(prevLevel, totalKills);
    this.setCubes(res.cubes, true);
    if (res.level < prevLevel) {
      this.bus.emit('weaponDowngrade', {
        weaponId: this.activeId,
        prevLevel,
        level: res.level,
        keptTier: res.keptTier,
        isPlayer: true,
      });
    }
    return { prevLevel, ...res };
  }

  addLandingDip(speed: number): void {
    this.animator.addLandingDip(speed);
  }

  addSlideCancelPop(): void {
    // Classic CoD slide-cancel resets sprint-to-fire delay immediately!
    this.sprintOutTimer = 0;
    this.animator.addSlideCancelPop();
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
    this.isDryReload = base.reloadMode !== 'shellByShell' && st.ammo === 0;
    this.reload.phase = 'reloading';
    this.reload.elapsed = 0;
    this.reload.duration =
      base.reloadMode === 'shellByShell'
        ? eff.shellReloadSec
        : this.isDryReload
          ? eff.reloadSec
          : eff.reloadSec * 0.82;
    this.ejectFiredForReload = false;
    this.magInFiredForReload = false;
    this.rackImpulseFiredForReload = false;
    this.bus.emit('reloadStart', { weaponId: this.activeId, isDry: this.isDryReload });
    return 'started';
  }

  /**
   * Keeps all 10 signature colored modular brick-and-stud hero weapons intact
   * (EVO 2/3 colored brick upgrades & brick spare mag remain active).
   * CC0 GLBs stay assigned to arena props, mid-ground buildings, and rigged troopers.
   */
  applyGlbAssets(_assets: AssetLibrary): void {
    // Intentionally preserve BRICKSHOT's colored modular brick weapons.
  }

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
      autoFireTarget?: boolean;
      adsHeld: boolean;
      reloadPressed: boolean;
      inspectPressed: boolean;
      meleePressed?: boolean;
      switchTo: WeaponId | null;
      speedRatio: number;
      strafeRatio?: number;
      velY?: number;
      isGrounded: boolean;
      isSprinting: boolean;
      isTacticalSprinting?: boolean;
      isSliding: boolean;
      isMantling?: boolean;
      yawDelta: number;
      pitchDelta: number;
      alive: boolean;
    },
  ): FireResult | null {
    if (opts.switchTo && opts.alive) {
      this.switchWeapon(opts.switchTo);
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.shotBloomDeg *= Math.exp(-dt * 11.5);
    if (this.shotBloomDeg < 0.01) this.shotBloomDeg = 0;
    this.cycleTimer = Math.max(0, this.cycleTimer - dt);
    if (this.cycleDuration > 0 && this.cycleTimer > 0 && !this.cycleShellEjected) {
      const cycleProg = 1 - this.cycleTimer / Math.max(0.01, this.cycleDuration);
      if (cycleProg >= 0.34) {
        this.cycleShellEjected = true;
        this.pendingCycleShell = this.activeId;
      }
    }
    this.switchDip = Math.max(0, this.switchDip - dt * 4.5);
    this.evoPopScale = THREE.MathUtils.lerp(this.evoPopScale, 1.0, Math.min(1, dt * 11));

    const bp = WEAPON_BLUEPRINTS[this.activeId];
    const base = WEAPON_STATS[this.activeId];
    const st = this.states.get(this.activeId)!;
    const eff = getEffectiveStats(this.activeId, this.evolution);

    // Trigger CoD weapon melee bash (cancels reload, ADS, inspect, sprint & cycle timer immediately).
    if (opts.alive && opts.meleePressed && this.meleeCooldown <= 0 && !this.meleeActive) {
      this.meleeActive = true;
      this.meleeElapsed = 0;
      this.meleeImpactFired = false;
      this.meleeCooldown = MELEE_COOLDOWN_SEC;
      this.pendingMeleeSwingStarted = true;
      this.reload.phase = 'idle';
      this.reload.elapsed = 0;
      this.inspectActive = false;
      this.cycleTimer = 0;
      this.cycleDuration = 0;
      this.cycleShellEjected = false;
      this.sprintOutTimer = 0;
      this.adsProgress = 0;
      this.adsBlend = 0;
      this.bus.emit('meleeSwing', { weaponId: this.activeId });
    }

    if (this.meleeActive) {
      this.meleeElapsed += dt;
      const mp = Math.min(1, this.meleeElapsed / MELEE_DURATION_SEC);
      if (!this.meleeImpactFired && mp >= MELEE_IMPACT_PROGRESS) {
        this.meleeImpactFired = true;
        this.pendingMeleeImpact = {
          hitCheck: true,
          weaponId: this.activeId,
          evolution: this.evolution,
          damage: getMeleeDamage(this.evolution),
          brickDamage: MELEE_BRICK_DAMAGE,
          range: MELEE_RANGE_M,
        };
      }
      if (this.meleeElapsed >= MELEE_DURATION_SEC) {
        this.meleeActive = false;
        this.meleeElapsed = 0;
      }
    }

    const isTacSprint = Boolean(opts.isTacticalSprinting);
    const visualSprintActive =
      (opts.isSprinting || isTacSprint) &&
      !this.meleeActive &&
      !opts.isSliding &&
      !opts.isMantling &&
      !opts.adsHeld &&
      !opts.fireHeld &&
      !opts.autoFireTarget &&
      this.reload.phase === 'idle';

    // CoD Sprint-to-Fire: sprinting arms a short raise delay; ADS or stopping sprint recovers fast.
    if (visualSprintActive) {
      const targetDelay = isTacSprint ? eff.tacSprintToFireSec : eff.sprintToFireSec;
      this.sprintOutTimer = Math.max(this.sprintOutTimer, targetDelay);
    } else if (this.sprintOutTimer > 0) {
      const recoverRate = opts.adsHeld ? 1.45 : 1.0;
      this.sprintOutTimer = Math.max(0, this.sprintOutTimer - dt * recoverRate);
    }

    if (opts.alive && opts.reloadPressed && !this.meleeActive) {
      this.triggerReload();
    }

    const fireJustPressed = opts.fireHeld && !this.lastFireHeld;

    // Allow firing to interrupt shell-by-shell shotgun reload if at least 1 shell is loaded.
    if (
      opts.alive &&
      !this.meleeActive &&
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
        if (p >= SHELL_SEAT && !this.magInFiredForReload) {
          this.magInFiredForReload = true;
          this.animator.addReloadBump(0.006, 0.02, -0.006, 0.08, -0.06);
          this.bus.emit('reloadMagIn', { weaponId: this.activeId });
        }
        if (p >= 1.0) {
          this.magInFiredForReload = false;
          st.ammo = Math.min(eff.magSize, st.ammo + 1);
          if (st.ammo < eff.magSize) {
            this.reload.elapsed = 0;
          } else {
            this.reload.phase = 'idle';
            this.reload.elapsed = 0;
            this.bus.emit('reloadComplete', { weaponId: this.activeId });
          }
        }
      } else {
        if (!this.ejectFiredForReload && p >= 0.25) {
          this.ejectFiredForReload = true;
          this.animator.addReloadBump(0.009, 0.014, 0.011, -0.06, 0.09);
          this.bus.emit('reloadMagOut', { weaponId: this.activeId });
          this.viewModelRoot.updateMatrixWorld(true);
          const pos = new THREE.Vector3(bp.ejectLocal.x, bp.ejectLocal.y, bp.ejectLocal.z);
          this.models.get(this.activeId)!.root.localToWorld(pos);
          this.pendingEject = { positionLocalVm: pos, color: EJECT_COLORS[bp.id] };
        }

        const magInPoint = this.isDryReload ? DRY_SEAT : TACTICAL_SEAT;
        if (!this.magInFiredForReload && p >= magInPoint) {
          this.magInFiredForReload = true;
          this.animator.addReloadBump(0, 0.032, -0.014, 0.16, -0.11);
          this.bus.emit('reloadMagIn', { weaponId: this.activeId, isDry: this.isDryReload });
        }

        if (this.isDryReload && !this.rackImpulseFiredForReload && p >= RACK) {
          this.rackImpulseFiredForReload = true;
          this.animator.addReloadBump(-0.008, -0.02, 0.028, -0.11, 0.09);
          this.bus.emit('reloadBoltRack', { weaponId: this.activeId });
        }

        if (p >= 1.0) {
          st.ammo = eff.magSize;
          this.reload.phase = 'idle';
          this.reload.elapsed = 0;
          this.bus.emit('reloadComplete', { weaponId: this.activeId, isDry: this.isDryReload });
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
    const wantAds =
      opts.alive &&
      opts.adsHeld &&
      !this.meleeActive &&
      this.reload.phase === 'idle' &&
      !boltEasingOut;
    if (wantAds !== this.lastWantAds) {
      this.lastWantAds = wantAds;
      this.bus.emit('adsChange', { active: wantAds, weaponId: this.activeId });
    }
    const adsStep = dt / eff.adsTimeSec;
    this.adsProgress = wantAds
      ? Math.min(1, this.adsProgress + adsStep)
      : Math.max(0, this.adsProgress - adsStep * 1.15);
    this.adsBlend = this.adsProgress * this.adsProgress * (3 - 2 * this.adsProgress);

    let result: FireResult | null = null;
    if (
      opts.alive &&
      !this.meleeActive &&
      this.reload.phase === 'idle' &&
      this.fireCooldown <= 0 &&
      this.sprintOutTimer <= 0 &&
      this.cycleTimer <= 0 &&
      this.switchDip < 0.35
    ) {
      const wantFire = (eff.auto ? opts.fireHeld : fireJustPressed) || Boolean(opts.autoFireTarget);
      if (wantFire) {
        if (st.ammo > 0) {
          st.ammo--;
          this.fireCooldown = eff.fireIntervalSec;
          this.shotBloomDeg = Math.min(4.8, this.shotBloomDeg + (this.adsBlend > 0.5 ? 0.3 : 0.85));
          const recoilScale = (this.adsBlend > 0.5 ? 0.58 : 1.0) * eff.recoilMult;
          this.animator.addRecoil(
            base.recoilKickZ * recoilScale,
            base.recoilPitchRad * recoilScale,
            base.recoilYawRad * recoilScale,
          );
          this.animator.triggerShotBlowback();
          this.hands?.triggerShot();

          if (base.cycleAction !== 'none' && st.ammo > 0) {
            this.cycleTimer = eff.cycleSec;
            this.cycleDuration = eff.cycleSec;
            this.cycleShellEjected = false;
            this.bus.emit('weaponCycle', { weaponId: this.activeId, kind: base.cycleAction });
          }

          result = {
            fired: true,
            weaponId: this.activeId,
            evolution: this.evolution,
            damage: eff.damage,
            headshotMult: base.headshotMult,
            pellets: eff.pellets,
            spreadDeg:
              THREE.MathUtils.lerp(base.hipSpreadDeg, base.adsSpreadDeg, this.adsBlend) *
              eff.spreadMult,
            range: base.range,
            muzzleLocalVm: this.getMuzzleLocalVmPosition().clone(),
            tracerColor: eff.tracerColor,
            streakLenMult: eff.streakLenMult,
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
      strafeRatio: opts.strafeRatio ?? 0,
      velY: opts.velY ?? 0,
      isGrounded: opts.isGrounded,
      isSprinting: visualSprintActive && !isTacSprint,
      isTacticalSprinting: visualSprintActive && isTacSprint,
      isSliding: opts.isSliding,
      isMantling: Boolean(opts.isMantling),
      isAds: wantAds,
      adsBlend: this.adsBlend,
      yawDelta: opts.yawDelta,
      pitchDelta: opts.pitchDelta,
      reloadPhase: this.reload.phase,
      reloadProgress,
      reloadMode: base.reloadMode,
      isDryReload: this.isDryReload,
      cycleAction: base.cycleAction,
      cycleProgress,
      inspectActive: this.inspectActive,
      inspectProgress: Math.min(1, this.inspectElapsed / 2.2),
      meleeActive: this.meleeActive,
      meleeProgress: this.getMeleeProgress(),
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
      dt,
      this.isDryReload,
      visualSprintActive,
      visualSprintActive && isTacSprint,
      this.animator.getBobPhase(),
      this.meleeActive,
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
      const st = this.states.get(id)!;
      const eff = getEffectiveStats(id, this.evolution);
      return {
        id,
        label: getUpgradedWeaponName(id, this.evolution),
        slot: idx + 1,
        ammo: st.ammo,
        maxAmmo: eff.magSize,
        evolution: this.evolution,
      };
    });
  }
}
