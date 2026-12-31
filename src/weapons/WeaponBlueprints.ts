import { finishWeapon } from './WeaponFinish.ts';
import type { BrickSpec } from '../bricks/BrickBuilder.ts';
import type { Vec3, WeaponId } from '../core/Types.ts';
import { EAGLE50_BLUEPRINT, SNAP9_BLUEPRINT } from './blueprints/pistols.ts';
import { AK47_BLUEPRINT, BRICK8_RAIL_BLUEPRINT } from './blueprints/rifles.ts';
import { AUTO12_BLUEPRINT, BRICK_PUMP12_BLUEPRINT } from './blueprints/shotguns.ts';
import { ARC_BLASTER_BLUEPRINT, BRICK_P90_BLUEPRINT } from './blueprints/smgs.ts';
import { BLOCK_50CAL_BLUEPRINT, BOLT_AWP_BLUEPRINT } from './blueprints/snipers.ts';

export interface WeaponBlueprint {
  id: WeaponId;
  displayName: string;
  shortLabel: string;
  isMelee: boolean;
  scale: number;
  specs: BrickSpec[];
  /** Local position (in brick units) where the camera eye aligns in ADS. */
  adsSightLocal: Vec3;
  /** Hip-fire transform relative to dedicated viewmodel camera (FOV 58). */
  hipPos: Vec3;
  hipRot: Vec3;
  /** ADS subtle rotation tweak (radians). */
  adsRot: Vec3;
  /** Muzzle local position (in brick units) for tracer & flash origin. */
  muzzleLocal: Vec3;
  /** Ejection point for classic reload discarded bricks (in brick units). */
  ejectLocal: Vec3;
  /** Anchor for the right gloved hand (in brick units). */
  handRightLocal: Vec3;
  handRightRot?: Vec3;
  /** Anchor for the left support gloved hand (in brick units). */
  handLeftLocal: Vec3;
  handLeftRot?: Vec3;
  /** Scale for third-person miniature weapon held by bots / remote players. */
  worldScale: number;
}

export const WEAPON_BLUEPRINTS: Record<WeaponId, WeaponBlueprint> = {
  snap9: finishWeapon(SNAP9_BLUEPRINT),
  eagle50: finishWeapon(EAGLE50_BLUEPRINT),
  arcBlaster: finishWeapon(ARC_BLASTER_BLUEPRINT),
  brickP90: finishWeapon(BRICK_P90_BLUEPRINT),
  brick8Rail: finishWeapon(BRICK8_RAIL_BLUEPRINT),
  ak47: finishWeapon(AK47_BLUEPRINT),
  brickPump12: finishWeapon(BRICK_PUMP12_BLUEPRINT),
  auto12: finishWeapon(AUTO12_BLUEPRINT),
  boltAwp: finishWeapon(BOLT_AWP_BLUEPRINT),
  block50Cal: finishWeapon(BLOCK_50CAL_BLUEPRINT),
};

export const ALL_WEAPON_IDS: WeaponId[] = [
  'snap9',
  'eagle50',
  'arcBlaster',
  'brickP90',
  'brick8Rail',
  'ak47',
  'brickPump12',
  'auto12',
  'boltAwp',
  'block50Cal',
];
