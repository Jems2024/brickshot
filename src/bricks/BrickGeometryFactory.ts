import * as THREE from 'three/webgpu';
import {
  BEVEL_SEGMENTS,
  BEVEL_SIZE,
  BRICK_GAP,
  CORNER_RADIUS,
  H_TALL,
  STUD_CHAMFER_H,
  STUD_HEIGHT,
  STUD_RADIUS,
  STUD_TOP_RADIUS,
  U,
} from './BrickMetrics.ts';

function roundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return shape;
}

/**
 * Pure `three/webgpu` rounded box geometry (avoids pulling in bare `'three'` from addons).
 * Subdivides a unit BoxGeometry and projects corners radially onto a sphere of radius `r`
 * around an inner box, yielding smooth beveled edges and analytical vertex normals.
 */
export function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius: number,
  segments = 3,
): THREE.BufferGeometry {
  const segs = Math.max(1, Math.floor(segments));
  const totalSegs = segs * 2 + 1;
  const hw = Math.max(0.001, width * 0.5);
  const hh = Math.max(0.001, height * 0.5);
  const hd = Math.max(0.001, depth * 0.5);
  const r = Math.min(hw, hh, hd, Math.max(0.0001, radius));

  const geom = new THREE.BoxGeometry(width, height, depth, totalSegs, totalSegs, totalSegs);
  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;

  const ix = Math.max(0, hw - r);
  const iy = Math.max(0, hh - r);
  const iz = Math.max(0, hd - r);

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);

    const cx = Math.max(-ix, Math.min(ix, px));
    const cy = Math.max(-iy, Math.min(iy, py));
    const cz = Math.max(-iz, Math.min(iz, pz));

    let dx = px - cx;
    let dy = py - cy;
    let dz = pz - cz;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-6) {
      dx /= len;
      dy /= len;
      dz /= len;
      pos.setXYZ(i, cx + dx * r, cy + dy * r, cz + dz * r);
      norm.setXYZ(i, dx, dy, dz);
    }
  }

  pos.needsUpdate = true;
  norm.needsUpdate = true;
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

export class BrickGeometryFactory {
  private bodyCache = new Map<string, THREE.BufferGeometry>();
  private roundedBoxCache = new Map<string, THREE.BufferGeometry>();
  private studGeom: THREE.BufferGeometry | null = null;
  private curvedSightGeom: THREE.BufferGeometry | null = null;
  private swordTipGeom: THREE.BufferGeometry | null = null;
  private unitBrickWithStudGeom: THREE.BufferGeometry | null = null;
  private beveledArenaBoxGeom: THREE.BufferGeometry | null = null;

  getRoundedBoxGeometry(
    width: number,
    height: number,
    depth: number,
    radius: number,
    segments = 3,
  ): THREE.BufferGeometry {
    const key = `${width.toFixed(4)}x${height.toFixed(4)}x${depth.toFixed(4)}r${radius.toFixed(4)}s${segments}`;
    let geom = this.roundedBoxCache.get(key);
    if (geom) return geom;
    geom = createRoundedBoxGeometry(width, height, depth, radius, segments);
    this.roundedBoxCache.set(key, geom);
    return geom;
  }

  /**
   * Returns a beveled rectangular brick body centered in X and Z,
   * resting on y = 0 and extending to y = height - BRICK_GAP.
   */
  getBrickBodyGeometry(studsX: number, studsZ: number, rawHeight: number): THREE.BufferGeometry {
    const key = `${studsX}x${studsZ}x${rawHeight.toFixed(3)}`;
    let geom = this.bodyCache.get(key);
    if (geom) return geom;

    const w = Math.max(0.2, studsX * U - BRICK_GAP - BEVEL_SIZE * 2);
    const d = Math.max(0.2, studsZ * U - BRICK_GAP - BEVEL_SIZE * 2);
    const h = Math.max(0.1, rawHeight - BRICK_GAP - BEVEL_SIZE * 2);

    const shape = roundedRectShape(w, d, CORNER_RADIUS);
    geom = new THREE.ExtrudeGeometry(shape, {
      depth: h,
      bevelEnabled: true,
      bevelThickness: BEVEL_SIZE,
      bevelSize: BEVEL_SIZE,
      bevelSegments: BEVEL_SEGMENTS,
      curveSegments: 8,
    });

    // Extrude runs along +Z; rotate so extrusion height goes along +Y and rests at y = 0.
    geom.rotateX(-Math.PI / 2);
    geom.computeBoundingBox();
    if (geom.boundingBox) {
      geom.translate(0, -geom.boundingBox.min.y, 0);
    }
    geom.computeVertexNormals();
    this.bodyCache.set(key, geom);
    return geom;
  }

  /**
   * Iconic Mega Bloks cylindrical stud with 45-degree chamfered top rim
   * and a subtle top recessed ring. Origin is at the bottom center (y = 0).
   */
  getStudGeometry(): THREE.BufferGeometry {
    if (this.studGeom) return this.studGeom;

    const straightH = STUD_HEIGHT - STUD_CHAMFER_H;
    const points: THREE.Vector2[] = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(STUD_RADIUS * 0.88, 0),
      new THREE.Vector2(STUD_RADIUS, 0.048),
      new THREE.Vector2(STUD_RADIUS, straightH),
      new THREE.Vector2(STUD_TOP_RADIUS, STUD_HEIGHT),
      new THREE.Vector2(STUD_TOP_RADIUS * 0.72, STUD_HEIGHT),
      new THREE.Vector2(STUD_TOP_RADIUS * 0.66, STUD_HEIGHT - 0.025),
      new THREE.Vector2(0, STUD_HEIGHT - 0.025),
    ];

