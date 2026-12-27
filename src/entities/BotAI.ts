import type { Difficulty, TeamId, Vec3, WeaponId } from '../core/Types.ts';
import type { WorldCollider } from '../physics/WorldCollider.ts';
import { WEAPON_STATS } from '../weapons/WeaponStats.ts';

export interface BotProfile {
  difficulty: Difficulty;
  label: string;
  reactionSec: number;
  aimSpreadDeg: number;
  fireBurstCooldownSec: number;
  maxHp: number;
  moveSpeedMult: number;
  strafeChance: number;
  cubeChaseRadius: number;
}

export const BOT_PROFILES: Record<Difficulty, BotProfile> = {
  easy: {
    difficulty: 'easy',
    label: 'Fácil',
    reactionSec: 0.65,
    aimSpreadDeg: 11.0,
    fireBurstCooldownSec: 0.62,
    maxHp: 85,
    moveSpeedMult: 0.72,
    strafeChance: 0.2,
    cubeChaseRadius: 3.0,
  },
  normal: {
    difficulty: 'normal',
    label: 'Normal',
    reactionSec: 0.34,
    aimSpreadDeg: 5.0,
    fireBurstCooldownSec: 0.36,
    maxHp: 100,
    moveSpeedMult: 0.88,
    strafeChance: 0.55,
    cubeChaseRadius: 5.5,
  },
  veteran: {
    difficulty: 'veteran',
    label: 'Veterano',
    reactionSec: 0.16,
    aimSpreadDeg: 2.2,
    fireBurstCooldownSec: 0.22,
    maxHp: 110,
    moveSpeedMult: 1.0,
    strafeChance: 0.85,
    cubeChaseRadius: 8.0,
  },
};

export interface BotTargetCandidate {
  id: string;
  team: TeamId;
  pos: Vec3;
  eyeY: number;
  alive: boolean;
}

export interface BotDecision {
  forward: number;
  right: number;
  sprint: boolean;
  jump: boolean;
  crouch: boolean;
  desiredYaw: number;
  shouldFire: boolean;
  aimDir: Vec3;
}

export class BotAI {
  readonly profile: BotProfile;
  readonly weaponId: WeaponId;
  private waypointIdx = 0;
  private reactionTimer = 0;
  private fireTimer = 0;
  private strafeDir = 1;
  private strafeTimer = 0;
  private stuckTimer = 0;
  private lastPosX = 0;
  private lastPosZ = 0;
  private targetId: string | null = null;
  private losTimer = 0;
  private losCache = new Map<string, boolean>();

  constructor(difficulty: Difficulty, weaponId: WeaponId, seedIdx: number) {
    this.profile = BOT_PROFILES[difficulty];
    this.weaponId = weaponId;
    this.waypointIdx = seedIdx;
    this.strafeDir = seedIdx % 2 === 0 ? 1 : -1;
    // Stagger LOS raycasts across bots so they don't all spike the same tick.
    this.losTimer = (seedIdx % 4) * 0.04;
  }

  /** Selects closest valid opposing target with team awareness and staggered LOS caching. */
  pickTarget(
    selfId: string,
    selfTeam: TeamId,
    selfEye: Vec3,
    candidates: BotTargetCandidate[],
    ffa: boolean,
    world: WorldCollider,
  ): { target: BotTargetCandidate | null; hasLos: boolean } {
    const refreshLos = this.losTimer <= 0;
    if (refreshLos) {
      this.losTimer = 0.15;
    }

    let best: BotTargetCandidate | null = null;
    let bestDist = Infinity;
    let bestLos = false;

    for (const c of candidates) {
      if (!c.alive || c.id === selfId) continue;
      if (!ffa && c.team === selfTeam) continue;

      const dist = Math.hypot(c.pos.x - selfEye.x, c.pos.z - selfEye.z);
      let los = false;
      if (dist < 42) {
        if (refreshLos || !this.losCache.has(c.id)) {
          los = world.hasLineOfSight(selfEye, { x: c.pos.x, y: c.eyeY, z: c.pos.z });
          this.losCache.set(c.id, los);
        } else {
          los = this.losCache.get(c.id) ?? false;
        }
      } else {
        this.losCache.set(c.id, false);
      }
      const score = los ? dist : dist + 100;
      if (score < bestDist) {
        bestDist = score;
        best = c;
        bestLos = los;
      }
    }
    return { target: best, hasLos: bestLos };
  }

  decide(
    dt: number,
    selfId: string,
    selfTeam: TeamId,
    selfPos: Vec3,
    selfEyeY: number,
    selfYaw: number,
    candidates: BotTargetCandidate[],
    waypoints: Vec3[],
    cubePositions: Vec3[],
    ffa: boolean,
    world: WorldCollider,
  ): BotDecision {
    this.losTimer -= dt;
    const selfEye: Vec3 = { x: selfPos.x, y: selfEyeY, z: selfPos.z };
    const { target, hasLos } = this.pickTarget(selfId, selfTeam, selfEye, candidates, ffa, world);

    // Update strafe flip timer.
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = 0.8 + Math.random() * 1.1;
      if (Math.random() < this.profile.strafeChance) {
        this.strafeDir = -this.strafeDir;
      }
    }

