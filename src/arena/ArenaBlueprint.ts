import { createToyRoomArena } from './ToyLayout.ts';
import type { MapId, PlasticColorName, TeamId, Vec3 } from '../core/Types.ts';

export interface MapCatalogEntry {
  id: MapId;
  name: string;
  subtitle: string;
  tag: string;
}

export const MAP_CATALOG: readonly MapCatalogEntry[] = [
  {
    id: 'neonBlocks',
    name: 'NEON BLOCKS',
    subtitle: 'Núcleo flotante, galerías elevadas y ciudad al atardecer',
    tag: 'EQUILIBRADO · ATARDECER',
  },
  {
    id: 'cargoShip',
    name: 'BARCO DE CARGA',
    subtitle: 'Contenedores transitables, grúa y pasarela bajo la lluvia',
    tag: 'NOCHE · LLUVIA',
  },
  {
    id: 'brickHouse',
    name: 'CUARTO DE JUEGOS',
    subtitle: 'Casas de bloques, fortín central y dos escaleras sobre la alfombra',
    tag: 'MINIATURAS · 2 NIVELES',
  },
] as const;

export function getMapMeta(id: MapId): MapCatalogEntry {
  return MAP_CATALOG.find((m) => m.id === id) ?? MAP_CATALOG[0];
}

export type OutdoorPart =
  | 'bridge'
  | 'border'
  | 'cargo'
  | 'column'
  | 'step'
  | 'landing'
  | 'fin'
  | 'pylon'
  | 'guard'
  | 'shield'
  | 'freight'
  | 'reel'
  | 'cache'
  | 'side'
  | 'lid'
  | 'arc'
  | 'panel';
export interface ArenaBlockSpec {
  tag?: OutdoorPart;
  side?: number;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: PlasticColorName;
  studs?: boolean;
  /** Outside skyline props do not generate colliders. */
  decorOnly?: boolean;
}

export interface DestructibleBrickSpec {
  x: number;
  y: number;
  z: number;
  size: number;
  hp: number;
  color: PlasticColorName;
}

export interface NeonStripSpec {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: 'neonCyan' | 'neonOrange' | 'neonMagenta' | 'energyGold' | 'adCyanMuted' | 'adAmber';
}

export interface VentPanelSpec {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export type BuildingStyle = 'glass' | 'limestone' | 'steel' | 'brick' | 'silhouette';

export interface SkyscraperSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  style: BuildingStyle;
  layer?: 1 | 2 | 3;
  neonColor?: 'neonCyan' | 'neonOrange' | 'neonMagenta';
  hasPodium?: boolean;
  hasSetback?: boolean;
  hasSpire?: boolean;
}

export type ArenaEnvironment = 'goldenHour' | 'nightRain';

export interface ArenaBlueprint {
  id: MapId;
  name: string;
  halfSize: number;
  environment?: ArenaEnvironment;
  isCargoShip?: boolean;
  staticBlocks: ArenaBlockSpec[];
  destructibleBlocks: DestructibleBrickSpec[];
  neonStrips: NeonStripSpec[];
  ventPanels: VentPanelSpec[];
  skyscrapers: SkyscraperSpec[];
  spawns: Record<TeamId, Vec3[]>;
  ffaSpawns: Vec3[];
  waypoints: Vec3[];
}

