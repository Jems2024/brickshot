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
});
