import type { BrickSpec } from '../bricks/BrickBuilder.ts';
import type { BrickPartGroup, PlasticColorName } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';

// Low relief injection-molded inserts. All dimensions in the original stud grid.
// Keep the sight channel clear, and attach inserts to the moving part they belong to.
export function finishWeapon(bp: WeaponBlueprint): WeaponBlueprint {
  const tiles: BrickSpec[] = [];
  let group: BrickPartGroup = 'base';
  function tile(
    color: PlasticColorName,
    gx: number,
    y: number,
    gz: number,
    sx: number,
    height: number,
    sz: number,
    rx = 0,
  ) {
    tiles.push({ kind: 'trim', color, gx, y, gz, sx, height, sz, rx, partGroup: group });
  }
  function sides(
    color: PlasticColorName,
    x: number,
    y: number,
    z: number,
    h: number,
    l: number,
    thickness = 0.085,
    rx = 0,
  ) {
    for (const sign of [-1, 1]) tile(color, sign * x, y, z, thickness, h, l, rx);
  }
  function panel(x: number, y: number, z: number, length: number, accent: PlasticColorName) {
    sides('gunmetal', x, y, z, 0.58, length);
    sides('carbon', x + 0.047, y + 0.105, z, 0.34, length - 0.22, 0.058);
    sides(accent, x + 0.085, y + 0.16, z + length * 0.27, 0.21, length * 0.24, 0.046);
    for (const k of [-0.32, -0.17, -0.02])
      sides('chrome', x + 0.085, y + 0.15, z + length * k, 0.23, 0.09, 0.04, -0.22);
  }
  function rear(y: number, z: number, accent: PlasticColorName) {
    tile('gunmetal', 0, y, z, 1.88, 0.18, 0.72);
    for (const sign of [-1, 1]) {
      tile('carbon', sign * 0.66, y + 0.13, z, 0.48, 0.41, 0.67);
      tile(accent, sign * 0.61, y + 0.28, z + 0.335, 0.23, 0.15, 0.046);
    }
  }
  function fore(y: number, z: number) {
    tile('gunmetal', 0, y, z, 0.43, 0.28, 0.44);
    tile('yellow', 0, y + 0.12, z + 0.21, 0.17, 0.14, 0.065);
  }
  function ribs(x: number, y: number, z: number, n: number, spacing: number, height: number) {
    for (let i = 0; i < n; i++) sides('carbon', x, y, z + i * spacing, height, 0.14, 0.12, -0.14);
  }
  function boxMag(x: number, y: number, z: number, h: number, length: number, accent: PlasticColorName, angle = 0) {
    group = 'magazine';
    sides('gunmetal', x, y, z, h, length * 0.69, 0.09, angle);
    sides(accent, x + 0.05, y + 0.1, z, 0.16, length * 0.48, 0.045, angle);
    for (const i of [-1, 0, 1])
      sides('chrome', x + 0.055, y + h * 0.39, z + i * 0.19, h * 0.43, 0.065, 0.04, angle);
    tile('carbon', 0, y - 0.12, z, x * 2 + 0.16, 0.23, length + 0.08, angle);
  }
  function shroud(z: number, y: number, w: number) {
    tile('carbon', 0, y - w * 0.5, z, w, w, 0.28);
    tile('gunmetal', 0, y - w * 0.38, z - 0.15, w * 0.76, w * 0.76, 0.13);
    tile('carbon', 0, y - w * 0.24, z - 0.23, w * 0.48, w * 0.48, 0.08);
  }
  switch (bp.id) {
    case 'snap9':
      group = 'slide';
      rear(0.93, 0.21, 'white');
      ribs(1, 0.07, -1.47, 5, 0.36, 0.55);
      sides('gunmetal', 1, 0.1, -3.68, 0.37, 2.94);
      sides('yellow', 1.05, 0.17, -2.8, 0.14, 0.71, 0.04);
      tile('gunmetal', 0, -0.11, -2.34, 2.08, 0.16, 5.75);
      group = 'base';
      fore(1.19, -6.55);
      sides('carbon', 1, -1.94, -0.44, 1.32, 1.22);
      sides('darkGray', 1.06, -1.79, -0.44, 1, 1, 0.05);
      boxMag(1, -3.44, -0.45, 0.84, 2, 'yellow');
      break;
    case 'eagle50':
      group = 'slide';
      ribs(1.05, 0.15, -1.07, 5, 0.3, 0.81);
      panel(1, 0.2, -4.65, 4.55, 'orange');
      for (const s of [-1, 1]) tile('white', 0.68 * s, 1.24, 0.26, 0.23, 0.16, 0.06);
      group = 'base';
      fore(1.56, -8.3);
      panel(1.02, -2.93, -0.33, 1.51, 'orange');
      ribs(1.02, -3.64, -1.02, 4, 0.39, 0.45);
      boxMag(1.03, -4.6, -0.02, 0.52, 2.38, 'orange');
      break;
    case 'brickP90':
      panel(1.06, -0.6, 1.32, 3.98, 'yellow');
      ribs(1.06, -1.43, 2.36, 5, 0.31, 0.52);
      sides('cyan', 0.75, 1.61, -2.93, 0.19, 0.09, 0.17);
      group = 'bolt';
      tile('gunmetal', -1.11, 0.04, -4.95, 0.36, 0.33, 0.62);
      group = 'magazine';
      sides('carbon', 0.95, 0.49, 0.95, 0.18, 5.74);
      for (const z of [-1.76, 3.52]) tile('gunmetal', 0, 0.51, z, 1.98, 0.61, 0.41);
      for (let i = 0; i < 8; i++) sides('sand', 0.95, 0.71, -1.23 + i * 0.59, 0.28, 0.19, 0.064, 0.24);
      break;
    case 'brickPump12':
      rear(0.96, 1.83, 'white');
      fore(1.1, -9);
      panel(1.03, -0.35, -0.28, 3.15, 'orange');
      sides('gunmetal', 0.88, -0.02, -5.27, 0.42, 5.81);
      sides('red', 0.94, 0.09, -6.91, 0.17, 1.87, 0.05);
      shroud(-9.57, 0.22, 0.85);
      group = 'pump';
      ribs(1.2, -1.23, -6.53, 7, 0.42, 0.85);
      break;
    case 'auto12':
      rear(1.93, 0.86, 'red');
      fore(2.07, -6.85);
      ribs(1.13, -0.39, -6.62, 6, 0.58, 0.96);
      panel(1.08, -0.26, -0.32, 3.48, 'red');
      shroud(-9.44, -0.1, 1.18);
      group = 'magazine';
      for (const sign of [-1, 1]) {
        tile('carbon', 0, -4.33, -2.25 + sign * 0.94, 3.04, 3.04, 0.16);
        tile('darkGray', 0, -4.1, -2.25 + sign * 1.04, 2.55, 2.55, 0.09);
        tile('red', 0, -3.45, -2.25 + sign * 1.11, 1.26, 1.26, 0.08);
        tile('gunmetal', 0, -3.16, -2.25 + sign * 1.16, 0.68, 0.68, 0.09);
      }
      sides('red', 2.14, -3.07, -2.25, 0.42, 1.73);
      break;
    case 'brick8Rail':
      rear(1.91, -0.15, 'cyan');
      fore(2.01, -7.15);
      panel(1.03, -0.27, -0.8, 3.2, 'yellow');
      sides('gunmetal', 1.045, 0.52, -3.65, 0.42, 8.35);
      sides('cyan', 1.1, 0.62, -6.44, 0.19, 2.29, 0.052);
      panel(0.92, 0.07, 4.49, 3.16, 'cyan');
      tile('carbon', 0, -2.17, 6.23, 1.88, 3.13, 0.37);
      shroud(-9.96, -0.19, 1.29);
      boxMag(0.82, -5.44, -2.6, 2.51, 1.51, 'cyan', 0.29);
      break;
    case 'ak47':
      rear(1.04, -1.48, 'sand');
      fore(1.91, -9.85);
      panel(1.02, -0.88, -0.35, 4.69, 'orange');
      ribs(1.05, -0.4, -5.84, 4, 0.48, 0.78);
      sides('gunmetal', 1.05, -0.94, -3.48, 1.69, 0.45);
      sides('orange', 0.93, -0.61, 4.85, 0.21, 2.91);
      shroud(-10.92, 0.01, 0.95);
      boxMag(0.85, -5.56, -3.04, 2.82, 1.65, 'orange', 0.41);
      break;
    case 'arcBlaster':
      panel(1.03, -0.44, -1.12, 3.95, 'yellow');
      sides('gunmetal', 1.03, 0.54, -3.1, 0.35, 8.39);
      sides('cyan', 1.09, 0.61, -3.6, 0.15, 4.22, 0.045);
      ribs(0.84, -0.53, 2.89, 5, 0.42, 0.58);
      shroud(-8.81, -0.08, 1.08);
      boxMag(0.85, -5.38, -3.31, 2.48, 1.41, 'yellow', 0.34);
      break;
    case 'boltAwp':
    case 'block50Cal': {
      const heavy = bp.id === 'block50Cal';
      const accent = heavy ? 'red' : 'yellow';
      const back = heavy ? 2.77 : 2.08;
      const cy = heavy ? 2.34 : 2.23;
      const edge = heavy ? 0.92 : 0.86;
      // Stacked square ocular bezel, focus bands and a stepped side dial.
      for (const sign of [-1, 1]) {
        tile('carbon', sign * (edge - 0.105), cy - 0.8, back, 0.21, 1.6, 0.38);
        tile('gunmetal', 0, cy + sign * 0.73 - 0.09, back, edge * 2, 0.18, 0.4);
        tile(accent, sign * (edge - 0.105), cy - 0.07, back + 0.2, 0.13, 0.14, 0.05);
      }
      tile('gunmetal', -0.94, cy - 0.34, -0.67, 0.61, 0.72, 0.72);
      tile(accent, -1.23, cy - 0.07, -0.67, 0.08, 0.14, 0.56);
      for (const z of [-2.32, -2.03, 0.42, 0.71])
        sides('carbon', heavy ? 0.81 : 0.76, cy - 0.59, z, 1.24, 0.16, 0.105);
      panel(heavy ? 1.05 : 0.93, heavy ? 0.21 : -0.68, heavy ? 4.6 : 4, heavy ? 2.45 : 2.28, accent);
      ribs(heavy ? 1.035 : 0.93, -2.61, heavy ? 6 : 4.45, 3, 0.43, 1.53);
      panel(heavy ? 1.09 : 0.96, -1.18, -0.9, 4.07, accent);
      sides(accent, heavy ? 1.02 : 0.96, -0.76, -5.14, 0.18, 2.18);
      if (heavy) boxMag(0.97, -4.38, -2.05, 2.62, 2.9, 'red');
      else boxMag(0.76, -2.81, -1.65, 1.43, 1.86, 'yellow');
      break;
    }
  }
  return { ...bp, specs: [...bp.specs, ...tiles] };
}
