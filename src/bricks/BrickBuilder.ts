import * as THREE from 'three/webgpu';
import type { BrickPartGroup, PlasticColorName } from '../core/Types.ts';
import { BrickGeometryFactory } from './BrickGeometryFactory.ts';
import {
  brickHeight,
  STUD_HEIGHT,
  U,
  type BrickHeightKind,
} from './BrickMetrics.ts';
import { PlasticPalette } from './PlasticPalette.ts';

export type BrickKind = 'box' | 'curvedSight' | 'swordTip' | 'holoSight';

export interface BrickSpec {
  id?: string;
  kind?: BrickKind;
  /** Center position in normalized grid units; y is the bottom of the brick. */
  gx: number;
  y: number;
  gz: number;
  /** Span in stud units (for box). */
  sx: number;
  sz: number;
  height: BrickHeightKind | number;
  color: PlasticColorName;
  studs?: boolean;
  /** Optional explicit stud offset positions relative to brick center (in stud units). */
  studDirection?: 'up' | 'down' | 'front' | 'back' | 'left' | 'right';
  /** Optional sub-group tag for reload/evolution animation. */
  partGroup?: BrickPartGroup;
  /** Cast shadows (true for viewmodels/props). */
  castShadow?: boolean;
}

export interface BuiltBrickModel {
  root: THREE.Group;
  parts: Record<BrickPartGroup, THREE.Group>;
  brickCount: number;
  studCount: number;
}

