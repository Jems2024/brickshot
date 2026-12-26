import type { Vec3 } from '../core/Types.ts';
import type { WorldCollider } from '../physics/WorldCollider.ts';

export interface SpawnEnemyRef {
  pos: Vec3;
  eyeY: number;
  alive: boolean;
}

export interface SpawnAllyRef {
  pos: Vec3;
  alive: boolean;
}

/**
 * Smart anti-spawn-trap selector (inspired by Call of Duty / Halo spawn scoring):
 * Evaluates nearest enemy distance, direct enemy line-of-sight occlusion, and mild
 * ally proximity so players and bots spawn safely close to action without getting trapped.
 */
export function selectBestSpawn(
  candidates: Vec3[],
  enemies: SpawnEnemyRef[],
  allies: SpawnAllyRef[],
  world: WorldCollider,
  tieJitter = 0,
): Vec3 {
  if (candidates.length === 0) return { x: 0, y: 0.1, z: 0 };

  let best = candidates[0];
  let bestScore = -Infinity;

  for (const c of candidates) {
    let score = 0;
    let nearestEnemy = Infinity;
    let visibleByEnemy = false;
    const chestPos: Vec3 = { x: c.x, y: c.y + 1.45, z: c.z };

    for (const e of enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.pos.x - c.x, e.pos.z - c.z);
      if (d < nearestEnemy) nearestEnemy = d;
      if (d < 30 && world.hasLineOfSight({ x: e.pos.x, y: e.eyeY, z: e.pos.z }, chestPos)) {
        visibleByEnemy = true;
      }
    }

    if (nearestEnemy === Infinity) {
      score += 20;
    } else if (nearestEnemy < 9) {
      score -= 32 + (9 - nearestEnemy) * 2;
    } else {
      score += Math.min(24, nearestEnemy);
    }

    if (visibleByEnemy) {
      score -= 40;
    }

    // Mild squad-flow bonus for spawning near (not directly on top of) a living ally.
    for (const a of allies) {
      if (!a.alive) continue;
      const d = Math.hypot(a.pos.x - c.x, a.pos.z - c.z);
      if (d < 2.2) score -= 12;
      else if (d >= 5 && d <= 14) score += 4;
    }

    if (tieJitter > 0) {
      score += Math.random() * tieJitter;
    }

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return { x: best.x, y: best.y, z: best.z };
}
