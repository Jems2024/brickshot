import * as THREE from 'three/webgpu';
import type { ArenaBlueprint } from '../arena/ArenaBlueprint.ts';
import type { BrickBuilder } from '../bricks/BrickBuilder.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { EventBus } from '../core/EventBus.ts';
import type {
  Difficulty,
  GameMode,
  KillFeedEntry,
  RadarBlip,
  TeamId,
  Vec3,
  WeaponId,
} from '../core/Types.ts';
import {
  createCharacterState,
  stepCharacterPhysics,
  type CharacterState,
} from '../physics/CharacterPhysics.ts';
import type { DebrisPhysics } from '../physics/DebrisPhysics.ts';
import type { WorldCollider } from '../physics/WorldCollider.ts';
import { selectBestSpawn } from '../shared/SpawnSystem.ts';
import type { CombatVFX } from '../vfx/CombatVFX.ts';
import { getEvolutionLevel, WEAPON_STATS } from '../weapons/WeaponStats.ts';
import { BlockCharacterMesh, raycastCharacter } from './BlockCharacterMesh.ts';
import { BotAI, type BotTargetCandidate } from './BotAI.ts';

export interface BotEntity {
  id: string;
  name: string;
  team: TeamId;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  spawnInvuln: number;
  kills: number;
  deaths: number;
  streak: number;
  cubes: number;
  weaponId: WeaponId;
  state: CharacterState;
  ai: BotAI;
  mesh: BlockCharacterMesh;
  recentlyHitTimer: number;
}

export interface PlayerStatus {
  id: string;
  name: string;
  team: TeamId;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  spawnInvuln: number;
  timeSinceDamage: number;
  kills: number;
  deaths: number;
  streak: number;
  maxStreak: number;
  cubesCollected: number;
  state: CharacterState;
}

const BOT_NAMES_RED = ['BLOX-REX', 'TACO-CUBO', 'NOVA-7', 'SPARKY'];
const BOT_NAMES_BLUE = ['CLACK-9', 'FROST-B', 'PIXEL-X', 'TURBO-4'];
const BOT_WEAPONS: WeaponId[] = ['pistol', 'blaster', 'rifle', 'pistol'];

export class EntityManager {
  readonly botRoot = new THREE.Group();
  readonly bots: BotEntity[] = [];
  player: PlayerStatus;

  redScore = 0;
  blueScore = 0;
  killFeed: KillFeedEntry[] = [];
  private nextFeedId = 1;

  private arena: ArenaBlueprint;
  private brickBuilder: BrickBuilder;
  private palette: PlasticPalette;
  private bus: EventBus;
  private mode: GameMode = 'tdm';
  private difficulty: Difficulty = 'normal';
  private tmpOrigin = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpEnd = new THREE.Vector3();
  private tmpToBot = new THREE.Vector3();
  private tmpHitPt = new THREE.Vector3();

  constructor(
    arena: ArenaBlueprint,
    brickBuilder: BrickBuilder,
    palette: PlasticPalette,
    bus: EventBus,
  ) {
    this.arena = arena;
    this.brickBuilder = brickBuilder;
    this.palette = palette;
    this.bus = bus;

    this.player = {
      id: 'player',
      name: 'TÚ',
      team: 'red',
      hp: 100,
      maxHp: 100,
      alive: true,
      respawnTimer: 0,
      spawnInvuln: 1.5,
      timeSinceDamage: 10,
      kills: 0,
      deaths: 0,
      streak: 0,
      maxStreak: 0,
      cubesCollected: 0,
      state: createCharacterState(arena.spawns.red[1], 0),
    };
  }

