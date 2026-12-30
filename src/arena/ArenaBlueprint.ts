import type { MapId, PlasticColorName, TeamId, Vec3 } from '../core/Types.ts';

export interface MapCatalogEntry {
  id: MapId;
  name: string;
  subtitle: string;
  tag: string;
  previewUrl: string;
}

export const MAP_CATALOG: readonly MapCatalogEntry[] = [
  {
    id: 'neonBlocks',
    name: 'NEON BLOCKS',
    subtitle: 'Fuerte central renovado, coberturas tácticas y skyline neón',
    tag: 'EQUILIBRADO · ATARDECER',
    previewUrl: '/assets/previews/neonBlocks_360.webp',
  },
  {
    id: 'cargoShip',
    name: 'BARCO DE CARGA',
    subtitle: 'Buque de contenedores de cubos de noche bajo lluvia',
    tag: 'NOCHE · LLUVIA',
    previewUrl: '/assets/previews/cargoShip_360.webp',
  },
  {
    id: 'brickHouse',
    name: 'CASA CENTRAL',
    subtitle: 'Casa de 2 pisos transitable en el centro con patios laterales',
    tag: 'CASA · 2 PISOS',
    previewUrl: '/assets/previews/brickHouse_360.webp',
  },
] as const;

export function getMapMeta(id: MapId): MapCatalogEntry {
  return MAP_CATALOG.find((m) => m.id === id) ?? MAP_CATALOG[0];
}

export interface ArenaBlockSpec {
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

export function createBrickboxArena(): ArenaBlueprint {
  const half = 22;
  const staticBlocks: ArenaBlockSpec[] = [];
  const destructibleBlocks: DestructibleBrickSpec[] = [];
  const neonStrips: NeonStripSpec[] = [];
  const ventPanels: VentPanelSpec[] = [];

  const add = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: PlasticColorName,
    studs = true,
    decorOnly = false,
  ): void => {
    staticBlocks.push({ x, y, z, w, h, d, color, studs, decorOnly });
  };

