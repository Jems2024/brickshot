import * as THREE from 'three/webgpu';
import type { BrickPartGroup, PlasticColorName } from '../core/Types.ts';
import { BrickGeometryFactory, createRoundedBoxGeometry } from './BrickGeometryFactory.ts';
import {
  brickHeight,
  STUD_HEIGHT,
  U,
  type BrickHeightKind,
} from './BrickMetrics.ts';
import { PlasticPalette, PLASTIC_HEX } from './PlasticPalette.ts';

export type BrickKind = 'box' | 'trim' | 'curvedSight' | 'holoSight' | 'scopeLens';

export type StudDirection = 'up' | 'down' | 'front' | 'back' | 'left' | 'right' | 'bothSides';

export interface BrickSpec {
  id?: string;
  kind?: BrickKind;
  /** Center position in normalized stud grid units; y is the bottom of the brick. */
  gx: number;
  y: number;
  gz: number;
  /** Span in stud units. */
  sx: number;
  sz: number;
  height: BrickHeightKind | number;
  color: PlasticColorName;
  studs?: boolean;
  studDirection?: StudDirection;
  /** Optional explicit stud row/col override for compact visual detailing. */
  studCountX?: number;
  studCountZ?: number;
  /** Optional brick Euler rotations (radians) for angled grips, banana mags & bipod legs. */
  rx?: number;
  ry?: number;
  rz?: number;
  /** Optional sub-group tag for classic reload / cycle / evolution animation. */
  partGroup?: BrickPartGroup;
  followsMagazine?: boolean;
  castShadow?: boolean;
}

export interface BuiltBrickModel {
  root: THREE.Group;
  parts: Record<BrickPartGroup, THREE.Group>;
  reticleMaterials: THREE.MeshBasicMaterial[];
  brickCount: number;
  studCount: number;
}

export class BrickBuilder {
  private readonly trimGeometry = createRoundedBoxGeometry(1, 1, 1, 0.1, 1);
  private readonly trimMaterial = new THREE.MeshStandardMaterial({roughness:0.38,metalness:0.28});
  private geomFactory: BrickGeometryFactory;
  private palette: PlasticPalette;

  constructor(geomFactory: BrickGeometryFactory, palette: PlasticPalette) {
    this.geomFactory = geomFactory;
    this.palette = palette;
  }

  buildModel(specs: BrickSpec[], scale = 1.0): BuiltBrickModel {
    const root = new THREE.Group();
    root.scale.setScalar(scale);

    const partNames: BrickPartGroup[] = [
      'base',
      'magazine',
      'slide',
      'bolt',
      'pump',
      'evo2',
      'evo3',
      'evo4',
    ];
    const parts = {} as Record<BrickPartGroup, THREE.Group>;
    for (const p of partNames) {
      const grp = new THREE.Group();
      grp.name = `part_${p}`;
      parts[p] = grp;
      root.add(grp);
    }

    const trim = new Map<BrickPartGroup, BrickSpec[]>();
    const bumper = new THREE.Group();
    bumper.name = 'magazineBumper';
    const studGeom = this.geomFactory.getStudGeometry();
    const reticleMaterials: THREE.MeshBasicMaterial[] = [];
    const studBuckets = new Map<string, { group: THREE.Group; color: PlasticColorName; mats: THREE.Matrix4[] }>();

    const pushStud = (
      group: THREE.Group,
      color: PlasticColorName,
      parentMatrix: THREE.Matrix4,
      localPos: THREE.Vector3,
      localRot: THREE.Euler,
      studScale = 1.0,
    ): void => {
      const localMat = new THREE.Matrix4().compose(
        localPos,
        new THREE.Quaternion().setFromEuler(localRot),
        new THREE.Vector3(studScale, studScale, studScale),
      );
      const finalMat = new THREE.Matrix4().multiplyMatrices(parentMatrix, localMat);
      const key = `${group.id}|${color}`;
      let bucket = studBuckets.get(key);
      if (!bucket) {
        bucket = { group, color, mats: [] };
        studBuckets.set(key, bucket);
      }
      bucket.mats.push(finalMat);
    };

    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler();
    const tmpScale = new THREE.Vector3(1, 1, 1);
    const tmpParentMat = new THREE.Matrix4();
    const tmpLocalPos = new THREE.Vector3();
    const tmpLocalRot = new THREE.Euler();

    let brickCount = 0;
    let studCount = 0;

    for (const spec of specs) {
      const groupName: BrickPartGroup = spec.partGroup ?? 'base';
      if (spec.kind === 'trim') {
        const batch = trim.get(groupName) ?? [];
        batch.push(spec);
        trim.set(groupName, batch);
        brickCount++;
        continue;
      }
      const targetGroup = spec.followsMagazine ? bumper : parts[groupName];
      if (spec.followsMagazine && !bumper.parent) parts[groupName].add(bumper);
      const mat = this.palette.get(spec.color);
      const kind = spec.kind ?? 'box';
      const castShadow = spec.castShadow ?? true;
      brickCount++;

      if (kind === 'holoSight') {
        // Pure floating circular cyan holographic reticle — ZERO opaque box or frame!
        const pieceGroup = new THREE.Group();
        pieceGroup.position.set(spec.gx * U, spec.y, spec.gz * U);

        const reticleMat = new THREE.MeshBasicMaterial({
          map: this.palette.getHoloReticleTexture(),
          color: 0x00f2fe,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          side: THREE.DoubleSide,
        });
        const reticle = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), reticleMat);
        reticle.name = 'holoReticle';
        reticle.renderOrder = 20;
        pieceGroup.add(reticle);
        reticleMaterials.push(reticleMat);

        targetGroup.add(pieceGroup);
        continue;
      }

