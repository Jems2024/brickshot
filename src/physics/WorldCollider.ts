import type { AABB, PlasticColorName, Vec3 } from '../core/Types.ts';

export interface ColliderBox extends AABB {
  id: number;
  kind: 'static' | 'destructible';
  brickId?: number;
  hp?: number;
  maxHp?: number;
  color?: PlasticColorName;
  active: boolean;
}

export interface RayHit {
  distance: number;
  point: Vec3;
  normal: Vec3;
  kind: 'static' | 'destructible';
  brickId?: number;
  box: ColliderBox;
}

export interface BrickDamageResult {
  destroyed: boolean;
  brickId: number;
  color: PlasticColorName;
  center: Vec3;
}

export class WorldCollider {
  private boxes: ColliderBox[] = [];
  private brickMap = new Map<number, ColliderBox>();
  private nextId = 1;
  private onBrickDestroyed: ((brickId: number, center: Vec3, color: PlasticColorName) => void) | null = null;

  setBrickDestroyedHandler(
    fn: (brickId: number, center: Vec3, color: PlasticColorName) => void,
  ): void {
    this.onBrickDestroyed = fn;
  }

  clear(): void {
    this.boxes.length = 0;
    this.brickMap.clear();
    this.nextId = 1;
  }

  addStaticBox(aabb: AABB): ColliderBox {
    const box: ColliderBox = {
      id: this.nextId++,
      kind: 'static',
      active: true,
      ...aabb,
    };
    this.boxes.push(box);
    return box;
  }

  addDestructibleBrick(
    brickId: number,
    aabb: AABB,
    hp: number,
    color: PlasticColorName,
  ): ColliderBox {
    const box: ColliderBox = {
      id: this.nextId++,
      kind: 'destructible',
      brickId,
      hp,
      maxHp: hp,
      color,
      active: true,
      ...aabb,
    };
    this.boxes.push(box);
    this.brickMap.set(brickId, box);
    return box;
  }

  getActiveBoxes(): readonly ColliderBox[] {
    return this.boxes;
  }

  getDestructibleCount(): number {
    let n = 0;
    for (const b of this.brickMap.values()) {
      if (b.active) n++;
    }
    return n;
  }

  damageBrick(brickId: number, damage: number): BrickDamageResult | null {
    const box = this.brickMap.get(brickId);
    if (!box || !box.active || box.hp === undefined || !box.color) return null;

    box.hp -= damage;
    const center: Vec3 = {
      x: (box.minX + box.maxX) * 0.5,
      y: (box.minY + box.maxY) * 0.5,
      z: (box.minZ + box.maxZ) * 0.5,
    };

    if (box.hp <= 0) {
      box.active = false;
      this.onBrickDestroyed?.(brickId, center, box.color);
      return { destroyed: true, brickId, color: box.color, center };
    }
    return { destroyed: false, brickId, color: box.color, center };
  }

  /** Fast slab raycast against all active static & destructible AABBs. */
  raycast(origin: Vec3, dir: Vec3, maxDist: number): RayHit | null {
    let bestT = maxDist;
    let bestBox: ColliderBox | null = null;
    let bestNx = 0;
    let bestNy = 0;
    let bestNz = 0;

    const invX = Math.abs(dir.x) > 1e-8 ? 1 / dir.x : Infinity;
    const invY = Math.abs(dir.y) > 1e-8 ? 1 / dir.y : Infinity;
    const invZ = Math.abs(dir.z) > 1e-8 ? 1 / dir.z : Infinity;

    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (!b.active) continue;

      let tmin = -Infinity;
      let tmax = bestT;
      let nx = 0;
      let ny = 0;
      let nz = 0;

      // X slab
      if (invX === Infinity) {
        if (origin.x < b.minX || origin.x > b.maxX) continue;
      } else {
        const tx1 = (b.minX - origin.x) * invX;
        const tx2 = (b.maxX - origin.x) * invX;
        const tNear = Math.min(tx1, tx2);
        const tFar = Math.max(tx1, tx2);
        if (tNear > tmin) {
          tmin = tNear;
          nx = invX > 0 ? -1 : 1;
          ny = 0;
          nz = 0;
        }
        tmax = Math.min(tmax, tFar);
        if (tmin > tmax) continue;
      }

      // Y slab
      if (invY === Infinity) {
        if (origin.y < b.minY || origin.y > b.maxY) continue;
      } else {
        const ty1 = (b.minY - origin.y) * invY;
        const ty2 = (b.maxY - origin.y) * invY;
        const tNear = Math.min(ty1, ty2);
        const tFar = Math.max(ty1, ty2);
        if (tNear > tmin) {
          tmin = tNear;
          nx = 0;
          ny = invY > 0 ? -1 : 1;
          nz = 0;
        }
        tmax = Math.min(tmax, tFar);
        if (tmin > tmax) continue;
      }

      // Z slab
      if (invZ === Infinity) {
        if (origin.z < b.minZ || origin.z > b.maxZ) continue;
      } else {
        const tz1 = (b.minZ - origin.z) * invZ;
        const tz2 = (b.maxZ - origin.z) * invZ;
        const tNear = Math.min(tz1, tz2);
        const tFar = Math.max(tz1, tz2);
        if (tNear > tmin) {
          tmin = tNear;
          nx = 0;
          ny = 0;
          nz = invZ > 0 ? -1 : 1;
        }
        tmax = Math.min(tmax, tFar);
        if (tmin > tmax) continue;
      }

      if (tmin >= 0 && tmin < bestT) {
        bestT = tmin;
        bestBox = b;
        bestNx = nx;
        bestNy = ny;
        bestNz = nz;
      }
    }

    if (!bestBox) return null;
    return {
      distance: bestT,
      point: {
        x: origin.x + dir.x * bestT,
        y: origin.y + dir.y * bestT,
        z: origin.z + dir.z * bestT,
      },
      normal: { x: bestNx, y: bestNy, z: bestNz },
      kind: bestBox.kind,
      brickId: bestBox.brickId,
      box: bestBox,
    };
  }

  hasLineOfSight(from: Vec3, to: Vec3): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.05) return true;
    const inv = 1 / dist;
    const hit = this.raycast(from, { x: dx * inv, y: dy * inv, z: dz * inv }, dist - 0.05);
    return hit === null;
  }

  /** Tests if an axis-aligned character box overlaps any active collider. */
  intersects(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): boolean {
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (!b.active) continue;
      if (
        maxX > b.minX &&
        minX < b.maxX &&
        maxY > b.minY &&
        minY < b.maxY &&
        maxZ > b.minZ &&
        minZ < b.maxZ
      ) {
        return true;
      }
    }
    return false;
  }
}
