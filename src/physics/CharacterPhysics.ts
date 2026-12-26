import type { Vec3 } from '../core/Types.ts';
import type { ColliderBox, WorldCollider } from './WorldCollider.ts';

export const PLAYER_RADIUS = 0.36;
export const PLAYER_HEIGHT_STAND = 1.82;
export const PLAYER_HEIGHT_CROUCH = 1.12;
export const EYE_HEIGHT_STAND = 1.62;
export const EYE_HEIGHT_CROUCH = 0.88;
export const STEP_HEIGHT = 0.62;
export const MANTLE_MAX_HEIGHT = 1.48;
export const MANTLE_DURATION = 0.22;

const SKIN = 0.005;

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
  mantleTimer: number;
  mantleDuration: number;
  mantleStart: Vec3;
  mantleEnd: Vec3;
  stepVisualOffset: number;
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

const overlapScratch: ColliderBox[] = [];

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
    mantleTimer: 0,
    mantleDuration: MANTLE_DURATION,
    mantleStart: { x: spawn.x, y: spawn.y, z: spawn.z },
    mantleEnd: { x: spawn.x, y: spawn.y, z: spawn.z },
    stepVisualOffset: 0,
  };
}

/**
 * Pure deterministic CoD-style FPS character controller (walk, tactical sprint,
 * slide-cancel, crouch, coyote jump, jump buffer, automatic step-up, safe jump-mantle,
 * and MTV depenetration). Zero Three.js dependencies so server shares it identically.
 */
export function stepCharacterPhysics(
  state: CharacterState,
  input: MoveInput,
  world: WorldCollider,
  rawDt: number,
): void {
  const dt = Math.min(0.05, Math.max(0.001, Number.isFinite(rawDt) ? rawDt : 1 / 60));
  state.lastLandingSpeed = 0;
  state.hitStunTimer = Math.max(0, state.hitStunTimer - dt);
  state.stepVisualOffset *= Math.exp(-dt * 18);
  if (Math.abs(state.stepVisualOffset) < 0.001) state.stepVisualOffset = 0;

  // Interpolated safe ledge mantle (guarantees landing completely clear on top of ledge).
  if (state.mantleTimer > 0) {
    state.mantleTimer += dt;
    const rawT = Math.min(1, state.mantleTimer / Math.max(0.05, state.mantleDuration));
    const eased = 1 - (1 - rawT) * (1 - rawT);
    state.pos.x = state.mantleStart.x + (state.mantleEnd.x - state.mantleStart.x) * eased;
    state.pos.y = state.mantleStart.y + (state.mantleEnd.y - state.mantleStart.y) * eased;
    state.pos.z = state.mantleStart.z + (state.mantleEnd.z - state.mantleStart.z) * eased;
    state.vel.y = 0;
    if (rawT >= 1) {
      state.pos.x = state.mantleEnd.x;
      state.pos.y = state.mantleEnd.y;
      state.pos.z = state.mantleEnd.z;
      state.grounded = true;
      state.mantling = false;
      state.mantleTimer = 0;
    } else {
      state.grounded = false;
      state.mantling = true;
    }
    return;
  }

  state.mantling = false;
  const stunMult = state.hitStunTimer > 0 ? 0.86 : 1.0;

  // MTV depenetration pass so the player can never get permanently wedged inside a block.
  depenetrate(state, world);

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

  // Initiate Slide when pressing crouch while sprinting on ground.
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

    if (state.slideTimer <= 0) {
      state.sliding = false;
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
      const airAccel = 5.2;
      state.vel.x += (targetVx - state.vel.x) * Math.min(1, airAccel * dt);
      state.vel.z += (targetVz - state.vel.z) * Math.min(1, airAccel * dt);
    }
  }

  // Smooth crouch/slide height & eye-height transition WITH ceiling clearance check.
  let targetH = state.crouching || state.sliding ? PLAYER_HEIGHT_CROUCH : PLAYER_HEIGHT_STAND;
  let targetEye = state.crouching || state.sliding ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND;
  if (targetH > state.height + SKIN) {
    const r = PLAYER_RADIUS;
    const blockedAbove = world.intersects(
      state.pos.x - r + SKIN,
      state.pos.y + state.height,
      state.pos.z - r + SKIN,
      state.pos.x + r - SKIN,
      state.pos.y + targetH,
      state.pos.z + r - SKIN,
    );
    if (blockedAbove) {
      state.crouching = true;
      targetH = PLAYER_HEIGHT_CROUCH;
      targetEye = EYE_HEIGHT_CROUCH;
    }
  }
  state.height += (targetH - state.height) * Math.min(1, dt * 16);
  state.eyeHeight += (targetEye - state.eyeHeight) * Math.min(1, dt * 16);

  // Jump (preserves Slide-Jump momentum carry).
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

  // Move horizontal axes in magnitude order for smoother diagonal wall sliding.
  const dx = state.vel.x * dt;
  const dz = state.vel.z * dt;
  const wantMantle = input.jump || state.jumpBufferTimer > 0;
  if (Math.abs(dx) >= Math.abs(dz)) {
    moveAxisX(state, world, dx, wantMantle);
    if (state.mantleTimer === 0) moveAxisZ(state, world, dz, wantMantle);
  } else {
    moveAxisZ(state, world, dz, wantMantle);
    if (state.mantleTimer === 0) moveAxisX(state, world, dx, wantMantle);
  }

  // If a mantle just initiated, skip vertical gravity drop on this tick.
  if (state.mantleTimer > 0) {
    state.mantling = true;
    state.grounded = false;
    state.vel.y = 0;
    state.jumpBufferTimer = 0;
    return;
  }

  // Move Y and detect ground/ceiling safely without snapping through blocks to y=0.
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
    world.collectOverlappingBoxes(
      state.pos.x - r + SKIN,
      nextY,
      state.pos.z - r + SKIN,
      state.pos.x + r - SKIN,
      nextY + state.height,
      state.pos.z + r - SKIN,
      overlapScratch,
    );

    if (overlapScratch.length > 0) {
      if (state.vel.y < 0) {
        let bestTop = -Infinity;
        for (let i = 0; i < overlapScratch.length; i++) {
          const b = overlapScratch[i];
          if (b.maxY <= state.pos.y + 0.25 && b.maxY >= nextY - 0.15 && b.maxY > bestTop) {
            bestTop = b.maxY;
          }
        }
        if (bestTop > -Infinity) {
          state.pos.y = bestTop;
          if (!wasGrounded && prevVy < -3.0) state.lastLandingSpeed = Math.abs(prevVy);
          state.grounded = true;
        } else {
          // Side graze fallback: keep Y safely clamped rather than dropping to 0.
          state.pos.y = Math.max(0, nextY);
        }
      }
      state.vel.y = 0;
    } else {
      state.pos.y = nextY;
      // Keep grounded stable on stairs/platforms.
      if (
        world.intersects(
          state.pos.x - r + SKIN,
          state.pos.y - 0.06,
          state.pos.z - r + SKIN,
          state.pos.x + r - SKIN,
          state.pos.y,
          state.pos.z + r - SKIN,
        ) &&
        state.vel.y <= 0.1
      ) {
        state.grounded = true;
      }
    }
  }

  if (state.pos.y < -10) {
    state.pos.y = 0.5;
    state.vel.y = 0;
  }
}