function createOutdoorArena(ship: boolean): ArenaBlueprint {
  const staticBlocks: ArenaBlockSpec[] = [],
    destructibleBlocks: DestructibleBrickSpec[] = [],
    neonStrips: NeonStripSpec[] = [];
  const waypoints: Vec3[] = [{ x: 0, y: 0, z: 0 }],
    spawns: ArenaBlueprint['spawns'] = { red: [], blue: [] };
  function partColor(tag: OutdoorPart, warm: boolean): PlasticColorName {
    switch (tag) {
      case 'border': return 'adGraphite';
      case 'bridge': return 'yellow';
      case 'pylon': return 'purple';
      case 'cache': return 'darkGreen';
      case 'arc': return warm ? 'orange' : 'cyan';
      case 'side':
      case 'lid': return warm ? 'darkGreen' : 'orange';
      default: return warm ? 'red' : 'royalBlue';
    }
  }
  function put(tag: OutdoorPart, x: number, y: number, z: number, w: number, h: number, d: number, side = 0) {
    const warm = side > 0;
    const color = partColor(tag, warm);
    staticBlocks.push({ x, y, z, w, h, d, color, tag, side });
    if (tag === 'step' || tag === 'landing')
      neonStrips.push({
        x,
        y: y + h - 0.088,
        z: z + (side * d) / 2,
        w: w - 0.22,
        h: 0.056,
        d: 0.03,
        color: warm ? 'adAmber' : 'adCyanMuted',
      });
  }
  function bricks(x: number, y: number, z: number, n: number, c: PlasticColorName, along = false, h = 1) {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < h; j++) {
        const off = i - (n - 1) / 2;
        destructibleBlocks.push({
          x: x + (along ? 0 : off),
          y: y + j,
          z: z + (along ? off : 0),
          color: c,
          size: 1,
          hp: 60,
        });
      }
  }
  const H = 3.3;
  waypoints.push({ x: 0, y: H, z: 0 });
  put('bridge', 0, H - 0.5, 0, ship ? 12 : 10, 0.5, ship ? 6 : 8);
  for (let s of [-1, 1]) {
    const team = s > 0 ? 'red' : 'royalBlue';
    // The visible railing marks a full-height boundary even for jumps from a roof.
    put('border', 0, 0, s * 21.85, 44, 12, 0.3, s);
    put('border', s * 21.85, 0, 0, 0.3, 12, 43.4, s);
    if (ship) put('cargo', s * 4.55, 0, 0, 2.9, H - 0.5, 10.6, s);
    else for (let j of [-1, 1]) put('column', s * 4.25, 0, j * 3.25, 1.5, H - 0.5, 1.5, s);
    const stairX = ship ? 7.2 : 6.2;
    // Leave the full east-west lane open under the cantilevered landings.
    for (let i = 0; i < 6; i++) put('step', s * stairX, 0, s * (7.7 - i * 1.1), 2.4, ((i + 1) * H) / 6, 1.1, s);
    put('landing', s * stairX, H - 0.5, 0, 2.4, 0.5, 3.3, s);
    put('fin', s * (stairX + 1.38), H - 0.5, s * 0.45, 0.36, 1.45, 4, s);
    bricks(-s * 2, H, s * (ship ? 2.45 : 3.45), 3, team);
    if (!ship) put('pylon', s * 4.33, H, s * 2.34, 1.12, 2.42, 1.05, s);
    put('guard', s * 3.95, H, s * (ship ? 2.47 : 3.47), 1.85, 1.1, 1, s);
    if (!ship) bricks(-s * 4.45, H, s * 0.65, 2, 'yellow', true);
    if (ship) {
      put('shield', s * 4.6, 0, s * 16.5, 5.6, 2.4, 1.45, s);
      put('freight', -s * 4.8, 0, s * 16, 4.4, 2.05, 2.2, s);
      put('freight', -s * 2.7, 0, s * 10.4, 2.8, 1.45, 2.5, s);
      put('reel', s * 2.3, 0, s * 12.1, 2.55, 1.7, 2.55, s);
      put('reel', -s * 7.4, 0, s * 7.55, 2.7, 1.95, 2.7, s);
      put('freight', s * 10.8, 0, s * 10, 3.2, 2.35, 3.25, s);
      put('freight', s * 10.9, 0, s * 6.8, 2.6, 1.3, 2.55, s);
      bricks(-s * 10.7, 0, s * 13.9, 4, team);
      bricks(s * 4.7, 0, s * 8, 2, 'yellow', true);
    } else {
      put('shield', s * 3.65, 0, s * 16.1, 6.1, 2.25, 1.25, s);
      put('cache', -s * 5.2, 0, s * 15.65, 3.8, 1.34, 2, s);
      bricks(-s * 6, 1.34, s * 15.65, 2, team);
      bricks(-s * 0.5, 0, s * 9.5, 3, s > 0 ? 'orange' : 'cyan');
      put('cache', -s * 6.4, 0, s * 8, 2.8, 1.6, 2.8, s);
      put('cache', s * 10.4, 0, s * 12.2, 2.1, 1.55, 2.1, s);
      bricks(-s * 11.4, 0, s * 12, 2, team, true, 2);
    }
    if (ship) {
      // Pass through an open container, from bow to stern.
      for (let a of [-1, 1]) put('side', s * 15.3 + a * 1.85, 0, s * 5.6, 0.24, 3.1, 9.5, s);
      put('lid', s * 15.3, 3.1, s * 5.6, 3.94, 0.26, 9.5, s);
      put('cargo', s * 13, 0, -s * 6.6, 3.1, 2.95, 7.8, -s * 2);
      put('cache', s * 18.6, 0, -s * 4.25, 2.2, 1.82, 2.2, s);
      bricks(s * 18, 0, -s * 10.5, 3, 'yellow');
    } else {
      // Paired blockhouses with open arcades, terraced access to the side decks.
      for (let j of [-1, 1]) {
        const z = j * 6.85;
        put('pylon', s * 17.73, 3.3, z, 0.95, 2.55, 3.35, s);
        put('arc', s * 15.3, 2.8, z, 6.1, 0.5, 5.6, s);
        put('panel', s * 18, 0, z, 0.7, 2.8, 5.6, s);
        put('panel', s * 12.95, 0, z, 1.4, 2.8, 3.6, s);
        bricks(s * 15.3, 3.3, z + j * 2.15, 3, j > 0 ? 'red' : 'royalBlue');
      }
      for (let i = 0; i < 6; i++) put('step', s * 15.4, 0, s * (-3.375 + 1.35 * i), 2.65, (i + 1) * 0.55, 1.35, s);
      put('cache', s * 10.4, 0, -s * 2.35, 2, 1.65, 3.1, s);
    }
    bricks(s * 15.8, 0, s * 15.45, 3, s > 0 ? 'red' : 'royalBlue');
    for (let x of [-10, -2.3, 3.8, 10]) spawns[s > 0 ? 'red' : 'blue'].push({ x: x * s, y: 0.05, z: 19.2 * s });
    if (!ship) {
      bricks(-s * 15.3, 0, s * 12, 4, 'purple');
      bricks(s * 19.9, 0, s * 6.8, 3, 'lime');
      bricks(-s * 19.9, 0, s * 10.6, 3, 'orange');
      bricks(s * 8.6, 0, s * 15.65, 2, 'yellow');
    } else {
      bricks(-s * 4.8, 2.05, s * 16, 3, 'purple');
      bricks(s * 10.9, 1.3, s * 6.8, 2, 'lime');
      bricks(-s * 2.7, 1.45, s * 10.4, 2, 'orange');
    }
    const flanks = ship
      ? [
          [15.3, 11.8],
          [15.3, 5.6],
          [15.3, 0],
          [8.6, 12.6],
          [0, 12],
        ]
      : [
          [15.4, -5.7],
          [15.4, 6.6, H],
          [15.4, 11],
          [10.4, 7],
          [2.5, 12],
        ];
    for (const [x, z, y = 0] of [
      [0, 6],
      [10, 17],
      [19.9, 13],
      [20, 0],
      [10, 3],
      [stairX, 9.25],
      [stairX, 0, H],
      ...flanks,
    ])
      waypoints.push({ x: s * x, y, z: s * z });
  }
  return {
    id: ship ? 'cargoShip' : 'neonBlocks',
    name: ship ? 'BARCO DE CARGA' : 'NEON BLOCKS',
    halfSize: 22,
    environment: ship ? 'nightRain' : 'goldenHour',
    isCargoShip: ship,
    staticBlocks,
    destructibleBlocks,
    waypoints,
    spawns,
    ffaSpawns: [
      ...spawns.red,
      ...spawns.blue,
      ...[-19.8, 19.8].flatMap((x) => [-2.6, 2.6].map((z) => ({ x, y: 0.05, z }))),
    ],
    ventPanels: [],
    neonStrips,
    skyscrapers: [],
  };
}

