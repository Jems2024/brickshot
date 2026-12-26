/**
 * Parametric Mega Bloks grid dimensions (normalized unit U = 1 stud pitch).
 * Keeping units normalized makes weapon blueprints readable and allows the
 * exact same brick factory to render viewmodels, pickups, and arena cover.
 */
export const U = 1.0;

/**
 * First-person viewmodel scale (meters per stud).
 * An 11-stud rifle stays ~0.29 m ahead of camera eye (inside playerRadius = 0.45 m)
 * so weapons never clip through arena walls while filling the lower-right frame richly.
 */
export const WEAPON_BRICK_SCALE = 0.026;

/** Subtle seam between adjacent stacked bricks so every piece catches specular highlights. */
export const BRICK_GAP = 0.026;

/** Standard Mega Bloks thin plate height (rails, lime/yellow grip layers, red/purple bars). */
export const H_PLATE = 0.56;

/** Tall Mega Bloks brick height (blue/red grips, cyan mag/sight/foregrip, sword blade blocks). */
export const H_TALL = 1.18;

/** Iconic chunky chamfered Mega Bloks cylindrical stud. */
export const STUD_RADIUS = 0.365;
export const STUD_TOP_RADIUS = 0.285;
export const STUD_HEIGHT = 0.46;
export const STUD_CHAMFER_H = 0.11;

/** Rounded edge bevel for brick bodies. */
export const BEVEL_SIZE = 0.055;
export const BEVEL_SEGMENTS = 2;
export const CORNER_RADIUS = 0.085;

export type BrickHeightKind = 'plate' | 'tall';

export function brickHeight(kind: BrickHeightKind): number {
  return kind === 'tall' ? H_TALL : H_PLATE;
}