  setupMatch(mode: GameMode, difficulty: Difficulty, playerTeam: TeamId, world?: WorldCollider): void {
    this.clearBots();
    this.mode = mode;
    this.difficulty = difficulty;
    this.redScore = 0;
    this.blueScore = 0;
    this.killFeed.length = 0;

    const pSpawn = this.pickSpawn(playerTeam, true, 0, world);
    const initialYaw = playerTeam === 'red' ? 0 : Math.PI;
    this.player = {
      id: 'player',
      name: 'TÚ',
      team: playerTeam,
      hp: 100,
      maxHp: 100,
      alive: true,
      respawnTimer: 0,
      spawnInvuln: 1.5,
      timeSinceDamage: 10,
      kills: 0,
      deaths: 0,
      streak: 0,
      maxStreak: 0,
      cubesCollected: 0,
      state: createCharacterState(pSpawn, initialYaw),
    };

    if (mode === 'tdm') {
      const oppTeam: TeamId = playerTeam === 'red' ? 'blue' : 'red';
      // 3 ally bots + 4 enemy bots (4v4 action!).
      for (let i = 0; i < 3; i++) {
        this.spawnBot(playerTeam, i, BOT_WEAPONS[i % BOT_WEAPONS.length], world);
      }
      for (let i = 0; i < 4; i++) {
        this.spawnBot(oppTeam, i, BOT_WEAPONS[(i + 1) % BOT_WEAPONS.length], world);
      }
    } else {
      // Solo vs 5 aggressive bots!
      const oppTeam: TeamId = playerTeam === 'red' ? 'blue' : 'red';
      for (let i = 0; i < 5; i++) {
        this.spawnBot(oppTeam, i, BOT_WEAPONS[i % BOT_WEAPONS.length], world);
      }
    }
  }

  private spawnBot(team: TeamId, idx: number, weaponId: WeaponId, world?: WorldCollider): void {
    const names = team === 'red' ? BOT_NAMES_RED : BOT_NAMES_BLUE;
    const spawn = this.pickSpawn(team, false, idx, world);
    const ai = new BotAI(this.difficulty, weaponId, idx * 3 + (team === 'red' ? 0 : 7));
    const mesh = new BlockCharacterMesh(team, weaponId, this.brickBuilder, this.palette);
    const yaw = team === 'red' ? 0 : Math.PI;
    const state = createCharacterState(spawn, yaw);
    mesh.updateVisual(0.016, state.pos, yaw, 0);
    this.botRoot.add(mesh.root);

    this.bots.push({
      id: `bot_${team}_${idx}`,
      name: names[idx % names.length],
      team,
      hp: ai.profile.maxHp,
      maxHp: ai.profile.maxHp,
      alive: true,
      respawnTimer: 0,
      spawnInvuln: 1.0,
      kills: 0,
      deaths: 0,
      streak: 0,
      cubes: 0,
      weaponId,
      state,
      ai,
      mesh,
      recentlyHitTimer: 0,
    });
  }

  private clearBots(): void {
    for (const b of this.bots) {
      b.mesh.dispose();
    }
    this.bots.length = 0;
    this.botRoot.clear();
  }

  private pickSpawn(team: TeamId, isPlayer: boolean, offsetIdx = 0, world?: WorldCollider): Vec3 {
    const pool = this.mode === 'ffa' ? this.arena.ffaSpawns : this.arena.spawns[team];
    if (world && this.bots.length > 0) {
      const ffa = this.mode === 'ffa';
      const enemies: { pos: Vec3; eyeY: number; alive: boolean }[] = [];
      const allies: { pos: Vec3; alive: boolean }[] = [];
      if (!isPlayer && this.player.alive) {
        if (ffa || this.player.team !== team) {
          enemies.push({
            pos: this.player.state.pos,
            eyeY: this.player.state.pos.y + this.player.state.eyeHeight,
            alive: true,
          });
        } else {
          allies.push({ pos: this.player.state.pos, alive: true });
        }
      }
      for (const b of this.bots) {
        if (!b.alive) continue;
        if (ffa || b.team !== team) {
          enemies.push({ pos: b.state.pos, eyeY: b.state.pos.y + b.state.eyeHeight, alive: true });
        } else {
          allies.push({ pos: b.state.pos, alive: true });
        }
      }
      return selectBestSpawn(pool, enemies, allies, world, 1.5);
    }
    const idx = isPlayer ? 1 : (offsetIdx + Math.floor(Math.random() * pool.length)) % pool.length;
    const s = pool[idx];
    return { x: s.x, y: s.y, z: s.z };
  }