  const addNeon = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: NeonStripSpec['color'],
  ): void => {
    neonStrips.push({ x, y, z, w, h, d, color });
  };

  const addVent = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ): void => {
    ventPanels.push({ x, y, z, w, h, d });
  };

  const addWallOfBricks = (
    startX: number,
    startY: number,
    startZ: number,
    cols: number,
    rows: number,
    axis: 'x' | 'z',
    colors: PlasticColorName[],
    brickSize = 1.0,
    hp = 60,
  ): void => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bx = axis === 'x' ? startX + c * brickSize : startX;
        const bz = axis === 'z' ? startZ + c * brickSize : startZ;
        const by = startY + r * brickSize;
        destructibleBlocks.push({
          x: bx,
          y: by,
          z: bz,
          size: brickSize,
          hp,
          color: colors[(r + c) % colors.length],
        });
      }
    }
  };

  // --- Giant tactical perimeter walls (playable interior [-22, +22]) ---
  const wallH = 5.4;
  add(0, 0, half + 0.8, half * 2 + 3.2, wallH, 1.6, 'adConcreteDark', true);
  add(0, 0, -half - 0.8, half * 2 + 3.2, wallH, 1.6, 'adConcreteDark', true);
  add(half + 0.8, 0, 0, 1.6, wallH, half * 2 + 1.6, 'adConcreteDark', true);
  add(-half - 0.8, 0, 0, 1.6, wallH, half * 2 + 1.6, 'adConcreteDark', true);

  // Unified architectural sandstone parapet caps framing the skyline.
  add(0, wallH, half + 0.8, half * 2 + 3.2, 0.55, 1.8, 'adSand');
  add(0, wallH, -half - 0.8, half * 2 + 3.2, 0.55, 1.8, 'adSand');
  add(half + 0.8, wallH, 0, 1.8, 0.55, half * 2 + 1.6, 'adSand');
  add(-half - 0.8, wallH, 0, 1.8, 0.55, half * 2 + 1.6, 'adSand');

  // Brushed-graphite architectural pilasters along all 4 perimeter walls (decorOnly).
  const pilasterCoords = [-18, -11, -4, 4, 11, 18];
  for (const p of pilasterCoords) {
    add(p, 0, -21.82, 0.72, 5.45, 0.36, 'adGraphite', false, true);
    add(p, 0, 21.82, 0.72, 5.45, 0.36, 'adGraphite', false, true);
    add(-21.82, 0, p, 0.36, 5.45, 0.72, 'adGraphite', false, true);
    add(21.82, 0, p, 0.36, 5.45, 0.72, 'adGraphite', false, true);
  }

  // Colorful perimeter toy-brick accent bays (decorOnly, flush at ±21.80).
  const bayCoords = [-14.5, -7.5, 7.5, 14.5];
  bayCoords.forEach((coord, i) => {
    const southColor: PlasticColorName = i % 2 === 0 ? 'red' : 'orange';
    const northColor: PlasticColorName = i % 2 === 0 ? 'royalBlue' : 'cyan';
    const eastColor: PlasticColorName = i % 2 === 0 ? 'orange' : 'yellow';
    const westColor: PlasticColorName = i % 2 === 0 ? 'darkGreen' : 'lime';
    add(coord, 0.4, 21.80, 4.6, 2.6, 0.28, southColor, false, true);
    add(coord, 0.4, -21.80, 4.6, 2.6, 0.28, northColor, false, true);
    add(21.80, 0.4, coord, 0.28, 2.6, 4.6, eastColor, false, true);
    add(-21.80, 0.4, coord, 0.28, 2.6, 4.6, westColor, false, true);
  });

  // Smoked architectural glass parapet panels along all 4 sides (decorOnly).
  const glassOffset = 21.9;
  for (const sx of [-1, 1]) {
    add(sx * 14.5, 5.96, -glassOffset, 5.6, 0.82, 0.14, 'adGlass', false, true);
    add(sx * 7.8, 5.96, -glassOffset, 5.4, 0.82, 0.14, 'adGlass', false, true);
    add(sx * 14.5, 5.96, glassOffset, 5.6, 0.82, 0.14, 'adGlass', false, true);
    add(sx * 7.8, 5.96, glassOffset, 5.4, 0.82, 0.14, 'adGlass', false, true);
  }
  for (const sz of [-1, 1]) {
    add(-glassOffset, 5.96, sz * 14.5, 0.14, 0.82, 5.6, 'adGlass', false, true);
    add(-glassOffset, 5.96, sz * 7.8, 0.14, 0.82, 5.4, 'adGlass', false, true);
    add(glassOffset, 5.96, sz * 14.5, 0.14, 0.82, 5.6, 'adGlass', false, true);
    add(glassOffset, 5.96, sz * 7.8, 0.14, 0.82, 5.4, 'adGlass', false, true);
  }

  // Restrained upper rim accent inlays (zero magenta / zero saturated neon).
  addNeon(0, wallH - 0.04, 21.98, 18, 0.06, 0.06, 'adAmber');
  addNeon(-21.98, wallH - 0.04, 0, 0.06, 0.06, 18, 'adAmber');
  addNeon(0, wallH - 0.04, -21.98, 18, 0.06, 0.06, 'adCyanMuted');
  addNeon(21.98, wallH - 0.04, 0, 0.06, 0.06, 18, 'adAmber');

  // --- Full-arena architectural floor zoning slabs & team curbs (decorOnly) ---
  add(0, -0.015, 16.5, 32, 0.05, 9.0, 'adConcreteDark', false, true);
  add(0, -0.015, -16.5, 32, 0.05, 9.0, 'adConcreteDark', false, true);
  add(0, -0.01, 0, 13.0, 0.05, 11.0, 'adConcreteDark', false, true);
  add(0, 0.018, 12.0, 32.2, 0.045, 0.24, 'red', false, true);
  add(0, 0.018, -12.0, 32.2, 0.045, 0.24, 'royalBlue', false, true);
  add(0, 0.018, 5.5, 13.2, 0.045, 0.22, 'adSand', false, true);
  add(0, 0.018, -5.5, 13.2, 0.045, 0.22, 'adSand', false, true);
  add(6.5, 0.018, 0, 0.22, 0.045, 11.0, 'adSand', false, true);
  add(-6.5, 0.018, 0, 0.22, 0.045, 11.0, 'adSand', false, true);
  addNeon(0, 0.042, 11.9, 24, 0.025, 0.07, 'adAmber');
  addNeon(0, 0.042, -11.9, 24, 0.025, 0.07, 'adCyanMuted');

  // --- Central 2-Story Toy-Block Fort ("The Stack") — Open 4-Way Underpass (2.8m headroom) ---
  const stackCols: [number, number, PlasticColorName][] = [
    [-4.4, 3.4, 'red'],
    [4.4, 3.4, 'red'],
    [-4.4, -3.4, 'royalBlue'],
    [4.4, -3.4, 'royalBlue'],
  ];
  for (const [cx, cz, col] of stackCols) {
    add(cx, 0, cz, 1.2, 2.8, 1.2, col);
    add(cx, 0, cz, 1.36, 0.3, 1.36, 'adGraphite', false, true);
    add(cx, 2.64, cz, 1.34, 0.16, 1.34, 'adSand', false, true);
  }

  // Thin vertical column accent lines (warm amber South, muted cyan North).
  addNeon(-4.4, 0.9, 2.78, 0.06, 1.5, 0.05, 'adAmber');
  addNeon(4.4, 0.9, 2.78, 0.06, 1.5, 0.05, 'adAmber');
  addNeon(-4.4, 0.9, -2.78, 0.06, 1.5, 0.05, 'adCyanMuted');
  addNeon(4.4, 0.9, -2.78, 0.06, 1.5, 0.05, 'adCyanMuted');

  // Upper deck slab (x in [-5, 5], z in [-4, 4], y = 2.8..3.35) + graphite fascia frame (decorOnly).
  add(0, 2.8, 0, 10.0, 0.55, 8.0, 'yellow', true);
  add(0, 2.8, 4.0, 10.14, 0.18, 0.14, 'adGraphite', false, true);
  add(0, 2.8, -4.0, 10.14, 0.18, 0.14, 'adGraphite', false, true);
  add(5.0, 2.8, 0, 0.14, 0.18, 8.14, 'adGraphite', false, true);
  add(-5.0, 2.8, 0, 0.14, 0.18, 8.14, 'adGraphite', false, true);
  addNeon(0, 3.08, 4.04, 9.2, 0.05, 0.06, 'adAmber');
  addNeon(0, 3.08, -4.04, 9.2, 0.05, 0.06, 'adCyanMuted');

  // Twin wide side ramps (6 steps x 0.55m < STEP_HEIGHT 0.62m, 2.6m wide, keep E-W underpass open).
  const stepCount = 6;
  for (let i = 0; i < stepCount; i++) {
    const stepH = 0.55 * (i + 1);
    const eastZ = 8.1 - i * 1.1;
    const westZ = -8.1 + i * 1.1;
    const eastColor: PlasticColorName = i % 2 === 0 ? 'orange' : 'lime';
    const westColor: PlasticColorName = i % 2 === 0 ? 'cyan' : 'purple';
    add(6.3, 0, eastZ, 2.6, stepH, 1.15, eastColor, false);
    add(6.3, stepH - 0.045, eastZ + 0.5, 2.62, 0.05, 0.14, 'yellow', false, true);
    add(-6.3, 0, westZ, 2.6, stepH, 1.15, westColor, false);
    add(-6.3, stepH - 0.045, westZ - 0.5, 2.62, 0.05, 0.14, 'yellow', false, true);
  }

  // Destructible parapet walls on the central fort deck (2.0m wide ramp landings open at |x| in [3, 5]).
  addWallOfBricks(-2.5, 3.35, 3.4, 6, 2, 'x', ['orange', 'yellow', 'red'], 1.0, 55);
  addWallOfBricks(-2.5, 3.35, -3.4, 6, 2, 'x', ['cyan', 'royalBlue', 'lime'], 1.0, 55);

  // Polished tactical rooftop dividers on the upper deck (keep central 2.7m sightline & ramp landings clear).
  add(-1.8, 3.35, 0, 0.9, 1.05, 2.0, 'orange');
  add(-1.8, 4.32, 0, 0.98, 0.12, 2.08, 'yellow', false, true);
  add(1.8, 3.35, 0, 0.9, 1.05, 2.0, 'cyan');
  add(1.8, 4.32, 0, 0.98, 0.12, 2.08, 'adSand', false, true);
  addNeon(-1.32, 4.06, 0, 0.05, 0.05, 1.6, 'adAmber');
  addNeon(1.32, 4.06, 0, 0.05, 0.05, 1.6, 'adCyanMuted');

  // --- South (Red) & North (Blue) Bases (10.2m wide center spawn exit) ---
  for (const sx of [-7.8, 7.8]) {
    // South Red shield wall
    add(sx, 0, 15.2, 5.4, 2.5, 1.2, 'red');
    add(sx, 0, 15.2, 5.52, 0.42, 1.32, 'adGraphite', false, true);
    add(sx, 2.48, 15.2, 5.56, 0.16, 1.36, 'orange', false, true);
    addNeon(sx, 2.18, 14.56, 4.4, 0.055, 0.06, 'adAmber');

    // North Blue shield wall
    add(sx, 0, -15.2, 5.4, 2.5, 1.2, 'royalBlue');
    add(sx, 0, -15.2, 5.52, 0.42, 1.32, 'adGraphite', false, true);
    add(sx, 2.48, -15.2, 5.56, 0.16, 1.36, 'cyan', false, true);
    addNeon(sx, 2.18, -14.56, 4.4, 0.055, 0.06, 'adCyanMuted');
  }

  addVent(-7.8, 0.8, 14.58, 1.6, 0.7, 0.08);
  addVent(7.8, 0.8, 14.58, 1.6, 0.7, 0.08);
  addVent(-7.8, 0.8, -14.58, 1.6, 0.7, 0.08);
  addVent(7.8, 0.8, -14.58, 1.6, 0.7, 0.08);

  // Mid spawn head-glitch cover blocks (2.5m Z gap & 3.3m X offset from spawn walls).
  add(0, 0, 11.6, 3.6, 1.15, 1.0, 'orange');
  add(0, 1.06, 11.6, 3.72, 0.14, 1.12, 'yellow', false, true);
  add(0, 0, -11.6, 3.6, 1.15, 1.0, 'cyan');
  add(0, 1.06, -11.6, 3.72, 0.14, 1.12, 'adSand', false, true);
  addNeon(0, 0.92, 11.08, 3.0, 0.05, 0.06, 'adAmber');
  addNeon(0, 0.92, -11.08, 3.0, 0.05, 0.06, 'adCyanMuted');

  // --- East & West Flank Lanes + Balanced Diagonals (all gaps >= 2.4m) ---
  // 4 vibrant modular bunkers (2.8 x 2.8 x 4.4) + outer step-up peek blocks (0.65m tall)
  const bunkers: [number, number, PlasticColorName, PlasticColorName, NeonStripSpec['color']][] = [
    [14.6, 8.4, 'orange', 'yellow', 'adAmber'],
    [14.6, -8.4, 'darkGreen', 'lime', 'adCyanMuted'],
    [-14.6, 8.4, 'purple', 'cyan', 'adAmber'],
    [-14.6, -8.4, 'royalBlue', 'cyan', 'adCyanMuted'],
  ];
  for (const [bx, bz, bodyCol, capCol, neonCol] of bunkers) {
    const faceSign = bx > 0 ? -1 : 1;
    const outerSign = bx > 0 ? 1 : -1;
    add(bx, 0, bz, 2.8, 2.8, 4.4, bodyCol);
    add(bx, 0, bz, 2.94, 0.34, 4.54, 'adGraphite', false, true);
    add(bx, 2.66, bz, 2.94, 0.22, 4.54, capCol, false, true);
    add(bx + faceSign * 1.43, 1.35, bz + (bz > 0 ? 0.5 : -0.5), 0.08, 1.0, 1.9, 'adGlass', false, true);
    addNeon(bx + faceSign * 1.44, 2.48, bz, 0.06, 0.055, 3.6, neonCol);
    addVent(bx + faceSign * 1.42, 1.25, bz + (bz > 0 ? -1.4 : 1.4), 0.08, 0.85, 1.0);
    // Low step-up peek block tucked cleanly against the outer side of each bunker.
    add(bx + outerSign * 2.0, 0, bz, 1.2, 0.65, 1.2, capCol, true);
  }

  // Rhythmic flank-to-mid transition cover blocks (keeps waypoints & ramp lanes wide open).
  add(11.2, 0, 9.6, 2.2, 1.15, 1.1, 'yellow');
  add(11.2, 1.06, 9.6, 2.3, 0.12, 1.2, 'orange', false, true);
  addNeon(11.2, 0.9, 9.02, 1.7, 0.05, 0.05, 'adAmber');

  add(-11.2, 0, -9.6, 2.2, 1.15, 1.1, 'cyan');
  add(-11.2, 1.06, -9.6, 2.3, 0.12, 1.2, 'adSand', false, true);
  addNeon(-11.2, 0.9, -9.02, 1.7, 0.05, 0.05, 'adCyanMuted');

  add(18.6, 0, 4.4, 1.6, 1.15, 1.4, 'orange');
  add(18.6, 1.06, 4.4, 1.7, 0.12, 1.5, 'yellow', false, true);
  add(-18.6, 0, -4.4, 1.6, 1.15, 1.4, 'royalBlue');
  add(-18.6, 1.06, -4.4, 1.7, 0.12, 1.5, 'cyan', false, true);

  // Outer flank chest-high cover (z = 0; 2.4m to perimeter wall, 2.5m to mid-flank barricade).
  add(18.6, 0, 0, 2.0, 1.15, 4.0, 'lime');
  add(18.6, 1.06, 0, 2.12, 0.14, 4.12, 'yellow', false, true);
  addNeon(17.56, 0.92, 0, 0.06, 0.05, 3.2, 'adAmber');

  add(-18.6, 0, 0, 2.0, 1.15, 4.0, 'yellow');
  add(-18.6, 1.06, 0, 2.12, 0.14, 4.12, 'orange', false, true);
  addNeon(-17.56, 0.92, 0, 0.06, 0.05, 3.2, 'adAmber');

  // 2 balanced diagonal peek blocks in the ramp-free quadrants (2.2 x 1.8 x 2.2).
  add(-8.8, 0, 6.4, 2.2, 1.8, 2.2, 'lime');
  add(-8.8, 0, 6.4, 2.32, 0.28, 2.32, 'adGraphite', false, true);
  add(-8.8, 1.72, 6.4, 2.34, 0.16, 2.34, 'yellow', false, true);
  addNeon(-8.8, 1.54, 5.28, 1.5, 0.055, 0.06, 'adAmber');
  addVent(-7.68, 0.72, 6.4, 0.08, 0.65, 0.85);

  add(8.8, 0, -6.4, 2.2, 1.8, 2.2, 'cyan');
  add(8.8, 0, -6.4, 2.32, 0.28, 2.32, 'adGraphite', false, true);
  add(8.8, 1.72, -6.4, 2.34, 0.16, 2.34, 'adSand', false, true);
  addNeon(8.8, 1.54, -5.28, 1.5, 0.055, 0.06, 'adCyanMuted');
  addVent(7.68, 0.72, -6.4, 0.08, 0.65, 0.85);

  // Corner structural vents on perimeter walls.
  addVent(-14, 2.0, half - 0.02, 2.4, 1.2, 0.08);
  addVent(14, 2.0, half - 0.02, 2.4, 1.2, 0.08);
  addVent(-14, 2.0, -half + 0.02, 2.4, 1.2, 0.08);
  addVent(14, 2.0, -half + 0.02, 2.4, 1.2, 0.08);
  addVent(half - 0.02, 2.0, -11, 0.08, 1.2, 2.4);
  addVent(half - 0.02, 2.0, 11, 0.08, 1.2, 2.4);
  addVent(-half + 0.02, 2.0, -11, 0.08, 1.2, 2.4);
  addVent(-half + 0.02, 2.0, 11, 0.08, 1.2, 2.4);

  // --- Destructible Cover Barricades (exact 76 bricks, vibrant toy-brick palette) ---
  addWallOfBricks(-1.0, 0, 7.2, 3, 2, 'x', ['red', 'orange', 'yellow'], 1.0, 60);
  addWallOfBricks(-1.0, 0, -7.2, 3, 2, 'x', ['royalBlue', 'cyan', 'lime'], 1.0, 60);

  addWallOfBricks(14.6, 0, -1.5, 4, 2, 'z', ['orange', 'yellow', 'lime'], 1.0, 55);
  addWallOfBricks(-14.6, 0, -1.5, 4, 2, 'z', ['purple', 'cyan', 'royalBlue'], 1.0, 55);

  addWallOfBricks(14.3, 0, 15.2, 3, 2, 'x', ['red', 'orange', 'yellow'], 1.0, 50);
  addWallOfBricks(-16.3, 0, 15.2, 3, 2, 'x', ['orange', 'yellow', 'red'], 1.0, 50);
  addWallOfBricks(14.3, 0, -15.2, 3, 2, 'x', ['royalBlue', 'cyan', 'lime'], 1.0, 50);
  addWallOfBricks(-16.3, 0, -15.2, 3, 2, 'x', ['cyan', 'lime', 'royalBlue'], 1.0, 50);

  // --- Realistic 3-Layer Golden Hour Metropolitan Skyline (52 multi-tier buildings) ---
  // NW corridor along (-0.68, -0.70) stays open across all 3 layers for golden backlighting.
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

  return {
    id: 'neonBlocks',
    name: 'NEON BLOCKS',
    halfSize: half,
    staticBlocks,
    destructibleBlocks,
    neonStrips,
    ventPanels,
    skyscrapers,
    spawns: {
      red: [
        { x: -11.5, y: 0.1, z: 19.0 },
        { x: -4.0, y: 0.1, z: 19.2 },
        { x: 4.0, y: 0.1, z: 19.2 },
        { x: 11.5, y: 0.1, z: 19.0 },
        { x: 18.5, y: 0.1, z: 17.5 },
        { x: -18.5, y: 0.1, z: 17.5 },
      ],
      blue: [
        { x: -11.5, y: 0.1, z: -19.0 },
        { x: -4.0, y: 0.1, z: -19.2 },
        { x: 4.0, y: 0.1, z: -19.2 },
        { x: 11.5, y: 0.1, z: -19.0 },
        { x: 18.5, y: 0.1, z: -17.5 },
        { x: -18.5, y: 0.1, z: -17.5 },
      ],
    },
    ffaSpawns: [
      { x: -18.5, y: 0.1, z: 17.5 },
      { x: 18.5, y: 0.1, z: 17.5 },
      { x: -18.5, y: 0.1, z: -17.5 },
      { x: 18.5, y: 0.1, z: -17.5 },
      { x: 11.0, y: 0.1, z: 0 },
      { x: -11.0, y: 0.1, z: 0 },
      { x: 0, y: 0.1, z: 19.0 },
      { x: 0, y: 0.1, z: -19.0 },
    ],
    waypoints: [
      { x: 0, y: 3.4, z: 0 },
      { x: 0, y: 0.1, z: 0 },
      { x: 10.6, y: 0.1, z: 0 },
      { x: -10.6, y: 0.1, z: 0 },
      { x: 19.0, y: 0.1, z: 8.4 },
      { x: 19.0, y: 0.1, z: -8.4 },
      { x: -19.0, y: 0.1, z: 8.4 },
      { x: -19.0, y: 0.1, z: -8.4 },
      { x: 6.3, y: 0.1, z: 10.6 },
      { x: -6.3, y: 0.1, z: -10.6 },
      { x: 0, y: 0.1, z: 14.0 },
      { x: 0, y: 0.1, z: -14.0 },
      { x: 11.8, y: 0.1, z: 12.2 },
      { x: -11.8, y: 0.1, z: 12.2 },
      { x: 11.8, y: 0.1, z: -12.2 },
      { x: -11.8, y: 0.1, z: -12.2 },
    ],
  };
}

