import { describe, expect, it } from 'vitest';
import { createArenaBlueprint } from '../arena/ArenaBlueprint.ts';
import { ArenaBuilder } from '../arena/ArenaBuilder.ts';
import { makeOutdoorScenery } from '../arena/OutdoorScenery.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { createCharacterState, stepCharacterPhysics } from '../physics/CharacterPhysics.ts';
import { WorldCollider } from '../physics/WorldCollider.ts';
import { InstancedMesh } from 'three/webgpu';

function walk(world: WorldCollider, x: number, z: number, side: number, ticks: number) {
  const player = createCharacterState({ x, y: 0.05, z }, side > 0 ? 0 : Math.PI);
  for (let i = 0; i < ticks; i++) {
    stepCharacterPhysics(
      player,
      { forward: 1, right: 0, jump: false, sprint: true, crouch: false, moveSpeedMult: 1, adsHeld: false },
      world,
      1 / 60,
    );
  }
  return player.pos;
}

describe.each(['neonBlocks', 'cargoShip'] as const)('%s outdoor arena', (id) => {
  const ship = id === 'cargoShip';
  const map = createArenaBlueprint(id);
  it('allows both teams to climb and cross the new routes without jumping', () => {
    const geom = new BrickGeometryFactory(),
      palette = new PlasticPalette(),
      builder = new ArenaBuilder(geom, palette),
      world = new WorldCollider();
    try {
      builder.build(map, world);
      for (const s of [-1, 1]) {
        // Neither the low railing nor an auto-mantle should let players leave the board.
        for (const [x, z, yaw] of [
          [20 * s, 0, (-s * Math.PI) / 2],
          [0, 20 * s, s > 0 ? Math.PI : 0],
        ]) {
          const runner = createCharacterState({ x, y: 0.05, z }, yaw);
          for (let i = 0; i < 75; i++)
            stepCharacterPhysics(
              runner,
              {
                forward: 1,
                right: 0,
                jump: i === 3,
                sprint: true,
                crouch: false,
                moveSpeedMult: 1,
                adsHeld: false,
              },
              world,
              1 / 60,
            );
          expect(Math.max(Math.abs(runner.pos.x), Math.abs(runner.pos.z))).toBeLessThan(map.halfSize);
        }
        const top = walk(world, s * (ship ? 7.2 : 6.2), s * 9.25, s, 60);
        expect(top.y).toBeCloseTo(3.3);
        expect(Math.abs(top.z)).toBeLessThan(1.65);
        const passage = walk(world, 0, s * 7, s, 92);
        expect(passage.z * s).toBeLessThan(-5);
        expect(passage.y).toBeCloseTo(0);
        if (ship) {
          expect(builder.isPointUnderRainShelter(s * 15.3, 1.5, s * 5.6)).toBe(true);
          expect(walk(world, s * 15.3, s * 12, s, 96).z * s).toBeLessThan(0.5);
        } else {
          const balcony = walk(world, s * 15.4, -s * 4.4, -s, 72);
          expect(balcony.y).toBeCloseTo(3.3);
          expect(balcony.z * s).toBeGreaterThan(4.05);
        }
      }
      const first = map.destructibleBlocks[0];
      const present = () =>
        world.intersects(first.x - 0.1, first.y + 0.2, first.z - 0.1, first.x + 0.1, first.y + 0.8, first.z + 0.1);
      expect(present()).toBe(true);
      world.damageBrick(0, first.hp);
      const original = builder.root.getObjectByName(ship ? 'cargo_deck' : 'neon_rooftop')!;
      builder.setQuality('low');
      expect(original.parent).toBeNull();
      expect(present()).toBe(false);
      builder.setQuality('high');
      expect(present()).toBe(false);
      builder.resetDestructibles(map, world);
      expect(present()).toBe(true);
    } finally {
      builder.dispose();
      geom.dispose();
      palette.dispose();
    }
  });
  it('keeps the mobile scenery cheaper while retaining brick colors', () => {
    const counts = [false, true].map((low) => {
      const scenery = makeOutdoorScenery(map, low);
      let triangles = 0,
        batches = 0;
      const colors = new Set<number>();
      scenery.root.traverse((m) => {
        if (!(m instanceof InstancedMesh)) return;
        batches++;
        triangles += (m.count * (m.geometry.index?.count ?? m.geometry.attributes.position.count)) / 3;
        const elements = m.instanceColor;
        if (elements) for (let i = 0; i < m.count; i++) colors.add(elements.getX(i));
      });
      expect(batches).toBeLessThan(30);
      expect(colors.size).toBeGreaterThan(12);
      scenery.dispose();
      return triangles;
    });
    expect(counts[1]).toBeLessThan(counts[0] * 0.7);
  });
});