    this.studGeom = new THREE.LatheGeometry(points, 24);
    this.studGeom.computeVertexNormals();
    return this.studGeom;
  }

  /**
   * Weapon 2 (ARC-BLASTER) yellow curved sight piece seen in IMG_4147 / IMG_4149 / IMG_4151.
   * Built in local space centered in X (width ~1U), resting on y = 0, extending forward
   * from rear z = +1.02 to nose z = -1.12 (rear shoulder at +z holds the elevated yellow stud).
   */
  getCurvedSightGeometry(): THREE.BufferGeometry {
    if (this.curvedSightGeom) return this.curvedSightGeom;

    const thickness = U - BRICK_GAP - BEVEL_SIZE * 2;
    // Profile in 2D (x = length along local -Z after rotation, y = vertical height).
    const shape = new THREE.Shape();
    shape.moveTo(-1.0, 0);
    shape.lineTo(1.06, 0);
    shape.lineTo(1.06, 0.22);
    // Smooth convex arc sweeping up toward the rear shoulder.
    shape.bezierCurveTo(0.82, 0.76, 0.2, 0.96, -0.35, 0.96);
    shape.lineTo(-0.96, 0.96);
    shape.quadraticCurveTo(-1.02, 0.96, -1.02, 0.88);
    shape.lineTo(-1.02, 0);

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: BEVEL_SIZE,
      bevelSize: BEVEL_SIZE,
      bevelSegments: 2,
      curveSegments: 16,
    });

    // Center thickness on X and map shape +X -> local -Z (forward muzzle direction).
    geom.translate(0, 0, -thickness * 0.5);
    geom.rotateY(Math.PI / 2);
    geom.computeBoundingBox();
    if (geom.boundingBox) {
      geom.translate(0, -geom.boundingBox.min.y, 0);
    }
    geom.computeVertexNormals();
    this.curvedSightGeom = geom;
    return this.curvedSightGeom;
  }

  /**
   * Weapon 4 (BLOK-BLADE) orange rounded arch tip seen in IMG_4155 / IMG_4156.
   * Width = 2U along X, depth = 1U along Z, height = H_TALL, resting on y = 0.
   */
  getSwordTipGeometry(): THREE.BufferGeometry {
    if (this.swordTipGeom) return this.swordTipGeom;

    const hw = U - BRICK_GAP * 0.5 - BEVEL_SIZE;
    const depth = U - BRICK_GAP - BEVEL_SIZE * 2;
    const topH = H_TALL - BRICK_GAP - BEVEL_SIZE * 2;

    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(hw, topH * 0.36);
    shape.bezierCurveTo(hw, topH * 0.88, hw * 0.56, topH, hw * 0.25, topH);
    shape.lineTo(-hw * 0.25, topH);
    shape.bezierCurveTo(-hw * 0.56, topH, -hw, topH * 0.88, -hw, topH * 0.36);
    shape.closePath();

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: BEVEL_SIZE,
      bevelSize: BEVEL_SIZE,
      bevelSegments: 2,
      curveSegments: 14,
    });
    geom.translate(0, 0, -depth * 0.5);
    geom.computeBoundingBox();
    if (geom.boundingBox) {
      geom.translate(0, -geom.boundingBox.min.y, 0);
    }
    geom.computeVertexNormals();
    this.swordTipGeom = geom;
    return this.swordTipGeom;
  }

  /** Fast combined 1x1x1 cube with chamfered stud on top for instanced debris & arena cover. */
  getUnitBrickWithStudGeometry(): THREE.BufferGeometry {
    if (this.unitBrickWithStudGeom) return this.unitBrickWithStudGeom;

    const body = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    const stud = new THREE.CylinderGeometry(0.28, 0.33, 0.26, 12);
    stud.translate(0, 0.48 + 0.13, 0);

    this.unitBrickWithStudGeom = mergeSimpleGeometries([body, stud]);
    body.dispose();
    stud.dispose();
    return this.unitBrickWithStudGeom;
  }

  /**
   * Unit 1x1x1 slightly beveled cube centered at (0,0,0) so large instanced arena
   * structures catch sunset & cyan neon rim highlights cleanly on WebGPU.
   */
  getBeveledArenaBoxGeometry(): THREE.BufferGeometry {
    if (this.beveledArenaBoxGeom) return this.beveledArenaBoxGeom;

    const inner = 0.92;
    const bevel = 0.04;
    const shape = roundedRectShape(inner, inner, 0.05);
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: inner,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 6,
    });
    geom.center();
    geom.computeVertexNormals();
    this.beveledArenaBoxGeom = geom;
    return this.beveledArenaBoxGeom;
  }

  dispose(): void {
    for (const geom of this.bodyCache.values()) geom.dispose();
    this.bodyCache.clear();
    for (const geom of this.roundedBoxCache.values()) geom.dispose();
    this.roundedBoxCache.clear();
    this.studGeom?.dispose();
    this.curvedSightGeom?.dispose();
    this.swordTipGeom?.dispose();
    this.unitBrickWithStudGeom?.dispose();
    this.beveledArenaBoxGeom?.dispose();
  }
}

function mergeSimpleGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position;
    let norm = g.attributes.normal;
    if (!norm) {
      g.computeVertexNormals();
      norm = g.attributes.normal;
    }
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    offset += pos.count;
    if (g !== geometries[0] && !geometries.includes(g)) {
      g.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
