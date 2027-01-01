import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import { createArenaBlueprint, type ArenaBlueprint } from '../src/arena/ArenaBlueprint.ts';
import type {
  Difficulty,
  GameMode,
  LoadoutPair,
  MapId,
  MatchRule,
  PlasticColorName,
  TeamId,
  Vec3,
  WeaponEvolutionLevel,
  WeaponId,
} from '../src/core/Types.ts';
import { BotAI, type BotTargetCandidate } from '../src/entities/BotAI.ts';
import {
  createCharacterState,
  stepCharacterPhysics,
  type CharacterState,
} from '../src/physics/CharacterPhysics.ts';
import { WorldCollider } from '../src/physics/WorldCollider.ts';
import {
  DEFAULT_LOADOUT,
  getFfaWinnerId,
  getMatchRuleLimits,
  NET_CONFIG,
  sanitizeCallsign,
  sanitizeLoadoutPair,
  VALID_WEAPONS,
  type NetCombatantSnapshot,
  type NetCubeSnapshot,
  type RoomSummary,
  type ServerPacket,
} from '../src/shared/Protocol.ts';
import {
  createShotSeed,
  dirFromYawPitch,
  generatePelletDirections,
} from '../src/shared/RecoilPattern.ts';
import { selectBestSpawn } from '../src/shared/SpawnSystem.ts';
import {
  computeEvolutionAfterDeath,
  getEffectiveStats,
  getEvolutionLevel,
  WEAPON_STATS,
} from '../src/weapons/WeaponStats.ts';
import { LagCompensator, serverRaycastCombatant } from './LagCompensator.ts';

interface QueuedInput {
  seq: number;
  dt: number;
  forward: number;
  right: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
  ads: boolean;
  yaw: number;
  pitch: number;
  weaponId: WeaponId;
}

interface ServerCombatant {
  id: string;
  name: string;
  team: TeamId;
  isBot: boolean;
  ws: WebSocket | null;
  ai: BotAI | null;
  state: CharacterState;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  spawnInvuln: number;
  timeSinceDamage: number;
  loadout: LoadoutPair;
  weaponId: WeaponId;
  cubes: number;
  evolution: WeaponEvolutionLevel;
  ammo: Record<WeaponId, number>;
  reloadTimer: number;
  reloadWeaponId: WeaponId | null;
  kills: number;
  deaths: number;
  streak: number;
  lastInputSeq: number;
  inputQueue: QueuedInput[];
  simBudgetMs: number;
  fireCooldown: number;
  pingMs: number;
  hitFlashSeq: number;
}

interface ServerEvoCube {
  id: number;
  pos: Vec3;
  vel: Vec3;
  age: number;
  colorIndex: number;
}

function createFullAmmo(evolution: WeaponEvolutionLevel): Record<WeaponId, number> {
  const out = {} as Record<WeaponId, number>;
  for (const id of VALID_WEAPONS) {
    out[id] = getEffectiveStats(id, evolution).magSize;
  }
  return out;
}

const BOT_NAMES_RED = ['BLOX-REX', 'TACO-CUBO', 'NOVA-7', 'SPARKY'];
const BOT_NAMES_BLUE = ['CLACK-9', 'FROST-B', 'PIXEL-X', 'TURBO-4'];
const BOT_WEAPONS: WeaponId[] = [
  'brick8Rail',
  'snap9',
  'arcBlaster',
  'ak47',
  'brickPump12',
  'brickP90',
  'eagle50',
  'auto12',
  'boltAwp',
];

export class MultiplayerRoom {
  readonly roomCode: string;
  readonly mode: GameMode;
  readonly matchRule: MatchRule;
  readonly mapId: MapId;
  readonly scoreLimit: number;
  readonly timeLimitSec: number;
  readonly difficulty: Difficulty;
  readonly fillBots: boolean;
  readonly maxPlayers: number;

  private arena: ArenaBlueprint;
  private world = new WorldCollider();
  private lagComp = new LagCompensator();
  private combatants = new Map<string, ServerCombatant>();
  private socketToPlayer = new Map<WebSocket, string>();
  private destroyedBricks = new Set<number>();
  private cubes: ServerEvoCube[] = [];
  private nextCubeId = 1;
  private nextBotSeq = 1;

  private tickCount = 0;
  redScore = 0;
  blueScore = 0;
  timeRemainingSec: number = NET_CONFIG.TIME_LIMIT_SEC;
  matchEnded = false;
  winnerTeam: TeamId | 'draw' | null = null;
  winnerId: string | null = null;
  private intermissionTimer = 0;
  lastHumanLeftAt: number | null = null;

