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
  color: 'neonCyan' | 'neonOrange' | 'neonMagenta' | 'energyGold';
}

export interface VentPanelSpec {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export interface SkyscraperSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  neonColor: 'neonCyan' | 'neonOrange' | 'neonMagenta';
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
  add(-5.5, 0, 12.2, 6.2, 2.5, 1.2, 'red');
  add(5.5, 0, 12.2, 6.2, 2.5, 1.2, 'red');
  add(-5.5, 0, -12.2, 6.2, 2.5, 1.2, 'darkBlue');
  add(5.5, 0, -12.2, 6.2, 2.5, 1.2, 'darkBlue');

  addNeon(-5.5, 2.15, 11.56, 5.4, 0.1, 0.08, 'neonOrange');
  addNeon(5.5, 2.15, 11.56, 5.4, 0.1, 0.08, 'neonOrange');
  addNeon(-5.5, 2.15, -11.56, 5.4, 0.1, 0.08, 'neonCyan');
  addNeon(5.5, 2.15, -11.56, 5.4, 0.1, 0.08, 'neonCyan');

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

  // West lane (-X)
  add(-12.2, 0, 7.2, 2.4, 3.0, 5.2, 'darkBlue');
  add(-12.2, 0, -7.2, 2.4, 3.0, 5.2, 'orange');
  add(-15.8, 0, 0, 2.2, 1.15, 4.4, 'darkGreen');
  add(-13.8, 0, 3.8, 1.4, 0.55, 1.4, 'yellow');
  add(-13.8, 0, -3.8, 1.4, 0.55, 1.4, 'purple');

  addNeon(-10.98, 2.55, 7.2, 0.08, 0.1, 4.4, 'neonCyan');
  addNeon(-10.98, 0.35, 7.2, 0.08, 0.09, 4.4, 'neonCyan');
  addNeon(-10.98, 2.55, -7.2, 0.08, 0.1, 4.4, 'neonOrange');
  addNeon(-10.98, 0.35, -7.2, 0.08, 0.09, 4.4, 'neonOrange');
  addNeon(-14.68, 0.92, 0, 0.08, 0.09, 3.8, 'neonCyan');
  addVent(-10.98, 1.35, 5.6, 0.08, 0.9, 1.1);
  addVent(-10.98, 1.35, -5.6, 0.08, 0.9, 1.1);

  // Mid diagonal corner blocks for close peek battles (like Panel 03).
  add(7.4, 0, 7.4, 2.2, 2.0, 2.2, 'red');
  add(-7.4, 0, 7.4, 2.2, 2.0, 2.2, 'darkGreen');
  add(7.4, 0, -7.4, 2.2, 2.0, 2.2, 'orange');
  add(-7.4, 0, -7.4, 2.2, 2.0, 2.2, 'darkBlue');

  addNeon(7.4, 1.72, 6.28, 1.9, 0.09, 0.08, 'neonOrange');
  addNeon(-7.4, 1.72, 6.28, 1.9, 0.09, 0.08, 'neonCyan');
  addNeon(7.4, 1.72, -6.28, 1.9, 0.09, 0.08, 'neonOrange');
  addNeon(-7.4, 1.72, -6.28, 1.9, 0.09, 0.08, 'neonCyan');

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
  addWallOfBricks(-12.2, 0, -1.5, 4, 2, 'z', ['lime', 'yellow'], 1.0, 55);

  addWallOfBricks(8.5, 0, 12.2, 3, 2, 'x', ['orange', 'red'], 1.0, 50);
  addWallOfBricks(-10.5, 0, 12.2, 3, 2, 'x', ['yellow', 'orange'], 1.0, 50);
  addWallOfBricks(8.5, 0, -12.2, 3, 2, 'x', ['cyan', 'darkBlue'], 1.0, 50);
  addWallOfBricks(-10.5, 0, -12.2, 3, 2, 'x', ['darkGreen', 'lime'], 1.0, 50);

  // --- Towering Cyberpunk Neon Skyscrapers surrounding the arena ---
  const skyscrapers: SkyscraperSpec[] = [
    // North skyline (-Z)
    { x: -34, z: -34, w: 11, h: 48, d: 10, neonColor: 'neonCyan' },
    { x: -18, z: -38, w: 9, h: 32, d: 9, neonColor: 'neonMagenta' },
    { x: -3, z: -42, w: 12, h: 56, d: 10, neonColor: 'neonCyan' },
    { x: 14, z: -37, w: 10, h: 42, d: 9, neonColor: 'neonOrange' },
    { x: 30, z: -33, w: 12, h: 52, d: 11, neonColor: 'neonMagenta' },
    // East skyline (+X)
    { x: 38, z: -15, w: 10, h: 38, d: 10, neonColor: 'neonCyan' },
    { x: 42, z: 2, w: 12, h: 54, d: 11, neonColor: 'neonOrange' },
    { x: 36, z: 18, w: 9, h: 34, d: 9, neonColor: 'neonMagenta' },
    { x: 49, z: -30, w: 11, h: 44, d: 11, neonColor: 'neonCyan' },
    { x: 48, z: 26, w: 12, h: 46, d: 10, neonColor: 'neonCyan' },
    // South skyline (+Z)
    { x: 30, z: 36, w: 10, h: 40, d: 10, neonColor: 'neonOrange' },
    { x: 12, z: 40, w: 12, h: 50, d: 10, neonColor: 'neonCyan' },
    { x: -6, z: 44, w: 10, h: 35, d: 9, neonColor: 'neonMagenta' },
    { x: -22, z: 39, w: 11, h: 58, d: 11, neonColor: 'neonOrange' },
    { x: -35, z: 32, w: 10, h: 42, d: 10, neonColor: 'neonCyan' },
    // West skyline (-X)
    { x: -40, z: 14, w: 11, h: 46, d: 10, neonColor: 'neonMagenta' },
    { x: -43, z: -4, w: 12, h: 55, d: 11, neonColor: 'neonOrange' },
    { x: -37, z: -20, w: 9, h: 36, d: 9, neonColor: 'neonCyan' },
    { x: -50, z: 24, w: 12, h: 48, d: 12, neonColor: 'neonCyan' },
    { x: -50, z: -34, w: 11, h: 52, d: 11, neonColor: 'neonMagenta' },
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
