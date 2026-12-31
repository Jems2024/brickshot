import type { ArenaBlockSpec, ArenaBlueprint } from './ArenaBlueprint.ts';

export const homes = [
  [-13.5, 10.6, 0xbc3654, 0xff81bd, 1],
  [13.5, -10.6, 0xd6952d, 0xffbf55, 1],
  [13.5, 9.5, 0x23916a, 0x73ffc2, 2],
  [-13.5, -9.5, 0x8647b1, 0xd5a2ff, 2],
  [0, -15, 0x378b85, 0x89dcff, 1],
] as const;
export const covers = [
  [8, 15.5, 3.8, 1.05, 1.4],
  [18.8, 16, 4.6, 1.05, 1.4],
  [11, 0.95, 4.6, 1, 1.4],
  [18.8, -1.7, 1, 5, 2.1],
  [4.4, 9.65, 4.1, 1, 1.4],
  [-5.8, 12.25, 2.4, 1, 2.1],
  [-4.8, 17.1, 3.9, 1, 1.4],
  [-17, 4.2, 3, 1, 1.4],
];
export function createToyRoomArena(): ArenaBlueprint {
  // Only board structures collide. The giant bedroom is rendered exclusively by the client.
  const staticBlocks: ArenaBlockSpec[] = [];
  function solid(x: number, y: number, z: number, w: number, h: number, d: number) {
    staticBlocks.push({ x, y, z, w, h, d, color: 'adGraphite' });
  }
  for (const s of [-1, 1]) {
    solid(22 * s, 0, 0, 0.4, 16, 44);
    solid(0, 0, 22 * s, 44, 16, 0.4);
    for (const [x, z, w, d, h] of covers) solid(s * x, 0, s * z, w, h, d);
    // Two opposed flights and an elevated bridge.
    for (let i = 0; i < 8; i++) solid(8.5 * s, 0, (7.45 - 0.76 * i) * s, 2.4, (i + 1) * 0.43, 0.76);
    solid(6.85 * s, 3, 0, 5.7, 0.44, 3.54);
    solid(0, 3.44, 3.75 * s, 5.6, 0.78, 0.5);
    for (const x of [-3.45, 3.45]) solid(x, 0, 3.45 * s, 0.84, 3, 0.84);
  }
  solid(0, 0, 15, 4.6, 1.4, 1);
  solid(0, 3, 0, 8, 0.44, 8);
  solid(0, 0, 0, 2.55, 1.35, 1.7);
  solid(0, 3.44, 0, 2, 1.25, 1.8);
  for (const [x, z, , , n] of homes) {
    for (const s of [-1, 1]) {
      for (const a of [-1, 1]) solid(x + 2.55 * a, 0, z + s * 3, 2.1, 3.5, 0.6);
      solid(x, 2.8, z + s * 3, 3, 0.7, 0.6);
      for (const a of [-1, 1]) solid(x + s * 3.3, 0, z + 2 * a, 0.6, 3.5, 1.4);
      solid(x + s * 3.3, 0, z, 0.6, 1.4, 2.6);
      solid(x + s * 3.3, 2.8, z, 0.6, 0.7, 2.6);
    }
    solid(x, 3.5, z, 7.2, 0.35 + 3.5 * (n - 1), 6.6);
    for (let i = 0; i < 5; i++) solid(x, n * 3.5 + 0.35 + 0.54 * i, z, 7.65 - 1.42 * i, 0.54, 7);
  }
  const sp = (s: number) => [-18, -11, -6.8, 6.8, 11, 18].map((x) => ({ x, y: 0.1, z: s * 20 }));
  const points = [
    [2.9, 0],
    [0, 2.8],
    [5.2, 7.6],
    [6, 4],
    [8.35, 11.5],
    [8.5, 8.85],
    [13.5, 5],
    [13.5, 10.6],
    [13.5, 14],
    [18.8, 9],
    [0, 9.3],
    [0, 13],
    [0, 19],
    [8, 19.5],
    [15.2, 0],
  ];
  const destructibleBlocks: ArenaBlueprint['destructibleBlocks'] = [];
  for (const s of [-1, 1])
    for (const a of [-1, 1])
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++)
          destructibleBlocks.push({
            x: a * 13 + i - 1.5,
            y: j,
            z: 17.65 * s,
            size: 1,
            color: (['orange', 'yellow', 'purple', 'lime'] as const)[(i + j) % 4],
            hp: 60,
          });
  return {
    id: 'brickHouse',
    name: 'CUARTO DE JUEGOS',
    halfSize: 22,
    environment: 'goldenHour',
    staticBlocks,
    destructibleBlocks,
    neonStrips: [],
    ventPanels: [],
    skyscrapers: [],
    spawns: { red: sp(1), blue: sp(-1) },
    ffaSpawns: [...sp(1), ...sp(-1)],
    waypoints: [1, -1].flatMap((s) => points.map(([x, z]) => ({ x: s * x, y: 0.1, z: s * z }))),
  };
}
