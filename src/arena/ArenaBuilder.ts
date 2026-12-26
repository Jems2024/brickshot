import * as THREE from 'three/webgpu';
import type { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PLASTIC_HEX, type PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { PlasticColorName } from '../core/Types.ts';
import type { WorldCollider } from '../physics/WorldCollider.ts';
import type {
  ArenaBlockSpec,
  ArenaBlueprint,
  NeonStripSpec,
  SkyscraperSpec,
} from './ArenaBlueprint.ts';

interface PatrolDrone {
  group: THREE.Group;
  rotors: THREE.Mesh[];
  radiusX: number;
  radiusZ: number;
  altitude: number;
  speed: number;
  phase: number;
  bobAmp: number;
}

export class ArenaBuilder {
  readonly root = new THREE.Group();
  private destructibleMesh: THREE.InstancedMesh | null = null;
  private drones: PatrolDrone[] = [];
  private dummy = new THREE.Object3D();
  private geomFactory: BrickGeometryFactory;
  private palette: PlasticPalette;
  private built = false;
  private ownedResources: { dispose: () => void }[] = [];

  constructor(geomFactory: BrickGeometryFactory, palette: PlasticPalette) {
    this.geomFactory = geomFactory;
    this.palette = palette;
  }

  /** Builds the static arena once; subsequent calls just reset destructible bricks cleanly. */
  build(blueprint: ArenaBlueprint, world: WorldCollider): void {
    if (this.built) {
      this.resetDestructibles(blueprint, world);
      return;
    }
    this.built = true;
    this.root.clear();
    this.drones.length = 0;
    world.clear();

    this.addSkyAndLighting();
    this.addBaseplateFloor(blueprint.halfSize);

    // Group static blocks by color using beveled unit geometry for crisp sunset edge highlights.
    const buckets = new Map<PlasticColorName, ArenaBlockSpec[]>();
    for (const block of blueprint.staticBlocks) {
      let arr = buckets.get(block.color);
      if (!arr) {
        arr = [];
        buckets.set(block.color, arr);
      }
      arr.push(block);

      if (!block.decorOnly) {
        world.addStaticBox({
          minX: block.x - block.w * 0.5,
          minY: block.y,
          minZ: block.z - block.d * 0.5,
          maxX: block.x + block.w * 0.5,
          maxY: block.y + block.h,
          maxZ: block.z + block.d * 0.5,
        });
      }
    }

    const beveledGeom = this.geomFactory.getBeveledArenaBoxGeometry();
    const flatBoxGeom = new THREE.BoxGeometry(1, 1, 1);
    const studGeom = this.geomFactory.getStudGeometry();

    for (const [colorName, blocks] of buckets.entries()) {
      const mat = this.palette.get(colorName);
      const isFlatFloor = blocks.every((b) => b.decorOnly && b.h <= 0.12);
      const mesh = new THREE.InstancedMesh(isFlatFloor ? flatBoxGeom : beveledGeom, mat, blocks.length);
      mesh.castShadow = !isFlatFloor;
      mesh.receiveShadow = true;

      let totalStuds = 0;
      const studPositions: { x: number; y: number; z: number }[] = [];

      blocks.forEach((b, idx) => {
        this.dummy.position.set(b.x, b.y + b.h * 0.5, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(b.w, b.h, b.d);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(idx, this.dummy.matrix);

        if (b.studs && !b.decorOnly && b.h >= 0.45 && b.w <= 12 && b.d <= 12) {
          const nx = Math.max(1, Math.min(6, Math.floor(b.w / 1.45)));
          const nz = Math.max(1, Math.min(6, Math.floor(b.d / 1.45)));
          for (let ix = 0; ix < nx; ix++) {
            for (let iz = 0; iz < nz; iz++) {
              const sx = b.x + (ix - (nx - 1) * 0.5) * (b.w / nx);
              const sz = b.z + (iz - (nz - 1) * 0.5) * (b.d / nz);
              studPositions.push({ x: sx, y: b.y + b.h - 0.02, z: sz });
              totalStuds++;
            }
          }
        }
      });

      mesh.instanceMatrix.needsUpdate = true;
      this.root.add(mesh);

      if (totalStuds > 0) {
        const studMesh = new THREE.InstancedMesh(studGeom, mat, totalStuds);
        studMesh.castShadow = false;
        studMesh.receiveShadow = true;
        studPositions.forEach((p, idx) => {
          this.dummy.position.set(p.x, p.y, p.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(0.62, 0.46, 0.62);
          this.dummy.updateMatrix();
          studMesh.setMatrixAt(idx, this.dummy.matrix);
        });
        studMesh.instanceMatrix.needsUpdate = true;
        this.root.add(studMesh);
      }
    }

    // Gunmetal tactical louver/vent panels on cover blocks.
    if (blueprint.ventPanels.length > 0) {
      const ventMesh = new THREE.InstancedMesh(
        flatBoxGeom,
        this.palette.get('gunmetal'),
        blueprint.ventPanels.length,
      );
      ventMesh.castShadow = false;
      ventMesh.receiveShadow = true;
      blueprint.ventPanels.forEach((v, idx) => {
        this.dummy.position.set(v.x, v.y + v.h * 0.5, v.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(v.w, v.h, v.d);
        this.dummy.updateMatrix();
        ventMesh.setMatrixAt(idx, this.dummy.matrix);
      });
      ventMesh.instanceMatrix.needsUpdate = true;
      this.root.add(ventMesh);
    }

    // Emissive neon edge strips grouped by color.
    const neonBuckets = new Map<NeonStripSpec['color'], NeonStripSpec[]>();
    for (const s of blueprint.neonStrips) {
      let arr = neonBuckets.get(s.color);
      if (!arr) {
        arr = [];
        neonBuckets.set(s.color, arr);
      }
      arr.push(s);
    }
    for (const [colorName, strips] of neonBuckets.entries()) {
      const nMesh = new THREE.InstancedMesh(flatBoxGeom, this.palette.get(colorName), strips.length);
      nMesh.castShadow = false;
      nMesh.receiveShadow = false;
      strips.forEach((s, idx) => {
        this.dummy.position.set(s.x, s.y + s.h * 0.5, s.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(s.w, s.h, s.d);
        this.dummy.updateMatrix();
        nMesh.setMatrixAt(idx, this.dummy.matrix);
      });
      nMesh.instanceMatrix.needsUpdate = true;
      this.root.add(nMesh);
    }

    // Towering cyberpunk skyscrapers + instanced glowing windows, neon signs & overhead cables.
    this.addSkyscrapers(blueprint.skyscrapers, flatBoxGeom);
    this.addUtilityCables(blueprint.halfSize);

    // Ambient flying quad-rotor cyberpunk drones.
    this.addDrones();

    // Destructible composite-brick cover barricades.
    const dBlocks = blueprint.destructibleBlocks;
    if (dBlocks.length > 0) {
      const unitGeom = this.geomFactory.getUnitBrickWithStudGeometry();
      const dMat = this.palette.createInstancedBase(0.28, 0.72);
      const dMesh = new THREE.InstancedMesh(unitGeom, dMat, dBlocks.length);
      dMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      dMesh.castShadow = true;
      dMesh.receiveShadow = true;
      const tmpColor = new THREE.Color();

      dBlocks.forEach((b, idx) => {
        const half = b.size * 0.5;
        this.dummy.position.set(b.x, b.y + half, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(b.size);
        this.dummy.updateMatrix();
        dMesh.setMatrixAt(idx, this.dummy.matrix);
        dMesh.setColorAt(idx, tmpColor.setHex(PLASTIC_HEX[b.color]));

        world.addDestructibleBrick(
          idx,
          {
            minX: b.x - half,
            minY: b.y,
            minZ: b.z - half,
            maxX: b.x + half,
            maxY: b.y + b.size,
            maxZ: b.z + half,
          },
          b.hp,
          b.color,
        );
      });

      dMesh.instanceMatrix.needsUpdate = true;
      if (dMesh.instanceColor) dMesh.instanceColor.needsUpdate = true;
      this.destructibleMesh = dMesh;
      this.root.add(dMesh);
    }
  }

  /** Resets destructible brick visuals & colliders without reallocating the arena or leaking VRAM. */
  resetDestructibles(blueprint: ArenaBlueprint, world: WorldCollider): void {
    world.resetDestructibles();
    if (!this.destructibleMesh) return;
    const dBlocks = blueprint.destructibleBlocks;
    for (let idx = 0; idx < dBlocks.length; idx++) {
      const b = dBlocks[idx];
      const half = b.size * 0.5;
      this.dummy.position.set(b.x, b.y + half, b.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(b.size);
      this.dummy.updateMatrix();
      this.destructibleMesh.setMatrixAt(idx, this.dummy.matrix);
    }
    this.destructibleMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const r of this.ownedResources) r.dispose();
    this.ownedResources.length = 0;
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const mat = m.material;
        if (Array.isArray(mat)) {
          for (const entry of mat) {
            if ('map' in entry && entry.map && typeof (entry.map as THREE.Texture).dispose === 'function') {
              (entry.map as THREE.Texture).dispose();
            }
          }
        }
      }
    });
    this.root.clear();
    this.destructibleMesh = null;
    this.drones.length = 0;
    this.built = false;
  }

  update(dt: number, time: number): void {
    for (const d of this.drones) {
      const angle = time * d.speed + d.phase;
      const nx = Math.cos(angle) * d.radiusX;
      const nz = Math.sin(angle) * d.radiusZ;
      const ny = d.altitude + Math.sin(time * 1.4 + d.phase) * d.bobAmp;

      // Bank slightly into the turn.
      const prevAngle = angle - 0.05;
      const tx = -Math.sin(prevAngle) * d.radiusX;
      const tz = Math.cos(prevAngle) * d.radiusZ;
      d.group.position.set(nx, ny, nz);
      d.group.rotation.y = Math.atan2(tx, tz);
      d.group.rotation.z = -0.14;
      d.group.rotation.x = 0.08;

      for (const r of d.rotors) {
        r.rotation.y += dt * 28;
      }
    }
  }

  hideDestructibleBrick(brickId: number): void {
    if (!this.destructibleMesh) return;
    this.dummy.position.set(0, -100, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    this.destructibleMesh.setMatrixAt(brickId, this.dummy.matrix);
    this.destructibleMesh.instanceMatrix.needsUpdate = true;
  }

  private addSkyscrapers(skyscrapers: SkyscraperSpec[], boxGeom: THREE.BoxGeometry): void {
    if (skyscrapers.length === 0) return;

    const bodyMesh = new THREE.InstancedMesh(
      boxGeom,
      this.palette.get('buildingDark'),
      skyscrapers.length,
    );
    bodyMesh.castShadow = false;
    bodyMesh.receiveShadow = false;

    const winMats: { color: PlasticColorName; x: number; y: number; z: number; w: number; h: number; d: number }[] = [];

    skyscrapers.forEach((s, idx) => {
      this.dummy.position.set(s.x, s.h * 0.5 - 0.2, s.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(s.w, s.h, s.d);
      this.dummy.updateMatrix();
      bodyMesh.setMatrixAt(idx, this.dummy.matrix);

      // Inward face normal toward arena center (0, 0).
      const facingZ = Math.abs(s.z) >= Math.abs(s.x);
      const sign = facingZ ? (s.z > 0 ? -1 : 1) : (s.x > 0 ? -1 : 1);

      // Rooftop neon beacon band.
      winMats.push({
        color: s.neonColor,
        x: s.x,
        y: s.h - 0.65,
        z: s.z,
        w: s.w + 0.35,
        h: 0.55,
        d: s.d + 0.35,
      });

      // Vertical neon billboard strip facing arena.
      const signH = Math.min(s.h * 0.34, 13);
      const signY = s.h * (0.48 + (idx % 3) * 0.08);
      if (facingZ) {
        winMats.push({
          color: idx % 2 === 0 ? 'neonCyan' : 'neonMagenta',
          x: s.x + ((idx % 3) - 1) * (s.w * 0.22),
          y: signY,
          z: s.z + sign * (s.d * 0.5 + 0.14),
          w: 1.5,
          h: signH,
          d: 0.25,
        });
      } else {
        winMats.push({
          color: idx % 2 === 0 ? 'neonOrange' : 'neonCyan',
          x: s.x + sign * (s.w * 0.5 + 0.14),
          y: signY,
          z: s.z + ((idx % 3) - 1) * (s.d * 0.22),
          w: 0.25,
          h: signH,
          d: 1.5,
        });
      }

      // Horizontal lit window rows.
      const rows = Math.floor(s.h / 4.2);
      for (let r = 2; r < rows; r++) {
        if ((r + idx) % 3 === 0) continue;
        const wy = r * 4.0;
        const wColor: PlasticColorName =
          (r + idx) % 5 === 0 ? 'neonCyan' : (r + idx) % 4 === 0 ? 'energyGold' : 'neonOrange';
        if (facingZ) {
          winMats.push({
            color: wColor,
            x: s.x,
            y: wy,
            z: s.z + sign * (s.d * 0.5 + 0.08),
            w: s.w * 0.78,
            h: 0.62,
            d: 0.12,
          });
        } else {
          winMats.push({
            color: wColor,
            x: s.x + sign * (s.w * 0.5 + 0.08),
            y: wy,
            z: s.z,
            w: 0.12,
            h: 0.62,
            d: s.d * 0.78,
          });
        }
      }
    });

    bodyMesh.instanceMatrix.needsUpdate = true;
    this.root.add(bodyMesh);

    const grouped = new Map<PlasticColorName, typeof winMats>();
    for (const w of winMats) {
      let arr = grouped.get(w.color);
      if (!arr) {
        arr = [];
        grouped.set(w.color, arr);
      }
      arr.push(w);
    }

    for (const [colorName, list] of grouped.entries()) {
      const m = new THREE.MeshBasicMaterial({ color: PLASTIC_HEX[colorName] });
      const inst = new THREE.InstancedMesh(boxGeom, m, list.length);
      inst.castShadow = false;
      inst.receiveShadow = false;
      list.forEach((w, idx) => {
        this.dummy.position.set(w.x, w.y, w.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(w.w, w.h, w.d);
        this.dummy.updateMatrix();
        inst.setMatrixAt(idx, this.dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.root.add(inst);
    }
  }

  private addDrones(): void {
    const bodyMat = this.palette.get('gunmetal');
    const rotorMat = new THREE.MeshBasicMaterial({
      color: 0x00f2fe,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const eyeCyanMat = this.palette.get('neonCyan');
    const eyeOrangeMat = this.palette.get('neonOrange');

    const bodyGeom = new THREE.BoxGeometry(0.9, 0.34, 0.9);
    const armGeom = new THREE.BoxGeometry(1.7, 0.1, 0.12);
    const rotorGeom = new THREE.RingGeometry(0.18, 0.42, 12);
    rotorGeom.rotateX(-Math.PI / 2);
    const eyeGeom = new THREE.BoxGeometry(0.38, 0.16, 0.14);

    const configs = [
      { rx: 14, rz: 14, alt: 13.5, speed: 0.32, phase: 0.4, bob: 0.7, orange: false },
      { rx: 20, rz: 16, alt: 16.5, speed: -0.24, phase: 2.1, bob: 0.9, orange: true },
      { rx: 11, rz: 18, alt: 11.8, speed: 0.38, phase: 3.8, bob: 0.6, orange: false },
      { rx: 24, rz: 22, alt: 18.0, speed: 0.19, phase: 5.1, bob: 1.1, orange: true },
      { rx: 16, rz: 10, alt: 14.8, speed: -0.35, phase: 1.3, bob: 0.5, orange: false },
    ];

    for (const cfg of configs) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(bodyGeom, bodyMat);
      group.add(body);

      const armA = new THREE.Mesh(armGeom, bodyMat);
      armA.rotation.y = Math.PI / 4;
      group.add(armA);
      const armB = new THREE.Mesh(armGeom, bodyMat);
      armB.rotation.y = -Math.PI / 4;
      group.add(armB);

      const eye = new THREE.Mesh(eyeGeom, cfg.orange ? eyeOrangeMat : eyeCyanMat);
      eye.position.set(0, -0.04, 0.46);
      group.add(eye);

      const rotors: THREE.Mesh[] = [];
      const corners: [number, number][] = [
        [0.62, 0.62],
        [-0.62, 0.62],
        [0.62, -0.62],
        [-0.62, -0.62],
      ];
      for (const [cx, cz] of corners) {
        const rotor = new THREE.Mesh(rotorGeom, rotorMat);
        rotor.position.set(cx, 0.12, cz);
        group.add(rotor);
        rotors.push(rotor);
      }

      this.root.add(group);
      this.drones.push({
        group,
        rotors,
        radiusX: cfg.rx,
        radiusZ: cfg.rz,
        altitude: cfg.alt,
        speed: cfg.speed,
        phase: cfg.phase,
        bobAmp: cfg.bob,
      });
    }
  }

  private addBaseplateFloor(halfSize: number): void {
    const size = halfSize * 2 + 2;
    let floorMat: THREE.MeshPhysicalMaterial;

    if (typeof document !== 'undefined') {
      const res = 512;
      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = res;
      colorCanvas.height = res;
      const cctx = colorCanvas.getContext('2d');

      const roughCanvas = document.createElement('canvas');
      roughCanvas.width = res;
      roughCanvas.height = res;
      const rctx = roughCanvas.getContext('2d');

      const bumpCanvas = document.createElement('canvas');
      bumpCanvas.width = res;
      bumpCanvas.height = res;
      const bctx = bumpCanvas.getContext('2d');

      if (cctx && rctx && bctx) {
        // Dark wet slate-asphalt baseplate tiles.
        cctx.fillStyle = '#252f3d';
        cctx.fillRect(0, 0, res, res);
        rctx.fillStyle = '#a8a8a8'; // crisp contrast against mirror-wet puddles
        rctx.fillRect(0, 0, res, res);
        bctx.fillStyle = '#808080';
        bctx.fillRect(0, 0, res, res);

        const cells = 4;
        const step = res / cells;

        // Subtle dark tile seam grooves.
        cctx.strokeStyle = '#111722';
        cctx.lineWidth = 8;
        bctx.strokeStyle = '#262626';
        bctx.lineWidth = 8;
        rctx.strokeStyle = '#b4b4b4';
        rctx.lineWidth = 10;

        for (let i = 0; i <= cells; i++) {
          const p = i * step;
          cctx.beginPath(); cctx.moveTo(p, 0); cctx.lineTo(p, res); cctx.stroke();
          cctx.beginPath(); cctx.moveTo(0, p); cctx.lineTo(res, p); cctx.stroke();
          bctx.beginPath(); bctx.moveTo(p, 0); bctx.lineTo(p, res); bctx.stroke();
          bctx.beginPath(); bctx.moveTo(0, p); bctx.lineTo(res, p); bctx.stroke();
          rctx.beginPath(); rctx.moveTo(p, 0); rctx.lineTo(p, res); rctx.stroke();
          rctx.beginPath(); rctx.moveTo(0, p); rctx.lineTo(res, p); rctx.stroke();
        }

        // Tactile raised stud circles across each wet tile.
        for (let gx = 0; gx < cells; gx++) {
          for (let gz = 0; gz < cells; gz++) {
            const cx = (gx + 0.5) * step;
            const cy = (gz + 0.5) * step;

            cctx.fillStyle = '#2f3b4c';
            cctx.beginPath();
            cctx.arc(cx, cy, step * 0.25, 0, Math.PI * 2);
            cctx.fill();
            cctx.strokeStyle = 'rgba(0,0,0,0.45)';
            cctx.lineWidth = 4;
            cctx.stroke();

            bctx.fillStyle = '#d4d4d4';
            bctx.beginPath();
            bctx.arc(cx, cy, step * 0.24, 0, Math.PI * 2);
            bctx.fill();
          }
        }

        // Organic mirror-wet rain puddles (very low roughness = crisp reflections!).
        const puddles: [number, number, number, number][] = [
          [115, 160, 120, 74],
          [380, 130, 108, 66],
          [260, 385, 148, 86],
          [92, 412, 82, 54],
        ];
        for (const [px, py, rx, ry] of puddles) {
          const grad = rctx.createRadialGradient(px, py, rx * 0.15, px, py, rx);
          grad.addColorStop(0.0, '#141414'); // near-mirror wet puddle
          grad.addColorStop(0.65, '#2b2b2b');
          grad.addColorStop(1.0, 'rgba(139,139,139,0)');
          rctx.fillStyle = grad;
          rctx.beginPath();
          rctx.ellipse(px, py, rx, ry, 0.22, 0, Math.PI * 2);
          rctx.fill();

          const cgrad = cctx.createRadialGradient(px, py, rx * 0.1, px, py, rx);
          cgrad.addColorStop(0, 'rgba(12, 18, 30, 0.42)');
          cgrad.addColorStop(1, 'rgba(12, 18, 30, 0)');
          cctx.fillStyle = cgrad;
          cctx.beginPath();
          cctx.ellipse(px, py, rx, ry, 0.22, 0, Math.PI * 2);
          cctx.fill();
        }
      }

      const colorTex = new THREE.CanvasTexture(colorCanvas);
      const roughTex = new THREE.CanvasTexture(roughCanvas);
      const bumpTex = new THREE.CanvasTexture(bumpCanvas);
      for (const t of [colorTex, roughTex, bumpTex]) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(halfSize * 0.45, halfSize * 0.45);
      }
      colorTex.colorSpace = THREE.SRGBColorSpace;

      floorMat = new THREE.MeshPhysicalMaterial({
        map: colorTex,
        roughnessMap: roughTex,
        bumpMap: bumpTex,
        bumpScale: 0.028,
        roughness: 0.94,
        metalness: 0.28,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.85,
      });
    } else {
      floorMat = new THREE.MeshPhysicalMaterial({
        color: 0x252f3d,
        roughness: 0.28,
        metalness: 0.24,
        clearcoat: 0.9,
      });
    }

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.root.add(floor);

    // Dark twilight city ground plane outside perimeter.
    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshBasicMaterial({ color: 0x0f1422 }),
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.18;
    this.root.add(outerFloor);
  }

  private addUtilityCables(halfSize: number): void {
    const spans: [number, number, number, number, number, number][] = [
      [-halfSize, 10.5, -10, halfSize, 11.2, -7],
      [-halfSize, 9.8, -11, halfSize, 10.4, -8],
      [-halfSize, 11.0, 9, halfSize, 10.2, 6],
      [-8, 11.5, -halfSize, -4, 10.8, halfSize],
      [7, 10.6, -halfSize, 10, 11.4, halfSize],
    ];
    const verts: number[] = [];
    const segs = 12;
    for (const [x1, y1, z1, x2, y2, z2] of spans) {
      for (let i = 0; i < segs; i++) {
        const t0 = i / segs;
        const t1 = (i + 1) / segs;
        const sag0 = Math.sin(t0 * Math.PI) * 1.45;
        const sag1 = Math.sin(t1 * Math.PI) * 1.45;
        verts.push(
          x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0 - sag0, z1 + (z2 - z1) * t0,
          x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1 - sag1, z1 + (z2 - z1) * t1,
        );
      }
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x151b26, transparent: true, opacity: 0.85 });
    this.root.add(new THREE.LineSegments(geom, mat));
  }

  private addSkyAndLighting(): void {
    // Cyberpunk sunset sky dome (indigo zenith -> smoky violet -> fiery amber horizon).
    let skyMat: THREE.MeshBasicMaterial;
    if (typeof document !== 'undefined') {
      const skyCanvas = document.createElement('canvas');
      skyCanvas.width = 1024;
      skyCanvas.height = 512;
      const ctx = skyCanvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0.0, '#0a0f24');
        grad.addColorStop(0.28, '#1f1b3a');
        grad.addColorStop(0.46, '#5c2c4d');
        grad.addColorStop(0.56, '#c2410c');
        grad.addColorStop(0.64, '#f59e0b');
        grad.addColorStop(0.72, '#3b1d45');
        grad.addColorStop(1.0, '#0b1020');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1024, 512);

        // Glowing low sunset sun bloom.
        const sunGrad = ctx.createRadialGradient(260, 290, 12, 260, 290, 220);
        sunGrad.addColorStop(0.0, 'rgba(255, 248, 196, 0.95)');
        sunGrad.addColorStop(0.22, 'rgba(251, 146, 60, 0.72)');
        sunGrad.addColorStop(0.58, 'rgba(232, 56, 191, 0.25)');
        sunGrad.addColorStop(1.0, 'rgba(232, 56, 191, 0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(0, 70, 560, 360);

        // Stylized dusk cloud streaks catching amber & magenta rim light.
        ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
        const streaks: [number, number, number, number][] = [
          [90, 210, 240, 22], [380, 195, 290, 20], [720, 225, 260, 24],
          [160, 175, 210, 16], [560, 160, 310, 18], [820, 188, 190, 14],
        ];
        for (const [cx, cy, w, h] of streaks) {
          ctx.beginPath();
          ctx.ellipse(cx + w * 0.5, cy, w * 0.5, h, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const skyTex = new THREE.CanvasTexture(skyCanvas);
      skyTex.colorSpace = THREE.SRGBColorSpace;
      skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    } else {
      skyMat = new THREE.MeshBasicMaterial({ color: 0x1f1b3a, side: THREE.BackSide, fog: false });
    }

    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(135, 24, 16), skyMat);
    this.root.add(skyDome);

    // Twilight indigo sky / dark city bounce hemisphere.
    const hemi = new THREE.HemisphereLight(0x818cf8, 0x1a1526, 0.9);
    this.root.add(hemi);

    // Warm fiery sunset key light casting sharp shadows across the wet arena (2 global lights total).
    const sun = new THREE.DirectionalLight(0xff9d5c, 2.75);
    sun.position.set(-26, 20, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 95;
    sun.shadow.camera.left = -26;
    sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 26;
    sun.shadow.camera.bottom = -26;
    sun.shadow.bias = -0.0005;
    this.root.add(sun);
  }
}
