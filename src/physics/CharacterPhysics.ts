import type { Vec3 } from '../core/Types.ts';
import type { WorldCollider } from './WorldCollider.ts';

export const PLAYER_RADIUS = 0.44;
export const PLAYER_HEIGHT_STAND = 1.82;
export const PLAYER_HEIGHT_CROUCH = 1.12;
export const EYE_HEIGHT_STAND = 1.62;
export const EYE_HEIGHT_CROUCH = 0.88;
export const STEP_HEIGHT = 0.62;

export const WALK_SPEED = 6.2;
export const SPRINT_SPEED = 9.4;
export const CROUCH_SPEED = 3.4;
export const SLIDE_INITIAL_SPEED = 12.8;
export const SLIDE_DURATION = 0.68;
export const JUMP_VELOCITY = 8.4;
export const GRAVITY = -24.0;

export interface CharacterState {
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  grounded: boolean;
  crouching: boolean;
  sprinting: boolean;
  sliding: boolean;
  slideTimer: number;
  slideDirX: number;
  slideDirZ: number;
  eyeHeight: number;
  height: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
  lastLandingSpeed: number;
  hitStunTimer: number;
  mantling: boolean;
}

export interface MoveInput {
  forward: number;
  right: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
  moveSpeedMult: number;
  adsHeld: boolean;
}

export function createCharacterState(spawn: Vec3, yaw = 0): CharacterState {
  return {
    pos: { x: spawn.x, y: spawn.y, z: spawn.z },
    vel: { x: 0, y: 0, z: 0 },
    yaw,
    pitch: 0,
    grounded: false,
    crouching: false,
    sprinting: false,
    sliding: false,
    slideTimer: 0,
    slideDirX: 0,
    slideDirZ: -1,
    eyeHeight: EYE_HEIGHT_STAND,
    height: PLAYER_HEIGHT_STAND,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    lastLandingSpeed: 0,
    hitStunTimer: 0,
    mantling: false,
  };
}

/**
 * Pure deterministic CoD-style FPS character controller (walk, tactical sprint,
 * slide-cancel, crouch, coyote jump, jump buffer, automatic step-up).
 * Zero Three.js dependencies so Phase 2 can share it directly with the Node.js server.
 */