  constructor(
    roomCode: string,
    mode: GameMode,
    difficulty: Difficulty,
    fillBots: boolean,
    matchRule: MatchRule = 'kills',
    mapId: MapId = 'neonBlocks',
  ) {
    this.roomCode = roomCode;
    this.mode = mode;
    this.matchRule = matchRule;
    this.mapId = mapId;
    const limits = getMatchRuleLimits(matchRule);
    this.scoreLimit = limits.scoreLimit;
    this.timeLimitSec = limits.timeLimitSec;
    this.timeRemainingSec = matchRule === 'time' ? this.timeLimitSec : 0;
    this.difficulty = difficulty;
    this.fillBots = fillBots;
    this.maxPlayers = mode === 'tdm' ? NET_CONFIG.MAX_PLAYERS_TDM : NET_CONFIG.MAX_PLAYERS_FFA;
    this.arena = createArenaBlueprint(mapId);
    this.buildArenaWorld();
    this.syncBots();
  }

  private buildArenaWorld(): void {
    this.world.clear();
    this.destroyedBricks.clear();
    for (const block of this.arena.staticBlocks) {
      if (block.decorOnly) continue;
      this.world.addStaticBox({
        minX: block.x - block.w * 0.5,
        minY: block.y,
        minZ: block.z - block.d * 0.5,
        maxX: block.x + block.w * 0.5,
        maxY: block.y + block.h,
        maxZ: block.z + block.d * 0.5,
      });
    }
    this.arena.destructibleBlocks.forEach((b, idx) => {
      const half = b.size * 0.5;
      this.world.addDestructibleBrick(
        idx,
        {
          minX: b.x - half,
          minY: b.y,
          minZ: b.z - half,
          maxX: b.x + half,
          maxY: b.y + b.size,
          maxZ: b.z + half,
        },
        b.hp,
        b.color,
      );
    });
    this.world.setBrickDestroyedHandler((brickId, center, color: PlasticColorName) => {
      this.destroyedBricks.add(brickId);
      this.broadcast({ type: 's:brick_break', brickId, position: center, color });
    });
  }

  getHumanCount(): number {
    let n = 0;
    for (const c of this.combatants.values()) {
      if (!c.isBot) n++;
    }
    return n;
  }

  getBotCount(): number {
    let n = 0;
    for (const c of this.combatants.values()) {
      if (c.isBot) n++;
    }
    return n;
  }

  getCombatantBySocket(ws: WebSocket): ServerCombatant | null {
    const id = this.socketToPlayer.get(ws);
    return id ? this.combatants.get(id) ?? null : null;
  }

  private chooseBalancedTeam(preferred?: TeamId): TeamId {
    if (this.mode === 'ffa') {
      return preferred ?? 'red';
    }
    let redHumans = 0;
    let blueHumans = 0;
    for (const c of this.combatants.values()) {
      if (c.isBot) continue;
      if (c.team === 'red') redHumans++;
      else blueHumans++;
    }
    if (preferred) {
      if (preferred === 'red' && redHumans < 4) return 'red';
      if (preferred === 'blue' && blueHumans < 4) return 'blue';
    }
    return redHumans <= blueHumans ? 'red' : 'blue';
  }

  addHuman(
    ws: WebSocket,
    rawName: string,
    preferredTeam?: TeamId,
    rawLoadout?: LoadoutPair,
  ): ServerCombatant | null {
    if (this.getHumanCount() >= this.maxPlayers) {
      this.send(ws, { type: 's:error', message: 'La sala está llena.' });
      return null;
    }

    const loadout = sanitizeLoadoutPair(rawLoadout ?? DEFAULT_LOADOUT);
    const team = this.chooseBalancedTeam(preferredTeam);
    const id = `p_${randomUUID().slice(0, 8)}`;
    const spawn = this.pickSpawn(team);
    const yaw = team === 'red' ? 0 : Math.PI;
    const combatant: ServerCombatant = {
      id,
      name: sanitizeCallsign(rawName),
      team,
      isBot: false,
      ws,
      ai: null,
      state: createCharacterState(spawn, yaw),
      hp: 100,
      maxHp: 100,
      alive: true,
      respawnTimer: 0,
      spawnInvuln: 1.5,
      timeSinceDamage: 10,
      loadout,
      weaponId: loadout[0],
      cubes: 0,
      evolution: 1,
      ammo: createFullAmmo(1),
      reloadTimer: 0,
      reloadWeaponId: null,
      kills: 0,
      deaths: 0,
      streak: 0,
      lastInputSeq: 0,
      inputQueue: [],
      simBudgetMs: 120,
      fireCooldown: 0,
      pingMs: 0,
      hitFlashSeq: 0,
    };

    this.combatants.set(id, combatant);
    this.socketToPlayer.set(ws, id);
    this.lastHumanLeftAt = null;
    this.syncBots();

    const now = Date.now();
    this.lagComp.record(id, {
      time: now,
      pos: spawn,
      height: combatant.state.height,
      alive: true,
      team,
      spawnInvuln: combatant.spawnInvuln,
    });

    this.send(ws, {
      type: 's:welcome',
      playerId: id,
      roomCode: this.roomCode,
      team,
      mode: this.mode,
      matchRule: this.matchRule,
      mapId: this.mapId,
      difficulty: this.difficulty,
      fillBots: this.fillBots,
      loadout,
      spawn,
      yaw,
      serverTime: now,
      destroyedBricks: Array.from(this.destroyedBricks),
    });

    this.broadcastSnapshot();
    return combatant;
  }

