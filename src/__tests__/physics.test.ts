import { describe, expect, it } from 'vitest';
import {
  createCharacterState,
  EYE_HEIGHT_STAND,
  SLIDE_INITIAL_SPEED,
  stepCharacterPhysics,
} from '../physics/CharacterPhysics.ts';
import { WorldCollider } from '../physics/WorldCollider.ts';

describe('Character Physics & World Collider', () => {
  it('supports sprint -> slide momentum burst and lowered eye height', () => {
    const world = new WorldCollider();
    const state = createCharacterState({ x: 0, y: 0, z: 0 }, 0);

    // Build sprint speed.
    for (let i = 0; i < 30; i++) {
      stepCharacterPhysics(
        state,
        { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    expect(state.sprinting).toBe(true);

    // Trigger slide.
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: false, sprint: true, crouch: true, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.sliding).toBe(true);
    expect(Math.hypot(state.vel.x, state.vel.z)).toBeGreaterThan(SLIDE_INITIAL_SPEED * 0.9);

    for (let i = 0; i < 15; i++) {
      stepCharacterPhysics(
        state,
        { forward: 1, right: 0, jump: false, sprint: false, crouch: true, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    expect(state.eyeHeight).toBeLessThan(EYE_HEIGHT_STAND - 0.5);
  });

  it('auto steps onto low toy bricks and raycasts/destroys destructible cover', () => {
    const world = new WorldCollider();
    world.addDestructibleBrick(
      1,
      { minX: -0.5, minY: 0, minZ: -3.5, maxX: 0.5, maxY: 0.5, maxZ: -2.5 },
      50,
      'orange',
    );

    const hitBefore = world.raycast({ x: 0, y: 0.25, z: 0 }, { x: 0, y: 0, z: -1 }, 10);
    expect(hitBefore).not.toBeNull();
    expect(hitBefore?.brickId).toBe(1);

    // Walk straight into the low 0.5m brick to verify step-up.
    const state = createCharacterState({ x: 0, y: 0, z: -1.4 }, 0);
    for (let i = 0; i < 30; i++) {
      stepCharacterPhysics(
        state,
        { forward: 1, right: 0, jump: false, sprint: false, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    expect(state.pos.z).toBeLessThan(-2.5);

    // Destroy the brick and verify line of sight opens immediately.
    const dmgRes = world.damageBrick(1, 60);
    expect(dmgRes?.destroyed).toBe(true);
    const hitAfter = world.raycast({ x: 0, y: 0.25, z: 0 }, { x: 0, y: 0, z: -1 }, 10);
    expect(hitAfter).toBeNull();
  });

  it('preserves momentum on Slide-Jump and auto-mantles ledges up to 1.48m', () => {
    const world = new WorldCollider();
    const state = createCharacterState({ x: 0, y: 0, z: 0 }, 0);

    // Sprint then trigger slide.
    for (let i = 0; i < 25; i++) {
      stepCharacterPhysics(
        state,
        { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: false, sprint: true, crouch: true, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.sliding).toBe(true);

    // Slide-Jump should preserve high horizontal boost!
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: true, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.grounded).toBe(false);
    expect(Math.hypot(state.vel.x, state.vel.z)).toBeGreaterThan(10.0);

    // Contextual safe jump-mantle onto a 1.15m crate (requires jump and completes cleanly on top).
    const crateWorld = new WorldCollider();
    crateWorld.addStaticBox({ minX: -1, minY: 0, minZ: -2.0, maxX: 1, maxY: 1.15, maxZ: -0.9 });
    const climber = createCharacterState({ x: 0, y: 0, z: -0.52 }, 0);
    climber.vel.z = -6;
    stepCharacterPhysics(
      climber,
      { forward: 1, right: 0, jump: true, sprint: false, crouch: false, moveSpeedMult: 1, adsHeld: false },
      crateWorld,
      1 / 60,
    );
    expect(climber.mantling).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepCharacterPhysics(
        climber,
        { forward: 1, right: 0, jump: false, sprint: false, crouch: false, moveSpeedMult: 1, adsHeld: false },
        crateWorld,
        1 / 60,
      );
    }
    expect(climber.mantling).toBe(false);
    expect(climber.pos.y).toBeGreaterThanOrEqual(1.14);
    expect(climber.grounded).toBe(true);
  });

  it('depenetrates embedded players cleanly via MTV without getting stuck', () => {
    const world = new WorldCollider();
    world.addStaticBox({ minX: -1, minY: 0, minZ: -2, maxX: 1, maxY: 2.5, maxZ: -1 });
    // Place player partially embedded inside the +Z face of the wall.
    const state = createCharacterState({ x: 0, y: 0, z: -0.82 }, 0);
    stepCharacterPhysics(
      state,
      { forward: 0, right: 0, jump: false, sprint: false, crouch: false, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.pos.z).toBeGreaterThan(-0.65);

    // Player can still walk backward freely.
    const zBefore = state.pos.z;
    for (let i = 0; i < 10; i++) {
      stepCharacterPhysics(
        state,
        { forward: -1, right: 0, jump: false, sprint: false, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    expect(state.pos.z).toBeGreaterThan(zBefore + 0.3);
  });

  it('keeps player crouched under low ceilings instead of standing into the block', () => {
    const world = new WorldCollider();
    // Low overhang at y = 1.38m (above crouch height 1.12m, below stand height 1.82m).
    world.addStaticBox({ minX: -2, minY: 1.38, minZ: -2, maxX: 2, maxY: 2.2, maxZ: 2 });
    const state = createCharacterState({ x: 0, y: 0, z: 0 }, 0);
    state.crouching = true;
    state.height = 1.12;
    state.eyeHeight = 0.88;

    for (let i = 0; i < 20; i++) {
      stepCharacterPhysics(
        state,
        { forward: 0, right: 0, jump: false, sprint: false, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    expect(state.crouching).toBe(true);
    expect(state.height).toBeLessThanOrEqual(1.17);
  });
});