function depenetrate(state: CharacterState, world: WorldCollider): void {
  const r = PLAYER_RADIUS;
  for (let iter = 0; iter < 3; iter++) {
    world.collectOverlappingBoxes(
      state.pos.x - r,
      state.pos.y + SKIN,
      state.pos.z - r,
      state.pos.x + r,
      state.pos.y + state.height - SKIN,
      state.pos.z + r,
      overlapScratch,
    );
    if (overlapScratch.length === 0) break;

    let pushed = false;
    for (let i = 0; i < overlapScratch.length; i++) {
      const b = overlapScratch[i];
      const pushLeft = b.minX - (state.pos.x + r);
      const pushRight = b.maxX - (state.pos.x - r);
      const pushBack = b.minZ - (state.pos.z + r);
      const pushFwd = b.maxZ - (state.pos.z - r);
      const pushUp = b.maxY - state.pos.y;

      const minXPush = Math.abs(pushLeft) < Math.abs(pushRight) ? pushLeft : pushRight;
      const minZPush = Math.abs(pushBack) < Math.abs(pushFwd) ? pushBack : pushFwd;

      if (pushUp > 0 && pushUp <= STEP_HEIGHT + 0.15) {
        const prevY = state.pos.y;
        state.pos.y = b.maxY + SKIN;
        state.stepVisualOffset += prevY - state.pos.y;
        state.grounded = true;
        pushed = true;
      } else if (Math.abs(minXPush) <= Math.abs(minZPush)) {
        state.pos.x += minXPush + (minXPush >= 0 ? SKIN : -SKIN);
        pushed = true;
      } else {
        state.pos.z += minZPush + (minZPush >= 0 ? SKIN : -SKIN);
        pushed = true;
      }
    }
    if (!pushed) break;
  }
}

