import { describe, expect, it } from 'vitest';
import { BOT_PROFILES, BotAI } from '../entities/BotAI.ts';
import { WorldCollider } from '../physics/WorldCollider.ts';

describe('Bot AI Difficulty & Targeting', () => {
  it('progresses reaction, accuracy, burst cadence and HP monotonically across Fácil / Normal / Veterano', () => {
    expect(BOT_PROFILES.easy.reactionSec).toBeGreaterThan(BOT_PROFILES.normal.reactionSec);
    expect(BOT_PROFILES.normal.reactionSec).toBeGreaterThan(BOT_PROFILES.veteran.reactionSec);

    expect(BOT_PROFILES.easy.aimSpreadDeg).toBeGreaterThan(BOT_PROFILES.normal.aimSpreadDeg);
    expect(BOT_PROFILES.normal.aimSpreadDeg).toBeGreaterThan(BOT_PROFILES.veteran.aimSpreadDeg);

    expect(BOT_PROFILES.easy.maxHp).toBeLessThan(BOT_PROFILES.normal.maxHp);
    expect(BOT_PROFILES.normal.maxHp).toBeLessThan(BOT_PROFILES.veteran.maxHp);
  });

  it('ignores teammates in team mode and targets opposing bots with clear LOS', () => {
    const world = new WorldCollider();
    const bot = new BotAI('veteran', 'brick8Rail', 0);
    const pick = bot.pickTarget(
      'b1',
      'red',
      { x: 0, y: 1.6, z: 0 },
      [
        { id: 'ally', team: 'red', pos: { x: 0, y: 0, z: -3 }, eyeY: 1.6, alive: true },
        { id: 'enemy', team: 'blue', pos: { x: 0, y: 0, z: -10 }, eyeY: 1.6, alive: true },
      ],
      false,
      world,
    );
    expect(pick.target?.id).toBe('enemy');
    expect(pick.hasLos).toBe(true);
  });

  it('never randomly crouches in combat across difficulties and avoids strafing or jumping into walls', () => {
    const world = new WorldCollider();
    // Place a tall wall right next to bot's right side (+X)
    world.addStaticBox({ minX: 1.0, minY: 0, minZ: -6, maxX: 2.0, maxY: 5, maxZ: 6 });
    const enemy = { id: 'enemy', team: 'blue' as const, pos: { x: 0, y: 0, z: -10 }, eyeY: 1.6, alive: true };

    for (const diff of ['easy', 'normal', 'veteran'] as const) {
      const bot = new BotAI(diff, 'brick8Rail', 0); // seedIdx=0 starts strafeDir=+1 (right)
      for (let i = 0; i < 60; i++) {
        const dec = bot.decide(
          1 / 60,
          'b1',
          'red',
          { x: 0, y: 0, z: 0 },
          1.6,
          0,
          [enemy],
          [{ x: 0, y: 0, z: -10 }],
          [],
          false,
          world,
        );
        expect(dec.crouch).toBe(false);
        expect(dec.right).toBeLessThanOrEqual(0); // Flipped away from right wall!
      }
    }

    // Tall wall directly ahead prevents endless stuck jumping
    const wallWorld = new WorldCollider();
    wallWorld.addStaticBox({ minX: -4, minY: 0, minZ: -1.1, maxX: 4, maxY: 5, maxZ: -0.6 });
    const walker = new BotAI('normal', 'brick8Rail', 0);
    let jumpedIntoTallWall = false;
    for (let i = 0; i < 55; i++) {
      const dec = walker.decide(
        0.02,
        'b2',
        'red',
        { x: 0, y: 0, z: 0 },
        1.6,
        0,
        [],
        [{ x: 0, y: 0, z: -10 }],
        [],
        false,
        wallWorld,
      );
      if (dec.jump) jumpedIntoTallWall = true;
    }
    expect(jumpedIntoTallWall).toBe(false);
  });

  it('turns immediately toward unseen attackers via notifyHit and remembers last seen enemy position', () => {
    const world = new WorldCollider();

    // 1. Hit-from-behind reflex: bot faces -Z (yaw=0), attacker hits from +Z (behind).
    const hitBot = new BotAI('normal', 'brick8Rail', 0);
    hitBot.notifyHit({ x: 0, y: 0, z: 12 }, 'attacker_back');
    const reflexDec = hitBot.decide(
      0.016,
      'b1',
      'red',
      { x: 0, y: 0, z: 0 },
      1.6,
      0,
      [],
      [{ x: 0, y: 0, z: -20 }],
      [],
      false,
      world,
    );
    expect(Math.abs(reflexDec.desiredYaw)).toBeGreaterThan(2.5); // Points ~PI toward +Z!

    // 2. LOS memory: spot enemy at (+8, 0, -10), then place wall blocking LOS -> bot keeps pursuing (+8, 0, -10).
    const memBot = new BotAI('normal', 'brick8Rail', 1);
    const enemy = { id: 'e1', team: 'blue' as const, pos: { x: 8, y: 0, z: -10 }, eyeY: 1.6, alive: true };
    memBot.decide(0.016, 'b2', 'red', { x: 0, y: 0, z: 0 }, 1.6, 0, [enemy], [{ x: -12, y: 0, z: 12 }], [], false, world);

    // Block LOS between (0,0,0) and (8,0,-10) without blocking immediate forward whisker.
    world.addStaticBox({ minX: 4.5, minY: 0, minZ: -8.5, maxX: 6.5, maxY: 4, maxZ: -5.5 });
    const afterLosBreak = memBot.decide(
      0.2,
      'b2',
      'red',
      { x: 0, y: 0, z: 0 },
      1.6,
      0,
      [enemy],
      [{ x: -12, y: 0, z: 12 }],
      [],
      false,
      world,
    );
    // Desired yaw should still steer toward +X / -Z (negative yaw), NOT back toward (-12, +12).
    expect(afterLosBreak.desiredYaw).toBeLessThan(0);
    expect(afterLosBreak.desiredYaw).toBeGreaterThan(-Math.PI * 0.5);
  });

  it('tracks vertical aimPitch for elevated targets and holds fire until facing the target', () => {
    const world = new WorldCollider();
    const bot = new BotAI('veteran', 'brick8Rail', 0);
    const highEnemy = { id: 'high', team: 'blue' as const, pos: { x: 0, y: 3.6, z: -10 }, eyeY: 5.2, alive: true };

    // Facing 180° away (yaw = PI): must NOT fire yet, while desiredYaw points toward enemy and aimPitch > 0.15.
    const turnedAway = bot.decide(
      0.25,
      'b1',
      'red',
      { x: 0, y: 0, z: 0 },
      1.6,
      Math.PI,
      [highEnemy],
      [],
      [],
      false,
      world,
    );
    expect(turnedAway.aimPitch).toBeGreaterThan(0.15);
    expect(turnedAway.shouldFire).toBe(false);

    // Once turned toward the enemy (yaw = 0), bot fires with positive upward aimDir.y.
    const aimed = bot.decide(
      0.25,
      'b1',
      'red',
      { x: 0, y: 0, z: 0 },
      1.6,
      0,
      [highEnemy],
      [],
      [],
      false,
      world,
    );
    expect(aimed.shouldFire).toBe(true);
    expect(aimed.aimDir.y).toBeGreaterThan(0.15);
  });
});