/** Builds shared perimeter walls + 3-layer Golden Hour skyline for custom arenas. */
function buildSharedPerimeterAndSkyline(
  half: number,
  wallH: number,
  add: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: PlasticColorName,
    studs?: boolean,
    decorOnly?: boolean,
  ) => void,
  addNeon: (x: number, y: number, z: number, w: number, h: number, d: number, color: NeonStripSpec['color']) => void,
  baseSkyscrapers: SkyscraperSpec[],
): SkyscraperSpec[] {
  add(0, 0, half + 0.8, half * 2 + 3.2, wallH, 1.6, 'adConcreteDark', true);
  add(0, 0, -half - 0.8, half * 2 + 3.2, wallH, 1.6, 'adConcreteDark', true);
  add(half + 0.8, 0, 0, 1.6, wallH, half * 2 + 1.6, 'adConcreteDark', true);
  add(-half - 0.8, 0, 0, 1.6, wallH, half * 2 + 1.6, 'adConcreteDark', true);

  add(0, wallH, half + 0.8, half * 2 + 3.2, 0.55, 1.8, 'adSand');
  add(0, wallH, -half - 0.8, half * 2 + 3.2, 0.55, 1.8, 'adSand');
  add(half + 0.8, wallH, 0, 1.8, 0.55, half * 2 + 1.6, 'adSand');
  add(-half - 0.8, wallH, 0, 1.8, 0.55, half * 2 + 1.6, 'adSand');

  for (const p of [-18, -11, -4, 4, 11, 18]) {
    add(p, 0, -half + 0.18, 0.72, wallH + 0.05, 0.36, 'adGraphite', false, true);
    add(p, 0, half - 0.18, 0.72, wallH + 0.05, 0.36, 'adGraphite', false, true);
    add(-half + 0.18, 0, p, 0.36, wallH + 0.05, 0.72, 'adGraphite', false, true);
    add(half - 0.18, 0, p, 0.36, wallH + 0.05, 0.72, 'adGraphite', false, true);
  }

  addNeon(0, wallH - 0.04, half - 0.02, 18, 0.06, 0.06, 'adAmber');
  addNeon(0, wallH - 0.04, -half + 0.02, 18, 0.06, 0.06, 'adCyanMuted');
  addNeon(-half + 0.02, wallH - 0.04, 0, 0.06, 0.06, 18, 'adAmber');
  addNeon(half - 0.02, wallH - 0.04, 0, 0.06, 0.06, 18, 'adAmber');

  return baseSkyscrapers;
}

