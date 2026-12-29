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
    subtitle: 'Fuerte central de 2 pisos y flancos amplios',
    tag: 'EQUILIBRADO',
  },
  {
    id: 'industrialRoof',
    name: 'AZOTEA INDUSTRIAL',
    subtitle: 'Torres gemelas de francotirador y puente elevado',
    tag: 'ALTURA · LARGO',
  },
  {
    id: 'warehouseCqb',
    name: 'ALMACÉN CQB',
    subtitle: 'Contenedores tácticos y pasillos rápidos',
    tag: 'CQB · RÁPIDO',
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

export interface ArenaBlueprint {
  id: MapId;
  name: string;
  halfSize: number;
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
  // 4 vibrant modular bunkers (2.8 x 2.8 x 4.4)
  const bunkers: [number, number, PlasticColorName, PlasticColorName, NeonStripSpec['color']][] = [
    [14.6, 8.4, 'orange', 'yellow', 'adAmber'],
    [14.6, -8.4, 'darkGreen', 'lime', 'adCyanMuted'],
    [-14.6, 8.4, 'purple', 'cyan', 'adAmber'],
    [-14.6, -8.4, 'royalBlue', 'cyan', 'adCyanMuted'],
  ];
  for (const [bx, bz, bodyCol, capCol, neonCol] of bunkers) {
    const faceSign = bx > 0 ? -1 : 1;
    add(bx, 0, bz, 2.8, 2.8, 4.4, bodyCol);
    add(bx, 0, bz, 2.94, 0.34, 4.54, 'adGraphite', false, true);
    add(bx, 2.66, bz, 2.94, 0.22, 4.54, capCol, false, true);
    add(bx + faceSign * 1.43, 1.35, bz + (bz > 0 ? 0.5 : -0.5), 0.08, 1.0, 1.9, 'adGlass', false, true);
    addNeon(bx + faceSign * 1.44, 2.48, bz, 0.06, 0.055, 3.6, neonCol);
    addVent(bx + faceSign * 1.42, 1.25, bz + (bz > 0 ? -1.4 : 1.4), 0.08, 0.85, 1.0);
  }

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

export function createIndustrialRoofArena(): ArenaBlueprint {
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
  const addNeon = (x: number, y: number, z: number, w: number, h: number, d: number, color: NeonStripSpec['color']): void => {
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

  const skyscrapers = buildSharedPerimeterAndSkyline(half, 4.6, add, addNeon, base.skyscrapers);

  // Rooftop zoning stripes
  add(0, -0.015, 16, 36, 0.05, 8.0, 'adConcreteDark', false, true);
  add(0, -0.015, -16, 36, 0.05, 8.0, 'adConcreteDark', false, true);
  add(0, 0.018, 12.0, 36, 0.045, 0.24, 'red', false, true);
  add(0, 0.018, -12.0, 36, 0.045, 0.24, 'royalBlue', false, true);

  // Twin elevated sniper/overwatch decks at z = ±8.5, y = 2.75 (2.75m clearance underneath)
  for (const sign of [1, -1] as const) {
    const tz = sign * 8.5;
    const deckColor: PlasticColorName = sign > 0 ? 'orange' : 'cyan';
    const pillarColor: PlasticColorName = sign > 0 ? 'red' : 'royalBlue';
    const neonCol: NeonStripSpec['color'] = sign > 0 ? 'adAmber' : 'adCyanMuted';

    for (const px of [-6.8, 6.8]) {
      add(px, 0, tz, 1.3, 2.75, 4.2, pillarColor);
      add(px, 0, tz, 1.44, 0.28, 4.34, 'adGraphite', false, true);
    }
    add(0, 2.75, tz, 15.0, 0.5, 4.6, deckColor, true);
    addNeon(0, 3.0, tz - sign * 2.34, 13.6, 0.06, 0.06, neonCol);

    // Destructible sniper parapets on each tower
    addWall(-2.5, 3.25, tz - sign * 1.75, 6, 1, 'x', sign > 0 ? ['red', 'orange', 'yellow'] : ['royalBlue', 'cyan', 'lime']);
    // Side cover underneath towers
    add(sign * 13.5, 0, tz * 0.65, 2.6, 1.6, 3.4, 'adSand');
    add(sign * 13.5, 1.5, tz * 0.65, 2.72, 0.16, 3.52, 'adGraphite', false, true);
    ventPanels.push({ x: sign * 12.16, y: 0.7, z: tz * 0.65, w: 0.08, h: 0.6, d: 1.4 });
  }

  // Central skybridge connecting both towers (x in [-2.6, 2.6], z in [-6.2, 6.2], y = 2.75)
  add(0, 2.75, 0, 5.2, 0.45, 12.4, 'adSand', true);
  addNeon(2.64, 2.98, 0, 0.06, 0.05, 11.8, 'adAmber');
  addNeon(-2.64, 2.98, 0, 0.06, 0.05, 11.8, 'adCyanMuted');
  addWall(-2.2, 3.2, 0, 2, 1, 'z', ['yellow', 'orange']);
  addWall(2.2, 3.2, 0, 2, 1, 'z', ['cyan', 'lime']);

  // Accessible 5-step ramps (0.55m each < STEP_HEIGHT 0.62m) reaching z=±8.5 tower sides
  for (let i = 0; i < 5; i++) {
    const h = 0.55 * (i + 1);
    // East ramp rising south -> north onto South tower
    add(9.2, 0, 14.0 - i * 1.15, 2.6, h, 1.2, i % 2 === 0 ? 'orange' : 'yellow', false);
    // West ramp rising north -> south onto North tower
    add(-9.2, 0, -14.0 + i * 1.15, 2.6, h, 1.2, i % 2 === 0 ? 'cyan' : 'lime', false);
    // Opposite outer flank ramps
    add(-9.2, 0, 14.0 - i * 1.15, 2.6, h, 1.2, i % 2 === 0 ? 'red' : 'orange', false);
    add(9.2, 0, -14.0 + i * 1.15, 2.6, h, 1.2, i % 2 === 0 ? 'royalBlue' : 'cyan', false);
  }

  // Ground-level HVAC center cover + destructible cross-lane barricades
  add(0, 0, 0, 3.4, 1.35, 3.4, 'adConcrete');
  add(0, 1.25, 0, 3.55, 0.16, 3.55, 'adGraphite', false, true);
  addWall(-1.5, 0, 14.8, 4, 2, 'x', ['red', 'orange', 'yellow']);
  addWall(-1.5, 0, -14.8, 4, 2, 'x', ['royalBlue', 'cyan', 'lime']);
  addWall(15.5, 0, -2.0, 5, 2, 'z', ['orange', 'yellow', 'lime']);
  addWall(-15.5, 0, -2.0, 5, 2, 'z', ['cyan', 'purple', 'royalBlue']);

  // Tall rooftop perimeter HVAC bunkers in far outer flanks
  for (const [bx, bz, col] of [
    [17.8, 0, 'darkGreen'],
    [-17.8, 0, 'purple'],
  ] as [number, number, PlasticColorName][]) {
    add(bx, 0, bz, 2.8, 2.4, 5.2, col);
    add(bx, 2.28, bz, 2.94, 0.18, 5.34, 'adSand', false, true);
  }

  return {
    id: 'industrialRoof',
    name: 'AZOTEA INDUSTRIAL',
    halfSize: half,
    staticBlocks,
    destructibleBlocks,
    neonStrips,
    ventPanels,
    skyscrapers,
    spawns: {
      red: [
        { x: -13.5, y: 0.1, z: 18.8 },
        { x: -4.2, y: 0.1, z: 19.2 },
        { x: 4.2, y: 0.1, z: 19.2 },
        { x: 13.5, y: 0.1, z: 18.8 },
        { x: 18.6, y: 0.1, z: 16.5 },
        { x: -18.6, y: 0.1, z: 16.5 },
      ],
      blue: [
        { x: -13.5, y: 0.1, z: -18.8 },
        { x: -4.2, y: 0.1, z: -19.2 },
        { x: 4.2, y: 0.1, z: -19.2 },
        { x: 13.5, y: 0.1, z: -18.8 },
        { x: 18.6, y: 0.1, z: -16.5 },
        { x: -18.6, y: 0.1, z: -16.5 },
      ],
    },
    ffaSpawns: [
      { x: -18.5, y: 0.1, z: 17.5 },
      { x: 18.5, y: 0.1, z: 17.5 },
      { x: -18.5, y: 0.1, z: -17.5 },
      { x: 18.5, y: 0.1, z: -17.5 },
      { x: 11.8, y: 0.1, z: 0 },
      { x: -11.8, y: 0.1, z: 0 },
      { x: 0, y: 0.1, z: 19.2 },
      { x: 0, y: 0.1, z: -19.2 },
    ],
    waypoints: [
      { x: 0, y: 3.3, z: 0 },
      { x: 0, y: 3.3, z: 8.5 },
      { x: 0, y: 3.3, z: -8.5 },
      { x: 9.2, y: 0.1, z: 0 },
      { x: -9.2, y: 0.1, z: 0 },
      { x: 0, y: 0.1, z: 12.2 },
      { x: 0, y: 0.1, z: -12.2 },
      { x: 14.0, y: 0.1, z: 11.0 },
      { x: -14.0, y: 0.1, z: 11.0 },
      { x: 14.0, y: 0.1, z: -11.0 },
      { x: -14.0, y: 0.1, z: -11.0 },
      { x: 19.0, y: 0.1, z: 8.5 },
      { x: -19.0, y: 0.1, z: 8.5 },
      { x: 19.0, y: 0.1, z: -8.5 },
      { x: -19.0, y: 0.1, z: -8.5 },
      { x: 0, y: 0.1, z: 4.5 },
    ],
  };
}

export function createWarehouseCqbArena(): ArenaBlueprint {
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
  const addNeon = (x: number, y: number, z: number, w: number, h: number, d: number, color: NeonStripSpec['color']): void => {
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
    hp = 50,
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

  const skyscrapers = buildSharedPerimeterAndSkyline(half, 5.8, add, addNeon, base.skyscrapers);

  // Floor lane markings
  add(0, -0.012, 0, 14, 0.04, 14, 'adConcreteDark', false, true);
  add(0, 0.018, 13.5, 34, 0.045, 0.24, 'red', false, true);
  add(0, 0.018, -13.5, 34, 0.045, 0.24, 'royalBlue', false, true);

  // Central low loading dock (x in [-4, 4], z in [-3.5, 3.5], height 1.65m) with 3-step E/W ramps
  add(0, 0, 0, 8.0, 1.65, 7.0, 'adSand', true);
  addNeon(0, 1.56, 3.55, 7.2, 0.06, 0.06, 'adAmber');
  addNeon(0, 1.56, -3.55, 7.2, 0.06, 0.06, 'adCyanMuted');
  for (let i = 0; i < 3; i++) {
    const h = 0.55 * (i + 1);
    add(7.1 - i * 1.1, 0, 0, 1.15, h, 3.6, i % 2 === 0 ? 'orange' : 'yellow', false);
    add(-7.1 + i * 1.1, 0, 0, 1.15, h, 3.6, i % 2 === 0 ? 'cyan' : 'lime', false);
  }
  addWall(-2.0, 1.65, 2.8, 5, 1, 'x', ['orange', 'yellow', 'red']);
  addWall(-2.0, 1.65, -2.8, 5, 1, 'x', ['royalBlue', 'cyan', 'lime']);

  // 6 staggered shipping containers creating crisp 3-lane CQB firefights (>= 3m clearances)
  const containers: [number, number, number, number, number, PlasticColorName, NeonStripSpec['color']][] = [
    [-12.2, 7.8, 6.2, 2.8, 2.8, 'red', 'adAmber'],
    [12.2, 7.8, 6.2, 2.8, 2.8, 'orange', 'adAmber'],
    [-12.2, -7.8, 6.2, 2.8, 2.8, 'royalBlue', 'adCyanMuted'],
    [12.2, -7.8, 6.2, 2.8, 2.8, 'darkGreen', 'adCyanMuted'],
    [-14.8, 0, 3.0, 2.6, 5.4, 'purple', 'adAmber'],
    [14.8, 0, 3.0, 2.6, 5.4, 'cyan', 'adCyanMuted'],
  ];
  for (const [cx, cz, cw, ch, cd, col, neonCol] of containers) {
    add(cx, 0, cz, cw, ch, cd, col);
    add(cx, 0, cz, cw + 0.14, 0.28, cd + 0.14, 'adGraphite', false, true);
    add(cx, ch - 0.14, cz, cw + 0.14, 0.18, cd + 0.14, 'adSand', false, true);
    addNeon(cx, ch - 0.28, cz + (cz > 0 ? -cd * 0.52 : cd * 0.52), cw * 0.8, 0.055, 0.06, neonCol);
    ventPanels.push({ x: cx, y: 1.1, z: cz + (cz > 0 ? -cd * 0.51 : cd * 0.51), w: 1.4, h: 0.7, d: 0.08 });
  }

  // Spawn shield crates (leaving broad 8m center exit)
  for (const sx of [-6.8, 6.8]) {
    add(sx, 0, 15.2, 4.4, 2.1, 1.3, 'red');
    add(sx, 0, -15.2, 4.4, 2.1, 1.3, 'royalBlue');
  }

  // Destructible crate barricades across all 3 lanes
  addWall(-1.5, 0, 9.6, 4, 2, 'x', ['red', 'orange', 'yellow']);
  addWall(-1.5, 0, -9.6, 4, 2, 'x', ['royalBlue', 'cyan', 'lime']);
  addWall(8.2, 0, 1.2, 4, 2, 'z', ['orange', 'yellow', 'lime']);
  addWall(-8.2, 0, -4.2, 4, 2, 'z', ['purple', 'cyan', 'royalBlue']);
  addWall(17.5, 0, 12.2, 3, 2, 'x', ['red', 'orange']);
  addWall(-19.5, 0, -12.2, 3, 2, 'x', ['royalBlue', 'cyan']);

  return {
    id: 'warehouseCqb',
    name: 'ALMACÉN CQB',
    halfSize: half,
    staticBlocks,
    destructibleBlocks,
    neonStrips,
    ventPanels,
    skyscrapers,
    spawns: {
      red: [
        { x: -11.8, y: 0.1, z: 18.8 },
        { x: -3.6, y: 0.1, z: 19.2 },
        { x: 3.6, y: 0.1, z: 19.2 },
        { x: 11.8, y: 0.1, z: 18.8 },
        { x: 18.6, y: 0.1, z: 17.5 },
        { x: -18.6, y: 0.1, z: 17.5 },
      ],
      blue: [
        { x: -11.8, y: 0.1, z: -18.8 },
        { x: -3.6, y: 0.1, z: -19.2 },
        { x: 3.6, y: 0.1, z: -19.2 },
        { x: 11.8, y: 0.1, z: -18.8 },
        { x: 18.6, y: 0.1, z: -17.5 },
        { x: -18.6, y: 0.1, z: -17.5 },
      ],
    },
    ffaSpawns: [
      { x: -18.6, y: 0.1, z: 17.5 },
      { x: 18.6, y: 0.1, z: 17.5 },
      { x: -18.6, y: 0.1, z: -17.5 },
      { x: 18.6, y: 0.1, z: -17.5 },
      { x: 10.6, y: 0.1, z: 0 },
      { x: -10.6, y: 0.1, z: 0 },
      { x: 0, y: 0.1, z: 19.2 },
      { x: 0, y: 0.1, z: -19.2 },
    ],
    waypoints: [
      { x: 0, y: 1.75, z: 0 },
      { x: 0, y: 0.1, z: 7.2 },
      { x: 0, y: 0.1, z: -7.2 },
      { x: 10.2, y: 0.1, z: 0 },
      { x: -10.2, y: 0.1, z: 0 },
      { x: 18.8, y: 0.1, z: 7.8 },
      { x: -18.8, y: 0.1, z: 7.8 },
      { x: 18.8, y: 0.1, z: -7.8 },
      { x: -18.8, y: 0.1, z: -7.8 },
      { x: 6.5, y: 0.1, z: 11.2 },
      { x: -6.5, y: 0.1, z: 11.2 },
      { x: 6.5, y: 0.1, z: -11.2 },
      { x: -6.5, y: 0.1, z: -11.2 },
      { x: 0, y: 0.1, z: 15.0 },
      { x: 0, y: 0.1, z: -15.0 },
      { x: 18.8, y: 0.1, z: 0 },
    ],
  };
}

export function createArenaBlueprint(mapId: MapId = 'neonBlocks'): ArenaBlueprint {
  if (mapId === 'industrialRoof') return createIndustrialRoofArena();
  if (mapId === 'warehouseCqb') return createWarehouseCqbArena();
  return createBrickboxArena();
}