export class BrickBuilder {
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
      'sightHinge',
      'energyCore',
      'pump',
      'bladeUpper',
      'evo2',
      'evo3',
    ];
    const parts = {} as Record<BrickPartGroup, THREE.Group>;
    for (const p of partNames) {
      const grp = new THREE.Group();
      grp.name = `part_${p}`;
      parts[p] = grp;
      root.add(grp);
    }

    const studGeom = this.geomFactory.getStudGeometry();
    let brickCount = 0;
    let studCount = 0;

    for (const spec of specs) {
      const targetGroup = parts[spec.partGroup ?? 'base'];
      const mat = this.palette.get(spec.color);
      const kind = spec.kind ?? 'box';
      const castShadow = spec.castShadow ?? true;
      brickCount++;

      if (kind === 'holoSight') {
        const pieceGroup = new THREE.Group();
        pieceGroup.position.set(spec.gx * U, spec.y, spec.gz * U);

        const metalMat = this.palette.get('gunmetal');
        const neonMat = this.palette.get('neonCyan');

        // Compact tactical reflex base & angled protective hood.
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.24, 1.38), metalMat);
        base.position.set(0, 0.12, 0);
        base.castShadow = castShadow;
        pieceGroup.add(base);

        const pillarGeom = new THREE.BoxGeometry(0.14, 0.96, 0.62);
        const leftPillar = new THREE.Mesh(pillarGeom, metalMat);
        leftPillar.position.set(-0.56, 0.70, 0);
        leftPillar.castShadow = castShadow;
        pieceGroup.add(leftPillar);

        const rightPillar = new THREE.Mesh(pillarGeom, metalMat);
        rightPillar.position.set(0.56, 0.70, 0);
        rightPillar.castShadow = castShadow;
        pieceGroup.add(rightPillar);

        const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.14, 0.60), metalMat);
        topBar.position.set(0, 1.18, 0);
        topBar.castShadow = castShadow;
        pieceGroup.add(topBar);

        // Glowing cyan accent pips flanking the optic frame.
        const pipGeom = new THREE.BoxGeometry(0.06, 0.42, 0.14);
        const leftPip = new THREE.Mesh(pipGeom, neonMat);
        leftPip.position.set(-0.65, 0.72, 0);
        pieceGroup.add(leftPip);
        const rightPip = new THREE.Mesh(pipGeom, neonMat);
        rightPip.position.set(0.65, 0.72, 0);
        pieceGroup.add(rightPip);

        // Translucent glowing cyan holographic reticle plane centered at (0, 0.78, 0).
        const reticleMat = new THREE.MeshBasicMaterial({
          map: this.palette.getHoloReticleTexture(),
          color: 0x00f2fe,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const reticle = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.74), reticleMat);
        reticle.position.set(0, 0.78, 0);
        reticle.name = 'holoReticle';
        pieceGroup.add(reticle);

        targetGroup.add(pieceGroup);
        continue;
      }

      if (kind === 'curvedSight') {
        const pieceGroup = new THREE.Group();
        pieceGroup.position.set(spec.gx * U, spec.y, spec.gz * U);

        const bodyMesh = new THREE.Mesh(this.geomFactory.getCurvedSightGeometry(), mat);
        bodyMesh.castShadow = castShadow;
        bodyMesh.receiveShadow = true;
        pieceGroup.add(bodyMesh);

        if (spec.studs !== false) {
          // Elevated yellow stud seated on the flat rear shoulder (+Z) of the curved sight.
          const studMesh = new THREE.Mesh(studGeom, mat);
          studMesh.position.set(0, 0.94, 0.56);
          studMesh.castShadow = castShadow;
          studMesh.receiveShadow = true;
          pieceGroup.add(studMesh);
          studCount++;
        }

        targetGroup.add(pieceGroup);
        continue;
      }

      if (kind === 'swordTip') {
        const pieceGroup = new THREE.Group();
        pieceGroup.position.set(spec.gx * U, spec.y, spec.gz * U);

        const bodyMesh = new THREE.Mesh(this.geomFactory.getSwordTipGeometry(), mat);
        bodyMesh.castShadow = castShadow;
        bodyMesh.receiveShadow = true;
        pieceGroup.add(bodyMesh);

        if (spec.studs !== false) {
          const studMesh = new THREE.Mesh(studGeom, mat);
          studMesh.position.set(0, brickHeight('tall') - 0.14, 0);
          studMesh.castShadow = castShadow;
          studMesh.receiveShadow = true;
          pieceGroup.add(studMesh);
          studCount++;
        }

        targetGroup.add(pieceGroup);
        continue;
      }

      const h = typeof spec.height === 'number' ? spec.height : brickHeight(spec.height);
      const bodyGeom = this.geomFactory.getBrickBodyGeometry(spec.sx, spec.sz, h);
      const brickGroup = new THREE.Group();
      brickGroup.position.set(spec.gx * U, spec.y, spec.gz * U);

      const bodyMesh = new THREE.Mesh(bodyGeom, mat);
      bodyMesh.castShadow = castShadow;
      bodyMesh.receiveShadow = true;
      brickGroup.add(bodyMesh);

      if (spec.studs) {
        const dir = spec.studDirection ?? 'up';
        if (dir === 'up') {
          for (let ix = 0; ix < spec.sx; ix++) {
            for (let iz = 0; iz < spec.sz; iz++) {
              const sx = (ix - (spec.sx - 1) * 0.5) * U;
              const sz = (iz - (spec.sz - 1) * 0.5) * U;
              const stud = new THREE.Mesh(studGeom, mat);
              stud.position.set(sx, h - 0.04, sz);
              stud.castShadow = castShadow;
              stud.receiveShadow = true;
              brickGroup.add(stud);
              studCount++;
            }
          }
        } else if (dir === 'front' || dir === 'back') {
          const sign = dir === 'front' ? -1 : 1;
          for (let ix = 0; ix < spec.sx; ix++) {
            const sx = (ix - (spec.sx - 1) * 0.5) * U;
            const stud = new THREE.Mesh(studGeom, mat);
            stud.rotation.x = sign * (Math.PI / 2);
            stud.position.set(sx, h * 0.5, sign * (spec.sz * 0.5 * U - 0.04));
            stud.castShadow = castShadow;
            stud.receiveShadow = true;
            brickGroup.add(stud);
            studCount++;
          }
        } else if (dir === 'left' || dir === 'right') {
          const sign = dir === 'right' ? 1 : -1;
          for (let iz = 0; iz < spec.sz; iz++) {
            const sz = (iz - (spec.sz - 1) * 0.5) * U;
            const stud = new THREE.Mesh(studGeom, mat);
            stud.rotation.z = -sign * (Math.PI / 2);
            stud.position.set(sign * (spec.sx * 0.5 * U - 0.04), h * 0.5, sz);
            stud.castShadow = castShadow;
            stud.receiveShadow = true;
            brickGroup.add(stud);
            studCount++;
          }
        }
      }

      targetGroup.add(brickGroup);
    }

    // By default, evolution attachments and hidden energy core start hidden until triggered.
    parts.evo2.visible = false;
    parts.evo3.visible = false;
    parts.energyCore.visible = false;

    return { root, parts, brickCount, studCount };
  }

  /** Helper exposing stud height for sight calibration tests. */
  getStudTopOffset(): number {
    return STUD_HEIGHT;
  }
}