export function createBrickboxArena(): ArenaBlueprint {
  const skyscrapers: SkyscraperSpec[] = [
    // Layer 1 — Inner urban ring (34-54m, 18 mid-rises/high-rises)
    { x: -46, z: -18, w: 11, h: 36, d: 10, style: 'steel', layer: 1, hasPodium: true, hasSetback: true },
    { x: -18, z: -46, w: 12, h: 42, d: 11, style: 'glass', layer: 1, hasPodium: true, hasSetback: true, hasSpire: true },
    { x: -2, z: -44, w: 11, h: 34, d: 10, style: 'limestone', layer: 1, hasPodium: true },
    { x: 16, z: -40, w: 10, h: 26, d: 9, style: 'brick', layer: 1, hasPodium: true },
    { x: 32, z: -35, w: 12, h: 48, d: 11, style: 'glass', layer: 1, hasPodium: true, hasSetback: true, hasSpire: true },
    { x: 40, z: -18, w: 11, h: 40, d: 10, style: 'steel', layer: 1, hasPodium: true, hasSetback: true },
    { x: 44, z: 0, w: 13, h: 54, d: 12, style: 'glass', layer: 1, hasPodium: true, hasSetback: true, hasSpire: true },
    { x: 39, z: 18, w: 10, h: 24, d: 9, style: 'brick', layer: 1, hasPodium: true },
    { x: 34, z: 34, w: 11, h: 38, d: 10, style: 'limestone', layer: 1, hasPodium: true, hasSetback: true },
    { x: 16, z: 42, w: 12, h: 46, d: 10, style: 'glass', layer: 1, hasPodium: true, hasSetback: true },
    { x: -2, z: 46, w: 11, h: 36, d: 10, style: 'steel', layer: 1, hasPodium: true, hasSetback: true },
    { x: -20, z: 42, w: 10, h: 28, d: 9, style: 'brick', layer: 1, hasPodium: true },
    { x: -36, z: 33, w: 12, h: 50, d: 11, style: 'glass', layer: 1, hasPodium: true, hasSetback: true, hasSpire: true },
    { x: -44, z: 16, w: 11, h: 32, d: 10, style: 'limestone', layer: 1, hasPodium: true },
    { x: -46, z: -2, w: 12, h: 44, d: 11, style: 'glass', layer: 1, hasPodium: true, hasSetback: true },
    { x: 48, z: -32, w: 11, h: 30, d: 11, style: 'limestone', layer: 1, hasPodium: true },
    { x: 50, z: 26, w: 13, h: 52, d: 11, style: 'steel', layer: 1, hasPodium: true, hasSetback: true, hasSpire: true },
    { x: -50, z: 28, w: 12, h: 46, d: 11, style: 'steel', layer: 1, hasPodium: true, hasSetback: true },

    // Layer 2 — Mid downtown skyline ring (66-112m, 16 landmark skyscrapers)
    { x: -88, z: -38, w: 16, h: 84, d: 14, style: 'glass', layer: 2, hasSetback: true, hasSpire: true },
    { x: -40, z: -90, w: 16, h: 92, d: 15, style: 'steel', layer: 2, hasSetback: true, hasSpire: true },
    { x: -14, z: -84, w: 15, h: 76, d: 14, style: 'glass', layer: 2, hasSetback: true },
    { x: 16, z: -78, w: 14, h: 68, d: 13, style: 'steel', layer: 2, hasSetback: true },
    { x: 46, z: -70, w: 16, h: 82, d: 14, style: 'glass', layer: 2, hasSetback: true, hasSpire: true },
    { x: 72, z: -56, w: 14, h: 58, d: 13, style: 'limestone', layer: 2, hasSetback: true },
    { x: 84, z: -24, w: 15, h: 74, d: 14, style: 'steel', layer: 2, hasSetback: true },
    { x: 88, z: 12, w: 17, h: 88, d: 15, style: 'glass', layer: 2, hasSetback: true, hasSpire: true },
    { x: 78, z: 46, w: 14, h: 64, d: 13, style: 'steel', layer: 2, hasSetback: true },
    { x: 54, z: 72, w: 15, h: 78, d: 14, style: 'glass', layer: 2, hasSetback: true },
    { x: 24, z: 86, w: 14, h: 60, d: 13, style: 'limestone', layer: 2, hasSetback: true },
    { x: -14, z: 88, w: 16, h: 86, d: 15, style: 'glass', layer: 2, hasSetback: true, hasSpire: true },
    { x: -48, z: 76, w: 15, h: 72, d: 14, style: 'steel', layer: 2, hasSetback: true },
    { x: -78, z: 48, w: 15, h: 80, d: 14, style: 'glass', layer: 2, hasSetback: true, hasSpire: true },
    { x: -92, z: 12, w: 15, h: 70, d: 14, style: 'steel', layer: 2, hasSetback: true },
    { x: -74, z: -18, w: 14, h: 62, d: 13, style: 'glass', layer: 2, hasSetback: true },

    // Layer 3 — Distant atmospheric horizon megatowers (132-192m, 18 silhouettes in golden haze)
    { x: -158, z: -62, w: 22, h: 128, d: 20, style: 'silhouette', layer: 3, hasSetback: true, hasSpire: true },
    { x: -66, z: -162, w: 24, h: 148, d: 22, style: 'silhouette', layer: 3, hasSetback: true, hasSpire: true },
    { x: -24, z: -148, w: 20, h: 112, d: 18, style: 'silhouette', layer: 3, hasSetback: true },
    { x: 22, z: -142, w: 22, h: 134, d: 20, style: 'silhouette', layer: 3, hasSetback: true },
    { x: 68, z: -136, w: 24, h: 152, d: 22, style: 'silhouette', layer: 3, hasSetback: true, hasSpire: true },
    { x: 118, z: -112, w: 21, h: 118, d: 19, style: 'silhouette', layer: 3, hasSetback: true },
    { x: 146, z: -64, w: 22, h: 108, d: 20, style: 'silhouette', layer: 3, hasSetback: true },
    { x: 162, z: -16, w: 26, h: 156, d: 24, style: 'silhouette', layer: 3, hasSetback: true, hasSpire: true },
    { x: 154, z: 36, w: 21, h: 122, d: 18, style: 'silhouette', layer: 3, hasSetback: true },
    { x: 136, z: 88, w: 22, h: 136, d: 20, style: 'silhouette', layer: 3, hasSetback: true },
    { x: 96, z: 126, w: 20, h: 102, d: 18, style: 'silhouette', layer: 3, hasSetback: true },
    { x: 46, z: 148, w: 24, h: 142, d: 22, style: 'silhouette', layer: 3, hasSetback: true, hasSpire: true },
    { x: -6, z: 156, w: 22, h: 118, d: 20, style: 'silhouette', layer: 3, hasSetback: true },
    { x: -58, z: 146, w: 25, h: 146, d: 22, style: 'silhouette', layer: 3, hasSetback: true, hasSpire: true },
    { x: -114, z: 118, w: 20, h: 96, d: 18, style: 'silhouette', layer: 3, hasSetback: true },
    { x: -148, z: 74, w: 23, h: 130, d: 20, style: 'silhouette', layer: 3, hasSetback: true },
    { x: -168, z: 22, w: 24, h: 140, d: 22, style: 'silhouette', layer: 3, hasSetback: true, hasSpire: true },
    { x: -160, z: -24, w: 19, h: 88, d: 17, style: 'silhouette', layer: 3, hasSetback: true },
  ];

  return { ...createOutdoorArena(false), skyscrapers };
}

export function createCargoShipArena(): ArenaBlueprint {
  return createOutdoorArena(true);
}

export function createArenaBlueprint(mapId: MapId = 'neonBlocks'): ArenaBlueprint {
  if (mapId === 'cargoShip') return createCargoShipArena();
  if (mapId === 'brickHouse') return createToyRoomArena();
  return createBrickboxArena();
}