    // Track stuck detection to hop/slide around obstacles.
    const moved = Math.hypot(selfPos.x - this.lastPosX, selfPos.z - this.lastPosZ);
    this.lastPosX = selfPos.x;
    this.lastPosZ = selfPos.z;
    if (moved < dt * 0.6) {
      this.stuckTimer += dt;
    } else {
      this.stuckTimer = 0;
    }
    const needUnstuckJump = this.stuckTimer > 0.45;
    if (this.stuckTimer > 1.1) {
      this.waypointIdx = (this.waypointIdx + 1) % waypoints.length;
      this.stuckTimer = 0;
    }

    this.fireTimer = Math.max(0, this.fireTimer - dt);

    let forward = 1;
    let right = 0;
    let sprint = true;
    let crouch = false;
    let shouldFire = false;
    let desiredYaw = selfYaw;
    const aimDir: Vec3 = { x: -Math.sin(selfYaw), y: 0, z: -Math.cos(selfYaw) };

    if (target && hasLos) {
      if (this.targetId !== target.id) {
        this.targetId = target.id;
        this.reactionTimer = this.profile.reactionSec;
      } else {
        this.reactionTimer = Math.max(0, this.reactionTimer - dt);
      }

      const dx = target.pos.x - selfPos.x;
      const dy = target.eyeY - 0.16 - selfEyeY;
      const dz = target.pos.z - selfPos.z;
      const dist = Math.hypot(dx, dz) || 0.01;
      desiredYaw = Math.atan2(-dx, -dz);

      // Combat positioning based on weapon category range.
      const cat = WEAPON_STATS[this.weaponId].category;
      const preferredDist = cat === 'shotgun' ? 6.5 : cat === 'rifle' ? 12.5 : cat === 'sniper' ? 18.0 : 9.5;
      forward = dist > preferredDist + 2 ? 1 : dist < preferredDist - 2 ? -0.6 : 0;
      right = this.strafeDir * (this.profile.strafeChance > 0.4 ? 0.9 : 0.35);
      sprint = cat === 'shotgun' && dist > 9.0;
      crouch = this.profile.difficulty === 'veteran' && dist < 12 && Math.random() < 0.02;

      const maxEngageDist = Math.min(44, WEAPON_STATS[this.weaponId].range);
      if (this.reactionTimer <= 0 && this.fireTimer <= 0 && dist <= maxEngageDist) {
        shouldFire = true;
        this.fireTimer = this.profile.fireBurstCooldownSec * (0.75 + Math.random() * 0.5);

        const spreadRad = (this.profile.aimSpreadDeg * Math.PI) / 180;
        const jx = (Math.random() - 0.5) * 2 * spreadRad;
        const jy = (Math.random() - 0.5) * 2 * spreadRad;
        const len = Math.hypot(dx, dy, dz) || 1;
        const rx = dx / len + jx * Math.cos(desiredYaw);
        const ry = dy / len + jy;
        const rz = dz / len - jx * Math.sin(desiredYaw);
        const rLen = Math.hypot(rx, ry, rz) || 1;
        aimDir.x = rx / rLen;
        aimDir.y = ry / rLen;
        aimDir.z = rz / rLen;
      }
    } else {
      this.targetId = null;

      // Look for nearby Evo Cubes to pick up!
      let moveGoal: Vec3 | null = null;
      let bestCubeDist = this.profile.cubeChaseRadius;
      for (const cp of cubePositions) {
        const d = Math.hypot(cp.x - selfPos.x, cp.z - selfPos.z);
        if (d < bestCubeDist) {
          bestCubeDist = d;
          moveGoal = cp;
        }
      }

      if (!moveGoal && waypoints.length > 0) {
        const wp = waypoints[this.waypointIdx % waypoints.length];
        if (Math.hypot(wp.x - selfPos.x, wp.z - selfPos.z) < 2.1) {
          this.waypointIdx = (this.waypointIdx + 1 + ((Math.random() * 3) | 0)) % waypoints.length;
        }
        moveGoal = waypoints[this.waypointIdx % waypoints.length];
      }

      if (moveGoal) {
        const dx = moveGoal.x - selfPos.x;
        const dz = moveGoal.z - selfPos.z;
        desiredYaw = Math.atan2(-dx, -dz);
      }
    }

    return {
      forward,
      right,
      sprint,
      jump: needUnstuckJump,
      crouch,
      desiredYaw,
      shouldFire,
      aimDir,
    };
  }
}