      if (kind === 'scopeLens') {
        const pieceGroup = new THREE.Group();
        pieceGroup.position.set(spec.gx * U, spec.y, spec.gz * U);
        const h = typeof spec.height === 'number' ? spec.height : brickHeight(spec.height);
        const lensMat = new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(spec.sx * U, h), lensMat);
        lens.position.set(0, h * 0.5, 0);
        if (spec.rx) lens.rotation.x = spec.rx;
        if (spec.ry) lens.rotation.y = spec.ry;
        pieceGroup.add(lens);
        targetGroup.add(pieceGroup);
        continue;
      }

      if (kind === 'curvedSight') {
        const pieceGroup = new THREE.Group();
        pieceGroup.position.set(spec.gx * U, spec.y, spec.gz * U);
        const bodyMesh = new THREE.Mesh(this.geomFactory.getCurvedSightGeometry(), mat);
        bodyMesh.castShadow = castShadow;
        bodyMesh.receiveShadow = true;
        bodyMesh.scale.set(spec.sx, 1, spec.sz / 2);
        pieceGroup.add(bodyMesh);

        if (spec.studs !== false) {
          tmpPos.set(spec.gx * U, spec.y, spec.gz * U);
          tmpEuler.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
          tmpQuat.setFromEuler(tmpEuler);
          tmpParentMat.compose(tmpPos, tmpQuat, tmpScale);
          const countX = Math.max(1, Math.round(spec.sx));
          for (let ix = 0; ix < countX; ix++) {
            const ox = (ix - (countX - 1) * 0.5) * U;
            tmpLocalPos.set(ox, 0.94, 0.25 * (spec.sz / 2));
            tmpLocalRot.set(0, 0, 0);
            pushStud(targetGroup, spec.color, tmpParentMat, tmpLocalPos, tmpLocalRot, 0.92);
            studCount++;
          }
        }
        targetGroup.add(pieceGroup);
        continue;
      }

      const h = typeof spec.height === 'number' ? spec.height : brickHeight(spec.height);
      const bodyGeom = this.geomFactory.getBrickBodyGeometry(spec.sx, spec.sz, h);
      const bodyMesh = new THREE.Mesh(bodyGeom, mat);
      bodyMesh.position.set(spec.gx * U, spec.y, spec.gz * U);
      bodyMesh.rotation.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
      bodyMesh.castShadow = castShadow;
      bodyMesh.receiveShadow = true;
      targetGroup.add(bodyMesh);

      if (spec.studs) {
        tmpPos.set(spec.gx * U, spec.y, spec.gz * U);
        tmpEuler.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
        tmpQuat.setFromEuler(tmpEuler);
        tmpParentMat.compose(tmpPos, tmpQuat, tmpScale);

        const dir = spec.studDirection ?? 'up';
        const nx = Math.max(1, spec.studCountX ?? Math.floor(spec.sx + 0.05));
        const nz = Math.max(1, spec.studCountZ ?? Math.floor(spec.sz + 0.05));
        const ny = Math.max(1, Math.floor(h / 0.72 + 0.05));
        const sScale = Math.min(1.0, Math.min(spec.sx / nx, spec.sz / nz) * 1.0);

        if (dir === 'up' || dir === 'down') {
          const sign = dir === 'up' ? 1 : -1;
          for (let ix = 0; ix < nx; ix++) {
            for (let iz = 0; iz < nz; iz++) {
              const ox = (ix - (nx - 1) * 0.5) * (spec.sx * U / nx);
              const oz = (iz - (nz - 1) * 0.5) * (spec.sz * U / nz);
              tmpLocalPos.set(ox, dir === 'up' ? h - 0.03 : 0.03, oz);
              tmpLocalRot.set(sign > 0 ? 0 : Math.PI, 0, 0);
              pushStud(targetGroup, spec.color, tmpParentMat, tmpLocalPos, tmpLocalRot, sScale);
              studCount++;
            }
          }
        } else if (dir === 'front' || dir === 'back') {
          const sign = dir === 'front' ? -1 : 1;
          for (let ix = 0; ix < nx; ix++) {
            for (let iy = 0; iy < ny; iy++) {
              const ox = (ix - (nx - 1) * 0.5) * (spec.sx * U / nx);
              const oy = (iy + 0.5) * (h / ny);
              tmpLocalPos.set(ox, oy, sign * (spec.sz * 0.5 * U - 0.03));
              tmpLocalRot.set(sign * (Math.PI / 2), 0, 0);
              pushStud(targetGroup, spec.color, tmpParentMat, tmpLocalPos, tmpLocalRot, Math.min(0.88, h / ny));
              studCount++;
            }
          }
        } else if (dir === 'left' || dir === 'right' || dir === 'bothSides') {
          const signs = dir === 'bothSides' ? [-1, 1] : [dir === 'right' ? 1 : -1];
          for (const sign of signs) {
            for (let iz = 0; iz < nz; iz++) {
              for (let iy = 0; iy < ny; iy++) {
                const oz = (iz - (nz - 1) * 0.5) * (spec.sz * U / nz);
                const oy = (iy + 0.5) * (h / ny);
                tmpLocalPos.set(sign * (spec.sx * 0.5 * U - 0.03), oy, oz);
                tmpLocalRot.set(0, 0, -sign * (Math.PI / 2));
                pushStud(targetGroup, spec.color, tmpParentMat, tmpLocalPos, tmpLocalRot, Math.min(0.88, h / ny));
                studCount++;
              }
            }
          }
        }
      }
    }

    // Each moving assembly gets one batch, independent of the number of accent colors.
    for (const [part, batch] of trim) {
      const tiles = new THREE.InstancedMesh(this.trimGeometry, this.trimMaterial, batch.length);
      tiles.name = 'moldedTrim';
      tiles.receiveShadow = true;
      const tint = new THREE.Color();
      batch.forEach((spec, i) => {
        const h = typeof spec.height === 'number' ? spec.height : brickHeight(spec.height);
        tmpQuat.setFromEuler(tmpEuler.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0));
        tmpPos.set(0,h/2,0).applyQuaternion(tmpQuat).add(tmpLocalPos.set(spec.gx,spec.y,spec.gz));
        tiles.setMatrixAt(i,tmpParentMat.compose(tmpPos,tmpQuat,tmpScale.set(spec.sx,h,spec.sz)));
        tiles.setColorAt(i,tint.setHex(PLASTIC_HEX[spec.color]));
      });
      parts[part].add(tiles);
    }

    // Build ONE InstancedMesh per (partGroup, color) bucket for ultra-low draw calls!
    for (const bucket of studBuckets.values()) {
      const mat = this.palette.get(bucket.color);
      const inst = new THREE.InstancedMesh(studGeom, mat, bucket.mats.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      for (let i = 0; i < bucket.mats.length; i++) {
        inst.setMatrixAt(i, bucket.mats[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      bucket.group.add(inst);
    }

    parts.evo2.visible = false;
    parts.evo3.visible = false;
    parts.evo4.visible = false;

    return { root, parts, reticleMaterials, brickCount, studCount };
  }

  getStudTopOffset(): number {
    return STUD_HEIGHT;
  }
}