  removeSocket(ws: WebSocket): void {
    const id = this.socketToPlayer.get(ws);
    if (!id) return;
    this.socketToPlayer.delete(ws);
    this.combatants.delete(id);
    this.lagComp.delete(id);
    if (this.getHumanCount() === 0) {
      this.lastHumanLeftAt = Date.now();
    } else {
      this.syncBots();
    }
  }

  private syncBots(): void {
    if (!this.fillBots) {
      for (const [id, c] of this.combatants) {
        if (c.isBot) {
          this.combatants.delete(id);
          this.lagComp.delete(id);
        }
      }
      return;
    }

    if (this.mode === 'tdm') {
      const targetPerTeam = 4;
      for (const team of ['red', 'blue'] as TeamId[]) {
        let count = 0;
        const teamBots: ServerCombatant[] = [];
        for (const c of this.combatants.values()) {
          if (c.team !== team) continue;
          count++;
          if (c.isBot) teamBots.push(c);
        }
        while (count > targetPerTeam && teamBots.length > 0) {
          const drop = teamBots.pop()!;
          this.combatants.delete(drop.id);
          this.lagComp.delete(drop.id);
          count--;
        }
        while (count < targetPerTeam) {
          this.spawnBot(team);
          count++;
        }
      }
    } else {
      let total = this.combatants.size;
      const bots: ServerCombatant[] = [];
      for (const c of this.combatants.values()) {
        if (c.isBot) bots.push(c);
      }
      while (total > this.maxPlayers && bots.length > 0) {
        const drop = bots.pop()!;
        this.combatants.delete(drop.id);
        this.lagComp.delete(drop.id);
        total--;
      }
      while (total < this.maxPlayers) {
        const oppTeam: TeamId = total % 2 === 0 ? 'blue' : 'red';
        this.spawnBot(oppTeam);
        total++;
      }
    }
  }

  private spawnBot(team: TeamId): void {
    const seq = this.nextBotSeq++;
    const names = team === 'red' ? BOT_NAMES_RED : BOT_NAMES_BLUE;
    const weaponId = BOT_WEAPONS[seq % BOT_WEAPONS.length];
    const sidearm: WeaponId = weaponId === 'snap9' ? 'brick8Rail' : 'snap9';
    const ai = new BotAI(this.difficulty, weaponId, seq * 3);
    const spawn = this.pickSpawn(team);
    const id = `bot_${team}_${seq}`;
    const yaw = team === 'red' ? 0 : Math.PI;
    const bot: ServerCombatant = {
      id,
      name: `${names[seq % names.length]}`,
      team,
      isBot: true,
      ws: null,
      ai,
      state: createCharacterState(spawn, yaw),
      hp: ai.profile.maxHp,
      maxHp: ai.profile.maxHp,
      alive: true,
      respawnTimer: 0,
      spawnInvuln: 1.0,
      timeSinceDamage: 10,
      loadout: [weaponId, sidearm],
      weaponId,
      cubes: 0,
      evolution: 1,
      ammo: createFullAmmo(1),
      reloadTimer: 0,
      reloadWeaponId: null,
      kills: 0,
      deaths: 0,
      streak: 0,
      lastInputSeq: 0,
      inputQueue: [],
      simBudgetMs: 0,
      fireCooldown: 0,
      pingMs: 0,
      hitFlashSeq: 0,
    };
    this.combatants.set(id, bot);
  }

