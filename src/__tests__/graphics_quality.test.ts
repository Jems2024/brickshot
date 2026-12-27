import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import {
  BrickGeometryFactory,
  createRoundedBoxGeometry,
} from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { resolveDefaultQuality } from '../core/RendererFactory.ts';
import { BlockCharacterMesh } from '../entities/BlockCharacterMesh.ts';
import { FirstPersonHands } from '../weapons/FirstPersonHands.ts';
import { ALL_WEAPON_IDS, WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';

describe('Ultra Browser Graphics Upgrade (TSL, HDRI, Rounded Geometry & Quality Tiers)', () => {
  it('resolves default graphics quality cleanly per device and backend', () => {
    expect(resolveDefaultQuality(true, 'WebGPU')).toBe('low');
    expect(resolveDefaultQuality(true, 'WebGL 2')).toBe('low');
    expect(resolveDefaultQuality(false, 'WebGPU')).toBe('ultra');
    expect(resolveDefaultQuality(false, 'WebGL 2')).toBe('high');
  });

  it('builds MeshPhysicalNodeMaterial with TSL bevel/cavity nodes and 512x256 HalfFloat HDRI', () => {
    const palette = new PlasticPalette();
    const env = palette.getEnvironmentTexture();
    expect(env.image.width).toBe(512);
    expect(env.image.height).toBe(256);
    expect(env.type).toBe(THREE.HalfFloatType);

    const orange = palette.get('orange');
    expect(orange.isMeshPhysicalNodeMaterial).toBe(true);
    expect(orange.colorNode).not.toBeNull();
    expect(orange.aoNode).not.toBeNull();

    const neon = palette.get('neonCyan');
    expect(neon.isMeshPhysicalNodeMaterial).toBe(true);
    expect(neon.emissiveIntensity).toBeCloseTo(2.6, 2);

    palette.dispose();
  });

  it('generates rounded box geometry with finite positions and unit-length vertex normals', () => {
    const geom = createRoundedBoxGeometry(0.4, 0.2, 0.3, 0.04, 2);
    const pos = geom.attributes.position;
    const norm = geom.attributes.normal;
    expect(pos.count).toBeGreaterThan(24);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(Number.isFinite(pos.getZ(i))).toBe(true);
      const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
      expect(len).toBeCloseTo(1.0, 3);
    }
    geom.dispose();
  });

  it('constructs all 10 weapons, sculpted FirstPersonHands and rounded BlockCharacterMesh cleanly in Node', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const hands = new FirstPersonHands(palette);

    for (const id of ALL_WEAPON_IDS) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      expect(model.brickCount).toBeGreaterThan(0);
      hands.attachToWeapon(bp);
    }

    const trooper = new BlockCharacterMesh('red', 'brick8Rail', builder, palette);
    expect(trooper.root.children.length).toBeGreaterThan(10);

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });
});