export function createCargoShipArena(): ArenaBlueprint {
  const half = 22;
  const staticBlocks: ArenaBlockSpec[] = [];
  const destructibleBlocks: DestructibleBrickSpec[] = [];
  const neonStrips: NeonStripSpec[] = [];
  const ventPanels: VentPanelSpec[] = [];

  const add = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: PlasticColorName,
    studs = true,
    decorOnly = false,
  ): void => {
    staticBlocks.push({ x, y, z, w, h, d, color, studs, decorOnly });
  };
  const addNeon = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: NeonStripSpec['color'],
  ): void => {
    neonStrips.push({ x, y, z, w, h, d, color });
  };
  const addWall = (
    sx: number,
    sy: number,
    sz: number,
    cols: number,
    rows: number,
    axis: 'x' | 'z',
    colors: PlasticColorName[],
    hp = 55,
  ): void => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        destructibleBlocks.push({
          x: axis === 'x' ? sx + c : sx,
          y: sy + r,
          z: axis === 'z' ? sz + c : sz,
          size: 1.0,
          hp,
          color: colors[(r + c) % colors.length],
        });
      }
    }
  };

  // --- Ship Hull Perimeter Bulwark Walls (interior [-22, +22]) ---
  const bulwarkH = 2.6;
  add(0, 0, half + 0.8, half * 2 + 3.2, bulwarkH, 1.6, 'adConcreteDark', true);
  add(0, 0, -half - 0.8, half * 2 + 3.2, bulwarkH, 1.6, 'adConcreteDark', true);
  add(half + 0.8, 0, 0, 1.6, bulwarkH, half * 2 + 1.6, 'adConcreteDark', true);
  add(-half - 0.8, 0, 0, 1.6, bulwarkH, half * 2 + 1.6, 'adConcreteDark', true);

  // Red-oxide & navy steel hull fascia skirts dipping down toward the dark ocean (decorOnly)
  add(half + 1.35, -1.6, 0, 0.55, 2.5, half * 2 + 3.2, 'darkRed', false, true);
  add(-half - 1.35, -1.6, 0, 0.55, 2.5, half * 2 + 3.2, 'darkRed', false, true);
  add(0, -1.6, half + 1.35, half * 2 + 3.2, 2.5, 0.55, 'darkRed', false, true);
  add(0, -1.6, -half - 1.35, half * 2 + 3.2, 2.5, 0.55, 'darkRed', false, true);
  add(half + 1.35, 0.9, 0, 0.58, 1.4, half * 2 + 3.2, 'darkBlue', false, true);
  add(-half - 1.35, 0.9, 0, 0.58, 1.4, half * 2 + 3.2, 'darkBlue', false, true);

  // Upper yellow/white marine safety railing caps
  add(0, bulwarkH, half + 0.8, half * 2 + 3.2, 0.32, 1.72, 'yellow', false, true);
  add(0, bulwarkH, -half - 0.8, half * 2 + 3.2, 0.32, 1.72, 'white', false, true);
  add(half + 0.8, bulwarkH, 0, 1.72, 0.32, half * 2 + 1.6, 'white', false, true);
  add(-half - 0.8, bulwarkH, 0, 1.72, 0.32, half * 2 + 1.6, 'white', false, true);

  // Port (orange) & Starboard (cyan) glowing navigation lights along ship sides
  addNeon(-21.92, bulwarkH - 0.14, 0, 0.08, 0.1, 30, 'neonOrange');
  addNeon(21.92, bulwarkH - 0.14, 0, 0.08, 0.1, 30, 'neonCyan');
  addNeon(0, bulwarkH - 0.14, 21.92, 26, 0.1, 0.08, 'adAmber');
  addNeon(0, bulwarkH - 0.14, -21.92, 26, 0.1, 0.08, 'adCyanMuted');

  // --- Deck Zoning Stripes ---
  add(0, -0.015, 0, 8.6, 0.04, 40, 'adConcreteDark', false, true);
  add(0, 0.015, 13.8, 34, 0.04, 0.24, 'yellow', false, true);
  add(0, 0.015, -13.8, 34, 0.04, 0.24, 'yellow', false, true);

  // --- Stern Bridge Superstructure (z = -25..-33, decorOnly) ---
  add(0, -1.6, -28.5, 32, 6.2, 9.0, 'darkBlue', false, true);
  add(0, 4.6, -28.8, 26, 5.2, 7.6, 'white', true, true);
  add(0, 9.8, -29.0, 20, 4.0, 6.0, 'slate', true, true);
  add(0, 13.8, -29.0, 16, 1.2, 5.0, 'white', false, true);
  // Glowing bridge command windows facing the cargo deck
  addNeon(0, 10.6, -25.92, 16.5, 1.2, 0.14, 'neonCyan');
  addNeon(0, 6.8, -24.92, 20.0, 0.35, 0.12, 'adAmber');
  // Twin smokestack funnel + radar mast + red beacon
  add(0, 15.0, -30.5, 5.6, 5.0, 4.2, 'orange', true, true);
  add(0, 20.0, -30.5, 5.8, 1.3, 4.4, 'adGraphite', false, true);
  add(0, 15.0, -27.6, 0.7, 8.4, 0.7, 'silver', false, true);
  add(0, 21.0, -27.6, 6.0, 0.35, 0.35, 'white', false, true);
  addNeon(0, 23.4, -27.6, 0.65, 0.65, 0.65, 'neonOrange');

  // --- Stepped LEGO Ship Bow / Prow (z = +24..+39, decorOnly) ---
  const bowTiers: [number, number, number][] = [
    [25.6, 36, 4.6],
    [29.8, 28, 4.2],
    [33.6, 18, 3.8],
    [36.8, 9, 3.2],
  ];
  for (const [bz, bw, bd] of bowTiers) {
    add(0, -1.6, bz, bw, 4.2, bd, 'darkRed', false, true);
    add(0, 2.6, bz, bw, 0.6, bd, 'adGraphite', true, true);
    add(0, 3.2, bz + bd * 0.42, bw, 0.55, 0.55, 'white', false, true);
  }
  add(0, 3.2, 35.8, 0.65, 6.8, 0.65, 'yellow', false, true);
  addNeon(0, 9.8, 35.8, 0.75, 0.5, 0.75, 'neonOrange');

  // --- Overhead Yellow/Orange Container Gantry Crane (decorOnly) ---
  for (const sx of [-1, 1]) {
    add(sx * 23.6, 0, -2.0, 1.4, 13.0, 1.4, 'yellow', true, true);
    add(sx * 23.6, 0, 2.0, 1.4, 13.0, 1.4, 'yellow', true, true);
    add(sx * 23.6, 12.2, 0, 1.5, 1.1, 5.4, 'orange', false, true);
  }
  add(0, 12.8, -1.8, 49.0, 1.35, 1.3, 'yellow', true, true);
  add(0, 12.8, 1.8, 49.0, 1.35, 1.3, 'yellow', true, true);
  // Deck floodlight bars glowing down into the rain
  addNeon(-10, 12.6, 0, 4.6, 0.22, 0.28, 'neonCyan');
  addNeon(0, 12.6, 0, 5.2, 0.22, 0.28, 'adAmber');
  addNeon(10, 12.6, 0, 4.6, 0.22, 0.28, 'neonCyan');

  // Decorative outer sea-side stacked cube containers sitting on hull sponsons
  add(-23.8, 0, -13.0, 2.2, 5.2, 6.0, 'orange', true, true);
  add(23.8, 0, 13.0, 2.2, 5.2, 6.0, 'cyan', true, true);

  // --- Central Twin Parallel Cube Cargo Containers + Upper Catwalk (x in [-6, 6], z in [-5.2, 5.2]) ---
  add(-4.6, 0, 0, 2.8, 2.75, 10.4, 'red', true);
  add(-4.6, 0, 0, 2.94, 0.28, 10.54, 'adGraphite', false, true);
  addNeon(-3.18, 2.55, 0, 0.06, 0.06, 9.6, 'neonOrange');

  add(4.6, 0, 0, 2.8, 2.75, 10.4, 'royalBlue', true);
  add(4.6, 0, 0, 2.94, 0.28, 10.54, 'adGraphite', false, true);
  addNeon(3.18, 2.55, 0, 0.06, 0.06, 9.6, 'neonCyan');

  // Upper cargo catwalk connecting both containers (2.75m canyon headroom underneath!)
  add(0, 2.75, 0, 12.0, 0.45, 6.0, 'yellow', true);
  addNeon(0, 2.98, 3.04, 11.2, 0.06, 0.06, 'neonOrange');
  addNeon(0, 2.98, -3.04, 11.2, 0.06, 0.06, 'neonCyan');

  // Twin walkable 5-step container stairs (0.55m each < STEP_HEIGHT 0.62m)
  for (let i = 0; i < 5; i++) {
    const h = 0.55 * (i + 1);
    add(7.2, 0, 7.6 - i * 1.1, 2.4, h, 1.15, i % 2 === 0 ? 'orange' : 'yellow', false);
    add(-7.2, 0, -7.6 + i * 1.1, 2.4, h, 1.15, i % 2 === 0 ? 'cyan' : 'lime', false);
  }

  // 4 Staggered Outer Cube Shipping Containers
  const outerContainers: [number, number, PlasticColorName, PlasticColorName, NeonStripSpec['color']][] = [
    [-14.2, 9.2, 'orange', 'yellow', 'neonOrange'],
    [14.2, 9.2, 'purple', 'cyan', 'neonMagenta'],
    [-14.2, -9.2, 'darkGreen', 'lime', 'neonCyan'],
    [14.2, -9.2, 'cyan', 'white', 'neonCyan'],
  ];
  for (const [cx, cz, col, cap, nCol] of outerContainers) {
    add(cx, 0, cz, 5.4, 2.75, 2.8, col, true);
    add(cx, 0, cz, 5.54, 0.28, 2.94, 'adGraphite', false, true);
    add(cx, 2.62, cz, 5.54, 0.16, 2.94, cap, false, true);
    addNeon(cx, 2.44, cz + (cz > 0 ? -1.44 : 1.44), 4.6, 0.06, 0.06, nCol);
    ventPanels.push({ x: cx, y: 1.1, z: cz + (cz > 0 ? -1.42 : 1.42), w: 1.5, h: 0.7, d: 0.08 });
  }

  // 2 Mid-Flank Low Cargo Platforms
  add(-15.8, 0, 0, 2.8, 1.25, 5.2, 'lime', true);
  add(-15.8, 1.15, 0, 2.92, 0.14, 5.32, 'yellow', false, true);
  add(15.8, 0, 0, 2.8, 1.25, 5.2, 'yellow', true);
  add(15.8, 1.15, 0, 2.92, 0.14, 5.32, 'orange', false, true);

  // Spawn Bulkhead Containers (11.2m clear center spawn exit)
  for (const sx of [-8.0, 8.0]) {
    add(sx, 0, 15.6, 4.8, 2.3, 1.5, 'red', true);
    addNeon(sx, 2.1, 14.82, 4.0, 0.06, 0.06, 'neonOrange');
    add(sx, 0, -15.6, 4.8, 2.3, 1.5, 'royalBlue', true);
    addNeon(sx, 2.1, -14.82, 4.0, 0.06, 0.06, 'neonCyan');
  }

  // --- 74 Destructible Cube Cargo Crates ---
  addWall(-1.5, 0, 8.6, 4, 2, 'x', ['orange', 'yellow', 'red']);
  addWall(-1.5, 0, -8.6, 4, 2, 'x', ['cyan', 'royalBlue', 'lime']);
  addWall(-2.0, 3.2, 2.4, 5, 1, 'x', ['yellow', 'orange', 'red']);
  addWall(-2.0, 3.2, -2.4, 5, 1, 'x', ['cyan', 'lime', 'royalBlue']);
  addWall(10.6, 0, -1.5, 4, 2, 'z', ['orange', 'yellow', 'lime']);
  addWall(-10.6, 0, -1.5, 4, 2, 'z', ['purple', 'cyan', 'royalBlue']);
  addWall(14.5, 0, 15.6, 3, 2, 'x', ['red', 'orange', 'yellow']);
  addWall(-16.5, 0, 15.6, 3, 2, 'x', ['orange', 'yellow', 'red']);
  addWall(14.5, 0, -15.6, 3, 2, 'x', ['royalBlue', 'cyan', 'lime']);
  addWall(-16.5, 0, -15.6, 3, 2, 'x', ['cyan', 'lime', 'royalBlue']);
  addWall(19.2, 0, -0.5, 2, 2, 'z', ['yellow', 'cyan']);
  addWall(-19.2, 0, -0.5, 2, 2, 'z', ['orange', 'purple']);

  return {
    id: 'cargoShip',
    name: 'BARCO DE CARGA',
    halfSize: half,
    environment: 'nightRain',
    isCargoShip: true,
    staticBlocks,
    destructibleBlocks,
    neonStrips,
    ventPanels,
    skyscrapers: [],
    spawns: {
      red: [
        { x: -12.5, y: 0.1, z: 19.2 },
        { x: -4.0, y: 0.1, z: 19.2 },
        { x: 4.0, y: 0.1, z: 19.2 },
        { x: 12.5, y: 0.1, z: 19.2 },
        { x: 18.8, y: 0.1, z: 18.4 },
        { x: -18.8, y: 0.1, z: 18.4 },
      ],
      blue: [
        { x: -12.5, y: 0.1, z: -19.2 },
        { x: -4.0, y: 0.1, z: -19.2 },
        { x: 4.0, y: 0.1, z: -19.2 },
        { x: 12.5, y: 0.1, z: -19.2 },
        { x: 18.8, y: 0.1, z: -18.4 },
        { x: -18.8, y: 0.1, z: -18.4 },
      ],
    },
    ffaSpawns: [
      { x: -18.8, y: 0.1, z: 18.4 },
      { x: 18.8, y: 0.1, z: 18.4 },
      { x: -18.8, y: 0.1, z: -18.4 },
      { x: 18.8, y: 0.1, z: -18.4 },
      { x: 12.6, y: 0.1, z: 4.2 },
      { x: -12.6, y: 0.1, z: -4.2 },
      { x: 0, y: 0.1, z: 19.2 },
      { x: 0, y: 0.1, z: -19.2 },
    ],
    waypoints: [
      { x: 0, y: 3.3, z: 0 },
      { x: 0, y: 0.1, z: 0 },
      { x: 0, y: 0.1, z: 12.4 },
      { x: 0, y: 0.1, z: -12.4 },
      { x: 7.2, y: 0.1, z: 10.6 },
      { x: -7.2, y: 0.1, z: -10.6 },
      { x: 12.6, y: 0.1, z: 4.8 },
      { x: -12.6, y: 0.1, z: 4.8 },
      { x: 12.6, y: 0.1, z: -4.8 },
      { x: -12.6, y: 0.1, z: -4.8 },
      { x: 19.2, y: 0.1, z: 9.2 },
      { x: -19.2, y: 0.1, z: 9.2 },
      { x: 19.2, y: 0.1, z: -9.2 },
      { x: -19.2, y: 0.1, z: -9.2 },
      { x: 0, y: 0.1, z: 5.8 },
      { x: 0, y: 0.1, z: -5.8 },
    ],
  };
}

