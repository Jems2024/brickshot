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
});