export function stepCharacterPhysics(
  state: CharacterState,
  input: MoveInput,
  world: WorldCollider,
  dt: number,
): void {
  state.lastLandingSpeed = 0;
  state.mantling = false;
  state.hitStunTimer = Math.max(0, state.hitStunTimer - dt);
  const stunMult = state.hitStunTimer > 0 ? 0.86 : 1.0;

  if (input.jump) {
    state.jumpBufferTimer = 0.12;
  } else {
    state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - dt);
  }

  if (state.grounded) {
    state.coyoteTimer = 0.10;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - dt);
  }

  // Forward/right vectors on XZ plane from yaw (yaw=0 looks along -Z).
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  const fwdX = -sinY;
  const fwdZ = -cosY;
  const rightX = cosY;
  const rightZ = -sinY;

  let wishX = fwdX * input.forward + rightX * input.right;
  let wishZ = fwdZ * input.forward + rightZ * input.right;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1e-4) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  // Initiate Slide when pressing crouch while sprinting on ground!
  const canStartSlide =
    state.grounded &&
    input.crouch &&
    !state.sliding &&
    (state.sprinting || Math.hypot(state.vel.x, state.vel.z) > 7.4) &&
    wishLen > 0.1;

  if (canStartSlide) {
    state.sliding = true;
    state.slideTimer = SLIDE_DURATION;
    state.slideDirX = wishX;
    state.slideDirZ = wishZ;
    state.vel.x = wishX * SLIDE_INITIAL_SPEED * Math.min(1.15, input.moveSpeedMult);
    state.vel.z = wishZ * SLIDE_INITIAL_SPEED * Math.min(1.15, input.moveSpeedMult);
  }

  if (state.sliding) {
    state.slideTimer -= dt;
    state.sprinting = false;
    state.crouching = true;

    // Slight steering during slide + exponential CoD-style friction decay.
    const steer = 1.6 * dt;
    state.slideDirX += wishX * steer;
    state.slideDirZ += wishZ * steer;
    const sLen = Math.hypot(state.slideDirX, state.slideDirZ) || 1;
    state.slideDirX /= sLen;
    state.slideDirZ /= sLen;

    const currentSpeed = Math.hypot(state.vel.x, state.vel.z);
    const dampedSpeed = Math.max(CROUCH_SPEED, currentSpeed * Math.exp(-dt * 2.25));
    state.vel.x = state.slideDirX * dampedSpeed;
    state.vel.z = state.slideDirZ * dampedSpeed;

    if (state.slideTimer <= 0 || !input.crouch) {
      if (state.slideTimer <= 0) {
        state.sliding = false;
      }
    }
  } else {
    state.crouching = input.crouch;
    state.sprinting =
      !state.crouching &&
      !input.adsHeld &&
      input.sprint &&
      input.forward > 0.15;

    let maxSpeed = WALK_SPEED * input.moveSpeedMult * stunMult;
    if (state.crouching) maxSpeed = CROUCH_SPEED * input.moveSpeedMult * stunMult;
    else if (state.sprinting) maxSpeed = SPRINT_SPEED * input.moveSpeedMult * stunMult;
    else if (input.adsHeld) maxSpeed *= 0.72;

    const targetVx = wishX * maxSpeed;
    const targetVz = wishZ * maxSpeed;

    if (state.grounded) {
      const accel = wishLen > 0.05 ? 18.0 : 14.5;
      const t = Math.min(1, accel * dt);
      state.vel.x += (targetVx - state.vel.x) * t;
      state.vel.z += (targetVz - state.vel.z) * t;
    } else {
      // Controlled air strafing.
      const airAccel = 5.2;
      state.vel.x += (targetVx - state.vel.x) * Math.min(1, airAccel * dt);
      state.vel.z += (targetVz - state.vel.z) * Math.min(1, airAccel * dt);
    }
  }

  // Smooth crouch/slide height & eye-height transition.
  const targetH = state.crouching || state.sliding ? PLAYER_HEIGHT_CROUCH : PLAYER_HEIGHT_STAND;
  const targetEye = state.crouching || state.sliding ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND;
  state.height += (targetH - state.height) * Math.min(1, dt * 16);
  state.eyeHeight += (targetEye - state.eyeHeight) * Math.min(1, dt * 16);

  // Jump (preserves Slide-Jump momentum carry like Apex / Call of Duty!).
  if (state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
    state.vel.y = JUMP_VELOCITY;
    state.grounded = false;
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
    if (state.sliding) {
      const slideSpeed = Math.hypot(state.vel.x, state.vel.z);
      const boostSpeed = Math.min(SLIDE_INITIAL_SPEED * 1.12, Math.max(slideSpeed, SPRINT_SPEED) * 1.08);
      if (slideSpeed > 0.1) {
        state.vel.x = (state.vel.x / slideSpeed) * boostSpeed;
        state.vel.z = (state.vel.z / slideSpeed) * boostSpeed;
      }
      state.sliding = false;
      state.slideTimer = 0;
    }
  }

  // Gravity.
  const prevVy = state.vel.y;
  state.vel.y += GRAVITY * dt;
  if (state.vel.y < -36) state.vel.y = -36;

  // Move X with step-up & contextual auto-mantle support.
  moveAxisX(state, world, state.vel.x * dt, input.forward > 0.15 || input.jump);
  // Move Z with step-up & contextual auto-mantle support.
  moveAxisZ(state, world, state.vel.z * dt, input.forward > 0.15 || input.jump);

  // Move Y and detect ground/ceiling.
  const wasGrounded = state.grounded;
  state.grounded = false;
  const nextY = state.pos.y + state.vel.y * dt;

  if (nextY <= 0) {
    state.pos.y = 0;
    if (!wasGrounded && prevVy < -3.0) state.lastLandingSpeed = Math.abs(prevVy);
    state.vel.y = 0;
    state.grounded = true;
  } else {
    const r = PLAYER_RADIUS;
    if (world.intersects(state.pos.x - r, nextY, state.pos.z - r, state.pos.x + r, nextY + state.height, state.pos.z + r)) {
      if (state.vel.y < 0) {
        // Snap onto top of supporting collider.
        let bestTop = 0;
        for (const b of world.getActiveBoxes()) {
          if (!b.active) continue;
          if (
            state.pos.x + r > b.minX &&
            state.pos.x - r < b.maxX &&
            state.pos.z + r > b.minZ &&
            state.pos.z - r < b.maxZ &&
            b.maxY <= state.pos.y + 0.25 &&
            b.maxY > bestTop
          ) {
            bestTop = b.maxY;
          }
        }
        state.pos.y = bestTop;
        if (!wasGrounded && prevVy < -3.0) state.lastLandingSpeed = Math.abs(prevVy);
        state.grounded = true;
      } else {
        // Ceiling bump.
        state.vel.y = 0;
      }
      state.vel.y = 0;
    } else {
      state.pos.y = nextY;
      // Check ground contact right below feet to keep grounded stable on stairs/platforms.
      if (
        world.intersects(
          state.pos.x - r,
          state.pos.y - 0.06,
          state.pos.z - r,
          state.pos.x + r,
          state.pos.y,
          state.pos.z + r,
        ) &&
        state.vel.y <= 0.1
      ) {
        state.grounded = true;
      }
    }
  }

  // Soft clamp to arena outer safety bounds.
  if (state.pos.y < -10) {
    state.pos.y = 0.5;
    state.vel.y = 0;
  }
}

