import * as THREE from 'three/webgpu';
import type { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PLASTIC_HEX, type PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { PlasticColorName, Vec3 } from '../core/Types.ts';
import type { WorldCollider } from './WorldCollider.ts';

interface DebrisParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: number;
  age: number;
  life: number;
  bounces: number;
  colorHex: number;
}

export interface EvoCube {
  active: boolean;
  id: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  bobPhase: number;
  colorHex: number;
}

const MAX_DEBRIS = 240;
const MAX_CUBES = 48;
const CUBE_COLORS = [0x22e8ff, 0xffd029, 0x84cc16, 0xff5e0e];
const EXPLOSION_COLORS: PlasticColorName[] = [
  'orange',
  'red',
  'cyan',
  'lime',
  'yellow',
  'purple',
  'darkBlue',
];

export class DebrisPhysics {
  readonly group = new THREE.Group();
  private debrisMesh: THREE.InstancedMesh;
  private cubeMesh: THREE.InstancedMesh;
  private cubeHaloMesh: THREE.InstancedMesh;
  private cubeBeamMesh: THREE.InstancedMesh;
  private debris: DebrisParticle[] = [];
  private cubes: EvoCube[] = [];
  private nextCubeId = 1;
  private netCubePhase = 0;
  private bus: EventBus;
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();

