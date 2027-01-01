import { describe, expect, it } from 'vitest';
import { createArenaBlueprint, MAP_CATALOG } from '../arena/ArenaBlueprint.ts';
import {
  createCharacterState,
  EYE_HEIGHT_STAND,
  SLIDE_CANCEL_COOLDOWN,
  SLIDE_INITIAL_SPEED,
  SPRINT_SPEED,
  stepCharacterPhysics,
  TAC_SPRINT_MAX_STAMINA,
  TAC_SPRINT_SPEED,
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

  it('cancels slide on jump into instant sprint with momentum carry, jump lock, cooldown, and safe ledge mantle', () => {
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

    // Jump during slide -> Slide Cancel! Stays grounded, restores sprint immediately & carries momentum.
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: true, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.justSlideCanceled).toBe(true);
    expect(state.sliding).toBe(false);
    expect(state.crouching).toBe(false);
    expect(state.sprinting).toBe(true);
    expect(state.grounded).toBe(true);
    expect(Math.hypot(state.vel.x, state.vel.z)).toBeGreaterThan(SPRINT_SPEED);
    expect(state.slideCooldownTimer).toBeCloseTo(SLIDE_CANCEL_COOLDOWN, 2);

    // Holding jump for 5 ticks must NOT accidentally launch an airborne hop.
    for (let i = 0; i < 5; i++) {
      stepCharacterPhysics(
        state,
        { forward: 1, right: 0, jump: true, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
      expect(state.grounded).toBe(true);
    }

    // Immediate crouch during cooldown cannot re-initiate slide spam.
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: false, sprint: true, crouch: true, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.sliding).toBe(false);

    // After cooldown & jump lock expire, a fresh jump launches cleanly while keeping high speed.
    for (let i = 0; i < 36; i++) {
      stepCharacterPhysics(
        state,
        { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    expect(state.slideCooldownTimer).toBe(0);
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: true, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.grounded).toBe(false);
    expect(Math.hypot(state.vel.x, state.vel.z)).toBeGreaterThan(SPRINT_SPEED * 0.9);

    // Wait on ground and confirm sliding works again after cooldown.
    for (let i = 0; i < 50; i++) {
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

  it('slide-cancels safely into crouch under low ceilings without standing into the block', () => {
    const world = new WorldCollider();
    world.addStaticBox({ minX: -4, minY: 1.38, minZ: -4, maxX: 4, maxY: 2.2, maxZ: 4 });
    const state = createCharacterState({ x: 0, y: 0, z: 0 }, 0);
    state.grounded = true;
    state.sliding = true;
    state.slideTimer = 0.5;
    state.crouching = true;
    state.height = 1.12;
    state.eyeHeight = 0.88;
    state.vel.z = -11.5;

    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: true, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.sliding).toBe(false);
    expect(state.crouching).toBe(true);
    expect(state.sprinting).toBe(false);
    expect(state.height).toBeLessThanOrEqual(1.17);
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

  it('runs CoD 2-tier Tactical Sprint stamina burst, drops to Normal Sprint, cancels on fire, and refreshes on Slide Cancel', () => {
    const world = new WorldCollider();
    const state = createCharacterState({ x: 0, y: 0, z: 0 }, 0);
    state.grounded = true;

    // Fresh sprint triggers Tactical Sprint at faster TAC_SPRINT_SPEED.
    for (let i = 0; i < 30; i++) {
      stepCharacterPhysics(
        state,
        { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    expect(state.sprinting).toBe(true);
    expect(state.tacticalSprinting).toBe(true);
    expect(Math.hypot(state.vel.x, state.vel.z)).toBeGreaterThan(SPRINT_SPEED + 0.4);
    expect(Math.hypot(state.vel.x, state.vel.z)).toBeLessThanOrEqual(TAC_SPRINT_SPEED + 0.1);
    expect(state.tacSprintStamina).toBeLessThan(TAC_SPRINT_MAX_STAMINA);

    // Exhaust tactical sprint stamina -> seamlessly drops down into infinite Normal Sprint.
    for (let i = 0; i < 240; i++) {
      stepCharacterPhysics(
        state,
        { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
        world,
        1 / 60,
      );
    }
    expect(state.sprinting).toBe(true);
    expect(state.tacticalSprinting).toBe(false);
    expect(state.tacSprintStamina).toBe(0);

    // Trigger Slide then Slide Cancel -> refreshes Tactical Sprint stamina & re-engages Tactical Sprint!
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: false, sprint: true, crouch: true, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.sliding).toBe(true);
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: true, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
    expect(state.justSlideCanceled).toBe(true);
    expect(state.tacSprintStamina).toBeGreaterThan(1.0);
    expect(state.tacticalSprinting).toBe(true);

    // Firing immediately cancels both Tactical Sprint and Normal Sprint.
    stepCharacterPhysics(
      state,
      { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false, fireHeld: true },
      world,
      1 / 60,
    );
    expect(state.tacticalSprinting).toBe(false);
    expect(state.sprinting).toBe(false);
  });

  it('builds all 3 selectable maps with clear non-colliding spawns and waypoints', () => {
    expect(MAP_CATALOG.length).toBe(3);
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();

    for (const entry of MAP_CATALOG) {
      expect(seenIds.has(entry.id)).toBe(false);
      expect(seenNames.has(entry.name)).toBe(false);
      seenIds.add(entry.id);
      seenNames.add(entry.name);

      const bp = createArenaBlueprint(entry.id);
      expect(bp.id).toBe(entry.id);
      expect(bp.staticBlocks.length).toBeGreaterThan(20);
      expect(bp.destructibleBlocks.length).toBeGreaterThan(15);
      expect(bp.waypoints.length).toBeGreaterThanOrEqual(12);

      const world = new WorldCollider();
      for (const b of bp.staticBlocks) {
        if (b.decorOnly) continue;
        world.addStaticBox({
          minX: b.x - b.w * 0.5,
          minY: b.y,
          minZ: b.z - b.d * 0.5,
          maxX: b.x + b.w * 0.5,
          maxY: b.y + b.h,
          maxZ: b.z + b.d * 0.5,
        });
      }

      const allSpawns = [...bp.spawns.red, ...bp.spawns.blue, ...bp.ffaSpawns];
      for (const sp of allSpawns) {
        const blocked = world.intersects(
          sp.x - 0.35,
          sp.y + 0.05,
          sp.z - 0.35,
          sp.x + 0.35,
          sp.y + 1.75,
          sp.z + 0.35,
        );
        expect(blocked, `Spawn (${sp.x}, ${sp.y}, ${sp.z}) on ${entry.id} intersects static block`).toBe(false);
      }
    }
  });
});
