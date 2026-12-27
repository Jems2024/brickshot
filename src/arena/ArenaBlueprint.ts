import type { PlasticColorName, TeamId, Vec3 } from '../core/Types.ts';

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
  const half = 19;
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

  // --- Giant tactical perimeter walls (Red South +Z, Blue North -Z) ---
  const wallH = 5.4;
  add(0, 0, half + 0.8, half * 2 + 3.2, wallH, 1.6, 'slate', true);
  add(0, 0, -half - 0.8, half * 2 + 3.2, wallH, 1.6, 'slate', true);
  add(half + 0.8, 0, 0, 1.6, wallH, half * 2 + 1.6, 'gunmetal', true);
  add(-half - 0.8, 0, 0, 1.6, wallH, half * 2 + 1.6, 'gunmetal', true);

  // Colored structural parapet caps & glowing neon horizon bands.
  add(0, wallH, half + 0.8, half * 2 + 3.2, 0.55, 1.8, 'red');
  add(0, wallH, -half - 0.8, half * 2 + 3.2, 0.55, 1.8, 'darkBlue');
  add(half + 0.8, wallH, 0, 1.8, 0.55, half * 2 + 1.6, 'darkGreen');
  add(-half - 0.8, wallH, 0, 1.8, 0.55, half * 2 + 1.6, 'orange');

  addNeon(0, wallH - 0.15, half - 0.02, half * 2 - 2, 0.12, 0.1, 'neonOrange');
  addNeon(0, wallH - 0.15, -half + 0.02, half * 2 - 2, 0.12, 0.1, 'neonCyan');
  addNeon(half - 0.02, wallH - 0.15, 0, 0.1, 0.12, half * 2 - 2, 'neonCyan');
  addNeon(-half + 0.02, wallH - 0.15, 0, 0.1, 0.12, half * 2 - 2, 'neonOrange');

  addNeon(0, 0.2, half - 0.02, half * 2 - 4, 0.09, 0.1, 'neonOrange');
  addNeon(0, 0.2, -half + 0.02, half * 2 - 4, 0.09, 0.1, 'neonCyan');
  addNeon(half - 0.02, 0.2, 0, 0.1, 0.09, half * 2 - 4, 'neonMagenta');
  addNeon(-half + 0.02, 0.2, 0, 0.1, 0.09, half * 2 - 4, 'neonMagenta');

  // --- Baseplate spawn zone subtle team trim pads (decorOnly) ---
  add(0, -0.02, 13.5, 22, 0.06, 9.5, 'slate', false, true);
  add(0, -0.02, -13.5, 22, 0.06, 9.5, 'slate', false, true);
  add(0, -0.01, 0, 10, 0.06, 10, 'gunmetal', false, true);
  addNeon(0, 0.03, 8.7, 22, 0.04, 0.14, 'neonOrange');
  addNeon(0, 0.03, -8.7, 22, 0.04, 0.14, 'neonCyan');
  addNeon(5.0, 0.03, 0, 0.14, 0.04, 10, 'neonCyan');
  addNeon(-5.0, 0.03, 0, 0.14, 0.04, 10, 'neonOrange');

  // --- Central 2-Story Cyber Fort ("The Stack") ---
  add(-3.6, 0, -2.6, 1.6, 2.2, 1.6, 'orange');
  add(3.6, 0, -2.6, 1.6, 2.2, 1.6, 'orange');
  add(-3.6, 0, 2.6, 1.6, 2.2, 1.6, 'yellow');
  add(3.6, 0, 2.6, 1.6, 2.2, 1.6, 'yellow');

  // Glowing pillar strips.
  addNeon(-3.6, 1.1, -1.78, 0.12, 1.6, 0.08, 'neonOrange');
  addNeon(3.6, 1.1, -1.78, 0.12, 1.6, 0.08, 'neonOrange');
  addNeon(-3.6, 1.1, 1.78, 0.12, 1.6, 0.08, 'neonCyan');
  addNeon(3.6, 1.1, 1.78, 0.12, 1.6, 0.08, 'neonCyan');

  // Upper deck slab (y = 2.2..2.75).
  add(0, 2.2, 0, 9.0, 0.55, 7.0, 'slate', true);
  addNeon(0, 2.48, 3.52, 8.8, 0.1, 0.09, 'neonOrange');
  addNeon(0, 2.48, -3.52, 8.8, 0.1, 0.09, 'neonCyan');
  addNeon(4.52, 2.48, 0, 0.09, 0.1, 6.8, 'neonCyan');
  addNeon(-4.52, 2.48, 0, 0.09, 0.1, 6.8, 'neonOrange');

  // Stepped composite ramps on East (+X) and West (-X).
  const stepCount = 5;
  for (let i = 0; i < stepCount; i++) {
    const stepH = 0.55 * (i + 1);
    const sx = 4.5 + (stepCount - i) * 1.1;
    add(sx, 0, 0, 1.15, stepH, 3.2, i % 2 === 0 ? 'gunmetal' : 'cyan', false);
    add(-sx, 0, 0, 1.15, stepH, 3.2, i % 2 === 0 ? 'gunmetal' : 'orange', false);
  }

  // Destructible brick parapet walls on the central fort deck.
  addWallOfBricks(-2.5, 2.75, 3.0, 6, 2, 'x', ['yellow', 'orange'], 1.0, 55);
  addWallOfBricks(-2.5, 2.75, -3.0, 6, 2, 'x', ['cyan', 'lime'], 1.0, 55);

  // --- Red (South, +Z) & Blue (North, -Z) Spawn Protective L-Walls ---
  // NOTE: NW L-Wall (-5.5, -12.2) upgraded to Paso 3.0 Art-Direction vertical slice.
  add(-5.5, 0, 12.2, 6.2, 2.5, 1.2, 'red');
  add(5.5, 0, 12.2, 6.2, 2.5, 1.2, 'red');
  add(-5.5, 0, -12.2, 6.2, 2.5, 1.2, 'adConcrete');
  add(-5.5, 0, -12.2, 6.32, 0.42, 1.32, 'adGraphite', false, true);
  add(-5.5, 2.48, -12.2, 6.36, 0.16, 1.36, 'adSand', false, true);
  add(5.5, 0, -12.2, 6.2, 2.5, 1.2, 'darkBlue');

  addNeon(-5.5, 2.15, 11.56, 5.4, 0.1, 0.08, 'neonOrange');
  addNeon(5.5, 2.15, 11.56, 5.4, 0.1, 0.08, 'neonOrange');
  addNeon(-5.5, 2.18, -11.56, 4.8, 0.06, 0.06, 'adAmber');
  addNeon(5.5, 2.15, -11.56, 5.4, 0.1, 0.08, 'neonCyan');

  // --- Paso 3.0 Art-Direction Vertical Slice: NW Corner (x in [-19..-3], z in [-19..-3]) ---
  // Desaturated architectural floor slab, concrete curbs, pilasters & smoked glass parapet.
  add(-11.2, -0.015, -11.2, 15.4, 0.05, 15.4, 'adConcreteDark', false, true);
  add(-11.2, 0.02, -3.55, 15.4, 0.06, 0.22, 'adSand', false, true);
  add(-3.55, 0.02, -11.2, 0.22, 0.06, 15.4, 'adSand', false, true);
  addNeon(-11.2, 0.055, -3.72, 14.8, 0.025, 0.08, 'adAmber');
  // NW inner wall cladding & graphite pilasters framing the backlit Golden Hour skyline.
  add(-11.2, 0, -18.92, 15.6, 5.4, 0.24, 'adConcreteDark', false, true);
  add(-18.92, 0, -11.2, 0.24, 5.4, 15.6, 'adConcreteDark', false, true);
  add(-11.2, 5.4, -18.92, 15.8, 0.56, 0.58, 'adSand', false, true);
  add(-18.92, 5.4, -11.2, 0.58, 0.56, 15.8, 'adSand', false, true);
  add(-15.6, 0, -18.78, 0.72, 5.45, 0.36, 'adGraphite', false, true);
  add(-9.8, 0, -18.78, 0.72, 5.45, 0.36, 'adGraphite', false, true);
  add(-4.2, 0, -18.78, 0.72, 5.45, 0.36, 'adGraphite', false, true);
  add(-18.78, 0, -15.6, 0.36, 5.45, 0.72, 'adGraphite', false, true);
  add(-18.78, 0, -9.8, 0.36, 5.45, 0.72, 'adGraphite', false, true);
  add(-18.78, 0, -4.2, 0.36, 5.45, 0.72, 'adGraphite', false, true);
  // Smoked architectural glass parapet panels along NW corner rim.
  add(-12.7, 5.96, -18.9, 5.2, 0.85, 0.14, 'adGlass', false, true);
  add(-7.0, 5.96, -18.9, 5.0, 0.85, 0.14, 'adGlass', false, true);
  add(-18.9, 5.96, -12.7, 0.14, 0.85, 5.2, 'adGlass', false, true);
  add(-18.9, 5.96, -7.0, 0.14, 0.85, 5.0, 'adGlass', false, true);
  // Single muted cyan perimeter rim accent strictly inside NW corner.
  addNeon(-12.7, 5.38, -18.74, 5.2, 0.06, 0.06, 'adCyanMuted');

  addVent(-5.5, 0.8, 11.58, 1.6, 0.7, 0.08);
  addVent(5.5, 0.8, 11.58, 1.6, 0.7, 0.08);
  addVent(-5.5, 0.8, -11.58, 1.6, 0.7, 0.08);
  addVent(5.5, 0.8, -11.58, 1.6, 0.7, 0.08);

  // Low front head-glitch cover blocks between spawn walls.
  add(0, 0, 10.6, 3.6, 1.15, 1.0, 'orange');
  add(0, 0, -10.6, 3.6, 1.15, 1.0, 'cyan');
  addNeon(0, 0.96, 10.08, 3.1, 0.09, 0.08, 'neonOrange');
  addNeon(0, 0.96, -10.08, 3.1, 0.09, 0.08, 'neonCyan');

  // --- East & West Flank Container Stacks (matching Panels 01 & 03) ---
  // East lane (+X)
  add(12.2, 0, 7.2, 2.4, 3.0, 5.2, 'darkGreen');
  add(12.2, 0, -7.2, 2.4, 3.0, 5.2, 'purple');
  add(15.8, 0, 0, 2.2, 1.15, 4.4, 'orange');
  add(13.8, 0, 3.8, 1.4, 0.55, 1.4, 'lime');
  add(13.8, 0, -3.8, 1.4, 0.55, 1.4, 'yellow');

  addNeon(10.98, 2.55, 7.2, 0.08, 0.1, 4.4, 'neonCyan');
  addNeon(10.98, 0.35, 7.2, 0.08, 0.09, 4.4, 'neonCyan');
  addNeon(10.98, 2.55, -7.2, 0.08, 0.1, 4.4, 'neonMagenta');
  addNeon(10.98, 0.35, -7.2, 0.08, 0.09, 4.4, 'neonMagenta');
  addNeon(14.68, 0.92, 0, 0.08, 0.09, 3.8, 'neonOrange');
  addVent(10.98, 1.35, 5.6, 0.08, 0.9, 1.1);
  addVent(10.98, 1.35, -5.6, 0.08, 0.9, 1.1);

  // West lane (-X) — NW monolith & step upgraded to Paso 3.0 Art-Direction palette
  add(-12.2, 0, 7.2, 2.4, 3.0, 5.2, 'darkBlue');
  add(-12.2, 0, -7.2, 2.4, 3.0, 5.2, 'adGraphite');
  add(-12.2, 2.74, -7.2, 2.54, 0.34, 5.34, 'adSand', false, true);
  add(-10.97, 1.4, -5.8, 0.08, 1.1, 2.0, 'adGlass', false, true);
  add(-15.8, 0, 0, 2.2, 1.15, 4.4, 'darkGreen');
  add(-13.8, 0, 3.8, 1.4, 0.55, 1.4, 'yellow');
  add(-13.8, 0, -3.8, 1.4, 0.55, 1.4, 'adSand');

  addNeon(-10.98, 2.55, 7.2, 0.08, 0.1, 4.4, 'neonCyan');
  addNeon(-10.98, 0.35, 7.2, 0.08, 0.09, 4.4, 'neonCyan');
  addNeon(-10.96, 2.55, -7.2, 0.06, 0.055, 4.2, 'adCyanMuted');
  addNeon(-14.68, 0.92, 0, 0.08, 0.09, 3.8, 'neonCyan');
  addVent(-10.98, 1.35, 5.6, 0.08, 0.9, 1.1);
  addVent(-10.98, 1.35, -5.6, 0.08, 0.9, 1.1);

  // Mid diagonal corner blocks for close peek battles (NW upgraded to Art Direction).
  add(7.4, 0, 7.4, 2.2, 2.0, 2.2, 'red');
  add(-7.4, 0, 7.4, 2.2, 2.0, 2.2, 'darkGreen');
  add(7.4, 0, -7.4, 2.2, 2.0, 2.2, 'orange');
  add(-7.4, 0, -7.4, 2.2, 2.0, 2.2, 'adConcreteDark');
  add(-7.4, 1.92, -7.4, 2.34, 0.16, 2.34, 'adSand', false, true);

  addNeon(7.4, 1.72, 6.28, 1.9, 0.09, 0.08, 'neonOrange');
  addNeon(-7.4, 1.72, 6.28, 1.9, 0.09, 0.08, 'neonCyan');
  addNeon(7.4, 1.72, -6.28, 1.9, 0.09, 0.08, 'neonOrange');
  addNeon(-7.4, 1.72, -6.28, 1.4, 0.055, 0.06, 'adAmber');

  addVent(6.28, 0.72, 7.4, 0.08, 0.65, 0.85);
  addVent(-6.28, 0.72, 7.4, 0.08, 0.65, 0.85);
  addVent(6.28, 0.72, -7.4, 0.08, 0.65, 0.85);
  addVent(-6.28, 0.72, -7.4, 0.08, 0.65, 0.85);

  // Corner structural vents on perimeter walls.
  addVent(-12, 2.0, half - 0.02, 2.4, 1.2, 0.08);
  addVent(12, 2.0, half - 0.02, 2.4, 1.2, 0.08);
  addVent(-12, 2.0, -half + 0.02, 2.4, 1.2, 0.08);
  addVent(12, 2.0, -half + 0.02, 2.4, 1.2, 0.08);
  addVent(half - 0.02, 2.0, -10, 0.08, 1.2, 2.4);
  addVent(half - 0.02, 2.0, 10, 0.08, 1.2, 2.4);
  addVent(-half + 0.02, 2.0, -10, 0.08, 1.2, 2.4);
  addVent(-half + 0.02, 2.0, 10, 0.08, 1.2, 2.4);

  // --- Destructible Cover Barricades (~76 bricks total!) ---
  addWallOfBricks(-1.0, 0, 5.2, 3, 2, 'x', ['red', 'orange', 'yellow'], 1.0, 60);
  addWallOfBricks(-1.0, 0, -5.2, 3, 2, 'x', ['cyan', 'darkBlue', 'lime'], 1.0, 60);

  addWallOfBricks(12.2, 0, -1.5, 4, 2, 'z', ['purple', 'cyan'], 1.0, 55);
  addWallOfBricks(-12.2, 0, -1.5, 4, 2, 'z', ['adConcreteDark', 'adSand', 'adAmber'], 1.0, 55);

  addWallOfBricks(8.5, 0, 12.2, 3, 2, 'x', ['orange', 'red'], 1.0, 50);
  addWallOfBricks(-10.5, 0, 12.2, 3, 2, 'x', ['yellow', 'orange'], 1.0, 50);
  addWallOfBricks(8.5, 0, -12.2, 3, 2, 'x', ['cyan', 'darkBlue'], 1.0, 50);
  addWallOfBricks(-10.5, 0, -12.2, 3, 2, 'x', ['adConcrete', 'adSand', 'adGraphite'], 1.0, 50);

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
    name: 'BRICKBOX CYBER',
    halfSize: half,
    staticBlocks,
    destructibleBlocks,
    neonStrips,
    ventPanels,
    skyscrapers,
    spawns: {
      red: [
        { x: -10, y: 0.1, z: 16.0 },
        { x: -3.5, y: 0.1, z: 16.4 },
        { x: 3.5, y: 0.1, z: 16.4 },
        { x: 10, y: 0.1, z: 16.0 },
        { x: 15.5, y: 0.1, z: 13.5 },
        { x: -15.5, y: 0.1, z: 13.5 },
      ],
      blue: [
        { x: -10, y: 0.1, z: -16.0 },
        { x: -3.5, y: 0.1, z: -16.4 },
        { x: 3.5, y: 0.1, z: -16.4 },
        { x: 10, y: 0.1, z: -16.0 },
        { x: 15.5, y: 0.1, z: -13.5 },
        { x: -15.5, y: 0.1, z: -13.5 },
      ],
    },
    ffaSpawns: [
      { x: -14, y: 0.1, z: 15 },
      { x: 14, y: 0.1, z: 15 },
      { x: -14, y: 0.1, z: -15 },
      { x: 14, y: 0.1, z: -15 },
      { x: 15.5, y: 0.1, z: 0 },
      { x: -15.5, y: 0.1, z: 0 },
      { x: 0, y: 0.1, z: 15.8 },
      { x: 0, y: 0.1, z: -15.8 },
    ],
    waypoints: [
      { x: 0, y: 2.8, z: 0 },
      { x: 0, y: 0.1, z: 0 },
      { x: 8.5, y: 0.1, z: 0 },
      { x: -8.5, y: 0.1, z: 0 },
      { x: 15.2, y: 0.1, z: 6.5 },
      { x: 15.2, y: 0.1, z: -6.5 },
      { x: -15.2, y: 0.1, z: 6.5 },
      { x: -15.2, y: 0.1, z: -6.5 },
      { x: 5.5, y: 0.1, z: 9.2 },
      { x: -5.5, y: 0.1, z: 9.2 },
      { x: 5.5, y: 0.1, z: -9.2 },
      { x: -5.5, y: 0.1, z: -9.2 },
      { x: 0, y: 0.1, z: 14.5 },
      { x: 0, y: 0.1, z: -14.5 },
    ],
  };
}