  updatePlayerVitals(dt: number, world?: WorldCollider): void {
    const p = this.player;
    if (!p.alive) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) {
        const sp = this.pickSpawn(p.team, true, 0, world);
        p.state = createCharacterState(sp, p.team === 'red' ? 0 : Math.PI);
        p.hp = p.maxHp;
        p.alive = true;
        p.spawnInvuln = 1.6;
        p.timeSinceDamage = 10;
      }
      return;
    }

    p.spawnInvuln = Math.max(0, p.spawnInvuln - dt);
    p.timeSinceDamage += dt;
    // CoD-style auto HP regeneration after 4 seconds without damage.
    if (p.timeSinceDamage > 4.0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 28 * dt);
    }
  }

  updateBots(
    dt: number,
    world: WorldCollider,
    debris: DebrisPhysics,
    vfx: CombatVFX,
  ): void {
    const ffa = this.mode === 'ffa';
    const candidates: BotTargetCandidate[] = [
      {
        id: this.player.id,
        team: this.player.team,
        pos: this.player.state.pos,
        eyeY: this.player.state.pos.y + this.player.state.eyeHeight,
        alive: this.player.alive,
      },
      ...this.bots.map((b) => ({
        id: b.id,
        team: b.team,
        pos: b.state.pos,
        eyeY: b.state.pos.y + b.state.eyeHeight,
        alive: b.alive,
      })),
    ];

    const cubePositions: Vec3[] = debris
      .getActiveCubes()
      .filter((c) => c.active)
      .map((c) => ({ x: c.pos.x, y: c.pos.y, z: c.pos.z }));

    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          const sp = this.pickSpawn(bot.team, false, Math.floor(Math.random() * 6), world);
          bot.state = createCharacterState(sp, bot.team === 'red' ? 0 : Math.PI);
          bot.hp = bot.maxHp;
          bot.alive = true;
          bot.spawnInvuln = 1.1;
          bot.recentlyHitTimer = 0;
          bot.mesh.root.visible = true;
        }
        continue;
      }

      bot.spawnInvuln = Math.max(0, bot.spawnInvuln - dt);
      bot.recentlyHitTimer = Math.max(0, bot.recentlyHitTimer - dt);

      const dec = bot.ai.decide(
        dt,
        bot.id,
        bot.team,
        bot.state.pos,
        bot.state.pos.y + bot.state.eyeHeight,
        bot.state.yaw,
        candidates,
        this.arena.waypoints,
        cubePositions,
        ffa,
        world,
      );

      // Smooth bot turning so motion feels natural & readable.
      const diff = normalizeAngle(dec.desiredYaw - bot.state.yaw);
      bot.state.yaw += diff * Math.min(1, dt * 8.5);

      stepCharacterPhysics(
        bot.state,
        {
          forward: dec.forward,
          right: dec.right,
          jump: dec.jump,
          sprint: dec.sprint,
          crouch: dec.crouch,
          moveSpeedMult: bot.ai.profile.moveSpeedMult,
          adsHeld: false,
        },
        world,
        dt,
      );

      const speed = Math.hypot(bot.state.vel.x, bot.state.vel.z);
      bot.mesh.updateVisual(dt, bot.state.pos, bot.state.yaw, speed);

      if (dec.shouldFire) {
        this.executeBotShot(bot, dec.aimDir, world, debris, vfx);
      }
    }
  }

  private executeBotShot(
    bot: BotEntity,
    aimDir: Vec3,
    world: WorldCollider,
    debris: DebrisPhysics,
    vfx: CombatVFX,
  ): void {
    const origin = this.tmpOrigin.set(
      bot.state.pos.x,
      bot.state.pos.y + bot.state.eyeHeight - 0.12,
      bot.state.pos.z,
    );
    const dir = this.tmpDir.set(aimDir.x, aimDir.y, aimDir.z).normalize();
    const wStats = WEAPON_STATS[bot.weaponId];
    const maxRange = bot.weaponId === 'sword' ? 3.2 : 52;
    const wallHit = world.raycast(origin, dir, maxRange);
    let bestDist = wallHit ? wallHit.distance : maxRange;
    let endPoint = wallHit
      ? this.tmpEnd.set(wallHit.point.x, wallHit.point.y, wallHit.point.z)
      : this.tmpEnd.copy(origin).addScaledVector(dir, maxRange);

    const botDmg = Math.max(
      9,
      Math.round(wStats.damage * (bot.ai.profile.difficulty === 'easy' ? 0.36 : bot.ai.profile.difficulty === 'normal' ? 0.52 : 0.68)),
    );

    const ffa = this.mode === 'ffa';
    let hitPlayer = false;
    let hitBot: BotEntity | null = null;

    // Test player.
    if (this.player.alive && (ffa || this.player.team !== bot.team)) {
      const res = raycastCharacter(origin, dir, bestDist, this.player.state.pos, this.player.state.height);
      if (res.hit) {
        bestDist = res.distance;
        endPoint = res.point;
        hitPlayer = true;
      }
    }

    // Test rival bots.
    for (const other of this.bots) {
      if (!other.alive || other.id === bot.id) continue;
      if (!ffa && other.team === bot.team) continue;
      const res = raycastCharacter(origin, dir, bestDist, other.state.pos, other.state.height);
      if (res.hit) {
        bestDist = res.distance;
        endPoint = res.point;
        hitPlayer = false;
        hitBot = other;
      }
    }

    const muzzlePos = bot.mesh.getMuzzleWorldPos();
    const tracerCol = bot.team === 'red' ? 0xff7300 : 0x00f2fe;
    vfx.flashMuzzle(muzzlePos, tracerCol, dir);
    vfx.spawnTracer(muzzlePos, endPoint, tracerCol, 0.085);
    this.bus.emit('shot', { weaponId: bot.weaponId, isPlayer: false });

    if (hitPlayer) {
      this.damagePlayer(botDmg, bot, debris);
    } else if (hitBot) {
      this.damageBot(hitBot, botDmg, false, bot.id, bot.name, bot.team, bot.weaponId, debris);
    } else if (wallHit && wallHit.kind === 'destructible' && wallHit.brickId !== undefined) {
      world.damageBrick(wallHit.brickId, botDmg);
      vfx.spawnImpactSparks(endPoint, 0xfacc15, 3);
    }
  }

  /** Resolves a hitscan shot fired by the player. */
  handlePlayerShotRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    damage: number,
    headshotMult: number,
    weaponId: WeaponId,
    tracerStart: THREE.Vector3,
    tracerColor: number,
    world: WorldCollider,
    debris: DebrisPhysics,
    vfx: CombatVFX,
  ): { hit: boolean; headshot: boolean; kill: boolean } {
    const ffa = this.mode === 'ffa';
    const wallHit = world.raycast(origin, dir, maxDist);
    let bestDist = wallHit ? wallHit.distance : maxDist;
    let endPoint = wallHit
      ? this.tmpEnd.set(wallHit.point.x, wallHit.point.y, wallHit.point.z)
      : this.tmpEnd.copy(origin).addScaledVector(dir, maxDist);

    let hitBot: BotEntity | null = null;
    let headshot = false;

    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (!ffa && bot.team === this.player.team) continue;
      const res = raycastCharacter(origin, dir, bestDist, bot.state.pos, bot.state.height);
      if (res.hit) {
        bestDist = res.distance;
        endPoint = res.point;
        hitBot = bot;
        headshot = res.headshot;
      }
    }

    vfx.spawnTracer(tracerStart, endPoint, tracerColor, 0.095);

    if (hitBot) {
      const dmg = Math.round(damage * (headshot ? headshotMult : 1.0));
      const prevHp = hitBot.hp;
      vfx.spawnImpactSparks(endPoint, headshot ? 0xffd029 : 0xffffff, headshot ? 8 : 5);
      const killed = this.damageBot(
        hitBot,
        dmg,
        headshot,
        this.player.id,
        this.player.name,
        this.player.team,
        weaponId,
        debris,
      );
      const cracked = !killed && prevHp >= 38 && hitBot.hp < 38;
      this.bus.emit('hit', {
        headshot,
        kill: killed,
        cracked,
        amount: dmg,
        point: { x: endPoint.x, y: endPoint.y, z: endPoint.z },
        distance: bestDist,
      });
      return { hit: true, headshot, kill: killed };
    }

    if (wallHit) {
      if (wallHit.kind === 'destructible' && wallHit.brickId !== undefined) {
        world.damageBrick(wallHit.brickId, damage);
        vfx.spawnImpactSparks(endPoint, tracerColor, 6);
      } else {
        vfx.spawnImpactSparks(endPoint, 0xe2e8f0, 4);
      }
    }
    return { hit: false, headshot: false, kill: false };
  }

  /** Resolves a melee cone/sphere slash from the player's Block Sword. */
  handlePlayerMelee(
    eyeOrigin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    range: number,
    damage: number,
    world: WorldCollider,
    debris: DebrisPhysics,
    vfx: CombatVFX,
  ): { hit: boolean; kill: boolean } {
    const ffa = this.mode === 'ffa';
    vfx.spawnSlashArc(eyeOrigin, forwardDir, range, 0x84cc16);
    let hitAny = false;
    let killedAny = false;

    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (!ffa && bot.team === this.player.team) continue;

      const toBot = this.tmpToBot.set(
        bot.state.pos.x - eyeOrigin.x,
        bot.state.pos.y + 1.0 - eyeOrigin.y,
        bot.state.pos.z - eyeOrigin.z,
      );
      const dist = toBot.length();
      if (dist > range + 0.55) continue;
      toBot.normalize();
      if (toBot.dot(forwardDir) < 0.35) continue;

      hitAny = true;
      const prevHp = bot.hp;
      const hitPt = this.tmpHitPt.set(bot.state.pos.x, bot.state.pos.y + 1.2, bot.state.pos.z);
      vfx.spawnImpactSparks(hitPt, 0xffd029, 10);
      const killed = this.damageBot(
        bot,
        damage,
        false,
        this.player.id,
        this.player.name,
        this.player.team,
        'sword',
        debris,
      );
      if (killed) killedAny = true;
      const cracked = !killed && prevHp >= 38 && bot.hp < 38;
      this.bus.emit('hit', {
        headshot: false,
        kill: killed,
        cracked,
        amount: damage,
        point: { x: hitPt.x, y: hitPt.y, z: hitPt.z },
        distance: dist,
      });
    }

    // Sword also breaks destructible toy-bricks right in front!
    const wallHit = world.raycast(eyeOrigin, forwardDir, range);
    if (wallHit && wallHit.kind === 'destructible' && wallHit.brickId !== undefined) {
      world.damageBrick(wallHit.brickId, damage * 1.4);
    }

    return { hit: hitAny, kill: killedAny };
  }

  private damagePlayer(amount: number, attacker: BotEntity, debris: DebrisPhysics): void {
    const p = this.player;
    if (!p.alive || p.spawnInvuln > 0) return;

    p.hp -= amount;
    p.timeSinceDamage = 0;
    p.state.hitStunTimer = 0.14;
    this.bus.emit('playerDamage', { amount, fromPos: { ...attacker.state.pos } });

    if (p.hp <= 0) {
      p.hp = 0;
      p.alive = false;
      p.respawnTimer = 2.2;
      p.deaths++;
      p.streak = 0;
      attacker.kills++;
      attacker.streak++;
      this.addTeamScore(attacker.team);
      debris.spawnBrickBurst(
        { x: p.state.pos.x, y: p.state.pos.y + 0.9, z: p.state.pos.z },
        18,
        p.team === 'red' ? 'red' : 'darkBlue',
        7.5,
      );
      this.pushKillFeed(attacker.name, attacker.team, p.name, p.team, attacker.weaponId, false);
      this.bus.emit('kill', {
        killerId: attacker.id,
        killerName: attacker.name,
        killerTeam: attacker.team,
        victimId: p.id,
        victimName: p.name,
        victimTeam: p.team,
        weaponId: attacker.weaponId,
        headshot: false,
      });
    }
  }

  private damageBot(
    bot: BotEntity,
    amount: number,
    headshot: boolean,
    killerId: string,
    killerName: string,
    killerTeam: TeamId,
    weaponId: WeaponId,
    debris: DebrisPhysics,
  ): boolean {
    if (!bot.alive || bot.spawnInvuln > 0) return false;
    bot.hp -= amount;
    bot.recentlyHitTimer = 1.6;
    bot.state.hitStunTimer = 0.14;
    bot.mesh.triggerHitFlash(headshot);

    if (bot.hp <= 0) {
      bot.hp = 0;
      bot.alive = false;
      bot.respawnTimer = 2.4;
      bot.deaths++;
      bot.streak = 0;
      bot.mesh.root.visible = false;

      // Explode into vibrant bouncing toy bricks + drop 3 collectible Evo Cubes!
      debris.spawnBrickBurst(
        { x: bot.state.pos.x, y: bot.state.pos.y + 0.95, z: bot.state.pos.z },
        20,
        undefined,
        7.8,
        0.24,
      );
      debris.spawnEvoCubes(bot.state.pos, 3);

      if (killerId === this.player.id) {
        this.player.kills++;
        this.player.streak++;
        if (this.player.streak > this.player.maxStreak) {
          this.player.maxStreak = this.player.streak;
        }
      } else {
        const killerBot = this.bots.find((b) => b.id === killerId);
        if (killerBot) {
          killerBot.kills++;
          killerBot.streak++;
        }
      }

      this.addTeamScore(killerTeam);
      this.pushKillFeed(killerName, killerTeam, bot.name, bot.team, weaponId, headshot);
      this.bus.emit('kill', {
        killerId,
        killerName,
        killerTeam,
        victimId: bot.id,
        victimName: bot.name,
        victimTeam: bot.team,
        weaponId,
        headshot,
      });
      return true;
    }
    return false;
  }

  private addTeamScore(team: TeamId): void {
    if (team === 'red') this.redScore++;
    else this.blueScore++;
  }

  private pushKillFeed(
    killerName: string,
    killerTeam: TeamId,
    victimName: string,
    victimTeam: TeamId,
    weaponId: WeaponId,
    headshot: boolean,
  ): void {
    this.killFeed.unshift({
      id: this.nextFeedId++,
      killerName,
      killerTeam,
      victimName,
      victimTeam,
      weaponId,
      headshot,
      timestamp: performance.now(),
    });
    if (this.killFeed.length > 5) {
      this.killFeed.length = 5;
    }
  }

  notifyBotCubePickup(bot: BotEntity): void {
    bot.mesh.setEvolutionVisual(getEvolutionLevel(bot.cubes));
  }

  getRadarBlips(debris: DebrisPhysics): RadarBlip[] {
    const blips: RadarBlip[] = [];
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      blips.push({
        x: bot.state.pos.x,
        z: bot.state.pos.z,
        team: bot.team,
        isPlayer: false,
      });
    }
    for (const c of debris.getActiveCubes()) {
      if (!c.active) continue;
      blips.push({
        x: c.pos.x,
        z: c.pos.z,
        team: 'red',
        isPlayer: false,
        isCube: true,
      });
    }
    return blips;
  }
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