  enqueueInput(ws: WebSocket, input: QueuedInput): void {
    const c = this.getCombatantBySocket(ws);
    if (!c || this.matchEnded) return;
    if (c.inputQueue.length >= 24) c.inputQueue.shift();
    const safeWeapon: WeaponId = c.loadout.includes(input.weaponId) ? input.weaponId : c.weaponId;
    c.inputQueue.push({
      seq: Math.floor(input.seq),
      dt: Math.max(0.005, Math.min(0.08, Number.isFinite(input.dt) ? input.dt : 1 / 30)),
      forward: Math.max(-1, Math.min(1, Number.isFinite(input.forward) ? input.forward : 0)),
      right: Math.max(-1, Math.min(1, Number.isFinite(input.right) ? input.right : 0)),
      jump: Boolean(input.jump),
      sprint: Boolean(input.sprint),
      crouch: Boolean(input.crouch),
      ads: Boolean(input.ads),
      yaw: Number.isFinite(input.yaw) ? input.yaw : c.state.yaw,
      pitch: Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, Number.isFinite(input.pitch) ? input.pitch : 0)),
      weaponId: safeWeapon,
    });
  }

  handleTeamSelect(ws: WebSocket, team: TeamId): void {
    if (this.mode !== 'tdm') return;
    const c = this.getCombatantBySocket(ws);
    if (!c || c.team === team) return;
    c.team = team;
    const sp = this.pickSpawn(team);
    c.state = createCharacterState(sp, team === 'red' ? 0 : Math.PI);
    c.hp = c.maxHp;
    c.alive = true;
    c.spawnInvuln = 1.5;
    this.syncBots();
  }

  handleReload(ws: WebSocket, weaponId: WeaponId): void {
    const c = this.getCombatantBySocket(ws);
    if (!c || !c.alive || this.matchEnded) return;
    if (!c.loadout.includes(weaponId)) return;
    const base = WEAPON_STATS[weaponId];
    c.weaponId = weaponId;
    const eff = getEffectiveStats(weaponId, c.evolution);
    if (c.ammo[weaponId] >= eff.magSize || c.reloadTimer > 0) return;
    c.reloadWeaponId = weaponId;
    c.reloadTimer = Math.max(
      0.35,
      base.reloadMode === 'shellByShell' ? eff.shellReloadSec : eff.reloadSec,
    );
  }

  handleFire(
    ws: WebSocket,
    payload: {
      fireSeq: number;
      weaponId: WeaponId;
      yaw: number;
      pitch: number;
      ads: boolean;
      shotServerTime: number;
    },
  ): void {
    const shooter = this.getCombatantBySocket(ws);
    if (!shooter || !shooter.alive || this.matchEnded) return;
    if (!shooter.loadout.includes(payload.weaponId)) return;
    if (shooter.fireCooldown > 0.01) return;

    const now = Date.now();
    const wId = payload.weaponId;
    shooter.weaponId = wId;
    const base = WEAPON_STATS[wId];

    // Allow interrupting shell-by-shell shotgun reload if at least 1 shell is loaded.
    if (shooter.reloadTimer > 0) {
      if (base.reloadMode === 'shellByShell' && shooter.ammo[wId] > 0) {
        shooter.reloadTimer = 0;
        shooter.reloadWeaponId = null;
      } else {
        return;
      }
    }

    const eff = getEffectiveStats(wId, shooter.evolution);
    if (shooter.ammo[wId] <= 0) {
      shooter.reloadWeaponId = wId;
      shooter.reloadTimer = Math.max(
        0.35,
        base.reloadMode === 'shellByShell' ? eff.shellReloadSec : eff.reloadSec,
      );
      return;
    }
    shooter.ammo[wId]--;

    shooter.state.yaw = Number.isFinite(payload.yaw) ? payload.yaw : shooter.state.yaw;
    shooter.state.pitch = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, Number.isFinite(payload.pitch) ? payload.pitch : 0));

    const minInterval = base.cycleAction !== 'none'
      ? Math.max(eff.fireIntervalSec, eff.cycleSec)
      : eff.fireIntervalSec;
    shooter.fireCooldown = Math.max(0.05, minInterval * 0.85);

    const shotTime = this.lagComp.resolveShotTime(payload.shotServerTime, now);
    const origin: Vec3 = {
      x: shooter.state.pos.x,
      y: shooter.state.pos.y + shooter.state.eyeHeight,
      z: shooter.state.pos.z,
    };
    const baseFwd = dirFromYawPitch(shooter.state.yaw, shooter.state.pitch);
    const spreadDeg = (payload.ads ? base.adsSpreadDeg : base.hipSpreadDeg) * eff.spreadMult;
    const range = base.range;
    const damage = eff.damage;

    const seed = createShotSeed(wId, payload.fireSeq, 0);
    const dirs = generatePelletDirections(baseFwd, spreadDeg, eff.pellets, seed);
    const ends: Vec3[] = [];
    let primaryVictim: ServerCombatant | null = null;
    let totalDamage = 0;
    let anyHead = false;
    let anyCracked = false;
    let anyKilled = false;

    for (const d of dirs) {
      const wallHit = this.world.raycast(origin, d, range);
      let bestDist = wallHit ? wallHit.distance : range;
      let end: Vec3 = wallHit
        ? wallHit.point
        : { x: origin.x + d.x * range, y: origin.y + d.y * range, z: origin.z + d.z * range };

      let hitTarget: ServerCombatant | null = null;
      let hitHead = false;

      for (const other of this.combatants.values()) {
        if (other.id === shooter.id) continue;
        if (this.mode === 'tdm' && other.team === shooter.team) continue;

        const pose = this.lagComp.getRewoundPose(other.id, shotTime);
        if (!pose || !pose.alive || pose.spawnInvuln > 0) continue;

        const res = serverRaycastCombatant(origin, d, bestDist, pose.pos, pose.height);
        if (res.hit) {
          bestDist = res.distance;
          end = res.point;
          hitTarget = other;
          hitHead = res.headshot;
        }
      }

      ends.push(end);

      if (hitTarget) {
        const dmg = Math.round(damage * (hitHead ? base.headshotMult : 1.0));
        const res = this.applyDamage(shooter, hitTarget, dmg, hitHead, wId);
        primaryVictim = hitTarget;
        totalDamage += dmg;
        if (hitHead) anyHead = true;
        if (res.cracked) anyCracked = true;
        if (res.killed) anyKilled = true;
      } else if (wallHit && wallHit.kind === 'destructible' && wallHit.brickId !== undefined) {
        this.world.damageBrick(wallHit.brickId, damage);
      }
    }

    this.broadcast({
      type: 's:hit',
      shooterId: shooter.id,
      victimId: primaryVictim?.id ?? null,
      weaponId: wId,
      origin,
      ends,
      damage: totalDamage,
      headshot: anyHead,
      cracked: anyCracked,
      killed: anyKilled,
    });
  }

  handleMelee(
    ws: WebSocket,
    payload: {
      fireSeq: number;
      weaponId: WeaponId;
      yaw: number;
      pitch: number;
      shotServerTime: number;
    },
  ): void {
    const shooter = this.getCombatantBySocket(ws);
    if (!shooter || !shooter.alive || this.matchEnded) return;
    if (!shooter.loadout.includes(payload.weaponId)) return;
    if (shooter.fireCooldown > 0.01) return;

    const now = Date.now();
    const wId = payload.weaponId;
    shooter.weaponId = wId;
    shooter.reloadTimer = 0;
    shooter.reloadWeaponId = null;
    shooter.fireCooldown = 0.48;
    shooter.state.yaw = Number.isFinite(payload.yaw) ? payload.yaw : shooter.state.yaw;
    shooter.state.pitch = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, Number.isFinite(payload.pitch) ? payload.pitch : 0));

    const shotTime = this.lagComp.resolveShotTime(payload.shotServerTime, now);
    const origin: Vec3 = {
      x: shooter.state.pos.x,
      y: shooter.state.pos.y + shooter.state.eyeHeight,
      z: shooter.state.pos.z,
    };
    const fwd = dirFromYawPitch(shooter.state.yaw, shooter.state.pitch);
    const range = 2.55;
    const damage =
      shooter.evolution === 4 ? 95 : shooter.evolution === 3 ? 82 : shooter.evolution === 2 ? 72 : 65;

    let bestTarget: ServerCombatant | null = null;
    let bestDist = range;
    let end: Vec3 = { x: origin.x + fwd.x * 1.4, y: origin.y + fwd.y * 1.4, z: origin.z + fwd.z * 1.4 };

    for (const other of this.combatants.values()) {
      if (other.id === shooter.id) continue;
      if (this.mode === 'tdm' && other.team === shooter.team) continue;
      const pose = this.lagComp.getRewoundPose(other.id, shotTime);
      if (!pose || !pose.alive || pose.spawnInvuln > 0) continue;

      const cx = pose.pos.x;
      const cy = pose.pos.y + pose.height * 0.56;
      const cz = pose.pos.z;
      const dx = cx - origin.x;
      const dy = cy - origin.y;
      const dz = cz - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > bestDist || dist < 1e-4) continue;
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist;
      const inCone = dot >= 0.72 || (dist <= 1.15 && dot > 0.35);
      if (!inCone) continue;
      if (!this.world.hasLineOfSight(origin, { x: cx, y: cy, z: cz })) continue;

      bestDist = dist;
      bestTarget = other;
      end = { x: cx, y: cy, z: cz };
    }

    if (bestTarget) {
      const res = this.applyDamage(shooter, bestTarget, damage, false, wId);
      this.broadcast({
        type: 's:hit',
        shooterId: shooter.id,
        victimId: bestTarget.id,
        weaponId: wId,
        origin,
        ends: [end],
        damage,
        headshot: false,
        cracked: res.cracked,
        killed: res.killed,
      });
      return;
    }

    const wallHit = this.world.raycast(origin, fwd, range);
    if (wallHit) {
      if (wallHit.kind === 'destructible' && wallHit.brickId !== undefined) {
        this.world.damageBrick(wallHit.brickId, 100);
      }
      this.broadcast({
        type: 's:hit',
        shooterId: shooter.id,
        victimId: null,
        weaponId: wId,
        origin,
        ends: [wallHit.point],
        damage: 0,
        headshot: false,
        cracked: false,
        killed: false,
      });
    }
  }

  private applyDamage(
    attacker: ServerCombatant,
    victim: ServerCombatant,
    dmg: number,
    headshot: boolean,
    weaponId: WeaponId,
  ): { cracked: boolean; killed: boolean } {
    if (this.matchEnded || !victim.alive || victim.spawnInvuln > 0) return { cracked: false, killed: false };
    const prevHp = victim.hp;
    victim.hp -= dmg;
    victim.timeSinceDamage = 0;
    victim.state.hitStunTimer = 0.14;
    victim.hitFlashSeq++;

    if (victim.hp > 0) {
      victim.ai?.notifyHit(attacker.state.pos, attacker.id);
    }

    if (victim.hp <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.respawnTimer = 2.2;
      victim.deaths++;
      victim.streak = 0;
      const postDeath = computeEvolutionAfterDeath(victim.evolution, victim.kills);
      victim.cubes = postDeath.cubes;
      victim.evolution = postDeath.level;
      victim.ammo = createFullAmmo(postDeath.level);
      attacker.kills++;
      attacker.streak++;

      if (attacker.streak > 0 && attacker.streak % 3 === 0) {
        const prevEvo = attacker.evolution;
        attacker.cubes++;
        attacker.evolution = getEvolutionLevel(attacker.cubes);
        if (attacker.evolution > prevEvo) {
          attacker.ammo = createFullAmmo(attacker.evolution);
        }
      }

      if (attacker.team === 'red') this.redScore++;
      else this.blueScore++;

      this.spawnServerCubes(victim.state.pos, 3);

      this.broadcast({
        type: 's:kill',
        killerId: attacker.id,
        killerName: attacker.name,
        killerTeam: attacker.team,
        victimId: victim.id,
        victimName: victim.name,
        victimTeam: victim.team,
        weaponId,
        headshot,
      });

      if (
        this.matchRule === 'kills' &&
        (this.mode === 'ffa'
          ? attacker.kills >= this.scoreLimit
          : this.redScore >= this.scoreLimit || this.blueScore >= this.scoreLimit)
      ) {
        this.endMatch();
      }
      return { cracked: false, killed: true };
    }

    const cracked = prevHp >= 38 && victim.hp < 38;
    return { cracked, killed: false };
  }

  private spawnServerCubes(origin: Vec3, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.cubes.length >= 40) this.cubes.shift();
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      this.cubes.push({
        id: this.nextCubeId++,
        pos: { x: origin.x, y: origin.y + 0.85, z: origin.z },
        vel: { x: Math.cos(angle) * 3.0, y: 4.1, z: Math.sin(angle) * 3.0 },
        age: 0,
        colorIndex: i % 4,
      });
    }
  }

  private endMatch(): void {
    this.matchEnded = true;
    if (this.mode === 'ffa') {
      this.winnerId = getFfaWinnerId(this.combatants.values());
      this.winnerTeam = this.winnerId === null ? 'draw' : null;
    } else {
      this.winnerTeam = this.redScore > this.blueScore ? 'red' : this.blueScore > this.redScore ? 'blue' : 'draw';
    }
    this.intermissionTimer = 8.0;
  }

  private resetRound(): void {
    this.matchEnded = false;
    this.winnerTeam = null;
    this.winnerId = null;
    this.redScore = 0;
    this.blueScore = 0;
    this.timeRemainingSec = this.matchRule === 'time' ? this.timeLimitSec : 0;
    this.cubes.length = 0;
    this.buildArenaWorld();

    for (const c of this.combatants.values()) {
      const sp = this.pickSpawn(c.team);
      c.state = createCharacterState(sp, c.team === 'red' ? 0 : Math.PI);
      c.hp = c.maxHp;
      c.alive = true;
      c.spawnInvuln = 1.5;
      c.kills = 0;
      c.deaths = 0;
      c.streak = 0;
      c.cubes = 0;
      c.evolution = 1;
      c.ammo = createFullAmmo(1);
      c.reloadTimer = 0;
      c.reloadWeaponId = null;
      c.inputQueue.length = 0;
    }
  }

  private pickSpawn(team: TeamId): Vec3 {
    const pool = this.mode === 'ffa' ? this.arena.ffaSpawns : this.arena.spawns[team];
    const ffa = this.mode === 'ffa';
    const enemies = [];
    const allies = [];
    for (const c of this.combatants.values()) {
      if (!c.alive) continue;
      if (ffa || c.team !== team) {
        enemies.push({ pos: c.state.pos, eyeY: c.state.pos.y + c.state.eyeHeight, alive: true });
      } else {
        allies.push({ pos: c.state.pos, alive: true });
      }
    }
    return selectBestSpawn(pool, enemies, allies, this.world, 1.5);
  }

  tick(dt: number): void {
    this.tickCount++;
    const now = Date.now();

    if (this.matchEnded) {
      this.intermissionTimer -= dt;
      if (this.intermissionTimer <= 0) {
        this.resetRound();
      }
      return;
    }

    if (this.matchRule === 'time') {
      this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
      if (this.timeRemainingSec <= 0) {
        this.endMatch();
        return;
      }
    } else {
      this.timeRemainingSec += dt;
    }

    const candidates: BotTargetCandidate[] = [];
    for (const c of this.combatants.values()) {
      candidates.push({
        id: c.id,
        team: c.team,
        pos: c.state.pos,
        eyeY: c.state.pos.y + c.state.eyeHeight,
        alive: c.alive,
      });
    }
    const cubePositions = this.cubes.map((c) => c.pos);

    for (const c of this.combatants.values()) {
      c.fireCooldown = Math.max(0, c.fireCooldown - dt);
      if (!c.alive) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          const sp = this.pickSpawn(c.team);
          c.state = createCharacterState(sp, c.team === 'red' ? 0 : Math.PI);
          c.hp = c.maxHp;
          c.alive = true;
          c.spawnInvuln = 1.4;
          c.timeSinceDamage = 10;
          c.ammo = createFullAmmo(c.evolution);
          c.reloadTimer = 0;
          c.reloadWeaponId = null;
          c.inputQueue.length = 0;
          c.ai?.resetOnRespawn();
        }
        continue;
      }

      if (c.reloadTimer > 0) {
        c.reloadTimer = Math.max(0, c.reloadTimer - dt);
        if (c.reloadTimer === 0) {
          const rw = c.reloadWeaponId ?? c.weaponId;
          const base = WEAPON_STATS[rw];
          const eff = getEffectiveStats(rw, c.evolution);
          if (base.reloadMode === 'shellByShell') {
            c.ammo[rw] = Math.min(eff.magSize, c.ammo[rw] + 1);
            if (c.ammo[rw] < eff.magSize) {
              c.reloadTimer = Math.max(0.35, eff.shellReloadSec);
            } else {
              c.reloadWeaponId = null;
            }
          } else {
            c.ammo[rw] = eff.magSize;
            c.reloadWeaponId = null;
          }
        }
      }

      c.spawnInvuln = Math.max(0, c.spawnInvuln - dt);
      c.timeSinceDamage += dt;
      if (c.timeSinceDamage > 4.0 && c.hp < c.maxHp) {
        c.hp = Math.min(c.maxHp, c.hp + 28 * dt);
      }

      if (!c.isBot) {
        c.simBudgetMs = Math.min(220, c.simBudgetMs + dt * 1000);
        let processed = 0;
        while (c.inputQueue.length > 0 && processed < 8) {
          const cmd = c.inputQueue.shift()!;
          processed++;
          if (cmd.seq <= c.lastInputSeq) continue;
          c.state.yaw = cmd.yaw;
          c.state.pitch = cmd.pitch;
          if (c.loadout.includes(cmd.weaponId)) {
            if (c.weaponId !== cmd.weaponId) {
              c.reloadTimer = 0;
              c.reloadWeaponId = null;
            }
            c.weaponId = cmd.weaponId;
          }
          c.lastInputSeq = cmd.seq;

          const dtMs = cmd.dt * 1000;
          if (dtMs <= c.simBudgetMs) {
            stepCharacterPhysics(
              c.state,
              {
                forward: cmd.forward,
                right: cmd.right,
                jump: cmd.jump,
                sprint: cmd.sprint,
                crouch: cmd.crouch,
                moveSpeedMult: WEAPON_STATS[c.weaponId].moveSpeedMult,
                adsHeld: cmd.ads,
              },
              this.world,
              cmd.dt,
            );
            c.simBudgetMs -= dtMs;
          }
        }
      } else if (c.ai) {
        const dec = c.ai.decide(
          dt,
          c.id,
          c.team,
          c.state.pos,
          c.state.pos.y + c.state.eyeHeight,
          c.state.yaw,
          candidates,
          this.arena.waypoints,
          cubePositions,
          this.mode === 'ffa',
          this.world,
          c.hp / Math.max(1, c.maxHp),
        );
        let diff = dec.desiredYaw - c.state.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        c.state.yaw += diff * Math.min(1, dt * 8.5);
        c.state.pitch = dec.aimPitch;
        stepCharacterPhysics(
          c.state,
          {
            forward: dec.forward,
            right: dec.right,
            jump: dec.jump,
            sprint: dec.sprint,
            crouch: dec.crouch,
            moveSpeedMult: c.ai.profile.moveSpeedMult,
            adsHeld: false,
          },
          this.world,
          dt,
        );
        if (dec.shouldFire) {
          this.executeBotShot(c, dec.aimDir);
        }
      }

      this.lagComp.record(c.id, {
        time: now,
        pos: c.state.pos,
        height: c.state.height,
        alive: c.alive,
        team: c.team,
        spawnInvuln: c.spawnInvuln,
      });
    }

    for (let i = this.cubes.length - 1; i >= 0; i--) {
      const cube = this.cubes[i];
      cube.age += dt;
      if (cube.age > 18) {
        this.cubes.splice(i, 1);
        continue;
      }
      cube.vel.y -= 18 * dt;
      cube.pos.x += cube.vel.x * dt;
      cube.pos.y += cube.vel.y * dt;
      cube.pos.z += cube.vel.z * dt;
      if (cube.pos.y < 0.42) {
        cube.pos.y = 0.42;
        cube.vel.y = Math.abs(cube.vel.y) > 1.2 ? -cube.vel.y * 0.42 : 0;
        cube.vel.x *= 0.88;
        cube.vel.z *= 0.88;
      }

      let picked = false;
      for (const c of this.combatants.values()) {
        if (!c.alive) continue;
        const d = Math.hypot(c.state.pos.x - cube.pos.x, c.state.pos.z - cube.pos.z);
        if (d < (c.isBot ? 1.5 : 2.1)) {
          const prevEvo = c.evolution;
          c.cubes++;
          c.evolution = getEvolutionLevel(c.cubes);
          if (c.evolution > prevEvo) {
            c.ammo = createFullAmmo(c.evolution);
          }
          c.hp = Math.min(c.maxHp, c.hp + 10);
          this.broadcast({
            type: 's:cube_pickup',
            collectorId: c.id,
            cubeId: cube.id,
            cubes: c.cubes,
            evolution: c.evolution,
          });
          picked = true;
          break;
        }
      }
      if (picked) this.cubes.splice(i, 1);
    }
  }

  private executeBotShot(bot: ServerCombatant, aimDir: Vec3): void {
    const origin: Vec3 = {
      x: bot.state.pos.x,
      y: bot.state.pos.y + bot.state.eyeHeight - 0.12,
      z: bot.state.pos.z,
    };
    const len = Math.hypot(aimDir.x, aimDir.y, aimDir.z) || 1;
    const d: Vec3 = { x: aimDir.x / len, y: aimDir.y / len, z: aimDir.z / len };
    const maxDist = Math.min(58, WEAPON_STATS[bot.weaponId].range);
    const wallHit = this.world.raycast(origin, d, maxDist);
    let bestDist = wallHit ? wallHit.distance : maxDist;
    let end: Vec3 = wallHit
      ? wallHit.point
      : { x: origin.x + d.x * maxDist, y: origin.y + d.y * maxDist, z: origin.z + d.z * maxDist };

    let victim: ServerCombatant | null = null;
    for (const other of this.combatants.values()) {
      if (!other.alive || other.id === bot.id) continue;
      if (this.mode === 'tdm' && other.team === bot.team) continue;
      const res = serverRaycastCombatant(origin, d, bestDist, other.state.pos, other.state.height);
      if (res.hit) {
        bestDist = res.distance;
        end = res.point;
        victim = other;
      }
    }

    const baseDmg = WEAPON_STATS[bot.weaponId].damage * (WEAPON_STATS[bot.weaponId].pellets > 1 ? 3 : 1);
    const botDmg = Math.max(9, Math.min(28, Math.round(baseDmg * (this.difficulty === 'easy' ? 0.34 : this.difficulty === 'normal' ? 0.48 : 0.62))));
    let killed = false;
    let cracked = false;
    if (victim) {
      const r = this.applyDamage(bot, victim, botDmg, false, bot.weaponId);
      killed = r.killed;
      cracked = r.cracked;
    }

    this.broadcast({
      type: 's:hit',
      shooterId: bot.id,
      victimId: victim?.id ?? null,
      weaponId: bot.weaponId,
      origin,
      ends: [end],
      damage: victim ? botDmg : 0,
      headshot: false,
      cracked,
      killed,
    });
  }

  broadcastSnapshot(): void {
    const players: NetCombatantSnapshot[] = [];
    for (const c of this.combatants.values()) {
      players.push({
        id: c.id,
        name: c.name,
        team: c.team,
        isBot: c.isBot,
        alive: c.alive,
        hp: Math.ceil(c.hp),
        maxHp: c.maxHp,
        pos: { x: c.state.pos.x, y: c.state.pos.y, z: c.state.pos.z },
        vel: { x: c.state.vel.x, y: c.state.vel.y, z: c.state.vel.z },
        yaw: c.state.yaw,
        pitch: c.state.pitch,
        eyeHeight: c.state.eyeHeight,
        height: c.state.height,
        grounded: c.state.grounded,
        sliding: c.state.sliding,
        sprinting: c.state.sprinting,
        weaponId: c.weaponId,
        evolution: c.evolution,
        cubes: c.cubes,
        kills: c.kills,
        deaths: c.deaths,
        streak: c.streak,
        lastInputSeq: c.lastInputSeq,
        pingMs: c.pingMs,
        hitFlashSeq: c.hitFlashSeq,
        respawnTimer: c.respawnTimer,
      });
    }

    const cubes: NetCubeSnapshot[] = this.cubes.map((cube) => ({
      id: cube.id,
      pos: { x: cube.pos.x, y: cube.pos.y, z: cube.pos.z },
      colorIndex: cube.colorIndex,
    }));

    this.broadcast({
      type: 's:snapshot',
      tick: this.tickCount,
      serverTime: Date.now(),
      redScore: this.redScore,
      blueScore: this.blueScore,
      timeRemainingSec: this.timeRemainingSec,
      matchEnded: this.matchEnded,
      winnerTeam: this.winnerTeam,
      winnerId: this.winnerId,
      players,
      cubes,
    });
  }

  toSummary(): RoomSummary {
    return {
      roomCode: this.roomCode,
      mode: this.mode,
      matchRule: this.matchRule,
      mapId: this.mapId,
      difficulty: this.difficulty,
      fillBots: this.fillBots,
      humans: this.getHumanCount(),
      bots: this.getBotCount(),
      maxPlayers: this.maxPlayers,
      redScore: this.redScore,
      blueScore: this.blueScore,
      timeRemainingSec: this.timeRemainingSec,
    };
  }

  private send(ws: WebSocket, packet: ServerPacket): void {
    if (ws.readyState === 1 /* OPEN */) {
      ws.send(JSON.stringify(packet));
    }
  }

  private broadcast(packet: ServerPacket): void {
    const raw = JSON.stringify(packet);
    for (const ws of this.socketToPlayer.keys()) {
      if (ws.readyState === 1 /* OPEN */) {
        ws.send(raw);
      }
    }
  }
}
