import {
  stepCharacterPhysics,
  type CharacterState,
  type MoveInput,
} from '../physics/CharacterPhysics.ts';
import type { WorldCollider } from '../physics/WorldCollider.ts';
import type { NetCombatantSnapshot } from '../shared/Protocol.ts';

export interface PredictedCommand {
  seq: number;
  dt: number;
  move: MoveInput;
  yaw: number;
  pitch: number;
}

/**
 * Gabriel Gambetta / Valve Source Client-Side Prediction & Reconciliation:
 * Immediately simulates local input, replays unacknowledged inputs on top of each
 * authoritative server snapshot, and smoothly blends small drift (<3m) while snapping
 * large teleports (>3m).
 */
export class ClientPrediction {
  private pending: PredictedCommand[] = [];
  private nextSeq = 1;

  getNextSeq(): number {
    return this.nextSeq++;
  }

  record(cmd: PredictedCommand): void {
    this.pending.push(cmd);
    if (this.pending.length > 90) {
      this.pending.shift();
    }
  }

  clear(): void {
    this.pending.length = 0;
  }

  reconcile(
    localState: CharacterState,
    auth: NetCombatantSnapshot,
    world: WorldCollider,
  ): void {
    if (!auth.alive) {
      localState.pos.x = auth.pos.x;
      localState.pos.y = auth.pos.y;
      localState.pos.z = auth.pos.z;
      localState.vel.x = 0;
      localState.vel.y = 0;
      localState.vel.z = 0;
      this.pending.length = 0;
      return;
    }

    // Drop commands already integrated by the authoritative server.
    this.pending = this.pending.filter((cmd) => cmd.seq > auth.lastInputSeq);

    const replay: CharacterState = {
      ...localState,
      pos: { x: auth.pos.x, y: auth.pos.y, z: auth.pos.z },
      vel: { x: auth.vel.x, y: auth.vel.y, z: auth.vel.z },
      grounded: auth.grounded,
      sliding: auth.sliding,
      sprinting: auth.sprinting,
      eyeHeight: auth.eyeHeight,
      height: auth.height,
      crouching: localState.crouching,
      slideTimer: localState.slideTimer,
      slideDirX: localState.slideDirX,
      slideDirZ: localState.slideDirZ,
      coyoteTimer: localState.coyoteTimer,
      jumpBufferTimer: localState.jumpBufferTimer,
      lastLandingSpeed: 0,
      hitStunTimer: localState.hitStunTimer,
      mantling: false,
    };

    for (const cmd of this.pending) {
      replay.yaw = cmd.yaw;
      replay.pitch = cmd.pitch;
      stepCharacterPhysics(replay, cmd.move, world, cmd.dt);
    }

    const dx = replay.pos.x - localState.pos.x;
    const dy = replay.pos.y - localState.pos.y;
    const dz = replay.pos.z - localState.pos.z;
    const dist = Math.hypot(dx, dy, dz);

    if (dist > 3.0) {
      // Respawn / hard desync -> snap cleanly.
      localState.pos.x = replay.pos.x;
      localState.pos.y = replay.pos.y;
      localState.pos.z = replay.pos.z;
      localState.vel.x = replay.vel.x;
      localState.vel.y = replay.vel.y;
      localState.vel.z = replay.vel.z;
      localState.grounded = replay.grounded;
    } else if (dist > 0.06) {
      const blend = dist > 0.75 ? 0.35 : 0.14;
      localState.pos.x += dx * blend;
      localState.pos.y += dy * blend;
      localState.pos.z += dz * blend;
    }
  }
}