function moveAxisX(state: CharacterState, world: WorldCollider, dx: number, wantMantle: boolean): void {
  if (Math.abs(dx) < 1e-6) return;
  const r = PLAYER_RADIUS;
  const nextX = state.pos.x + dx;
  if (!world.intersects(nextX - r, state.pos.y + 0.04, state.pos.z - r, nextX + r, state.pos.y + state.height - SKIN, state.pos.z + r)) {
    state.pos.x = nextX;
    return;
  }
  // Automatic step-up for low brick stairs with visual camera smoothing.
  if (
    state.grounded &&
    !world.intersects(nextX - r, state.pos.y + STEP_HEIGHT, state.pos.z - r, nextX + r, state.pos.y + STEP_HEIGHT + state.height - SKIN, state.pos.z + r)
  ) {
    world.collectOverlappingBoxes(
      nextX - r,
      state.pos.y + 0.04,
      state.pos.z - r,
      nextX + r,
      state.pos.y + STEP_HEIGHT,
      state.pos.z + r,
      overlapScratch,
    );
    let stepTop = state.pos.y;
    for (let i = 0; i < overlapScratch.length; i++) {
      const b = overlapScratch[i];
      if (b.maxY > stepTop && b.maxY <= state.pos.y + STEP_HEIGHT) stepTop = b.maxY;
    }
    if (stepTop > state.pos.y) {
      const prevY = state.pos.y;
      state.pos.x = nextX;
      state.pos.y = stepTop;
      state.stepVisualOffset += prevY - stepTop;
      return;
    }
  }
  // Safe jump-triggered mantle.
  if (wantMantle && tryMantle(state, world, nextX + (dx > 0 ? 0.14 : -0.14), state.pos.z)) {
    return;
  }
  state.vel.x = 0;
}

function moveAxisZ(state: CharacterState, world: WorldCollider, dz: number, wantMantle: boolean): void {
  if (Math.abs(dz) < 1e-6) return;
  const r = PLAYER_RADIUS;
  const nextZ = state.pos.z + dz;
  if (!world.intersects(state.pos.x - r, state.pos.y + 0.04, nextZ - r, state.pos.x + r, state.pos.y + state.height - SKIN, nextZ + r)) {
    state.pos.z = nextZ;
    return;
  }
  // Automatic step-up with visual camera smoothing.
  if (
    state.grounded &&
    !world.intersects(state.pos.x - r, state.pos.y + STEP_HEIGHT, nextZ - r, state.pos.x + r, state.pos.y + STEP_HEIGHT + state.height - SKIN, nextZ + r)
  ) {
    world.collectOverlappingBoxes(
      state.pos.x - r,
      state.pos.y + 0.04,
      nextZ - r,
      state.pos.x + r,
      state.pos.y + STEP_HEIGHT,
      nextZ + r,
      overlapScratch,
    );
    let stepTop = state.pos.y;
    for (let i = 0; i < overlapScratch.length; i++) {
      const b = overlapScratch[i];
      if (b.maxY > stepTop && b.maxY <= state.pos.y + STEP_HEIGHT) stepTop = b.maxY;
    }
    if (stepTop > state.pos.y) {
      const prevY = state.pos.y;
      state.pos.z = nextZ;
      state.pos.y = stepTop;
      state.stepVisualOffset += prevY - stepTop;
      return;
    }
  }
  // Safe jump-triggered mantle.
  if (wantMantle && tryMantle(state, world, state.pos.x, nextZ + (dz > 0 ? 0.14 : -0.14))) {
    return;
  }
  state.vel.z = 0;
}

function tryMantle(state: CharacterState, world: WorldCollider, probeX: number, probeZ: number): boolean {
  const r = PLAYER_RADIUS;
  world.collectOverlappingBoxes(
    probeX - r,
    state.pos.y + STEP_HEIGHT,
    probeZ - r,
    probeX + r,
    state.pos.y + MANTLE_MAX_HEIGHT,
    probeZ + r,
    overlapScratch,
  );
  let ledgeTop = -1;
  for (let i = 0; i < overlapScratch.length; i++) {
    const b = overlapScratch[i];
    if (b.maxY > state.pos.y + STEP_HEIGHT && b.maxY <= state.pos.y + MANTLE_MAX_HEIGHT) {
      if (b.maxY > ledgeTop) ledgeTop = b.maxY;
    }
  }
  if (ledgeTop < 0) return false;
  // Require clear standing headroom at the exact final landing position.
  if (
    world.intersects(
      probeX - r + SKIN,
      ledgeTop + SKIN,
      probeZ - r + SKIN,
      probeX + r - SKIN,
      ledgeTop + state.height,
      probeZ + r - SKIN,
    )
  ) {
    return false;
  }
  state.mantleStart.x = state.pos.x;
  state.mantleStart.y = state.pos.y;
  state.mantleStart.z = state.pos.z;
  state.mantleEnd.x = probeX;
  state.mantleEnd.y = ledgeTop + SKIN;
  state.mantleEnd.z = probeZ;
  state.mantleDuration = MANTLE_DURATION;
  state.mantleTimer = 0.0001;
  state.mantling = true;
  state.vel.y = 0;
  state.grounded = false;
  return true;
}
