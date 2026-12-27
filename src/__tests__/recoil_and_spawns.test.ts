import { describe, expect, it } from 'vitest';
import { WorldCollider } from '../physics/WorldCollider.ts';
import {
  createShotSeed,
  generatePelletDirections,
  RecoilController,
} from '../shared/RecoilPattern.ts';
import { selectBestSpawn } from '../shared/SpawnSystem.ts';

describe('AAA Recoil Patterns, Pellet Scatter & Anti-Spawn-Trap', () => {
  it('applies deterministic learnable recoil steps and recovers smoothly after delay', () => {
    const rec = new RecoilController();
    const k1 = rec.registerShot('snap9');
    const k2 = rec.registerShot('snap9');
    expect(k1.pitchRad).toBeGreaterThan(0);
    expect(k2.pitchRad).toBeGreaterThan(k1.pitchRad);
    expect(Math.abs(rec.cameraRoll)).toBeGreaterThan(0);

    let totalRecoveredPitch = 0;
    for (let i = 0; i < 45; i++) {
      totalRecoveredPitch += rec.update(1 / 60, 'snap9').recoverPitch;
    }
    expect(totalRecoveredPitch).toBeLessThan(0);
    expect(Math.abs(k1.pitchRad + k2.pitchRad + totalRecoveredPitch)).toBeLessThan(0.002);
    expect(Math.abs(rec.cameraRoll)).toBeLessThan(0.002);
  });

  it('produces identical deterministic shotgun pellet directions for client & server parity', () => {
    const seed = createShotSeed('brickPump12', 42, 0);
    const a = generatePelletDirections({ x: 0, y: 0, z: -1 }, 5.2, 8, seed);
    const b = generatePelletDirections({ x: 0, y: 0, z: -1 }, 5.2, 8, seed);
    expect(a).toHaveLength(8);
    expect(a).toEqual(b);
  });

  it('avoids spawns visible to an enemy when occluded cover spawns exist', () => {
    const world = new WorldCollider();
    world.addStaticBox({ minX: -4, minY: 0, minZ: 6, maxX: 4, maxY: 4, maxZ: 7 });

    const exposed = { x: 0, y: 0.1, z: 2 };
    const safe = { x: 0, y: 0.1, z: 12 };
    const chosen = selectBestSpawn(
      [exposed, safe],
      [{ pos: { x: 0, y: 0, z: -8 }, eyeY: 1.6, alive: true }],
      [],
      world,
      0,
    );
    expect(chosen).toEqual(safe);
  });
});