  constructor(
    geomFactory: BrickGeometryFactory,
    palette: PlasticPalette,
    bus: EventBus,
  ) {
    this.bus = bus;

    const unitGeom = geomFactory.getUnitBrickWithStudGeometry();
    const debrisMat = palette.createInstancedBase(0.24, 0.88);
    this.debrisMesh = new THREE.InstancedMesh(unitGeom, debrisMat, MAX_DEBRIS);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.castShadow = false;
    this.debrisMesh.receiveShadow = true;
    this.debrisMesh.count = MAX_DEBRIS;

    const cubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe8b44c,
      emissiveIntensity: 0.95,
      roughness: 0.16,
      metalness: 0.12,
    });
    this.cubeMesh = new THREE.InstancedMesh(unitGeom, cubeMat, MAX_CUBES);
    this.cubeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cubeMesh.frustumCulled = false;
    this.cubeMesh.castShadow = false;
    this.cubeMesh.receiveShadow = false;
    this.cubeMesh.count = MAX_CUBES;

    const haloGeom = new THREE.RingGeometry(0.3, 0.54, 24);
    haloGeom.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.cubeHaloMesh = new THREE.InstancedMesh(haloGeom, haloMat, MAX_CUBES);
    this.cubeHaloMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cubeHaloMesh.frustumCulled = false;
    this.cubeHaloMesh.count = MAX_CUBES;

    const beamGeom = new THREE.CylinderGeometry(0.05, 0.18, 2.2, 10, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.cubeBeamMesh = new THREE.InstancedMesh(beamGeom, beamMat, MAX_CUBES);
    this.cubeBeamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cubeBeamMesh.frustumCulled = false;
    this.cubeBeamMesh.count = MAX_CUBES;

    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: 0,
        age: 0,
        life: 6,
        bounces: 0,
        colorHex: 0xffffff,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
      this.debrisMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }

    for (let i = 0; i < MAX_CUBES; i++) {
      this.cubes.push({
        active: false,
        id: 0,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 18,
        bobPhase: 0,
        colorHex: 0x22e8ff,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.cubeMesh.setMatrixAt(i, this.dummy.matrix);
      this.cubeMesh.setColorAt(i, this.tmpColor.setHex(0x22e8ff));
      this.cubeHaloMesh.setMatrixAt(i, this.dummy.matrix);
      this.cubeHaloMesh.setColorAt(i, this.tmpColor.setHex(0x22e8ff));
      this.cubeBeamMesh.setMatrixAt(i, this.dummy.matrix);
      this.cubeBeamMesh.setColorAt(i, this.tmpColor.setHex(0x22e8ff));
    }

    this.group.add(this.debrisMesh, this.cubeMesh, this.cubeHaloMesh, this.cubeBeamMesh);
  }

  private setCubeColorAt(index: number, hex: number): void {
    this.tmpColor.setHex(hex);
    this.cubeMesh.setColorAt(index, this.tmpColor);
    this.cubeHaloMesh.setColorAt(index, this.tmpColor);
    this.cubeBeamMesh.setColorAt(index, this.tmpColor);
  }

  private hideCubeVisual(index: number): void {
    this.dummy.position.set(0, -100, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    this.cubeMesh.setMatrixAt(index, this.dummy.matrix);
    this.cubeHaloMesh.setMatrixAt(index, this.dummy.matrix);
    this.cubeBeamMesh.setMatrixAt(index, this.dummy.matrix);
  }

  private writeCubeVisual(index: number, x: number, y: number, z: number, bobPhase: number): void {
    const pulse = 0.5 + Math.sin(bobPhase * 1.4) * 0.05;
    this.dummy.position.set(x, y + Math.sin(bobPhase) * 0.16, z);
    this.dummy.rotation.set(0.35, bobPhase * 0.9, 0.25);
    this.dummy.scale.setScalar(pulse);
    this.dummy.updateMatrix();
    this.cubeMesh.setMatrixAt(index, this.dummy.matrix);

    const haloPulse = 0.92 + Math.sin(bobPhase * 1.6) * 0.14;
    this.dummy.position.set(x, 0.06, z);
    this.dummy.rotation.set(0, bobPhase * 0.6, 0);
    this.dummy.scale.setScalar(haloPulse);
    this.dummy.updateMatrix();
    this.cubeHaloMesh.setMatrixAt(index, this.dummy.matrix);

    this.dummy.position.set(x, Math.max(0.95, y + 0.45), z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(1, 0.95 + Math.sin(bobPhase * 1.2) * 0.1, 1);
    this.dummy.updateMatrix();
    this.cubeBeamMesh.setMatrixAt(index, this.dummy.matrix);
  }

  clear(): void {
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris[i].active = false;
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < MAX_CUBES; i++) {
      this.cubes[i].active = false;
      this.hideCubeVisual(i);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    this.cubeMesh.instanceMatrix.needsUpdate = true;
    this.cubeHaloMesh.instanceMatrix.needsUpdate = true;
    this.cubeBeamMesh.instanceMatrix.needsUpdate = true;
  }

  spawnBrickBurst(
    origin: Vec3,
    count: number,
    color?: PlasticColorName,
    speed = 6.5,
    scale = 0.24,
  ): void {
    let spawned = 0;
    for (let i = 0; i < MAX_DEBRIS && spawned < count; i++) {
      const d = this.debris[i];
      if (d.active) continue;
      d.active = true;
      d.age = 0;
      d.life = 4.6 + Math.random() * 2.2;
      d.bounces = 0;
      d.scale = scale * (0.75 + Math.random() * 0.55);
      d.pos.set(
        origin.x + (Math.random() - 0.5) * 0.45,
        origin.y + (Math.random() - 0.5) * 0.45,
        origin.z + (Math.random() - 0.5) * 0.45,
      );
      const angle = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.85) * speed;
      d.vel.set(
        Math.cos(angle) * horiz,
        speed * (0.45 + Math.random() * 0.65),
        Math.sin(angle) * horiz,
      );
      d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.angVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      );
      const colName = color ?? EXPLOSION_COLORS[(Math.random() * EXPLOSION_COLORS.length) | 0];
      d.colorHex = PLASTIC_HEX[colName];
      this.debrisMesh.setColorAt(i, this.tmpColor.setHex(d.colorHex));
      spawned++;
    }
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  /** Ejects a single reload piece (cyan pistol mag, yellow blaster core, purple rifle block). */
  spawnReloadPiece(origin: Vec3, velocity: Vec3, color: PlasticColorName): void {
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debris[i];
      if (!d.active) {
        d.active = true;
        d.age = 0;
        d.life = 4.2;
        d.bounces = 0;
        d.scale = 0.14;
        d.pos.set(origin.x, origin.y, origin.z);
        d.vel.set(velocity.x, velocity.y, velocity.z);
        d.rot.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
        d.angVel.set(6, -9, 7);
        d.colorHex = PLASTIC_HEX[color];
        this.debrisMesh.setColorAt(i, this.tmpColor.setHex(d.colorHex));
        if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
        return;
      }
    }
  }

  /** Drops floating glowing collectible Evo Cubes when an enemy is eliminated. */
  spawnEvoCubes(origin: Vec3, count = 3): void {
    let spawned = 0;
    for (let i = 0; i < MAX_CUBES && spawned < count; i++) {
      const c = this.cubes[i];
      if (c.active) continue;
      c.active = true;
      c.id = this.nextCubeId++;
      c.age = 0;
      c.life = 18;
      c.bobPhase = Math.random() * Math.PI * 2;
      c.pos.set(origin.x, origin.y + 0.85, origin.z);
      const angle = (spawned / count) * Math.PI * 2 + Math.random() * 0.5;
      c.vel.set(Math.cos(angle) * 3.2, 4.4 + Math.random() * 1.4, Math.sin(angle) * 3.2);
      c.colorHex = CUBE_COLORS[spawned % CUBE_COLORS.length];
      this.setCubeColorAt(i, c.colorHex);
      spawned++;
    }
    if (this.cubeMesh.instanceColor) {
      this.cubeMesh.instanceColor.needsUpdate = true;
    }
    if (this.cubeHaloMesh.instanceColor) {
      this.cubeHaloMesh.instanceColor.needsUpdate = true;
    }
    if (this.cubeBeamMesh.instanceColor) {
      this.cubeBeamMesh.instanceColor.needsUpdate = true;
    }
  }

  /** Renders authoritative online Evo Cubes with ground halos and vertical beacons. */
  syncNetCubes(
    netCubes: readonly { id: number; pos: Vec3; colorIndex: number }[],
    dt: number,
  ): void {
    this.netCubePhase += dt * 4.2;
    const count = Math.min(netCubes.length, MAX_CUBES);
    for (let i = 0; i < count; i++) {
      const nc = netCubes[i];
      const c = this.cubes[i];
      c.active = true;
      c.id = nc.id;
      c.pos.set(nc.pos.x, nc.pos.y, nc.pos.z);
      c.colorHex = CUBE_COLORS[nc.colorIndex % CUBE_COLORS.length];
      this.setCubeColorAt(i, c.colorHex);
      const phase = this.netCubePhase + (nc.id % 7) * 0.9;
      this.writeCubeVisual(i, nc.pos.x, Math.max(0.68, nc.pos.y + 0.35), nc.pos.z, phase);
    }
    for (let i = count; i < MAX_CUBES; i++) {
      this.cubes[i].active = false;
      this.hideCubeVisual(i);
    }
    this.cubeMesh.instanceMatrix.needsUpdate = true;
    this.cubeHaloMesh.instanceMatrix.needsUpdate = true;
    this.cubeBeamMesh.instanceMatrix.needsUpdate = true;
    if (this.cubeMesh.instanceColor) this.cubeMesh.instanceColor.needsUpdate = true;
    if (this.cubeHaloMesh.instanceColor) this.cubeHaloMesh.instanceColor.needsUpdate = true;
    if (this.cubeBeamMesh.instanceColor) this.cubeBeamMesh.instanceColor.needsUpdate = true;
  }

  getActiveCubes(): readonly EvoCube[] {
    return this.cubes;
  }

  /**
   * Updates bouncing physical bricks and collectible glowing cubes.
   * Calls `onPickup` whenever an entity pulls in and collects a cube.
   */
  update(
    dt: number,
    world: WorldCollider,
    collectors: { id: string; pos: Vec3; isPlayer: boolean; active: boolean }[],
    onPickup: (collectorId: string, isPlayer: boolean) => void,
    skipCubeSim = false,
  ): void {
    let bouncedThisFrame = false;

    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debris[i];
      if (!d.active) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      d.vel.y -= 19.5 * dt;
      d.pos.x += d.vel.x * dt;
      d.pos.y += d.vel.y * dt;
      d.pos.z += d.vel.z * dt;

      const r = d.scale * 0.5;
      if (d.pos.y < r) {
        d.pos.y = r;
        if (Math.abs(d.vel.y) > 1.8 && d.bounces < 3) {
          d.vel.y = -d.vel.y * 0.45;
          d.vel.x *= 0.72;
          d.vel.z *= 0.72;
          d.angVel.multiplyScalar(0.68);
          d.bounces++;
          bouncedThisFrame = true;
        } else {
          d.vel.y = 0;
          d.vel.x *= 0.85;
          d.vel.z *= 0.85;
          d.angVel.multiplyScalar(0.75);
        }
      }

      // Arena perimeter bounce.
      const bound = 18.4;
      if (d.pos.x < -bound) { d.pos.x = -bound; d.vel.x = Math.abs(d.vel.x) * 0.5; }
      if (d.pos.x > bound) { d.pos.x = bound; d.vel.x = -Math.abs(d.vel.x) * 0.5; }
      if (d.pos.z < -bound) { d.pos.z = -bound; d.vel.z = Math.abs(d.vel.z) * 0.5; }
      if (d.pos.z > bound) { d.pos.z = bound; d.vel.z = -Math.abs(d.vel.z) * 0.5; }

      d.rot.x += d.angVel.x * dt;
      d.rot.y += d.angVel.y * dt;
      d.rot.z += d.angVel.z * dt;

      const fade = d.age > d.life - 0.8 ? Math.max(0, (d.life - d.age) / 0.8) : 1;
      this.dummy.position.copy(d.pos);
      this.dummy.rotation.copy(d.rot);
      this.dummy.scale.setScalar(d.scale * fade);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }

    if (bouncedThisFrame) {
      this.bus.emit('brickBounce', { intensity: 0.6 });
    }

    if (skipCubeSim) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
      return;
    }

    // Update floating magnetic Evo Cubes.
    for (let i = 0; i < MAX_CUBES; i++) {
      const c = this.cubes[i];
      if (!c.active) {
        this.hideCubeVisual(i);
        continue;
      }

      c.age += dt;
      if (c.age >= c.life) {
        c.active = false;
        this.hideCubeVisual(i);
        continue;
      }

      c.bobPhase += dt * 4.2;
      c.vel.y -= 18 * dt;
      c.pos.x += c.vel.x * dt;
      c.pos.y += c.vel.y * dt;
      c.pos.z += c.vel.z * dt;

      if (c.pos.y < 0.68) {
        c.pos.y = 0.68;
        if (Math.abs(c.vel.y) > 1.2) {
          c.vel.y = -c.vel.y * 0.42;
        } else {
          c.vel.y = 0;
        }
        c.vel.x *= 0.88;
        c.vel.z *= 0.88;
      }

      // Arena perimeter containment.
      const bound = 18.2;
      if (c.pos.x < -bound) { c.pos.x = -bound; c.vel.x = Math.abs(c.vel.x) * 0.5; }
      if (c.pos.x > bound) { c.pos.x = bound; c.vel.x = -Math.abs(c.vel.x) * 0.5; }
      if (c.pos.z < -bound) { c.pos.z = -bound; c.vel.z = Math.abs(c.vel.z) * 0.5; }
      if (c.pos.z > bound) { c.pos.z = bound; c.vel.z = -Math.abs(c.vel.z) * 0.5; }

      // Simple obstacle containment.
      if (world.intersects(c.pos.x - 0.25, c.pos.y - 0.1, c.pos.z - 0.25, c.pos.x + 0.25, c.pos.y + 0.3, c.pos.z + 0.25)) {
        c.vel.x *= -0.5;
        c.vel.z *= -0.5;
      }

      // Magnetic pull toward nearby living players/bots.
      let collected = false;
      for (const col of collectors) {
        if (!col.active) continue;
        const dx = col.pos.x - c.pos.x;
        const dy = col.pos.y + 0.9 - c.pos.y;
        const dz = col.pos.z - c.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        const pullRadius = col.isPlayer ? 3.8 : 2.1;
        if (dist < 1.25) {
          c.active = false;
          onPickup(col.id, col.isPlayer);
          collected = true;
          break;
        } else if (dist < pullRadius && dist > 0.01) {
          const pull = (1 - dist / pullRadius) * 14 * dt;
          c.pos.x += (dx / dist) * pull;
          c.pos.y += (dy / dist) * pull;
          c.pos.z += (dz / dist) * pull;
        }
      }

      if (collected) {
        this.hideCubeVisual(i);
        continue;
      }

      this.writeCubeVisual(i, c.pos.x, c.pos.y, c.pos.z, c.bobPhase);
    }

    this.debrisMesh.instanceMatrix.needsUpdate = true;
    this.cubeMesh.instanceMatrix.needsUpdate = true;
    this.cubeHaloMesh.instanceMatrix.needsUpdate = true;
    this.cubeBeamMesh.instanceMatrix.needsUpdate = true;
  }
}
