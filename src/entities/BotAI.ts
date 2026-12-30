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
  aimPitch: number;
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
  private aimPauseTimer = 0;
  private aimPauseCooldown = 2.4;
  private avoidYawBias = 0;
  private jumpCooldown = 0;
  private stuckTimer = 0;
  private lastPosX = 0;
  private lastPosZ = 0;
  private targetId: string | null = null;
  private lastSeenPos: Vec3 | null = null;
  private memoryTimer = 0;
  private threatPos: Vec3 | null = null;
  private threatTimer = 0;
  private moveBurstTimer = 0;
  private movePhase: 'advance_diag' | 'strafe' | 'plant' = 'advance_diag';
  private losTimer = 0;
  private losCache = new Map<string, boolean>();

  constructor(difficulty: Difficulty, weaponId: WeaponId, seedIdx: number) {
    this.profile = BOT_PROFILES[difficulty];
    this.weaponId = weaponId;
    this.waypointIdx = seedIdx;
    this.strafeDir = seedIdx % 2 === 0 ? 1 : -1;
    // Stagger LOS raycasts across bots so they don't all spike the same tick.
    this.losTimer = (seedIdx % 4) * 0.04;
    this.aimPauseCooldown = 2.0 + (seedIdx % 3) * 0.65;
  }

  /** Alerts the bot to incoming fire so it immediately turns toward unseen attackers. */
  notifyHit(attackerPos: Vec3 | undefined, attackerId?: string): void {
    if (!attackerPos) return;
    this.threatPos = { x: attackerPos.x, y: attackerPos.y, z: attackerPos.z };
    this.threatTimer = 1.8;
    if (attackerId && !this.targetId) {
      this.lastSeenPos = { x: attackerPos.x, y: attackerPos.y, z: attackerPos.z };
      this.memoryTimer = 2.4;
    }
  }

  /** Clears transient targeting and stuck state on respawn. */
  resetOnRespawn(): void {
    this.targetId = null;
    this.lastSeenPos = null;
    this.memoryTimer = 0;
    this.threatPos = null;
    this.threatTimer = 0;
    this.stuckTimer = 0;
    this.avoidYawBias = 0;
    this.reactionTimer = 0;
    this.moveBurstTimer = 0;
    this.movePhase = 'advance_diag';
    this.losCache.clear();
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
    selfHpRatio = 1.0,
  ): BotDecision {
    this.losTimer -= dt;
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    this.aimPauseCooldown = Math.max(0, this.aimPauseCooldown - dt);
    this.aimPauseTimer = Math.max(0, this.aimPauseTimer - dt);
    this.memoryTimer = Math.max(0, this.memoryTimer - dt);
    this.threatTimer = Math.max(0, this.threatTimer - dt);
    this.moveBurstTimer = Math.max(0, this.moveBurstTimer - dt);
    const selfEye: Vec3 = { x: selfPos.x, y: selfEyeY, z: selfPos.z };
    const waist: Vec3 = { x: selfPos.x, y: selfPos.y + 0.95, z: selfPos.z };
    const { target, hasLos } = this.pickTarget(selfId, selfTeam, selfEye, candidates, ffa, world);

    // Update strafe flip timer with calm human cadence.
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = 1.1 + Math.random() * 1.1;
      if (Math.random() < this.profile.strafeChance) {
        this.strafeDir = -this.strafeDir;
      }
    }

    // Track stuck detection to steer smoothly around cover (avoid kangaroo-jumping into tall walls).
    const moved = Math.hypot(selfPos.x - this.lastPosX, selfPos.z - this.lastPosZ);
    this.lastPosX = selfPos.x;
    this.lastPosZ = selfPos.z;
    if (moved < dt * 0.65) {
      this.stuckTimer += dt;
    } else {
      this.stuckTimer = 0;
    }
    const selfFwdX = -Math.sin(selfYaw);
    const selfFwdZ = -Math.cos(selfYaw);
    const chestBlocked =
      world.raycast(
        { x: selfPos.x, y: selfPos.y + 1.45, z: selfPos.z },
        { x: selfFwdX, y: 0, z: selfFwdZ },
        1.4,
      ) !== null;
    const needUnstuckJump = this.stuckTimer > 0.65 && this.jumpCooldown <= 0 && !chestBlocked;
    if (needUnstuckJump) {
      this.jumpCooldown = 1.25;
    }
    if (this.stuckTimer > 0.85 && waypoints.length > 0) {
      this.waypointIdx = (this.waypointIdx + 1) % waypoints.length;
      this.strafeDir = -this.strafeDir;
      this.stuckTimer = 0;
    }

    this.fireTimer = Math.max(0, this.fireTimer - dt);

    let forward = 1;
    let right = 0;
    let sprint = false;
    const crouch = false; // Keep bots upright and natural (no glitchy crouch/slide spam).
    let shouldFire = false;
    let desiredYaw = selfYaw;
    let aimPitch = 0;
    const aimDir: Vec3 = { x: -Math.sin(selfYaw), y: 0, z: -Math.cos(selfYaw) };

    // Personal-space separation so bots fan out cleanly instead of stacking on each other.
    let sepX = 0;
    let sepZ = 0;
    for (const c of candidates) {
      if (!c.alive || c.id === selfId) continue;
      const dx = selfPos.x - c.pos.x;
      const dz = selfPos.z - c.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05 && d < 1.85) {
        const push = (1.85 - d) / 1.85;
        sepX += (dx / d) * push;
        sepZ += (dz / d) * push;
      }
    }

    if (target && hasLos) {
      this.avoidYawBias *= Math.exp(-dt * 8);
      this.threatTimer = 0;
      this.lastSeenPos = { x: target.pos.x, y: target.pos.y, z: target.pos.z };
      this.memoryTimer = 2.8;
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
      aimPitch = Math.max(-0.65, Math.min(0.65, Math.atan2(dy, dist)));

      const baseLen = Math.hypot(dx, dy, dz) || 1;
      aimDir.x = dx / baseLen;
      aimDir.y = dy / baseLen;
      aimDir.z = dz / baseLen;

      // Cycle tactical combat footwork between diagonal advance, strafe, and brief steady plant.
      if (this.moveBurstTimer <= 0) {
        const roll = Math.random();
        if (roll < 0.48) {
          this.movePhase = 'advance_diag';
          this.moveBurstTimer = 0.7 + Math.random() * 0.6;
        } else if (roll < 0.78) {
          this.movePhase = 'strafe';
          this.moveBurstTimer = 0.65 + Math.random() * 0.55;
        } else {
          this.movePhase = 'plant';
          this.moveBurstTimer = 0.35 + Math.random() * 0.25;
        }
      }

      // Combat positioning based on weapon category range (widen distance when low HP).
      const cat = WEAPON_STATS[this.weaponId].category;
      const lowHp = selfHpRatio < 0.35;
      const basePreferred = cat === 'shotgun' ? 6.5 : cat === 'rifle' ? 12.5 : cat === 'sniper' ? 18.0 : 9.5;
      const preferredDist = basePreferred + (lowHp ? 4.0 : 0);
      forward =
        dist > preferredDist + 2
          ? this.movePhase === 'plant'
            ? 0.35
            : 1
          : dist < preferredDist - 2
            ? lowHp
              ? -0.65
              : -0.6
            : this.movePhase === 'advance_diag' && !lowHp
              ? 0.7
              : 0;

      const fwdX = -Math.sin(desiredYaw);
      const fwdZ = -Math.cos(desiredYaw);
      const rightX = Math.cos(desiredYaw);
      const rightZ = -Math.sin(desiredYaw);

      // Wall-aware retreat check: don't back-pedal blindly into walls behind us.
      if (forward < 0 && world.raycast(waist, { x: -fwdX, y: 0, z: -fwdZ }, 1.45) !== null) {
        forward = 0;
      }

      // Wall-aware strafe check: flip direction immediately or pause if pinched between walls.
      const baseStrafe = this.profile.strafeChance > 0.4 ? 0.85 : 0.35;
      const wantRight =
        this.aimPauseTimer > 0 || this.movePhase === 'plant'
          ? 0
          : this.movePhase === 'advance_diag' && !lowHp
            ? baseStrafe * 0.55
            : lowHp
              ? baseStrafe
              : baseStrafe;
      const sideHit =
        world.raycast(waist, { x: rightX * this.strafeDir, y: 0, z: rightZ * this.strafeDir }, 1.55) !== null;
      if (sideHit) {
        const oppHit =
          world.raycast(waist, { x: -rightX * this.strafeDir, y: 0, z: -rightZ * this.strafeDir }, 1.55) !== null;
        if (!oppHit) {
          this.strafeDir = -this.strafeDir;
          right = this.strafeDir * wantRight;
        } else {
          right = 0;
        }
      } else {
        right = this.strafeDir * wantRight;
      }

      // When low HP and forward retreat is blocked, break laterally toward open escape room.
      if (lowHp && forward === 0 && right === 0) {
        const openLeft = world.raycast(waist, { x: -rightX, y: 0, z: -rightZ }, 2.2) === null;
        const openRight = world.raycast(waist, { x: rightX, y: 0, z: rightZ }, 2.2) === null;
        if (openLeft) right = -0.85;
        else if (openRight && !sideHit) right = 0.85;
      }

      // Blend mild personal-space separation along combat axes (keep wall safety).
      if (sepX !== 0 || sepZ !== 0) {
        const nextRight = Math.max(-1, Math.min(1, right + (sepX * rightX + sepZ * rightZ) * 0.4));
        if (!(sideHit && nextRight * this.strafeDir > 0)) {
          right = nextRight;
        }
      }

      // Stay steady and upright during gunfights (sprint only when closing long distance with shotgun).
      const fwdClear = world.raycast(waist, { x: fwdX, y: 0, z: fwdZ }, 3.0) === null;
      sprint = !lowHp && cat === 'shotgun' && dist > 11.0 && forward > 0.5 && fwdClear;

      let yawErr = desiredYaw - selfYaw;
      while (yawErr > Math.PI) yawErr -= Math.PI * 2;
      while (yawErr < -Math.PI) yawErr += Math.PI * 2;

      const maxEngageDist = Math.min(44, WEAPON_STATS[this.weaponId].range);
      if (
        this.reactionTimer <= 0 &&
        this.fireTimer <= 0 &&
        dist <= maxEngageDist &&
        Math.abs(yawErr) < 0.42
      ) {
        shouldFire = true;
        this.fireTimer = this.profile.fireBurstCooldownSec * (0.75 + Math.random() * 0.5);

        const spreadRad = (this.profile.aimSpreadDeg * Math.PI) / 180;
        const jx = (Math.random() - 0.5) * 2 * spreadRad;
        const jy = (Math.random() - 0.5) * 2 * spreadRad;
        const rx = dx / baseLen + jx * Math.cos(desiredYaw);
        const ry = dy / baseLen + jy;
        const rz = dz / baseLen - jx * Math.sin(desiredYaw);
        const rLen = Math.hypot(rx, ry, rz) || 1;
        aimDir.x = rx / rLen;
        aimDir.y = ry / rLen;
        aimDir.z = rz / rLen;
      }
    } else {
      this.targetId = null;

      if (this.threatTimer > 0 && this.threatPos) {
        // Reactive turn toward unseen attacker who just hit us.
        const dx = this.threatPos.x - selfPos.x;
        const dz = this.threatPos.z - selfPos.z;
        desiredYaw = Math.atan2(-dx, -dz);
        const rightX = Math.cos(desiredYaw);
        const rightZ = -Math.sin(desiredYaw);
        const sideHit =
          world.raycast(waist, { x: rightX * this.strafeDir, y: 0, z: rightZ * this.strafeDir }, 1.55) !== null;
        if (sideHit) {
          const oppHit =
            world.raycast(waist, { x: -rightX * this.strafeDir, y: 0, z: -rightZ * this.strafeDir }, 1.55) !== null;
          if (!oppHit) this.strafeDir = -this.strafeDir;
          right = oppHit ? 0 : this.strafeDir * 0.65;
        } else {
          right = this.strafeDir * 0.65;
        }
        forward = 0.25;
      } else {
        let moveGoal: Vec3 | null = null;

        // Pursue/flank last known enemy position briefly after losing LOS.
        if (this.memoryTimer > 0 && this.lastSeenPos) {
          const memDist = Math.hypot(this.lastSeenPos.x - selfPos.x, this.lastSeenPos.z - selfPos.z);
          if (memDist < 2.0) {
            this.memoryTimer = 0;
            this.lastSeenPos = null;
          } else {
            moveGoal = this.lastSeenPos;
          }
        }

        // Otherwise grab nearby Evo Cubes or patrol waypoints.
        if (!moveGoal) {
          let bestCubeDist = this.profile.cubeChaseRadius;
          for (const cp of cubePositions) {
            const d = Math.hypot(cp.x - selfPos.x, cp.z - selfPos.z);
            if (d < bestCubeDist) {
              bestCubeDist = d;
              moveGoal = cp;
            }
          }
        }

        if (!moveGoal && waypoints.length > 0) {
          const wp = waypoints[this.waypointIdx % waypoints.length];
          const wpDistXZ = Math.hypot(wp.x - selfPos.x, wp.z - selfPos.z);
          // Advance even if waypoint is directly above/below on another floor (e.g. brickHouse 2nd floor).
          if (wpDistXZ < 2.2) {
            this.waypointIdx = (this.waypointIdx + 1 + ((Math.random() * 3) | 0)) % waypoints.length;
          }
          moveGoal = waypoints[this.waypointIdx % waypoints.length];
        }

        if (moveGoal) {
          const dx = moveGoal.x - selfPos.x + sepX * 1.1;
          const dz = moveGoal.z - selfPos.z + sepZ * 1.1;
          desiredYaw = Math.atan2(-dx, -dz);
        }

        // 3-whisker obstacle avoidance so bots curve naturally around cover instead of grinding walls.
        const angle = 0.66; // ~38°
        const fwdClear = world.raycast(waist, { x: -Math.sin(desiredYaw), y: 0, z: -Math.cos(desiredYaw) }, 2.1) === null;
        let targetBias = 0;
        if (!fwdClear) {
          const leftYaw = desiredYaw + angle;
          const rightYaw = desiredYaw - angle;
          const leftHit = world.raycast(waist, { x: -Math.sin(leftYaw), y: 0, z: -Math.cos(leftYaw) }, 1.8);
          const rightHit = world.raycast(waist, { x: -Math.sin(rightYaw), y: 0, z: -Math.cos(rightYaw) }, 1.8);
          const leftDist = leftHit ? leftHit.distance : 1.8;
          const rightDist = rightHit ? rightHit.distance : 1.8;
          targetBias = leftDist >= rightDist ? 0.85 : -0.85;
        }
        this.avoidYawBias += (targetBias - this.avoidYawBias) * Math.min(1, dt * 7.5);
        desiredYaw += this.avoidYawBias;

        let yawErr = desiredYaw - selfYaw;
        while (yawErr > Math.PI) yawErr -= Math.PI * 2;
        while (yawErr < -Math.PI) yawErr += Math.PI * 2;

        const longClear =
          fwdClear &&
          world.raycast(waist, { x: -Math.sin(desiredYaw), y: 0, z: -Math.cos(desiredYaw) }, 3.4) === null;
        sprint = longClear && Math.abs(yawErr) < 0.75;
      }
    }

    return {
      forward,
      right,
      sprint,
      jump: needUnstuckJump,
      crouch,
      desiredYaw,
      aimPitch,
      shouldFire,
      aimDir,
    };
  }
}
