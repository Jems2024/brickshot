import * as THREE from 'three/webgpu';
import {
  abs,
  float,
  mix,
  normalWorld,
  positionWorld,
  smoothstep,
  step,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import type { BuildingStyle, SkyscraperSpec } from './ArenaBlueprint.ts';

type BrickColorId = 'cobalt' | 'crimson' | 'tangerine' | 'violet' | 'emerald' | 'slate';
type NeonColorId = 'neonCyan' | 'neonMagenta' | 'neonOrange' | 'neonLime';

interface BoxTransform {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

interface FacadeTextureSet {
  colorTex: THREE.CanvasTexture;
  roughTex: THREE.CanvasTexture;
  emissiveTex: THREE.CanvasTexture;
}

const cachedFacadeTextures = new Map<string, FacadeTextureSet>();

interface BrickPaletteDef {
  hex: number;
  rgb: readonly [number, number, number];
  seamHex: string;
  accentPool: readonly string[];
  windowColors: readonly string[];
  neonColor: NeonColorId;
}

const BRICK_COLOR_IDS: readonly BrickColorId[] = [
  'cobalt',
  'crimson',
  'tangerine',
  'violet',
  'emerald',
  'slate',
];

const NEON_COLORS: Record<NeonColorId, number> = {
  neonCyan: 0x00f0ff,
  neonMagenta: 0xff2bd6,
  neonOrange: 0xff7b1a,
  neonLime: 0x38ff7a,
};

const BRICK_PALETTES: Record<BrickColorId, BrickPaletteDef> = {
  cobalt: {
    hex: 0x1d68c8,
    rgb: [29, 104, 200],
    seamHex: '#0c2345',
    accentPool: ['#00c8ff', '#ff9d2e', '#facc15', '#a855f7', '#38bdf8'],
    windowColors: ['#7ef4ff', '#ffe28a', '#00e5ff'],
    neonColor: 'neonCyan',
  },
  crimson: {
    hex: 0xc92c3e,
    rgb: [201, 44, 62],
    seamHex: '#420d16',
    accentPool: ['#ff7b1a', '#facc15', '#ff4785', '#38bdf8', '#fb923c'],
    windowColors: ['#ffe08a', '#ff70c8', '#ffb347'],
    neonColor: 'neonMagenta',
  },
  tangerine: {
    hex: 0xe36b18,
    rgb: [227, 107, 24],
    seamHex: '#4c1e05',
    accentPool: ['#facc15', '#ef4444', '#22d3ee', '#fb923c', '#f59e0b'],
    windowColors: ['#fff0a6', '#7ef4ff', '#ffa63b'],
    neonColor: 'neonOrange',
  },
  violet: {
    hex: 0x7c3aed,
    rgb: [124, 58, 237],
    seamHex: '#281054',
    accentPool: ['#f472b6', '#00e5ff', '#a855f7', '#facc15', '#34d399'],
    windowColors: ['#ff7ae0', '#7ef4ff', '#d8b4fe'],
    neonColor: 'neonMagenta',
  },
  emerald: {
    hex: 0x16a36b,
    rgb: [22, 163, 107],
    seamHex: '#073623',
    accentPool: ['#4ade80', '#facc15', '#22d3ee', '#fb923c', '#10b981'],
    windowColors: ['#8bffb0', '#7ef4ff', '#ffe28a'],
    neonColor: 'neonLime',
  },
  slate: {
    hex: 0x2c4b6e,
    rgb: [44, 75, 110],
    seamHex: '#101d2e',
    accentPool: ['#00d9ff', '#ff6a1a', '#facc15', '#e879f9', '#4ade80'],
    windowColors: ['#7ef4ff', '#ffe28a', '#ff80df'],
    neonColor: 'neonCyan',
  },
};

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function pickPrimaryColor(index: number, style: BuildingStyle): BrickColorId {
  const styleOffset =
    style === 'glass'
      ? 0
      : style === 'brick'
        ? 1
        : style === 'limestone'
          ? 2
          : style === 'steel'
            ? 3
            : 4;
  return BRICK_COLOR_IDS[(index * 5 + styleOffset) % BRICK_COLOR_IDS.length];
}

function pickSecondaryColor(primary: BrickColorId, index: number): BrickColorId {
  const idx = BRICK_COLOR_IDS.indexOf(primary);
  const stepOffset = 1 + (index % 3); // guaranteed different from primary
  return BRICK_COLOR_IDS[(idx + stepOffset) % BRICK_COLOR_IDS.length];
}

function pickAccentColor(primary: BrickColorId, secondary: BrickColorId, index: number): BrickColorId {
  const pIdx = BRICK_COLOR_IDS.indexOf(primary);
  const sIdx = BRICK_COLOR_IDS.indexOf(secondary);
  for (let offset = 1; offset <= BRICK_COLOR_IDS.length; offset++) {
    const candidateIdx = (pIdx + offset + index) % BRICK_COLOR_IDS.length;
    if (candidateIdx !== pIdx && candidateIdx !== sIdx) {
      return BRICK_COLOR_IDS[candidateIdx];
    }
  }
  return BRICK_COLOR_IDS[(pIdx + 2) % BRICK_COLOR_IDS.length];
}

function pickNeonColor(primary: BrickColorId, specNeon?: SkyscraperSpec['neonColor']): NeonColorId {
  if (specNeon === 'neonCyan' || specNeon === 'neonMagenta' || specNeon === 'neonOrange') {
    return specNeon;
  }
  return BRICK_PALETTES[primary].neonColor;
}

/**
 * Generates vibrant stacked toy-brick skyscrapers with world-space staggered
 * ABS plastic block facades, contrasting multi-color inlaid bricks, 3D rooftop
 * cylindrical LEGO studs, glowing neon perimeter/belt/corner rails, spires,
 * and pulsing red aviation obstruction beacons.
 *
 * Invariant: every direct child added to `parent` is a `THREE.InstancedMesh`.
 */
export class CitySkylineBuilder {
  private ownedResources: { dispose: () => void }[] = [];
  private neonMats: { mat: THREE.MeshPhysicalNodeMaterial; phase: number }[] = [];
  private beaconMat: THREE.MeshPhysicalNodeMaterial | null = null;
  private dummy = new THREE.Object3D();

  build(skyscrapers: SkyscraperSpec[], parent: THREE.Group): void {
    this.dispose();
    if (skyscrapers.length === 0) return;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const studGeom = new THREE.CylinderGeometry(0.55, 0.55, 0.52, 10);
    const spireGeom = new THREE.CylinderGeometry(0.05, 0.24, 1, 8);
    const beaconGeom = new THREE.SphereGeometry(0.24, 8, 6);
    this.ownedResources.push(unitBox, studGeom, spireGeom, beaconGeom);

    const blockBuckets: Record<BrickColorId, BoxTransform[]> = {
      cobalt: [],
      crimson: [],
      tangerine: [],
      violet: [],
      emerald: [],
      slate: [],
    };
    const studBuckets: Record<BrickColorId, { x: number; y: number; z: number; sx: number; sy: number; sz: number }[]> = {
      cobalt: [],
      crimson: [],
      tangerine: [],
      violet: [],
      emerald: [],
      slate: [],
    };
    const neonBuckets: Record<NeonColorId, BoxTransform[]> = {
      neonCyan: [],
      neonMagenta: [],
      neonOrange: [],
      neonLime: [],
    };
    const spires: { x: number; y: number; z: number; h: number }[] = [];
    const beacons: { x: number; y: number; z: number }[] = [];

    const addNeonFrame = (
      color: NeonColorId,
      cx: number,
      cy: number,
      cz: number,
      bw: number,
      bd: number,
      thickness: number,
    ): void => {
      const hw = bw * 0.5 + thickness * 0.35;
      const hd = bd * 0.5 + thickness * 0.35;
      neonBuckets[color].push(
        { x: cx, y: cy, z: cz + hd, w: bw + thickness * 1.4, h: thickness, d: thickness },
        { x: cx, y: cy, z: cz - hd, w: bw + thickness * 1.4, h: thickness, d: thickness },
        { x: cx + hw, y: cy, z: cz, w: thickness, h: thickness, d: bd + thickness * 1.4 },
        { x: cx - hw, y: cy, z: cz, w: thickness, h: thickness, d: bd + thickness * 1.4 },
      );
    };

    const addCornerRails = (
      color: NeonColorId,
      cx: number,
      baseY: number,
      cz: number,
      bw: number,
      bh: number,
      bd: number,
      thickness: number,
    ): void => {
      const hw = bw * 0.5 + thickness * 0.3;
      const hd = bd * 0.5 + thickness * 0.3;
      const cy = baseY + bh * 0.5;
      neonBuckets[color].push(
        { x: cx + hw, y: cy, z: cz + hd, w: thickness, h: bh, d: thickness },
        { x: cx - hw, y: cy, z: cz + hd, w: thickness, h: bh, d: thickness },
        { x: cx + hw, y: cy, z: cz - hd, w: thickness, h: bh, d: thickness },
        { x: cx - hw, y: cy, z: cz - hd, w: thickness, h: bh, d: thickness },
      );
    };

    const addRoofStudGrid = (
      color: BrickColorId,
      cx: number,
      topY: number,
      cz: number,
      bw: number,
      bd: number,
      scaleMul = 1.0,
    ): void => {
      const cols = bw >= 11 ? 3 : 2;
      const rows = bd >= 11 ? 3 : 2;
      const stepX = cols > 1 ? (bw * 0.62) / (cols - 1) : 0;
      const stepZ = rows > 1 ? (bd * 0.62) / (rows - 1) : 0;
      const sx = Math.max(0.8, Math.min(2.1, (bw / (cols + 1.2)) * 0.85)) * scaleMul;
      const sy = 1.35 * scaleMul;
      const sz = Math.max(0.8, Math.min(2.1, (bd / (rows + 1.2)) * 0.85)) * scaleMul;
      const studH = 0.52 * sy;
      for (let ix = 0; ix < cols; ix++) {
        for (let iz = 0; iz < rows; iz++) {
          studBuckets[color].push({
            x: cx + (ix - (cols - 1) * 0.5) * stepX,
            y: topY + studH * 0.5,
            z: cz + (iz - (rows - 1) * 0.5) * stepZ,
            sx,
            sy,
            sz,
          });
        }
      }
    };

    for (let i = 0; i < skyscrapers.length; i++) {
      const s = skyscrapers[i];
      const primary = pickPrimaryColor(i, s.style);
      const secondary = pickSecondaryColor(primary, i);
      const accent = pickAccentColor(primary, secondary, i);
      const neonCol = pickNeonColor(primary, s.neonColor);
      const altNeonCol = BRICK_PALETTES[accent].neonColor;

      const baseBottom = -0.2;

      if (s.layer === 3) {
        // Layer 3 distant horizon towers: 2 stacked dusk-tinted brick blocks + bright neon roof frame.
        const splitH = s.h * 0.66;
        const upperH = s.h - splitH;
        blockBuckets[primary].push({
          x: s.x,
          y: baseBottom + splitH * 0.5,
          z: s.z,
          w: s.w,
          h: splitH,
          d: s.d,
        });
        blockBuckets[secondary].push({
          x: s.x,
          y: baseBottom + splitH + upperH * 0.5,
          z: s.z,
          w: s.hasSetback ? s.w * 0.82 : s.w,
          h: upperH,
          d: s.hasSetback ? s.d * 0.82 : s.d,
        });
        const topW = s.hasSetback ? s.w * 0.82 : s.w;
        const topD = s.hasSetback ? s.d * 0.82 : s.d;
        const topY = baseBottom + s.h;
        addNeonFrame(neonCol, s.x, topY - 0.85, s.z, topW, topD, 0.72);
        if (s.hasSpire) {
          const spireH = 8.0 + hash2(i, 8.2) * 7.5;
          spires.push({ x: s.x, y: topY + spireH * 0.5, z: s.z, h: spireH });
          beacons.push({ x: s.x, y: topY + spireH, z: s.z });
        }
        continue;
      }

      // Layer 1 & Layer 2: unmistakably stacked interlocking multi-color brick blocks!
      const podH = s.hasPodium ? Math.min(9.5, s.h * 0.22) : 0;
      if (s.hasPodium) {
        blockBuckets[secondary].push({
          x: s.x,
          y: baseBottom + podH * 0.5,
          z: s.z,
          w: s.w * 1.12,
          h: podH,
          d: s.d * 1.12,
        });
        addNeonFrame(altNeonCol, s.x, baseBottom + podH + 0.15, s.z, s.w * 1.12, s.d * 1.12, 0.34);
      }

      // Lower main shaft block
      const shaftStart = baseBottom + podH;
      const lowerEnd = baseBottom + s.h * 0.56;
      const lowerH = Math.max(4.0, lowerEnd - shaftStart);
      blockBuckets[primary].push({
        x: s.x,
        y: shaftStart + lowerH * 0.5,
        z: s.z,
        w: s.w,
        h: lowerH,
        d: s.d,
      });

      // Mid-height overhanging contrasting accent brick collar/band
      const collarH = 2.4;
      const collarW = s.w * 1.04;
      const collarD = s.d * 1.04;
      const collarY = shaftStart + lowerH;
      blockBuckets[accent].push({
        x: s.x,
        y: collarY + collarH * 0.5,
        z: s.z,
        w: collarW,
        h: collarH,
        d: collarD,
      });
      // Glowing horizontal neon belt hugging the mid-height collar
      addNeonFrame(altNeonCol, s.x, collarY + collarH * 0.5, s.z, collarW, collarD, 0.36);

      // Upper shaft / setback block in contrasting brick color
      const upperStart = collarY + collarH;
      const upperTargetTop = baseBottom + s.h;
      const upperH = Math.max(3.5, upperTargetTop - upperStart);
      const upperW = s.hasSetback ? s.w * 0.78 : s.w;
      const upperD = s.hasSetback ? s.d * 0.78 : s.d;
      const upperColor = s.hasSetback ? secondary : i % 2 === 0 ? primary : secondary;
      blockBuckets[upperColor].push({
        x: s.x,
        y: upperStart + upperH * 0.5,
        z: s.z,
        w: upperW,
        h: upperH,
        d: upperD,
      });

      // Corner studs on setback terrace when upper block steps inward
      if (s.hasSetback) {
        const terraceY = upperStart;
        const cornerOffX = s.w * 0.44;
        const cornerOffZ = s.d * 0.44;
        for (const sxSign of [-1, 1]) {
          for (const szSign of [-1, 1]) {
            studBuckets[accent].push({
              x: s.x + sxSign * cornerOffX,
              y: terraceY + 0.36,
              z: s.z + szSign * cornerOffZ,
              sx: 1.05,
              sy: 1.35,
              sz: 1.05,
            });
          }
        }
      }

      // Rooftop overhanging brick cap block + glowing neon perimeter frame
      const capH = 1.1;
      const capW = upperW * 1.04;
      const capD = upperD * 1.04;
      const capTopY = upperStart + upperH + capH;
      blockBuckets[accent].push({
        x: s.x,
        y: upperStart + upperH + capH * 0.5,
        z: s.z,
        w: capW,
        h: capH,
        d: capD,
      });
      addNeonFrame(neonCol, s.x, upperStart + upperH + 0.05, s.z, capW, capD, 0.46);

      // Vertical glowing neon corner rails along lower + upper shafts (eye-level visibility!)
      addCornerRails(neonCol, s.x, shaftStart, s.z, s.w, lowerH, s.d, 0.3);
      addCornerRails(altNeonCol, s.x, upperStart, s.z, upperW, upperH, upperD, 0.28);

      // Real 3D cylindrical LEGO studs across the rooftop cap
      addRoofStudGrid(accent, s.x, capTopY, s.z, capW, capD, s.layer === 2 ? 1.12 : 1.0);

      // Communication spire & pulsing aviation beacon on landmark towers
      if (s.hasSpire) {
        const spireH = 6.5 + hash2(i, 8.2) * 7.5;
        spires.push({ x: s.x, y: capTopY + spireH * 0.5, z: s.z, h: spireH });
        beacons.push({ x: s.x, y: capTopY + spireH, z: s.z });
      }
    }

    // 1. Brick block body InstancedMeshes (1 per vibrant brick palette)
    for (const colorId of BRICK_COLOR_IDS) {
      const list = blockBuckets[colorId];
      if (list.length === 0) continue;
      const mat = this.createBrickFacadeMaterial(colorId);
      this.ownedResources.push(mat);

      const inst = new THREE.InstancedMesh(unitBox, mat, list.length);
      inst.name = `skyline_blocks_${colorId}`;
      inst.castShadow = false;
      inst.receiveShadow = true;
      for (let idx = 0; idx < list.length; idx++) {
        const b = list[idx];
        this.dummy.position.set(b.x, b.y, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(b.w, b.h, b.d);
        this.dummy.updateMatrix();
        inst.setMatrixAt(idx, this.dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      parent.add(inst);
    }

    // 2. Real 3D cylindrical LEGO stud InstancedMeshes (1 per brick palette)
    for (const colorId of BRICK_COLOR_IDS) {
      const list = studBuckets[colorId];
      if (list.length === 0) continue;
      const studMat = new THREE.MeshStandardMaterial({
        color: BRICK_PALETTES[colorId].hex,
        roughness: 0.28,
        metalness: 0.08,
        fog: true,
      });
      this.ownedResources.push(studMat);

      const inst = new THREE.InstancedMesh(studGeom, studMat, list.length);
      inst.name = `skyline_studs_${colorId}`;
      inst.castShadow = false;
      inst.receiveShadow = true;
      for (let idx = 0; idx < list.length; idx++) {
        const st = list[idx];
        this.dummy.position.set(st.x, st.y, st.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(st.sx, st.sy, st.sz);
        this.dummy.updateMatrix();
        inst.setMatrixAt(idx, this.dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      parent.add(inst);
    }

    // 3. Vivid glowing neon trim InstancedMeshes (4 distinct neon colors)
    const neonIds: NeonColorId[] = ['neonCyan', 'neonMagenta', 'neonOrange', 'neonLime'];
    for (let ni = 0; ni < neonIds.length; ni++) {
      const neonId = neonIds[ni];
      const list = neonBuckets[neonId];
      if (list.length === 0) continue;
      const hex = NEON_COLORS[neonId];
      const mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 3.0,
        roughness: 0.18,
        metalness: 0.05,
        fog: true,
      });
      this.neonMats.push({ mat, phase: ni * 1.35 });
      this.ownedResources.push(mat);

      const inst = new THREE.InstancedMesh(unitBox, mat, list.length);
      inst.name = `skyline_${neonId}`;
      inst.castShadow = false;
      inst.receiveShadow = false;
      for (let idx = 0; idx < list.length; idx++) {
        const strip = list[idx];
        this.dummy.position.set(strip.x, strip.y, strip.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(strip.w, strip.h, strip.d);
        this.dummy.updateMatrix();
        inst.setMatrixAt(idx, this.dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      parent.add(inst);
    }

    // 4. Rooftop communication masts / spires
    if (spires.length > 0) {
      const spireMat = new THREE.MeshStandardMaterial({
        color: 0x7b8594,
        metalness: 0.65,
        roughness: 0.36,
        fog: true,
      });
      this.ownedResources.push(spireMat);
      const spireInst = new THREE.InstancedMesh(spireGeom, spireMat, spires.length);
      spireInst.name = 'skyline_spires';
      spireInst.castShadow = false;
      spireInst.receiveShadow = false;
      for (let idx = 0; idx < spires.length; idx++) {
        const sp = spires[idx];
        this.dummy.position.set(sp.x, sp.y, sp.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, sp.h, 1);
        this.dummy.updateMatrix();
        spireInst.setMatrixAt(idx, this.dummy.matrix);
      }
      spireInst.instanceMatrix.needsUpdate = true;
      parent.add(spireInst);
    }

    // 5. Red aviation obstruction beacons perched atop spires
    if (beacons.length > 0) {
      const beaconMat = new THREE.MeshPhysicalNodeMaterial({
        color: 0xff3b30,
        emissive: 0xff3b30,
        emissiveIntensity: 2.2,
        roughness: 0.25,
        metalness: 0.05,
        fog: true,
      });
      this.beaconMat = beaconMat;
      this.ownedResources.push(beaconMat);
      const beaconInst = new THREE.InstancedMesh(beaconGeom, beaconMat, beacons.length);
      beaconInst.name = 'skyline_beacons';
      beaconInst.castShadow = false;
      beaconInst.receiveShadow = false;
      for (let idx = 0; idx < beacons.length; idx++) {
        const bc = beacons[idx];
        this.dummy.position.set(bc.x, bc.y, bc.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        beaconInst.setMatrixAt(idx, this.dummy.matrix);
      }
      beaconInst.instanceMatrix.needsUpdate = true;
      parent.add(beaconInst);
    }
  }

  update(time: number): void {
    if (this.beaconMat) {
      this.beaconMat.emissiveIntensity = 2.1 + Math.sin(time * 2.8) * 0.55;
    }
    for (let i = 0; i < this.neonMats.length; i++) {
      const entry = this.neonMats[i];
      entry.mat.emissiveIntensity = 2.95 + Math.sin(time * 1.9 + entry.phase) * 0.35;
    }
  }

  dispose(): void {
    for (const r of this.ownedResources) r.dispose();
    this.ownedResources.length = 0;
    this.neonMats.length = 0;
    this.beaconMat = null;
  }

  private createBrickFacadeMaterial(colorId: BrickColorId): THREE.MeshPhysicalNodeMaterial {
    const pal = BRICK_PALETTES[colorId];
    const texSet = typeof document !== 'undefined' ? this.createBrickFacadeTextures(colorId) : null;
    if (!texSet) {
      return new THREE.MeshPhysicalNodeMaterial({
        color: pal.hex,
        roughness: 0.28,
        metalness: 0.08,
        clearcoat: 0.42,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.15,
        fog: true,
      });
    }

    // World-space planar UVs: chunky interlocking bricks with zero stretching at any tower scale.
    const useZ = step(float(0.5), abs(normalWorld.x));
    const worldU = mix(positionWorld.x, positionWorld.z, useZ).div(float(12.0));
    const worldV = positionWorld.y.div(float(18.0));
    const facadeUv = vec2(worldU, worldV);
    const isRoof = smoothstep(float(0.45), float(0.65), normalWorld.y);

    const colorSample = texture(texSet.colorTex, facadeUv).rgb;
    const roughSample = texture(texSet.roughTex, facadeUv).r;
    const emissiveSample = texture(texSet.emissiveTex, facadeUv).rgb;

    // Gentle canyon grounding without muting colorful toy-brick saturation.
    const heightAo = mix(float(0.76), float(1.0), smoothstep(float(0.0), float(14.0), positionWorld.y));
    const roofTint = vec3(
      pal.rgb[0] / 255 * 0.85,
      pal.rgb[1] / 255 * 0.85,
      pal.rgb[2] / 255 * 0.85,
    );

    const mat = new THREE.MeshPhysicalNodeMaterial({
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.15,
      fog: true,
    });
    mat.colorNode = mix(colorSample.mul(heightAo), roofTint, isRoof);
    mat.roughnessNode = mix(roughSample, float(0.28), isRoof);
    mat.metalnessNode = mix(float(0.08), float(0.06), isRoof);
    mat.emissiveNode = mix(emissiveSample.mul(float(1.15)), vec3(0.0, 0.0, 0.0), isRoof);
    return mat;
  }

  private createBrickFacadeTextures(colorId: BrickColorId): FacadeTextureSet | null {
    const isCompact =
      typeof window !== 'undefined' && (window.innerWidth <= 960 || 'ontouchstart' in window);
    const w = isCompact ? 256 : 512;
    const h = w;
    const cacheKey = `${colorId}:${w}`;
    const cached = cachedFacadeTextures.get(cacheKey);
    if (cached) return cached;

    const pal = BRICK_PALETTES[colorId];
    const k = w / 512;
    const cCanvas = document.createElement('canvas');
    const rCanvas = document.createElement('canvas');
    const eCanvas = document.createElement('canvas');
    cCanvas.width = rCanvas.width = eCanvas.width = w;
    cCanvas.height = rCanvas.height = eCanvas.height = h;

    const cctx = cCanvas.getContext('2d');
    const rctx = rCanvas.getContext('2d');
    const ectx = eCanvas.getContext('2d');
    if (!cctx || !rctx || !ectx) return null;

    const cols = 4;
    const rows = 8;
    const brickW = w / cols;
    const brickH = h / rows;
    const seam = Math.max(2, Math.round(5 * k));
    const seed = BRICK_COLOR_IDS.indexOf(colorId) * 31 + 7;

    // Base recessed mortar/joint seams.
    cctx.fillStyle = pal.seamHex;
    cctx.fillRect(0, 0, w, h);
    rctx.fillStyle = '#dcdcdc'; // ~0.86 roughness in recessed brick seams
    rctx.fillRect(0, 0, w, h);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, w, h);

    for (let r = 0; r < rows; r++) {
      const y = r * brickH;
      // Running-bond staggered offset on alternating rows.
      const xOffset = (r % 2) * (brickW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * brickW + xOffset;
        const bx = x + seam * 0.5;
        const by = y + seam * 0.5;
        const bw = brickW - seam;
        const bh = brickH - seam;

        const rnd = hash2(c + seed + (r % 2) * 0.5, r + seed);
        const accentRoll = hash2(c * 2.1 + seed, r * 3.7 + 19);
        const isAccentBrick = accentRoll > 0.78; // ~22% contrasting inlaid multi-color blocks

        if (isAccentBrick) {
          const accHex = pal.accentPool[Math.floor(hash2(c + 5, r + 13) * pal.accentPool.length)];
          cctx.fillStyle = accHex;
        } else {
          const delta = Math.round((rnd - 0.5) * 44);
          const rr = Math.max(0, Math.min(255, pal.rgb[0] + delta));
          const gg = Math.max(0, Math.min(255, pal.rgb[1] + delta));
          const bb = Math.max(0, Math.min(255, pal.rgb[2] + delta));
          cctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        }
        cctx.fillRect(bx, by, bw, bh);

        // Glossy molded ABS plastic face roughness (~0.24)
        rctx.fillStyle = '#3d3d3d';
        rctx.fillRect(bx, by, bw, bh);

        // Subtle crisp ABS plastic top & left highlight bevel
        const bev = Math.max(2, Math.round(5 * k));
        cctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        cctx.fillRect(bx, by, bw, bev);
        cctx.fillRect(bx, by, bev, bh);

        // Subtle crisp bottom & right shadow bevel
        cctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
        cctx.fillRect(bx, by + bh - bev, bw, bev);
        cctx.fillRect(bx + bw - bev, by, bev, bh);

        // Subtle horizontal molded brick face twin stud impressions for close-range reading
        const impX = 14 * k;
        const impW = 20 * k;
        const impH = 6 * k;
        cctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        cctx.fillRect(bx + impX, by + bh * 0.5 - impH * 0.5, impW, impH);
        cctx.fillRect(bx + bw - impX - impW, by + bh * 0.5 - impH * 0.5, impW, impH);

        // Glowing recessed block windows (~22% of bricks)
        const litRoll = hash2(c * 4.3 + seed, r * 2.9 + 11);
        if (litRoll > 0.78 && !isAccentBrick) {
          const padX = 26 * k;
          const padY = 13 * k;
          const framePad = Math.max(1.5, 3 * k);
          const wx = bx + padX;
          const wy = by + padY;
          const ww = bw - padX * 2;
          const wh = bh - padY * 2;
          const winCol = pal.windowColors[Math.floor(hash2(c + 17, r + 3) * pal.windowColors.length)];

          cctx.fillStyle = '#18202c';
          cctx.fillRect(wx - framePad, wy - framePad, ww + framePad * 2, wh + framePad * 2);
          cctx.fillStyle = winCol;
          cctx.fillRect(wx, wy, ww, wh);
          rctx.fillStyle = '#1a1a1a'; // ~0.10 glass roughness
          rctx.fillRect(wx, wy, ww, wh);

          ectx.fillStyle = winCol;
          ectx.fillRect(wx, wy, ww, wh);
          // Central vertical mullion divider inside glowing window block
          const mull = Math.max(1.5, 4 * k);
          ectx.fillStyle = 'rgba(10, 14, 24, 0.72)';
          ectx.fillRect(wx + ww * 0.5 - mull * 0.5, wy, mull, wh);
        }
      }
    }

    const colorTex = new THREE.CanvasTexture(cCanvas);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    const roughTex = new THREE.CanvasTexture(rCanvas);
    const emissiveTex = new THREE.CanvasTexture(eCanvas);
    emissiveTex.colorSpace = THREE.SRGBColorSpace;

    for (const t of [colorTex, roughTex, emissiveTex]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = isCompact ? 1 : 4;
    }

    const set: FacadeTextureSet = { colorTex, roughTex, emissiveTex };
    cachedFacadeTextures.set(cacheKey, set);
    return set;
  }
}