export function createBrickHouseArena(): ArenaBlueprint {
  const base = createBrickboxArena();
  const half = 22;
  const staticBlocks: ArenaBlockSpec[] = [];
  const destructibleBlocks: DestructibleBrickSpec[] = [];
  const neonStrips: NeonStripSpec[] = [];
  const ventPanels: VentPanelSpec[] = [];

  const add = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: PlasticColorName,
    studs = true,
    decorOnly = false,
  ): void => {
    staticBlocks.push({ x, y, z, w, h, d, color, studs, decorOnly });
  };
  const addNeon = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: NeonStripSpec['color'],
  ): void => {
    neonStrips.push({ x, y, z, w, h, d, color });
  };
  const addWall = (
    sx: number,
    sy: number,
    sz: number,
    cols: number,
    rows: number,
    axis: 'x' | 'z',
    colors: PlasticColorName[],
    hp = 55,
  ): void => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        destructibleBlocks.push({
          x: axis === 'x' ? sx + c : sx,
          y: sy + r,
          z: axis === 'z' ? sz + c : sz,
          size: 1.0,
          hp,
          color: colors[(r + c) % colors.length],
        });
      }
    }
  };

  const skyscrapers = buildSharedPerimeterAndSkyline(half, 4.8, add, addNeon, base.skyscrapers);

  // Garden lawn & brick path zoning slabs (decorOnly)
  add(0, -0.014, 0, 26, 0.035, 22, 'darkGreen', false, true);
  add(0, -0.01, 0, 4.2, 0.04, 42, 'adSand', false, true);
  add(0, -0.01, 0, 42, 0.04, 4.2, 'adSand', false, true);

  // --- Central Playable 2-Story Brick House (x in [-7.2, 7.2], z in [-6.2, 6.2]) ---
  add(0, -0.004, 0, 14.0, 0.04, 12.0, 'woodBrown', false, true);

  // Ground-floor South (z=+5.8) & North (z=-5.8) walls: 3.6m center doorway + open firing windows
  for (const sign of [1, -1] as const) {
    const wz = sign * 5.8;
    const trimCol: PlasticColorName = sign > 0 ? 'red' : 'royalBlue';
    const accentNeon: NeonStripSpec['color'] = sign > 0 ? 'adAmber' : 'adCyanMuted';

    // Corner wall pillars
    add(-6.3, 0, wz, 1.8, 3.0, 0.8, trimCol, false);
    add(6.3, 0, wz, 1.8, 3.0, 0.8, trimCol, false);

    // Left & right window sills (y = 0..1.15) + headers (y = 2.45..3.0) leaving 1.3m tall open window
    for (const wx of [-3.6, 3.6]) {
      add(wx, 0, wz, 3.6, 1.15, 0.8, 'adSand', false);
      add(wx, 1.08, wz, 3.74, 0.14, 0.94, 'woodBrown', false, true);
      add(wx, 2.45, wz, 3.6, 0.55, 0.8, 'orange', false);
    }
    // Doorway lintel trim & warm porch light
    add(0, 2.65, wz, 3.6, 0.35, 0.88, 'woodBrown', false, true);
    addNeon(0, 2.62, wz + sign * 0.46, 3.0, 0.06, 0.06, accentNeon);
  }

  // Ground-floor East (x=+6.8) & West (x=-6.8) walls: 3.6m center doorway
  for (const sign of [1, -1] as const) {
    const wx = sign * 6.8;
    const sideCol: PlasticColorName = sign > 0 ? 'orange' : 'cyan';
    add(wx, 0, 3.6, 0.8, 3.0, 3.6, sideCol, false);
    add(wx, 0, -3.6, 0.8, 3.0, 3.6, sideCol, false);
    add(wx, 0, 3.6, 0.92, 0.32, 3.72, 'adGraphite', false, true);
    add(wx, 0, -3.6, 0.92, 0.32, 3.72, 'adGraphite', false, true);
    ventPanels.push({ x: wx + sign * 0.42, y: 1.25, z: 3.6, w: 0.08, h: 0.7, d: 1.2 });
    ventPanels.push({ x: wx + sign * 0.42, y: 1.25, z: -3.6, w: 0.08, h: 0.7, d: 1.2 });
  }

  // Indoor center tactical island (leaves wide >= 3.8m hallways around all sides!)
  add(0, 0, 0, 2.2, 1.05, 1.8, 'woodBrown', true);
  add(0, 0.98, 0, 2.34, 0.14, 1.94, 'adSand', false, true);

  // 2nd Floor Slab / Wrap-around Balcony (y = 3.0..3.45)
  add(0, 3.0, 0, 14.8, 0.45, 12.8, 'woodBrown', true);
  addNeon(0, 3.22, 6.44, 13.8, 0.06, 0.06, 'adAmber');
  addNeon(0, 3.22, -6.44, 13.8, 0.06, 0.06, 'adCyanMuted');

  // Twin Walkable Exterior Brick Staircases (6 steps x 0.575m = 3.45m < STEP_HEIGHT 0.62m)
  for (let i = 0; i < 6; i++) {
    const h = 0.575 * (i + 1);
    add(8.5, 0, 7.4 - i * 1.1, 2.2, h, 1.15, i % 2 === 0 ? 'orange' : 'yellow', false);
    add(-8.5, 0, -7.4 + i * 1.1, 2.2, h, 1.15, i % 2 === 0 ? 'cyan' : 'lime', false);
  }
  // Elevated side stair landings flush with the 2nd-floor balcony (keep ground doorways clear underneath!)
  add(8.5, 3.0, 0.0, 2.2, 0.45, 2.7, 'orange', true);
  add(-8.5, 3.0, 0.0, 2.2, 0.45, 2.7, 'cyan', true);

  // 2nd Floor Open-Sided Lookout Room (4 corner pillars + N/S balcony parapets)
  for (const [px, pz, col] of [
    [-4.0, 3.2, 'red'],
    [4.0, 3.2, 'red'],
    [-4.0, -3.2, 'royalBlue'],
    [4.0, -3.2, 'royalBlue'],
  ] as [number, number, PlasticColorName][]) {
    add(px, 3.45, pz, 0.85, 2.7, 0.85, col, false);
  }
  add(0, 3.45, 6.05, 8.4, 1.05, 0.4, 'white', true);
  add(0, 3.45, -6.05, 8.4, 1.05, 0.4, 'white', true);

  // Iconic Stepped Red LEGO Gable Roof + Brick Chimney (decorOnly)
  const roofSteps: [number, number, number, PlasticColorName][] = [
    [6.15, 10.2, 0.5, 'red'],
    [6.65, 7.6, 0.5, 'darkRed'],
    [7.15, 5.0, 0.5, 'red'],
    [7.65, 2.4, 0.5, 'orange'],
  ];
  for (const [ry, rd, rh, rcol] of roofSteps) {
    add(0, ry, 0, 11.6, rh, rd, rcol, true, true);
  }
  add(3.6, 6.15, -2.0, 1.3, 2.6, 1.3, 'adConcreteDark', true, true);
  add(3.6, 8.75, -2.0, 1.48, 0.25, 1.48, 'orange', false, true);

  // --- Surrounding Front, Back & Side Yards ---
  // Corner garden sheds
  add(15.2, 0, 11.4, 3.2, 2.7, 3.6, 'orange', true);
  add(15.2, 2.6, 11.4, 3.5, 0.35, 3.9, 'red', false, true);
  add(-15.2, 0, -11.4, 3.2, 2.7, 3.6, 'royalBlue', true);
  add(-15.2, 2.6, -11.4, 3.5, 0.35, 3.9, 'cyan', false, true);

  // Opposite garden hedges & planters
  add(-15.2, 0, 11.4, 3.6, 1.45, 2.0, 'lime', true);
  add(-15.2, 0, 11.4, 3.74, 0.28, 2.14, 'woodBrown', false, true);
  add(15.2, 0, -11.4, 3.6, 1.45, 2.0, 'lime', true);
  add(15.2, 0, -11.4, 3.74, 0.28, 2.14, 'woodBrown', false, true);

  // Mid side-yard hedges
  add(16.2, 0, 0, 2.0, 1.25, 4.4, 'darkGreen', true);
  add(-16.2, 0, 0, 2.0, 1.25, 4.4, 'darkGreen', true);

  // Spawn porch walls (wide 11.6m center spawn exit)
  for (const sx of [-8.2, 8.2]) {
    add(sx, 0, 16.0, 4.8, 2.2, 1.2, 'red', true);
    add(sx, 2.12, 16.0, 4.94, 0.14, 1.34, 'orange', false, true);
    add(sx, 0, -16.0, 4.8, 2.2, 1.2, 'royalBlue', true);
    add(sx, 2.12, -16.0, 4.94, 0.14, 1.34, 'cyan', false, true);
  }

  // --- 72 Destructible Garden & Balcony Brick Walls ---
  addWall(-2.5, 0, 11.2, 6, 2, 'x', ['red', 'orange', 'yellow']);
  addWall(-2.5, 0, -11.2, 6, 2, 'x', ['royalBlue', 'cyan', 'lime']);
  addWall(12.2, 0, -1.5, 4, 2, 'z', ['orange', 'yellow', 'lime']);
  addWall(-12.2, 0, -1.5, 4, 2, 'z', ['purple', 'cyan', 'royalBlue']);
  addWall(14.5, 0, 16.0, 3, 2, 'x', ['red', 'orange', 'yellow']);
  addWall(-16.5, 0, 16.0, 3, 2, 'x', ['orange', 'yellow', 'red']);
  addWall(14.5, 0, -16.0, 3, 2, 'x', ['royalBlue', 'cyan', 'lime']);
  addWall(-16.5, 0, -16.0, 3, 2, 'x', ['cyan', 'lime', 'royalBlue']);
  addWall(-1.5, 3.45, 3.2, 4, 1, 'x', ['yellow', 'orange']);
  addWall(-1.5, 3.45, -3.2, 4, 1, 'x', ['cyan', 'lime']);

  return {
    id: 'brickHouse',
    name: 'CASA CENTRAL',
    halfSize: half,
    environment: 'goldenHour',
    staticBlocks,
    destructibleBlocks,
    neonStrips,
    ventPanels,
    skyscrapers,
    spawns: {
      red: [
        { x: -12.5, y: 0.1, z: 19.0 },
        { x: -4.2, y: 0.1, z: 19.2 },
        { x: 4.2, y: 0.1, z: 19.2 },
        { x: 12.5, y: 0.1, z: 19.0 },
        { x: 18.8, y: 0.1, z: 17.8 },
        { x: -18.8, y: 0.1, z: 17.8 },
      ],
      blue: [
        { x: -12.5, y: 0.1, z: -19.0 },
        { x: -4.2, y: 0.1, z: -19.2 },
        { x: 4.2, y: 0.1, z: -19.2 },
        { x: 12.5, y: 0.1, z: -19.0 },
        { x: 18.8, y: 0.1, z: -17.8 },
        { x: -18.8, y: 0.1, z: -17.8 },
      ],
    },
    ffaSpawns: [
      { x: -18.8, y: 0.1, z: 17.8 },
      { x: 18.8, y: 0.1, z: 17.8 },
      { x: -18.8, y: 0.1, z: -17.8 },
      { x: 18.8, y: 0.1, z: -17.8 },
      { x: 14.0, y: 0.1, z: 4.5 },
      { x: -14.0, y: 0.1, z: -4.5 },
      { x: 0, y: 0.1, z: 19.2 },
      { x: 0, y: 0.1, z: -19.2 },
    ],
    waypoints: [
      { x: 0, y: 3.55, z: 4.6 },
      { x: 0, y: 3.55, z: -4.6 },
      { x: 0, y: 0.1, z: 3.8 },
      { x: 0, y: 0.1, z: -3.8 },
      { x: 4.2, y: 0.1, z: 0 },
      { x: -4.2, y: 0.1, z: 0 },
      { x: 10.6, y: 0.1, z: 8.6 },
      { x: -10.6, y: 0.1, z: -8.6 },
      { x: 10.6, y: 0.1, z: -8.6 },
      { x: -10.6, y: 0.1, z: 8.6 },
      { x: 13.8, y: 0.1, z: 4.8 },
      { x: -13.8, y: 0.1, z: -4.8 },
      { x: 19.2, y: 0.1, z: 0 },
      { x: -19.2, y: 0.1, z: 0 },
      { x: 0, y: 0.1, z: 14.2 },
      { x: 0, y: 0.1, z: -14.2 },
    ],
  };
}

export function createArenaBlueprint(mapId: MapId = 'neonBlocks'): ArenaBlueprint {
  if (mapId === 'cargoShip') return createCargoShipArena();
  if (mapId === 'brickHouse') return createBrickHouseArena();
  return createBrickboxArena();
}