const MANTLE_MAX_HEIGHT = 1.48;

function moveAxisX(state: CharacterState, world: WorldCollider, dx: number, wantMantle: boolean): void {
  if (Math.abs(dx) < 1e-6) return;
  const r = PLAYER_RADIUS;
  const nextX = state.pos.x + dx;
  if (!world.intersects(nextX - r, state.pos.y + 0.04, state.pos.z - r, nextX + r, state.pos.y + state.height, state.pos.z + r)) {
    state.pos.x = nextX;
    return;
  }
  // Try automatic step-up for ramps & low toy-brick stairs.
  if (state.grounded && !world.intersects(nextX - r, state.pos.y + STEP_HEIGHT, state.pos.z - r, nextX + r, state.pos.y + STEP_HEIGHT + state.height, state.pos.z + r)) {
    let stepTop = state.pos.y;
    for (const b of world.getActiveBoxes()) {
      if (!b.active) continue;
      if (
        nextX + r > b.minX &&
        nextX - r < b.maxX &&
        state.pos.z + r > b.minZ &&
        state.pos.z - r < b.maxZ &&
        b.maxY > stepTop &&
        b.maxY <= state.pos.y + STEP_HEIGHT
      ) {
        stepTop = b.maxY;
      }
    }
    if (stepTop > state.pos.y) {
      state.pos.x = nextX;
      state.pos.y = stepTop;
      return;
    }
  }
  // Contextual auto-mantle (ledge vaulting up to 1.48m when pressing forward or jumping).
  if (wantMantle && tryMantle(state, world, nextX, state.pos.z)) {
    return;
  }
  state.vel.x = 0;
}

function moveAxisZ(state: CharacterState, world: WorldCollider, dz: number, wantMantle: boolean): void {
  if (Math.abs(dz) < 1e-6) return;
  const r = PLAYER_RADIUS;
  const nextZ = state.pos.z + dz;
  if (!world.intersects(state.pos.x - r, state.pos.y + 0.04, nextZ - r, state.pos.x + r, state.pos.y + state.height, nextZ + r)) {
    state.pos.z = nextZ;
    return;
  }
  // Automatic step-up.
  if (state.grounded && !world.intersects(state.pos.x - r, state.pos.y + STEP_HEIGHT, nextZ - r, state.pos.x + r, state.pos.y + STEP_HEIGHT + state.height, nextZ + r)) {
    let stepTop = state.pos.y;
    for (const b of world.getActiveBoxes()) {
      if (!b.active) continue;
      if (
        state.pos.x + r > b.minX &&
        state.pos.x - r < b.maxX &&
        nextZ + r > b.minZ &&
        nextZ - r < b.maxZ &&
        b.maxY > stepTop &&
        b.maxY <= state.pos.y + STEP_HEIGHT
      ) {
        stepTop = b.maxY;
      }
    }
    if (stepTop > state.pos.y) {
      state.pos.z = nextZ;
      state.pos.y = stepTop;
      return;
    }
  }
  // Contextual auto-mantle.
  if (wantMantle && tryMantle(state, world, state.pos.x, nextZ)) {
    return;
  }
  state.vel.z = 0;
}

function tryMantle(state: CharacterState, world: WorldCollider, probeX: number, probeZ: number): boolean {
  const r = PLAYER_RADIUS;
  let ledgeTop = -1;
  for (const b of world.getActiveBoxes()) {
    if (!b.active) continue;
    if (
      probeX + r > b.minX &&
      probeX - r < b.maxX &&
      probeZ + r > b.minZ &&
      probeZ - r < b.maxZ &&
      b.maxY > state.pos.y + STEP_HEIGHT &&
      b.maxY <= state.pos.y + MANTLE_MAX_HEIGHT
    ) {
      if (b.maxY > ledgeTop) ledgeTop = b.maxY;
    }
  }
  if (ledgeTop < 0) return false;
  // Require clear standing headroom above the ledge.
  if (world.intersects(probeX - r, ledgeTop + 0.05, probeZ - r, probeX + r, ledgeTop + state.height, probeZ + r)) {
    return false;
  }
  state.pos.x = probeX;
  state.pos.z = probeZ;
  state.pos.y = Math.min(ledgeTop, state.pos.y + 0.85);
  state.vel.y = Math.max(state.vel.y, 6.8);
  state.grounded = false;
  state.mantling = true;
  return true;
}
