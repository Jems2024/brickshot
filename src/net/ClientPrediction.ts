import type { Vec3 } from '../core/Types.ts';
import {
  stepCharacterPhysics,
  TAC_SPRINT_MAX_STAMINA,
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
 * authoritative server snapshot, snaps exact physics state to the replay, and pushes
 * small drift into a decaying visual camera offset so physics prediction never oscillates.
 */
export class ClientPrediction {
  private pending: PredictedCommand[] = [];
  private nextSeq = 1;

  getNextSeq(): number {
    return this.nextSeq++;
  }

  getPendingCount(): number {
    return this.pending.length;
  }

  record(cmd: PredictedCommand): void {
    this.pending.push(cmd);
    if (this.pending.length > 120) {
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
    visualErrorOut?: Vec3,
  ): void {
    if (!auth.alive) {
      localState.pos.x = auth.pos.x;
      localState.pos.y = auth.pos.y;
      localState.pos.z = auth.pos.z;
      localState.vel.x = 0;
      localState.vel.y = 0;
      localState.vel.z = 0;
      localState.mantleTimer = 0;
      localState.mantling = false;
      localState.slideCooldownTimer = 0;
      localState.slideCancelBoostTimer = 0;
      localState.slideCancelJumpLock = 0;
      localState.slideCancelSprintGrace = 0;
      localState.prevJumpInput = false;
      localState.prevSprintInput = false;
      localState.tacticalSprinting = false;
      localState.tacSprintStamina = TAC_SPRINT_MAX_STAMINA;
      localState.tacSprintRegenTimer = 0;
      localState.justSlideCanceled = false;
      if (visualErrorOut) {
        visualErrorOut.x = 0;
        visualErrorOut.y = 0;
        visualErrorOut.z = 0;
      }
      this.pending.length = 0;
      return;
    }

    // Drop commands already integrated by the authoritative server.
    this.pending = this.pending.filter((cmd) => cmd.seq > auth.lastInputSeq);

    const replay: CharacterState = {
      ...localState,
      pos: { x: auth.pos.x, y: auth.pos.y, z: auth.pos.z },
      vel: { x: auth.vel.x, y: auth.vel.y, z: auth.vel.z },
      mantleStart: { ...localState.mantleStart },
      mantleEnd: { ...localState.mantleEnd },
      grounded: auth.grounded,
      sliding: auth.sliding,
      sprinting: auth.sprinting,
      eyeHeight: auth.eyeHeight,
      height: auth.height,
      crouching: localState.crouching,
      slideTimer: localState.slideTimer,
      slideCooldownTimer: localState.slideCooldownTimer,
      slideCancelBoostTimer: localState.slideCancelBoostTimer,
      slideCancelJumpLock: localState.slideCancelJumpLock,
      slideCancelSprintGrace: localState.slideCancelSprintGrace,
      prevJumpInput: localState.prevJumpInput,
      justSlideCanceled: false,
      slideDirX: localState.slideDirX,
      slideDirZ: localState.slideDirZ,
      coyoteTimer: localState.coyoteTimer,
      jumpBufferTimer: localState.jumpBufferTimer,
      lastLandingSpeed: 0,
      hitStunTimer: localState.hitStunTimer,
      mantling: false,
      stepVisualOffset: localState.stepVisualOffset,
    };

    for (let i = 0; i < this.pending.length; i++) {
      const cmd = this.pending[i];
      replay.yaw = cmd.yaw;
      replay.pitch = cmd.pitch;
      stepCharacterPhysics(replay, cmd.move, world, cmd.dt);
    }

    const oldX = localState.pos.x;
    const oldY = localState.pos.y;
    const oldZ = localState.pos.z;
    const errX = replay.pos.x - oldX;
    const errY = replay.pos.y - oldY;
    const errZ = replay.pos.z - oldZ;
    const dist = Math.hypot(errX, errY, errZ);

    if (dist > 4.0) {
      // Respawn / hard teleport -> snap cleanly and clear visual offset.
      localState.pos.x = replay.pos.x;
      localState.pos.y = replay.pos.y;
      localState.pos.z = replay.pos.z;
      localState.vel.x = replay.vel.x;
      localState.vel.y = replay.vel.y;
      localState.vel.z = replay.vel.z;
      localState.grounded = replay.grounded;
      if (visualErrorOut) {
        visualErrorOut.x = 0;
        visualErrorOut.y = 0;
        visualErrorOut.z = 0;
      }
    } else if (dist > 0.02) {
      // Exact authoritative physics state; absorb delta visually over ~100 ms.
      localState.pos.x = replay.pos.x;
      localState.pos.y = replay.pos.y;
      localState.pos.z = replay.pos.z;
      localState.vel.x = replay.vel.x;
      localState.vel.y = replay.vel.y;
      localState.vel.z = replay.vel.z;
      localState.grounded = replay.grounded;
      if (visualErrorOut) {
        visualErrorOut.x -= errX;
        visualErrorOut.y -= errY;
        visualErrorOut.z -= errZ;
        const vLen = Math.hypot(visualErrorOut.x, visualErrorOut.y, visualErrorOut.z);
        if (vLen > 1.2) {
          const s = 1.2 / vLen;
          visualErrorOut.x *= s;
          visualErrorOut.y *= s;
          visualErrorOut.z *= s;
        }
      }
    }
  }
}
