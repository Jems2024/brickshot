import * as THREE from 'three/webgpu';
import { makeOutdoorScenery } from './OutdoorScenery.ts';
import { makeToyRoom } from './ToyRoom.ts';
import {
  abs,
  clamp,
  dot,
  float,
  materialColor,
  materialRoughness,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalView,
  positionViewDirection,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import type { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PLASTIC_HEX, type PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { GraphicsQuality, MapId } from '../core/Types.ts';
import type { WorldCollider } from '../physics/WorldCollider.ts';
import type {
  ArenaBlueprint,
  NeonStripSpec,
} from './ArenaBlueprint.ts';
import { CitySkylineBuilder } from './CitySkylineBuilder.ts';
import { GOLDEN_HOUR_SUN_DIR, GoldenHourSky } from './GoldenHourSky.ts';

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

const MOTE_COUNT = 96;
const EMBER_COUNT = 44;
const SEA_MIST_COUNT = 28;
const RAIN_COUNT_ULTRA = 760;
const RAIN_COUNT_HIGH = 560;
const RAIN_COUNT_LOW = 180;
const SPLASH_COUNT_HIGH = 140;
const SPLASH_COUNT_LOW = 40;

export interface RainShelterBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

interface StormBeacon {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  sprite: THREE.Sprite | null;
  phase: number;
}

interface BeaconPhaseGroup {
  mat: THREE.MeshStandardMaterial;
  spriteMat: THREE.SpriteMaterial;
  phase: number;
}

interface FloorMaterialConfig {
  nightRain: boolean;
  halfSize: number;
  colorTex?: THREE.CanvasTexture;
  roughTex?: THREE.CanvasTexture;
  normalTex?: THREE.DataTexture | null;
  pendingFloorTex?: {
    map: THREE.Texture;
    roughnessMap: THREE.Texture;
    normalMap: THREE.Texture;
  };
}

export interface PendingThunderEvent {
  delaySec: number;
  intensity: number;
}

interface BaseplateTextureBundle {
  colorTex: THREE.CanvasTexture;
  roughTex: THREE.CanvasTexture;
  normalTex: THREE.DataTexture | null;
}

const cachedBaseplateTextures = new Map<string, BaseplateTextureBundle>();

export class ArenaBuilder {
  readonly root = new THREE.Group();
  private toyRoom: ReturnType<typeof makeToyRoom> | null = null;
  private arenaGeometryGroup = new THREE.Group();
  private backdropOnly = false;
  private destructibleMesh: THREE.InstancedMesh | null = null;
  private destructibleShadowMesh: THREE.InstancedMesh | null = null;
  private destructibleShadowMap = new Map<number, number>();
  private destructibleShadowSpecs: Array<{ brickId: number; x: number; z: number; size: number }> = [];
  private floorMesh: THREE.Mesh | null = null;
  private floorLowMat: THREE.MeshStandardMaterial | null = null;
  private floorStandardMat: THREE.MeshPhysicalNodeMaterial | null = null;
  private floorUltraMat: THREE.MeshPhysicalNodeMaterial | null = null;
  private floorConfig: FloorMaterialConfig | null = null;
  private floorReflectionsEnabled = true;
  private currentQuality: GraphicsQuality = 'high';
  private sunLight: THREE.DirectionalLight | null = null;
  private stormHemiLight: THREE.HemisphereLight | null = null;
  private moonBaseIntensity = 1.55;
  private hemiBaseIntensity = 0.26;
  private goldenHourSky: GoldenHourSky | null = null;
  private stormSkyMesh: THREE.Mesh | null = null;
  private citySkyline: CitySkylineBuilder | null = null;
  private outdoorBlueprint: ArenaBlueprint | null = null;
  private outdoor: ReturnType<typeof makeOutdoorScenery> | null = null;
  private moteMesh: THREE.InstancedMesh | null = null;
  private moteMode: 'neonBlocks' | 'brickHouse' = 'neonBlocks';
  private moteOffsets = new Float32Array(MOTE_COUNT * 3);
  private moteSpeeds = new Float32Array(MOTE_COUNT);
  private emberMesh: THREE.InstancedMesh | null = null;
  private emberOffsets = new Float32Array(EMBER_COUNT * 3);
  private emberSpeeds = new Float32Array(EMBER_COUNT);
  private seaMistMesh: THREE.InstancedMesh | null = null;
  private seaMistData = new Float32Array(SEA_MIST_COUNT * 4);
  private shipBeamOpacityUniform: { value: number } | null = null;
  private houseSunbeamGroup: THREE.Group | null = null;
  private houseBeamOpacityUniform: { value: number } | null = null;
  private isNightRain = false;
  private isCargoShip = false;
  private rainMesh: THREE.InstancedMesh | null = null;
  private rainOffsets = new Float32Array(RAIN_COUNT_ULTRA * 3);
  private rainSpeeds = new Float32Array(RAIN_COUNT_ULTRA);
  private rainShelterBoxes: RainShelterBox[] = [];
  private groundObstacleFootprints: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  private rainSplashMesh: THREE.InstancedMesh | null = null;
  private splashPositions = new Float32Array(SPLASH_COUNT_HIGH * 2);
  private splashPhases = new Float32Array(SPLASH_COUNT_HIGH);
  private splashSpeeds = new Float32Array(SPLASH_COUNT_HIGH);
  private oceanMesh: THREE.Mesh | null = null;
  private oceanBaseXZ: Float32Array | null = null;
  private oceanFrameTick = 0;
  private volumetricBeams: THREE.Material[] = [];
  private volumetricBeamCount = 0;
  private shipPointLights: THREE.PointLight[] = [];
  private warmLamps: THREE.Mesh[] = [];
  private beacons: StormBeacon[] = [];
  private beaconPhaseGroups: BeaconPhaseGroup[] = [];
  private lightningCooldown = 11.0;
  private lightningTimer = 0;
  private lightningDuration = 0.48;
  private pendingThunder: PendingThunderEvent | null = null;
  private drones: PatrolDrone[] = [];
  private dummy = new THREE.Object3D();
  private geomFactory: BrickGeometryFactory;
  private palette: PlasticPalette;
  private built = false;
  private builtMapId: MapId | null = null;
  private ownedResources: { dispose: () => void }[] = [];

  constructor(geomFactory: BrickGeometryFactory, palette: PlasticPalette) {
    this.geomFactory = geomFactory;
    this.palette = palette;
  }

  /** Builds the static arena once per map; subsequent calls on the same map reset destructibles cleanly. */
  build(blueprint: ArenaBlueprint, world: WorldCollider): void {
    if (this.built && this.builtMapId === blueprint.id) {
      this.resetDestructibles(blueprint, world);
      return;
    }
    if (this.built) {
      this.dispose();
    }
    this.built = true;
    this.builtMapId = blueprint.id;
    this.isNightRain = blueprint.environment === 'nightRain';
    this.isCargoShip = Boolean(blueprint.isCargoShip);
    this.rainShelterBoxes = [];
    this.groundObstacleFootprints = [];
    this.volumetricBeams = [];
    this.volumetricBeamCount = 0;
    this.shipBeamOpacityUniform = null;
    this.houseSunbeamGroup = null;
    this.houseBeamOpacityUniform = null;
    this.emberMesh = null;
    this.seaMistMesh = null;
    this.shipPointLights = [];
    this.warmLamps = [];
    this.beacons = [];
    this.beaconPhaseGroups = [];
    this.pendingThunder = null;
    this.lightningTimer = 0;
    this.lightningCooldown = 10.5;
    this.root.clear();
    this.arenaGeometryGroup.clear();
    this.root.add(this.arenaGeometryGroup);
    this.drones.length = 0;
    world.clear();

    if (blueprint.id === 'brickHouse') {
      this.buildToyScenery();
      this.addBrickHouseLighting();
      this.addBrickHouseSunbeams();
      this.addDustMotes('brickHouse');
      for (const { x, y, z, w, h, d, decorOnly } of blueprint.staticBlocks) {
        if (decorOnly) continue;
        world.addStaticBox({
          minX: x - w / 2, minY: y, minZ: z - d / 2,
          maxX: x + w / 2, maxY: y + h, maxZ: z + d / 2,
        });
      }
      this.addBreakableCover(blueprint, world);
      this.arenaGeometryGroup.visible = !this.backdropOnly;
      return;
    }

    this.addSkyAndLighting(this.isNightRain);
    this.addBaseplateFloor(blueprint.halfSize, this.isNightRain, this.isCargoShip);

    this.outdoorBlueprint = blueprint;
    this.buildOutdoorScenery();
    for (const block of blueprint.staticBlocks) {
      if (!block.decorOnly) {
        const minX = block.x - block.w * 0.5;
        const maxX = block.x + block.w * 0.5;
        const minZ = block.z - block.d * 0.5;
        const maxZ = block.z + block.d * 0.5;
        const minY = block.y;
        const maxY = block.y + block.h;
        world.addStaticBox({ minX, minY, minZ, maxX, maxY, maxZ });
        if (this.isNightRain) {
          if (block.y >= 2.2) {
            this.rainShelterBoxes.push({ minX, maxX, minZ, maxZ, minY, maxY });
          } else if (block.y < 0.8 && block.h >= 0.45) {
            this.groundObstacleFootprints.push({ minX, maxX, minZ, maxZ });
          }
        }
      }
    }

    const flatBoxGeom = new THREE.BoxGeometry(1, 1, 1);
    this.ownedResources.push(flatBoxGeom);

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
      this.arenaGeometryGroup.add(nMesh);
      this.ownedResources.push(nMesh);
    }

    // Realistic multi-tier Golden Hour city skyline (skipped on open-ocean cargoShip) + atmosphere.
    if (blueprint.skyscrapers.length > 0) {
      this.citySkyline = new CitySkylineBuilder();
      this.citySkyline.build(blueprint.skyscrapers, this.root);
    }
    if (!blueprint.isCargoShip) {
      this.addUtilityCables(blueprint.halfSize);
      this.addDrones();
    }
    if (this.isCargoShip) {
      this.addShipStormLighting();
      this.addShipSeaMist();
    }
    if (this.isNightRain) {
      this.addRainSystem();
      this.addRainSplashes(blueprint.halfSize);
    } else {
      this.addDustMotes('neonBlocks');
      if (!this.isCargoShip) {
        this.addGoldenHourEmbers();
      }
    }

    this.addBreakableCover(blueprint, world);
    this.arenaGeometryGroup.visible = !this.backdropOnly;
  }

  private buildOutdoorScenery(): void {
    const low = this.currentQuality === 'low';
    if (!this.outdoorBlueprint || this.outdoor?.low === low) return;
    this.outdoor?.dispose();
    this.outdoor = makeOutdoorScenery(this.outdoorBlueprint, low);
    this.arenaGeometryGroup.add(this.outdoor.root);
  }

  // Quality changes replace only the scenery, preserving destroyed bricks and physics.
  private buildToyScenery(): void {
    const low = this.currentQuality === 'low';
    if (this.toyRoom?.low === low) {
      this.toyRoom.setShadowQuality(this.currentQuality);
      return;
    }
    this.toyRoom?.root.removeFromParent();
    this.toyRoom?.dispose();
    this.toyRoom = makeToyRoom(low, this.currentQuality);
    this.arenaGeometryGroup.add(this.toyRoom.root);
  }

  private createContactShadowTexture(size = 64): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    const half = (size - 1) * 0.5;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = Math.abs(x - half) / half;
        const dy = Math.abs(y - half) / half;
        const boxDist = Math.max(dx, dy);
        const cornerDist = Math.hypot(Math.max(0, dx - 0.52), Math.max(0, dy - 0.52)) / 0.48;
        const edge = Math.max(0, Math.min(1, 1 - Math.max((boxDist - 0.58) / 0.42, cornerDist)));
        const alpha = edge * edge * (3 - 2 * edge);
        const idx = (y * size + x) * 4;
        data[idx] = 8;
        data[idx + 1] = 10;
        data[idx + 2] = 16;
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  private addBreakableCover(blueprint: ArenaBlueprint, world: WorldCollider): void {
    // Destructible toy-brick cover barricades (molded plastic gloss matching static bricks).
    const dBlocks = blueprint.destructibleBlocks;
    this.destructibleShadowMap.clear();
    this.destructibleShadowSpecs = [];
    this.destructibleShadowMesh = null;
    if (dBlocks.length > 0) {
      const unitGeom = this.geomFactory.getUnitBrickWithStudGeometry();
      const dMat = this.palette.createInstancedBase(0.32, 0.65);
      this.ownedResources.push(dMat);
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

        if (b.y < 0.05) {
          this.destructibleShadowMap.set(idx, this.destructibleShadowSpecs.length);
          this.destructibleShadowSpecs.push({ brickId: idx, x: b.x, z: b.z, size: b.size });
        }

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
      this.arenaGeometryGroup.add(dMesh);
      this.ownedResources.push(dMesh);

      if (this.destructibleShadowSpecs.length > 0) {
        const sTex = this.createContactShadowTexture(64);
        const sGeom = new THREE.PlaneGeometry(1, 1);
        sGeom.rotateX(-Math.PI / 2);
        const sMat = new THREE.MeshBasicMaterial({
          map: sTex,
          transparent: true,
          opacity: 0.54,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const sMesh = new THREE.InstancedMesh(sGeom, sMat, this.destructibleShadowSpecs.length);
        sMesh.name = 'destructible_contact_shadows';
        sMesh.castShadow = false;
        sMesh.receiveShadow = false;
        sMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.destructibleShadowSpecs.forEach((spec, sIdx) => {
          this.dummy.position.set(spec.x, 0.024, spec.z);
          this.dummy.rotation.set(0, 0, 0);
          const pad = spec.size * 1.48;
          this.dummy.scale.set(pad, 1, pad);
          this.dummy.updateMatrix();
          sMesh.setMatrixAt(sIdx, this.dummy.matrix);
        });
        sMesh.instanceMatrix.needsUpdate = true;
        this.ownedResources.push(sTex, sGeom, sMat, sMesh);
        this.destructibleShadowMesh = sMesh;
        this.arenaGeometryGroup.add(sMesh);
      }
    }
  }

  /** Shows only sky dome, city skyline, and global directional/hemisphere lights during menu showcase. */
  setBackdropOnly(backdropOnly: boolean): void {
    this.backdropOnly = backdropOnly;
    this.arenaGeometryGroup.visible = !backdropOnly;
  }

  isBackdropOnly(): boolean {
    return this.backdropOnly;
  }

  /** Dynamically switches floor planar reflections, rain visibility, and shadow quality. */
  setFloorReflectionsEnabled(enabled: boolean): void {
    this.floorReflectionsEnabled = enabled;
    this.applyFloorMaterial();
  }

  private applyFloorMaterial(): void {
    if (!this.floorMesh) return;
    if (this.currentQuality === 'low' && this.floorLowMat) {
      this.floorMesh.material = this.floorLowMat;
      return;
    }
    this.ensureHighFloorMaterials();
    if (this.currentQuality === 'ultra' && this.floorReflectionsEnabled && this.floorUltraMat) {
      this.floorMesh.material = this.floorUltraMat;
    } else if (this.floorStandardMat) {
      this.floorMesh.material = this.floorStandardMat;
    } else if (this.floorLowMat) {
      this.floorMesh.material = this.floorLowMat;
    }
  }

  private ensureHighFloorMaterials(): void {
    if (this.floorStandardMat || !this.floorConfig) return;
    const { nightRain, halfSize, colorTex, roughTex, normalTex, pendingFloorTex } = this.floorConfig;

    let stdMat: THREE.MeshPhysicalNodeMaterial;
    let ultraMat: THREE.MeshPhysicalNodeMaterial;

    if (colorTex && roughTex) {
      stdMat = new THREE.MeshPhysicalNodeMaterial({
        map: colorTex,
        roughnessMap: roughTex,
        normalMap: normalTex ?? undefined,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughness: 1.0,
        metalness: nightRain ? 0.38 : 0.08,
        clearcoat: nightRain ? 0.88 : 0.22,
        clearcoatRoughness: nightRain ? 0.09 : 0.28,
        envMapIntensity: nightRain ? 0.48 : 0.38,
      });

      // Ultra floor uses zero-extra-pass TSL HDRI Fresnel wet-puddle shading
      // via `colorNode` (NOT `emissiveNode`!) so MRT selective bloom stays clean
      // and we avoid a full-scene planar reflector double-render every frame.
      ultraMat = new THREE.MeshPhysicalNodeMaterial({
        map: colorTex,
        roughnessMap: roughTex,
        normalMap: normalTex ?? undefined,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughness: 1.0,
        metalness: nightRain ? 0.42 : 0.10,
        clearcoat: nightRain ? 0.96 : 0.42,
        clearcoatRoughness: nightRain ? 0.05 : 0.12,
        envMapIntensity: nightRain ? 0.62 : 0.52,
      });

      // World-space procedural breakup (eliminates repeating tiled puddles and adds organic hairline cracks).
      const p = positionWorld.xz;
      const macroN = mx_fractal_noise_float(p.mul(0.085), 3, 2.0, 0.5);
      const midN = mx_noise_float(p.mul(0.32));
      const ridgeSrc = mx_fractal_noise_float(
        p.mul(0.55).add(vec2(midN.mul(0.35), macroN.mul(0.35))),
        3,
        2.1,
        0.52,
      );
      const crackRegion = smoothstep(
        float(0.06),
        float(0.34),
        mx_fractal_noise_float(p.mul(0.14).add(vec2(7.1, -3.4)), 2, 2.0, 0.5),
      );
      const crackMask = nightRain
        ? float(0.0)
        : smoothstep(float(0.018), float(0.003), abs(ridgeSrc)).mul(crackRegion);
      const wetRaw = nightRain
        ? mx_fractal_noise_float(p.mul(0.14).add(vec2(3.7, -2.1)), 3, 2.0, 0.55)
        : mx_fractal_noise_float(p.mul(0.11).add(vec2(1.9, 4.3)), 3, 2.0, 0.5);
      const puddleMask = nightRain
        ? smoothstep(float(-0.16), float(0.24), wetRaw)
        : smoothstep(float(0.20), float(0.46), wetRaw);
      const fresnel = clamp(
        pow(float(1.0).sub(abs(dot(normalView, positionViewDirection))), 2.6),
        0.18,
        0.92,
      );

      const roughNode = clamp(
        mix(
          mix(materialRoughness.add(macroN.mul(0.09)), float(0.92), crackMask),
          float(nightRain ? 0.06 : 0.09),
          puddleMask,
        ),
        0.05,
        0.96,
      );
      const weatheredColor = materialColor
        .mul(float(1.0).add(macroN.mul(0.14)).add(midN.mul(0.05)))
        .mul(mix(float(1.0), float(0.86), crackMask))
        .mul(float(1.0).sub(puddleMask.mul(nightRain ? 0.34 : 0.24)));

      stdMat.roughnessNode = roughNode;
      ultraMat.roughnessNode = roughNode;
      stdMat.colorNode = weatheredColor;
      ultraMat.colorNode = weatheredColor.add(
        (nightRain ? vec3(0.16, 0.30, 0.50) : vec3(0.38, 0.26, 0.16))
          .mul(puddleMask)
          .mul(fresnel)
          .mul(nightRain ? 0.42 : 0.28),
      );
    } else {
      stdMat = new THREE.MeshPhysicalNodeMaterial({
        color: nightRain ? 0x162235 : 0x242f3e,
        roughness: nightRain ? 0.2 : 0.28,
        metalness: nightRain ? 0.36 : 0.24,
        clearcoat: 0.9,
      });
      ultraMat = stdMat;
    }

    if (pendingFloorTex && !nightRain) {
      for (const mat of [stdMat, ultraMat]) {
        mat.map = pendingFloorTex.map;
        mat.roughnessMap = pendingFloorTex.roughnessMap;
        mat.normalMap = pendingFloorTex.normalMap;
        mat.normalScale.set(0.62, 0.62);
        mat.color.setHex(0x6c665f);
        mat.needsUpdate = true;
      }
    }

    const edgeDist = max(abs(positionWorld.x), abs(positionWorld.z));
    const wallCornerAo = mix(
      float(0.56),
      float(1.0),
      smoothstep(float(halfSize), float(Math.max(0, halfSize - 1.4)), edgeDist),
    );
    stdMat.aoNode = wallCornerAo;
    ultraMat.aoNode = wallCornerAo;

    this.floorStandardMat = stdMat;
    this.floorUltraMat = ultraMat;
    this.ownedResources.push(stdMat);
    if (ultraMat !== stdMat) this.ownedResources.push(ultraMat);
  }

  setQuality(quality: GraphicsQuality): void {
    this.currentQuality = quality;
    if (this.toyRoom) this.buildToyScenery();
    if (this.outdoor) this.buildOutdoorScenery();
    this.applyFloorMaterial();
    if (this.moteMesh) {
      this.moteMesh.visible = quality !== 'low';
    }
    if (this.emberMesh) {
      this.emberMesh.visible = quality !== 'low';
    }
    if (this.seaMistMesh) {
      this.seaMistMesh.visible = quality !== 'low';
    }
    if (this.houseSunbeamGroup) {
      this.houseSunbeamGroup.visible = quality !== 'low';
    }
    if (this.rainMesh) {
      this.rainMesh.count =
        quality === 'low'
          ? RAIN_COUNT_LOW
          : quality === 'ultra'
            ? RAIN_COUNT_ULTRA
            : RAIN_COUNT_HIGH;
    }
    if (this.rainSplashMesh) {
      this.rainSplashMesh.count = quality === 'low' ? SPLASH_COUNT_LOW : SPLASH_COUNT_HIGH;
    }
    for (const pl of this.shipPointLights) {
      if (quality === 'low') {
        pl.parent?.remove(pl);
        pl.visible = false;
      } else {
        if (!pl.parent) this.arenaGeometryGroup.add(pl);
        pl.visible = true;
      }
    }
    const beamOpacity = quality === 'low' ? 0.08 : quality === 'ultra' ? 0.17 : 0.14;
    if (this.shipBeamOpacityUniform) {
      this.shipBeamOpacityUniform.value = beamOpacity;
    }
    if (this.houseBeamOpacityUniform) {
      this.houseBeamOpacityUniform.value = quality === 'ultra' ? 0.165 : 0.13;
    }
    for (const bm of this.volumetricBeams) {
      if (bm instanceof THREE.MeshBasicMaterial) bm.opacity = beamOpacity;
    }
    this.goldenHourSky?.setQuality(quality);
    if (this.sunLight) {
      const cast = quality !== 'low';
      this.sunLight.castShadow = cast;
      if (cast) {
        const targetSize = quality === 'ultra' ? 2048 : 1024;
        this.sunLight.shadow.radius = quality === 'ultra' ? (this.isNightRain ? 3.8 : 4.0) : (this.isNightRain ? 3.2 : 3.4);
        this.sunLight.shadow.normalBias = quality === 'ultra' ? 0.024 : 0.036;
        if (this.sunLight.shadow.mapSize.width !== targetSize) {
          this.sunLight.shadow.mapSize.set(targetSize, targetSize);
          this.sunLight.shadow.map?.dispose();
          this.sunLight.shadow.map = null;
        }
      }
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
    if (this.destructibleShadowMesh && this.destructibleShadowSpecs.length > 0) {
      this.destructibleShadowSpecs.forEach((spec, sIdx) => {
        this.dummy.position.set(spec.x, 0.024, spec.z);
        this.dummy.rotation.set(0, 0, 0);
        const pad = spec.size * 1.48;
        this.dummy.scale.set(pad, 1, pad);
        this.dummy.updateMatrix();
        this.destructibleShadowMesh!.setMatrixAt(sIdx, this.dummy.matrix);
      });
      this.destructibleShadowMesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Apply surface maps only. The outdoor set pieces are built from the collision layout. */
  applyAssets(assets: AssetLibrary): void {
    if (this.toyRoom) return;
    const floorTex = assets.getPbrTexture('concreteFloor');
    if (floorTex && !this.isNightRain) {
      const tile = 9.0;
      for (const tex of [floorTex.map, floorTex.roughnessMap, floorTex.normalMap]) {
        tex.repeat.set(tile, tile);
      }
      if (this.floorConfig) {
        this.floorConfig.pendingFloorTex = floorTex;
      }
      if (this.floorStandardMat && this.floorUltraMat) {
        for (const mat of [this.floorStandardMat, this.floorUltraMat]) {
          mat.map = floorTex.map;
          mat.roughnessMap = floorTex.roughnessMap;
          mat.normalMap = floorTex.normalMap;
          mat.normalScale.set(0.62, 0.62);
          mat.color.setHex(0x6c665f);
          mat.needsUpdate = true;
        }
      }
    }
  }

  dispose(): void {
    this.toyRoom?.dispose();
    this.toyRoom = null;
    this.goldenHourSky?.dispose();
    this.goldenHourSky = null;
    this.citySkyline?.dispose();
    this.citySkyline = null;
    this.outdoor?.dispose();
    this.outdoor = null;
    this.outdoorBlueprint = null;
    this.sunLight?.shadow.dispose();
    for (const r of this.ownedResources) r.dispose();
    this.ownedResources.length = 0;
    this.arenaGeometryGroup.clear();
    this.root.clear();
    this.destructibleMesh = null;
    this.destructibleShadowMesh = null;
    this.destructibleShadowMap.clear();
    this.destructibleShadowSpecs = [];
    this.floorMesh = null;
    this.floorLowMat = null;
    this.floorStandardMat = null;
    this.floorUltraMat = null;
    this.floorConfig = null;
    this.sunLight = null;
    this.stormHemiLight = null;
    this.stormSkyMesh = null;
    this.moteMesh = null;
    this.emberMesh = null;
    this.seaMistMesh = null;
    this.houseSunbeamGroup = null;
    this.shipBeamOpacityUniform = null;
    this.houseBeamOpacityUniform = null;
    this.rainMesh = null;
    this.rainSplashMesh = null;
    this.rainShelterBoxes = [];
    this.groundObstacleFootprints = [];
    this.volumetricBeams = [];
    this.volumetricBeamCount = 0;
    this.shipBeamOpacityUniform = null;
    this.houseSunbeamGroup = null;
    this.houseBeamOpacityUniform = null;
    this.emberMesh = null;
    this.seaMistMesh = null;
    this.shipPointLights = [];
    this.warmLamps = [];
    this.beacons = [];
    this.beaconPhaseGroups = [];
    this.oceanMesh = null;
    this.oceanBaseXZ = null;
    this.pendingThunder = null;
    this.isNightRain = false;
    this.isCargoShip = false;
    this.drones.length = 0;
    this.built = false;
    this.builtMapId = null;
  }

  getRainMesh(): THREE.InstancedMesh | null {
    return this.rainMesh;
  }

  getRainSplashMesh(): THREE.InstancedMesh | null {
    return this.rainSplashMesh;
  }

  getOceanMesh(): THREE.Mesh | null {
    return this.oceanMesh;
  }

  getRainShelterCount(): number {
    return this.rainShelterBoxes.length;
  }

  getStormLightCounts(): { beams: number; lamps: number; beacons: number; pointLights: number } {
    return {
      beams: this.volumetricBeamCount,
      lamps: this.warmLamps.length,
      beacons: this.beacons.length,
      pointLights: this.shipPointLights.length,
    };
  }

  isPointUnderRainShelter(x: number, y: number, z: number): boolean {
    for (const box of this.rainShelterBoxes) {
      if (
        x >= box.minX - 0.15 &&
        x <= box.maxX + 0.15 &&
        z >= box.minZ - 0.15 &&
        z <= box.maxZ + 0.15 &&
        y <= box.maxY + 0.25
      ) {
        return true;
      }
    }
    return false;
  }

  triggerLightningNow(): void {
    if (!this.isNightRain) return;
    this.lightningTimer = this.lightningDuration;
    this.lightningCooldown = 9.5 + Math.random() * 7.0;
    this.pendingThunder = {
      delaySec: 0.9 + Math.random() * 1.5,
      intensity: 0.65 + Math.random() * 0.35,
    };
  }

  consumePendingThunder(): PendingThunderEvent | null {
    const ev = this.pendingThunder;
    this.pendingThunder = null;
    return ev;
  }

  update(dt: number, time: number, focusPos?: { x: number; y: number; z: number }): void {
    if (!this.backdropOnly) this.outdoor?.update(time);
    this.goldenHourSky?.update(time);
    this.citySkyline?.update(time);
    if (this.backdropOnly) return;

    for (const d of this.drones) {
      const angle = time * d.speed + d.phase;
      const nx = Math.cos(angle) * d.radiusX;
      const nz = Math.sin(angle) * d.radiusZ;
      const ny = d.altitude + Math.sin(time * 1.4 + d.phase) * d.bobAmp;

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

    if (this.moteMesh && this.moteMesh.visible && (!focusPos || focusPos.y < 10.5)) {
      const fx = focusPos?.x ?? 0;
      const fz = focusPos?.z ?? 0;
      const halfSpan = this.moteMode === 'brickHouse' ? 16 : 17;
      for (let i = 0; i < MOTE_COUNT; i++) {
        const idx = i * 3;
        const speed = this.moteSpeeds[i];
        this.moteOffsets[idx] += speed * 0.65 * dt;
        this.moteOffsets[idx + 1] += Math.sin(time * 0.8 + i * 1.7) * 0.16 * dt;
        this.moteOffsets[idx + 2] += speed * 0.45 * dt;
        if (this.moteOffsets[idx] > halfSpan) this.moteOffsets[idx] -= halfSpan * 2;
        if (this.moteOffsets[idx + 2] > halfSpan) this.moteOffsets[idx + 2] -= halfSpan * 2;
        if (this.moteOffsets[idx + 1] < 0.8) this.moteOffsets[idx + 1] = 11.5;
        if (this.moteOffsets[idx + 1] > 12.2) this.moteOffsets[idx + 1] = 1.2;
        const wx = (this.moteMode === 'brickHouse' ? 0 : fx) + this.moteOffsets[idx];
        const wy = this.moteOffsets[idx + 1];
        const wz = (this.moteMode === 'brickHouse' ? 0 : fz) + this.moteOffsets[idx + 2];
        this.dummy.position.set(wx, wy, wz);
        this.dummy.rotation.set(0, Math.atan2(fx - wx, fz - wz), 0);
        const pulse = 0.78 + Math.sin(time * 2.0 + i) * 0.22;
        this.dummy.scale.setScalar(pulse);
        this.dummy.updateMatrix();
        this.moteMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.moteMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.emberMesh && this.emberMesh.visible) {
      const fx = focusPos?.x ?? 0;
      const fz = focusPos?.z ?? 0;
      for (let i = 0; i < EMBER_COUNT; i++) {
        const idx = i * 3;
        const speed = this.emberSpeeds[i];
        this.emberOffsets[idx + 1] += speed * dt;
        this.emberOffsets[idx] += Math.sin(time * 0.9 + i * 2.1) * 0.35 * dt;
        this.emberOffsets[idx + 2] += Math.cos(time * 0.75 + i * 1.3) * 0.28 * dt;
        if (this.emberOffsets[idx + 1] > 15.0) {
          this.emberOffsets[idx + 1] = 0.8;
        }
        const wx = this.emberOffsets[idx];
        const wy = this.emberOffsets[idx + 1];
        const wz = this.emberOffsets[idx + 2];
        this.dummy.position.set(wx, wy, wz);
        this.dummy.rotation.set(0, Math.atan2(fx - wx, fz - wz), 0);
        const twinkle = 0.65 + Math.sin(time * 3.4 + i * 1.9) * 0.35;
        this.dummy.scale.setScalar(twinkle);
        this.dummy.updateMatrix();
        this.emberMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.emberMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.seaMistMesh && this.seaMistMesh.visible) {
      const fx = focusPos?.x ?? 0;
      const fz = focusPos?.z ?? 0;
      for (let i = 0; i < SEA_MIST_COUNT; i++) {
        const base = i * 4;
        let mx = this.seaMistData[base];
        const my = this.seaMistData[base + 1];
        let mz = this.seaMistData[base + 2];
        const ph = this.seaMistData[base + 3];
        mx -= 0.55 * dt;
        mz -= 0.25 * dt;
        if (mx < -26) mx += 52;
        if (mz < -26) mz += 52;
        this.seaMistData[base] = mx;
        this.seaMistData[base + 2] = mz;
        const bob = Math.sin(time * 0.65 + ph) * 0.22;
        this.dummy.position.set(mx, my + bob, mz);
        this.dummy.rotation.set(0, Math.atan2(fx - mx, fz - mz), 0);
        this.dummy.scale.set(1.0 + Math.sin(time * 0.4 + ph) * 0.08, 1.0, 1.0);
        this.dummy.updateMatrix();
        this.seaMistMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.seaMistMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.rainMesh && this.rainMesh.visible) {
      const fx = focusPos?.x ?? 0;
      const fz = focusPos?.z ?? 0;
      const halfSpan = 24;
      const count = this.rainMesh.count;
      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        const speed = this.rainSpeeds[i];
        this.rainOffsets[idx + 1] -= speed * dt;
        this.rainOffsets[idx] -= speed * 0.22 * dt;
        this.rainOffsets[idx + 2] -= speed * 0.11 * dt;
        if (this.rainOffsets[idx + 1] < 0) {
          this.rainOffsets[idx + 1] = 22 + (i % 12) * 0.55;
        }
        if (this.rainOffsets[idx] < -halfSpan) this.rainOffsets[idx] += halfSpan * 2;
        if (this.rainOffsets[idx] > halfSpan) this.rainOffsets[idx] -= halfSpan * 2;
        if (this.rainOffsets[idx + 2] < -halfSpan) this.rainOffsets[idx + 2] += halfSpan * 2;
        if (this.rainOffsets[idx + 2] > halfSpan) this.rainOffsets[idx + 2] -= halfSpan * 2;

        const wx = fx + this.rainOffsets[idx];
        const wy = this.rainOffsets[idx + 1];
        const wz = fz + this.rainOffsets[idx + 2];
        if (this.isPointUnderRainShelter(wx, wy, wz)) {
          this.dummy.position.set(wx, -50, wz);
          this.dummy.scale.setScalar(0);
        } else {
          this.dummy.position.set(wx, wy, wz);
          this.dummy.rotation.set(0.11, 0, -0.22);
          this.dummy.scale.setScalar(1);
        }
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.rainSplashMesh && this.rainSplashMesh.visible) {
      const count = this.rainSplashMesh.count;
      for (let i = 0; i < count; i++) {
        this.splashPhases[i] = (this.splashPhases[i] + dt * this.splashSpeeds[i]) % 1.0;
        const p = this.splashPhases[i];
        const s = 0.25 + p * 1.45;
        const fade = p < 0.85 ? s : s * ((1.0 - p) / 0.15);
        this.dummy.position.set(this.splashPositions[i * 2], 0.035, this.splashPositions[i * 2 + 1]);
        this.dummy.rotation.set(-Math.PI * 0.5, 0, 0);
        this.dummy.scale.setScalar(Math.max(0.001, fade));
        this.dummy.updateMatrix();
        this.rainSplashMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainSplashMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.beacons.length > 0) {
      for (const grp of this.beaconPhaseGroups) {
        const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.8 + grp.phase));
        grp.mat.emissiveIntensity = 1.2 + pulse * 2.8;
        grp.spriteMat.opacity = 0.35 + pulse * 0.52;
      }
      for (const b of this.beacons) {
        const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.8 + b.phase));
        if (b.sprite) {
          const s = 0.9 + pulse * 0.9;
          b.sprite.scale.set(s, s, 1);
        }
      }
    }

    if (this.oceanMesh && this.oceanBaseXZ) {
      this.oceanFrameTick++;
      const shouldUpdate = this.currentQuality !== 'low' || (this.oceanFrameTick & 1) === 0;
      if (shouldUpdate) {
        const posAttr = this.oceanMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const vertCount = posAttr.count;
        // PlaneGeometry rotated X by -PI/2 has local XY -> world X(-Z), local Z -> world Y
        for (let i = 0; i < vertCount; i++) {
          const bx = this.oceanBaseXZ[i * 2];
          const by = this.oceanBaseXZ[i * 2 + 1];
          if (Math.abs(bx) < 24 && Math.abs(by) < 38) {
            arr[i * 3 + 2] = -1.6;
            continue;
          }
          const h =
            Math.sin(bx * 0.08 + time * 1.65) * 0.58 +
            Math.cos(by * 0.065 - time * 1.3) * 0.48 +
            Math.sin((bx + by) * 0.045 + time * 0.95) * 0.24;
          arr[i * 3 + 2] = h;
        }
        posAttr.needsUpdate = true;
      }
    }

    if (this.isNightRain && this.sunLight) {
      if (this.lightningTimer > 0) {
        this.lightningTimer = Math.max(0, this.lightningTimer - dt);
        const norm = 1 - this.lightningTimer / this.lightningDuration;
        // Soft double-flicker sheet lightning (gentle boost, never harsh whiteout).
        const f1 = Math.max(0, Math.sin(Math.min(1, norm / 0.35) * Math.PI)) * (norm < 0.35 ? 1 : 0);
        const f2 =
          norm > 0.45 && norm < 0.95
            ? Math.max(0, Math.sin(((norm - 0.45) / 0.5) * Math.PI)) * 0.68
            : 0;
        const pulse = Math.max(f1, f2);
        this.sunLight.intensity = this.moonBaseIntensity + pulse * 1.65;
        if (this.stormHemiLight) {
          this.stormHemiLight.intensity = this.hemiBaseIntensity + pulse * 0.55;
        }
        if (this.stormSkyMesh) {
          const sm = this.stormSkyMesh.material as THREE.MeshBasicMaterial;
          sm.color.setRGB(1 + pulse * 0.35, 1 + pulse * 0.42, 1 + pulse * 0.55);
        }
      } else {
        this.sunLight.intensity = this.moonBaseIntensity;
        if (this.stormHemiLight) {
          this.stormHemiLight.intensity = this.hemiBaseIntensity;
        }
        if (this.stormSkyMesh) {
          const sm = this.stormSkyMesh.material as THREE.MeshBasicMaterial;
          sm.color.setRGB(1, 1, 1);
        }
        this.lightningCooldown -= dt;
        if (this.lightningCooldown <= 0) {
          this.triggerLightningNow();
        }
      }
    }
  }

  private addRainSystem(): void {
    const geom = new THREE.BoxGeometry(0.018, 1.42, 0.018);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xaad4ff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const inst = new THREE.InstancedMesh(geom, mat, RAIN_COUNT_ULTRA);
    inst.name = 'arena_rain_streaks';
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.count =
      this.currentQuality === 'low'
        ? RAIN_COUNT_LOW
        : this.currentQuality === 'ultra'
          ? RAIN_COUNT_ULTRA
          : RAIN_COUNT_HIGH;

    for (let i = 0; i < RAIN_COUNT_ULTRA; i++) {
      const idx = i * 3;
      this.rainOffsets[idx] = (Math.random() - 0.5) * 48;
      this.rainOffsets[idx + 1] = Math.random() * 24;
      this.rainOffsets[idx + 2] = (Math.random() - 0.5) * 48;
      this.rainSpeeds[i] = 28 + Math.random() * 10;
      this.dummy.position.set(
        this.rainOffsets[idx],
        this.rainOffsets[idx + 1],
        this.rainOffsets[idx + 2],
      );
      this.dummy.rotation.set(0.11, 0, -0.22);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.ownedResources.push(geom, mat);
    this.rainMesh = inst;
    this.arenaGeometryGroup.add(inst);
  }

  private addRainSplashes(halfSize: number): void {
    const geom = new THREE.RingGeometry(0.06, 0.16, 10);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbde0ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(geom, mat, SPLASH_COUNT_HIGH);
    inst.name = 'arena_rain_splashes';
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.count = this.currentQuality === 'low' ? SPLASH_COUNT_LOW : SPLASH_COUNT_HIGH;

    const span = halfSize - 1.2;
    let placed = 0;
    let seed = 1337;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let attempts = 0;
    while (placed < SPLASH_COUNT_HIGH && attempts < SPLASH_COUNT_HIGH * 24) {
      attempts++;
      const x = (rand() * 2 - 1) * span;
      const z = (rand() * 2 - 1) * span;
      if (this.isPointUnderRainShelter(x, 0.05, z)) continue;
      let blocked = false;
      for (const fp of this.groundObstacleFootprints) {
        if (x >= fp.minX - 0.25 && x <= fp.maxX + 0.25 && z >= fp.minZ - 0.25 && z <= fp.maxZ + 0.25) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      this.splashPositions[placed * 2] = x;
      this.splashPositions[placed * 2 + 1] = z;
      this.splashPhases[placed] = rand();
      this.splashSpeeds[placed] = 1.65 + rand() * 1.15;
      this.dummy.position.set(x, 0.035, z);
      this.dummy.rotation.set(-Math.PI * 0.5, 0, 0);
      this.dummy.scale.setScalar(0.5);
      this.dummy.updateMatrix();
      inst.setMatrixAt(placed, this.dummy.matrix);
      placed++;
    }
    inst.instanceMatrix.needsUpdate = true;
    this.ownedResources.push(geom, mat);
    this.rainSplashMesh = inst;
    this.arenaGeometryGroup.add(inst);
  }

  private createSoftGlowTexture(r: number, g: number, b: number, size = 96): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    const c = (size - 1) * 0.5;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.hypot((x - c) / c, (y - c) / c);
        const a = Math.max(0, 1 - Math.pow(Math.min(1, d), 1.4));
        const idx = (y * size + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = Math.round(a * a * 255);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.ownedResources.push(tex);
    return tex;
  }

  private addShipStormLighting(): void {
    const warmGlowTex = this.createSoftGlowTexture(255, 190, 102);
    const redGlowTex = this.createSoftGlowTexture(255, 52, 42);

    const beamGeom = new THREE.CylinderGeometry(0.32, 3.8, 12.4, 20, 1, true);
    const floodHousingGeom = new THREE.BoxGeometry(1.15, 0.24, 0.48);
    const floodHousingMat = new THREE.MeshStandardMaterial({
      color: 0xe6f3ff,
      emissive: 0xcbe6ff,
      emissiveIntensity: 3.1,
      roughness: 0.2,
    });
    const beamOpacity =
      this.currentQuality === 'low' ? 0.08 : this.currentQuality === 'ultra' ? 0.17 : 0.14;
    this.ownedResources.push(beamGeom, floodHousingGeom, floodHousingMat);

    // 4 overhead gantry floodlights + 2 stern bridge deck floodlights sharing 1 Fresnel-soft volumetric TSL material
    const beamOpU = uniform(beamOpacity);
    this.shipBeamOpacityUniform = beamOpU;
    const sharedBeamMat = new THREE.MeshBasicNodeMaterial({
      color: 0xd0e8ff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coneFresnel = pow(abs(dot(normalView, positionViewDirection)), float(1.85));
    const vGrad = pow(uv().y, float(1.15)).mul(smoothstep(float(1.0), float(0.86), uv().y));
    const mistMod = mix(
      float(0.76),
      float(1.18),
      mx_noise_float(positionWorld.mul(vec3(0.38, 0.24, 0.38))).mul(0.5).add(0.5),
    );
    sharedBeamMat.opacityNode = clamp(coneFresnel.mul(vGrad).mul(mistMod).mul(beamOpU), 0.0, 0.65);
    this.ownedResources.push(sharedBeamMat);
    this.volumetricBeams = [sharedBeamMat];

    const floodSpecs: Array<{ x: number; y: number; z: number; rx: number; lenScale: number }> = [
      { x: -15.0, y: 13.72, z: -5, rx: 0, lenScale: 1.0 },
      { x: -3.5, y: 13.72, z: -5, rx: 0, lenScale: 0.78 },
      { x: 3.5, y: 13.72, z: -5, rx: 0, lenScale: 0.78 },
      { x: 15.0, y: 13.72, z: -5, rx: 0, lenScale: 1.0 },
      { x: -8.5, y: 10.65, z: -22.55, rx: 0.28, lenScale: 0.94 },
      { x: 8.5, y: 10.65, z: -22.55, rx: 0.28, lenScale: 0.94 },
    ];
    this.volumetricBeamCount = floodSpecs.length;
    for (const f of floodSpecs) {
      const housing = new THREE.Mesh(floodHousingGeom, floodHousingMat);
      housing.position.set(f.x, f.y, f.z);
      housing.rotation.x = f.rx;
      this.arenaGeometryGroup.add(housing);

      const cone = new THREE.Mesh(beamGeom, sharedBeamMat);
      cone.name = 'ship_floodlight_beam';
      cone.position.set(f.x, f.y - 6.2 * f.lenScale, f.z + Math.sin(f.rx) * 6.0 * f.lenScale);
      cone.scale.set(1, f.lenScale, 1);
      cone.rotation.x = f.rx;
      this.arenaGeometryGroup.add(cone);
    }

    // Cool-white deck PointLights (detached on mobile low quality to cut shader light loops)
    const deckPlA = new THREE.PointLight(0xd9ecff, 18, 22, 1.55);
    deckPlA.position.set(-6, 9.2, 0);
    const deckPlB = new THREE.PointLight(0xd9ecff, 18, 22, 1.55);
    deckPlB.position.set(6, 9.2, 0);
    for (const pl of [deckPlA, deckPlB]) {
      this.shipPointLights.push(pl);
      if (this.currentQuality !== 'low') {
        pl.visible = true;
        this.arenaGeometryGroup.add(pl);
      } else {
        pl.visible = false;
      }
    }

    // Warm practical doorway & covered corridor lamps
    const lampGeom = new THREE.BoxGeometry(0.46, 0.14, 0.24);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffd089,
      emissive: 0xffb347,
      emissiveIntensity: 2.8,
      roughness: 0.25,
    });
    const warmSpriteMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xffbd66,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedResources.push(lampGeom, lampMat, warmSpriteMat);

    const lampCoords: Array<[number, number, number]> = [
      [-2.98, 2.68, -2.0],
      [-2.98, 2.68, 2.0],
      [2.98, 2.68, -2.0],
      [2.98, 2.68, 2.0],
      [15.3, 3.01, 5.2],
      [-15.3, 3.01, -5.2],
      [-5.2, 2.6, -22.74],
      [5.2, 2.6, -22.74],
    ];
    for (const [lx, ly, lz] of lampCoords) {
      const mesh = new THREE.Mesh(lampGeom, lampMat);
      mesh.position.set(lx, ly, lz);
      this.arenaGeometryGroup.add(mesh);
      this.warmLamps.push(mesh);

      const sprite = new THREE.Sprite(warmSpriteMat);
      sprite.position.set(lx, ly, lz);
      sprite.scale.set(1.5, 1.5, 1);
      this.arenaGeometryGroup.add(sprite);
    }

    const warmPlCorridor = new THREE.PointLight(0xffa842, 18, 15, 1.5);
    warmPlCorridor.position.set(0, 2.35, 0);
    const warmPlStern = new THREE.PointLight(0xffa842, 18, 15, 1.5);
    warmPlStern.position.set(0, 3.2, -19.5);
    for (const pl of [warmPlCorridor, warmPlStern]) {
      this.shipPointLights.push(pl);
      if (this.currentQuality !== 'low') {
        pl.visible = true;
        this.arenaGeometryGroup.add(pl);
      } else {
        pl.visible = false;
      }
    }

    // Pulsing red marine warning beacons (2 shared alternating-phase material pairs across all 8 beacons)
    const beaconGeom = new THREE.SphereGeometry(0.24, 12, 10);
    this.ownedResources.push(beaconGeom);
    this.beaconPhaseGroups = [0, Math.PI].map((phase) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xff4040,
        emissive: 0xff2424,
        emissiveIntensity: 3.4,
        roughness: 0.2,
      });
      const spriteMat = new THREE.SpriteMaterial({
        map: redGlowTex,
        color: 0xff3b30,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.ownedResources.push(mat, spriteMat);
      return { mat, spriteMat, phase };
    });

    const beaconCoords: Array<[number, number, number]> = [
      [0, 18.05, -26],
      [-23.5, 16.9, -5],
      [23.5, 16.9, -5],
      [0, 0.35, 37],
      [-22.36, 4.64, -17],
      [22.36, 4.64, -17],
      [-22.36, 4.64, 18],
      [22.36, 4.64, 18],
    ];
    beaconCoords.forEach(([bx, by, bz], idx) => {
      const grp = this.beaconPhaseGroups[idx % this.beaconPhaseGroups.length];
      const mesh = new THREE.Mesh(beaconGeom, grp.mat);
      mesh.position.set(bx, by, bz);
      this.arenaGeometryGroup.add(mesh);

      const sprite = new THREE.Sprite(grp.spriteMat);
      sprite.position.set(bx, by, bz);
      sprite.scale.set(1.4, 1.4, 1);
      this.arenaGeometryGroup.add(sprite);

      this.beacons.push({ mesh, mat: grp.mat, sprite, phase: grp.phase });
    });
  }

  private addBrickHouseLighting(): void {
    const warmGlowTex = this.createSoftGlowTexture(255, 204, 128);
    const lanternGeom = new THREE.BoxGeometry(0.42, 0.16, 0.22);
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffe0a3,
      emissive: 0xffbf66,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    });
    const spriteMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xffcb80,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedResources.push(lanternGeom, lanternMat, spriteMat);

    // Warm lamps under the central platform.
    for (const pz of [3.87, -3.87]) {
      const lamp = new THREE.Mesh(lanternGeom, lanternMat);
      lamp.position.set(0, 2.93, pz);
      this.arenaGeometryGroup.add(lamp);
      this.warmLamps.push(lamp);

      const halo = new THREE.Sprite(spriteMat);
      halo.position.set(0, 2.93, pz);
      halo.scale.set(1.35, 1.35, 1);
      this.arenaGeometryGroup.add(halo);
    }

    // Soft warm indoor light (detached on low mobile quality for locked 60 FPS).
    const indoorLight = new THREE.PointLight(0xffcb80, 7, 13, 1.5);
    indoorLight.position.set(0, 2.55, 0);
    this.shipPointLights.push(indoorLight);
    if (this.currentQuality !== 'low') {
      indoorLight.visible = true;
      this.arenaGeometryGroup.add(indoorLight);
    } else {
      indoorLight.visible = false;
    }
  }

  private addBrickHouseSunbeams(): void {
    const group = new THREE.Group();
    group.name = 'brickhouse_sunbeams';
    group.visible = this.currentQuality !== 'low';

    const sunDir = new THREE.Vector3(-44, -24, 31).normalize();
    const beamOpU = uniform(this.currentQuality === 'ultra' ? 0.165 : 0.13);
    this.houseBeamOpacityUniform = beamOpU;

    const shaftGeom = new THREE.CylinderGeometry(3.2, 8.2, 54, 22, 1, true);
    const shaftMat = new THREE.MeshBasicNodeMaterial({
      color: 0xffc873,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shaftFresnel = pow(abs(dot(normalView, positionViewDirection)), float(1.55));
    const axialFade = smoothstep(float(0.0), float(0.24), uv().y).mul(
      smoothstep(float(1.0), float(0.76), uv().y),
    );
    const dustBand = mix(
      float(0.84),
      float(1.18),
      mx_noise_float(positionWorld.mul(vec3(0.14, 0.22, 0.14))).mul(0.5).add(0.5),
    );
    shaftMat.opacityNode = clamp(shaftFresnel.mul(axialFade).mul(dustBand).mul(beamOpU), 0.0, 0.45);

    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      sunDir.clone().negate(),
    );
    const origins: Array<[number, number, number]> = [
      [31.5, 20.5, -22.5],
      [25.5, 16.5, -16.5],
      [26.5, 15.0, -25.0],
    ];
    for (const [x, y, z] of origins) {
      const shaft = new THREE.Mesh(shaftGeom, shaftMat);
      shaft.position.set(x, y, z);
      shaft.quaternion.copy(quat);
      group.add(shaft);
    }

    this.ownedResources.push(shaftGeom, shaftMat);
    this.houseSunbeamGroup = group;
    this.arenaGeometryGroup.add(group);
  }

  private addShipSeaMist(): void {
    const tex = this.createSoftGlowTexture(150, 190, 232);
    const geom = new THREE.PlaneGeometry(6.2, 2.5);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.088,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(geom, mat, SEA_MIST_COUNT);
    inst.name = 'arena_ship_mist';
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.visible = this.currentQuality !== 'low';
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    let seed = 4219;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < SEA_MIST_COUNT; i++) {
      const ang = (i / SEA_MIST_COUNT) * Math.PI * 2 + (rand() - 0.5) * 0.28;
      const rad = 13.0 + rand() * 11.0;
      const mx = Math.cos(ang) * rad;
      const mz = Math.sin(ang) * rad;
      const my = 0.7 + rand() * 1.8;
      const ph = rand() * Math.PI * 2;
      const base = i * 4;
      this.seaMistData[base] = mx;
      this.seaMistData[base + 1] = my;
      this.seaMistData[base + 2] = mz;
      this.seaMistData[base + 3] = ph;
      this.dummy.position.set(mx, my, mz);
      this.dummy.rotation.set(0, Math.atan2(-mx, -mz), 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.ownedResources.push(geom, mat);
    this.seaMistMesh = inst;
    this.arenaGeometryGroup.add(inst);
  }

  hideDestructibleBrick(brickId: number): void {
    if (!this.destructibleMesh) return;
    this.dummy.position.set(0, -100, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    this.destructibleMesh.setMatrixAt(brickId, this.dummy.matrix);
    this.destructibleMesh.instanceMatrix.needsUpdate = true;
    const shadowIdx = this.destructibleShadowMap.get(brickId);
    if (shadowIdx !== undefined && this.destructibleShadowMesh) {
      this.destructibleShadowMesh.setMatrixAt(shadowIdx, this.dummy.matrix);
      this.destructibleShadowMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private addDustMotes(mode: 'neonBlocks' | 'brickHouse' = 'neonBlocks'): void {
    this.moteMode = mode;
    const size = mode === 'brickHouse' ? 0.115 : 0.13;
    const tex = this.createSoftGlowTexture(255, 224, 166);
    const geom = new THREE.PlaneGeometry(size, size);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xffebc2,
      transparent: true,
      opacity: mode === 'brickHouse' ? 0.48 : 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(geom, mat, MOTE_COUNT);
    inst.name = mode === 'brickHouse' ? 'arena_bedroom_dust' : 'arena_golden_dust';
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.visible = this.currentQuality !== 'low';
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    let seed = mode === 'brickHouse' ? 7717 : 2027;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const span = mode === 'brickHouse' ? 32 : 34;
    for (let i = 0; i < MOTE_COUNT; i++) {
      const idx = i * 3;
      this.moteOffsets[idx] = (rand() - 0.5) * span;
      this.moteOffsets[idx + 1] = 1.0 + rand() * 11;
      this.moteOffsets[idx + 2] = (rand() - 0.5) * span;
      this.moteSpeeds[i] = 0.35 + rand() * 0.55;
      this.dummy.position.set(this.moteOffsets[idx], this.moteOffsets[idx + 1], this.moteOffsets[idx + 2]);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.ownedResources.push(geom, mat);
    this.moteMesh = inst;
    this.arenaGeometryGroup.add(inst);
  }

  private addGoldenHourEmbers(): void {
    const tex = this.createSoftGlowTexture(255, 142, 58);
    const geom = new THREE.PlaneGeometry(0.15, 0.15);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xff9d3b,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(geom, mat, EMBER_COUNT);
    inst.name = 'arena_golden_embers';
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.visible = this.currentQuality !== 'low';
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    let seed = 9187;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < EMBER_COUNT; i++) {
      const idx = i * 3;
      this.emberOffsets[idx] = (rand() - 0.5) * 42;
      this.emberOffsets[idx + 1] = 0.8 + rand() * 14.2;
      this.emberOffsets[idx + 2] = (rand() - 0.5) * 42;
      this.emberSpeeds[i] = 0.42 + rand() * 0.63;
      this.dummy.position.set(
        this.emberOffsets[idx],
        this.emberOffsets[idx + 1],
        this.emberOffsets[idx + 2],
      );
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.ownedResources.push(geom, mat);
    this.emberMesh = inst;
    this.arenaGeometryGroup.add(inst);
  }

  private addDrones(): void {
    const bodyMat = this.palette.get('adGraphite');
    const rotorMat = new THREE.MeshBasicMaterial({
      color: 0x8e9aa8,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
    });
    const navAmberMat = this.palette.get('adAmber');
    const navCyanMat = this.palette.get('adCyanMuted');
    this.ownedResources.push(rotorMat);

    const bodyGeom = new THREE.BoxGeometry(1.15, 0.36, 1.15);
    const armGeom = new THREE.BoxGeometry(2.1, 0.1, 0.14);
    const rotorGeom = new THREE.RingGeometry(0.22, 0.5, 12);
    rotorGeom.rotateX(-Math.PI / 2);
    const eyeGeom = new THREE.BoxGeometry(0.24, 0.12, 0.12);
    this.ownedResources.push(bodyGeom, armGeom, rotorGeom, eyeGeom);

    // 3 quiet distant patrol drones cruising out among the skyline towers (minimalist atmosphere).
    const configs = [
      { rx: 44, rz: 40, alt: 26, speed: 0.09, phase: 0.7, bob: 0.8, amber: false },
      { rx: 56, rz: 52, alt: 34, speed: -0.07, phase: 2.8, bob: 1.0, amber: true },
      { rx: 66, rz: 62, alt: 42, speed: 0.06, phase: 4.9, bob: 1.2, amber: false },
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

      const eye = new THREE.Mesh(eyeGeom, cfg.amber ? navAmberMat : navCyanMat);
      eye.position.set(0, -0.04, 0.58);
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

      this.arenaGeometryGroup.add(group);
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

  private buildNormalTextureFromHeightCanvas(
    heightCanvas: HTMLCanvasElement,
    strength = 2.6,
  ): THREE.DataTexture | null {
    const ctx = heightCanvas.getContext('2d');
    if (!ctx) return null;
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const src = ctx.getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * h * 4);

    const sample = (x: number, y: number): number => {
      const wx = (x + w) % w;
      const wy = (y + h) % h;
      return src[(wy * w + wx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
        const dy = (sample(x, y - 1) - sample(x, y + 1)) * strength;
        const dz = 1.0;
        const len = Math.hypot(dx, dy, dz) || 1;
        const idx = (y * w + x) * 4;
        out[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
        out[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
        out[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
        out[idx + 3] = 255;
      }
    }

    const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  private addBaseplateFloor(halfSize: number, nightRain = false, isCargoShip = false): void {
    const size = halfSize * 2 + 2;

    if (typeof document !== 'undefined') {
      const isCompact =
        typeof window !== 'undefined' && (window.innerWidth <= 960 || 'ontouchstart' in window);
      const res = isCompact ? 256 : 512;
      const cacheKey = `${nightRain ? 'night' : 'day'}:${res}:v2`;
      let bundle = cachedBaseplateTextures.get(cacheKey);
      if (!bundle) {
        const s = res / 1024;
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
          cctx.fillStyle = nightRain ? '#1e2b3f' : '#313842';
          cctx.fillRect(0, 0, res, res);
          // Smooth glossy/satin plate face contrasting against strictly matte recessed seams.
          rctx.fillStyle = nightRain ? '#505050' : '#6c6c6c';
          rctx.fillRect(0, 0, res, res);
          bctx.fillStyle = '#808080';
          bctx.fillRect(0, 0, res, res);

          const cells = 4;
          const step = res / cells;

          // Subtle per-tile micro-grain so baseplates never look flat up close.
          let seed = nightRain ? 907 : 313;
          const rand = (): number => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
          };
          for (let i = 0; i < 650; i++) {
            const gx = rand() * res;
            const gy = rand() * res;
            const gr = (1 + rand() * 3.5) * s * 2;
            const dark = rand() > 0.5;
            cctx.fillStyle = dark ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.045)';
            cctx.fillRect(gx, gy, gr, gr);
            rctx.fillStyle = dark ? 'rgba(138,138,138,0.18)' : 'rgba(72,72,72,0.16)';
            rctx.fillRect(gx, gy, gr * 1.4, gr * 1.4);
          }

          cctx.strokeStyle = nightRain ? '#0e1624' : '#171c23';
          cctx.lineWidth = Math.max(2, 14 * s);
          bctx.strokeStyle = '#1f1f1f';
          bctx.lineWidth = Math.max(2, 16 * s);
          rctx.strokeStyle = '#e6e6e6';
          rctx.lineWidth = Math.max(2, 18 * s);

          for (let i = 0; i <= cells; i++) {
            const p = i * step;
            cctx.beginPath(); cctx.moveTo(p, 0); cctx.lineTo(p, res); cctx.stroke();
            cctx.beginPath(); cctx.moveTo(0, p); cctx.lineTo(res, p); cctx.stroke();
            bctx.beginPath(); bctx.moveTo(p, 0); bctx.lineTo(p, res); bctx.stroke();
            bctx.beginPath(); bctx.moveTo(0, p); bctx.lineTo(res, p); bctx.stroke();
            rctx.beginPath(); rctx.moveTo(p, 0); rctx.lineTo(p, res); rctx.stroke();
            rctx.beginPath(); rctx.moveTo(0, p); rctx.lineTo(res, p); rctx.stroke();
          }

          // Raised chamfered baseplate studs (glossy crowns, matte recessed collars).
          for (let gx = 0; gx < cells; gx++) {
            for (let gz = 0; gz < cells; gz++) {
              const cx = (gx + 0.5) * step;
              const cy = (gz + 0.5) * step;

              cctx.fillStyle = nightRain ? '#2a3b54' : '#3f4854';
              cctx.beginPath();
              cctx.arc(cx, cy, step * 0.25, 0, Math.PI * 2);
              cctx.fill();
              cctx.strokeStyle = 'rgba(0,0,0,0.58)';
              cctx.lineWidth = Math.max(1.5, 7 * s);
              cctx.stroke();

              rctx.fillStyle = nightRain ? '#3d3d3d' : '#4f4f4f';
              rctx.beginPath();
              rctx.arc(cx, cy, step * 0.24, 0, Math.PI * 2);
              rctx.fill();
              rctx.strokeStyle = '#dcdcdc';
              rctx.lineWidth = Math.max(1.5, 7 * s);
              rctx.stroke();

              bctx.fillStyle = '#dcdcdc';
              bctx.beginPath();
              bctx.arc(cx, cy, step * 0.24, 0, Math.PI * 2);
              bctx.fill();
              bctx.strokeStyle = '#505050';
              bctx.lineWidth = Math.max(1.5, 8 * s);
              bctx.stroke();
            }
          }

          // Deterministic impact chips/dings & fine stress cracks (puddles moved to world-space TSL).
          for (let i = 0; i < 18; i++) {
            const dx = (0.06 + rand() * 0.88) * res;
            const dy = (0.06 + rand() * 0.88) * res;
            const dr = (3 + rand() * 7) * s * 1.6;
            cctx.fillStyle = 'rgba(10,12,18,0.22)';
            cctx.beginPath();
            cctx.arc(dx, dy, dr, 0, Math.PI * 2);
            cctx.fill();
            rctx.fillStyle = '#c8c8c8';
            rctx.beginPath();
            rctx.arc(dx, dy, dr * 1.2, 0, Math.PI * 2);
            rctx.fill();
            bctx.fillStyle = '#404040';
            bctx.beginPath();
            bctx.arc(dx, dy, dr, 0, Math.PI * 2);
            bctx.fill();
          }
          for (let i = 0; i < 6; i++) {
            let cx = rand() * res;
            let cy = rand() * res;
            let ang = rand() * Math.PI * 2;
            cctx.strokeStyle = 'rgba(10,12,16,0.34)';
            cctx.lineWidth = Math.max(1, 3.2 * s);
            rctx.strokeStyle = '#ececec';
            rctx.lineWidth = Math.max(1, 4.5 * s);
            bctx.strokeStyle = '#202020';
            bctx.lineWidth = Math.max(1, 4.0 * s);
            for (const ctx of [cctx, rctx, bctx]) ctx.beginPath();
            for (const ctx of [cctx, rctx, bctx]) ctx.moveTo(cx, cy);
            for (let k = 0; k < 4; k++) {
              cx += Math.cos(ang) * (24 + rand() * 34) * s * 1.8;
              cy += Math.sin(ang) * (24 + rand() * 34) * s * 1.8;
              ang += (rand() - 0.5) * 0.9;
              for (const ctx of [cctx, rctx, bctx]) ctx.lineTo(cx, cy);
            }
            for (const ctx of [cctx, rctx, bctx]) ctx.stroke();
          }
        }

        const colorTex = new THREE.CanvasTexture(colorCanvas);
        const roughTex = new THREE.CanvasTexture(roughCanvas);
        const normalTex = this.buildNormalTextureFromHeightCanvas(bumpCanvas, 3.2);
        for (const t of [colorTex, roughTex, normalTex]) {
          if (!t) continue;
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
        }
        colorTex.colorSpace = THREE.SRGBColorSpace;
        bundle = { colorTex, roughTex, normalTex };
        cachedBaseplateTextures.set(cacheKey, bundle);
      }

      const { colorTex, roughTex, normalTex } = bundle;
      const repeatVal = halfSize * 0.45;
      for (const t of [colorTex, roughTex, normalTex]) {
        if (!t) continue;
        t.repeat.set(repeatVal, repeatVal);
      }

      const lowMat = new THREE.MeshStandardMaterial({
        map: colorTex,
        roughnessMap: roughTex,
        normalMap: normalTex ?? undefined,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughness: nightRain ? 0.85 : 0.96,
        metalness: nightRain ? 0.22 : 0.1,
      });
      this.floorLowMat = lowMat;
      this.ownedResources.push(lowMat);
      this.floorConfig = { nightRain, halfSize, colorTex, roughTex, normalTex };
    } else {
      const lowMat = new THREE.MeshStandardMaterial({
        color: nightRain ? 0x162235 : 0x242f3e,
        roughness: nightRain ? 0.52 : 0.85,
        metalness: nightRain ? 0.22 : 0.1,
      });
      this.floorLowMat = lowMat;
      this.ownedResources.push(lowMat);
      this.floorConfig = { nightRain, halfSize };
    }

    if (this.currentQuality !== 'low') {
      this.ensureHighFloorMaterials();
    }

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      this.floorLowMat!,
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.floorMesh = floor;
    this.applyFloorMaterial();
    this.arenaGeometryGroup.add(floor);

    if (isCargoShip) {
      // Agitated dark storm ocean surrounding the cargo ship at y = -1.65m.
      const segs = 28;
      const oceanGeom = new THREE.PlaneGeometry(460, 460, segs, segs);
      const posAttr = oceanGeom.getAttribute('position') as THREE.BufferAttribute;
      const baseXZ = new Float32Array(posAttr.count * 2);
      for (let i = 0; i < posAttr.count; i++) {
        baseXZ[i * 2] = posAttr.getX(i);
        baseXZ[i * 2 + 1] = posAttr.getY(i);
      }
      this.oceanBaseXZ = baseXZ;
      const oceanMat = new THREE.MeshStandardMaterial({
        color: 0x051122,
        roughness: 0.22,
        metalness: 0.48,
      });
      this.ownedResources.push(oceanGeom, oceanMat);
      const ocean = new THREE.Mesh(oceanGeom, oceanMat);
      ocean.name = 'arena_ocean_surface';
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.y = -1.65;
      ocean.receiveShadow = true;
      this.oceanMesh = ocean;
      this.arenaGeometryGroup.add(ocean);
    } else {
      // Expanded urban ground skirt receiving Golden Hour aerial haze under all 3 skyline layers.
      const outerFloorGeom = new THREE.PlaneGeometry(520, 520);
      const outerFloorMat = new THREE.MeshStandardMaterial({
        color: 0x383331,
        roughness: 0.94,
        metalness: 0.04,
      });
      this.ownedResources.push(outerFloorGeom, outerFloorMat);
      const outerFloor = new THREE.Mesh(outerFloorGeom, outerFloorMat);
      outerFloor.rotation.x = -Math.PI / 2;
      outerFloor.position.y = -10;
      outerFloor.receiveShadow = true;
      this.arenaGeometryGroup.add(outerFloor);
    }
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
    this.ownedResources.push(geom, mat);
    this.arenaGeometryGroup.add(new THREE.LineSegments(geom, mat));
  }

  private addNightStormSky(): void {
    const geom = new THREE.SphereGeometry(340, 28, 18);
    let mat: THREE.MeshBasicMaterial;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 0, c.height);
        grad.addColorStop(0.0, '#02050c');
        grad.addColorStop(0.38, '#081429');
        grad.addColorStop(0.60, '#102444');
        grad.addColorStop(1.0, '#040915');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, c.width, c.height);
        // Heavy layered storm clouds
        for (let i = 0; i < 40; i++) {
          const cx = ((i * 73) % 512);
          const cy = 48 + ((i * 29) % 88);
          const rx = 44 + (i % 5) * 20;
          const ry = 12 + (i % 4) * 7;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(18, 34, 62, 0.36)' : 'rgba(6, 14, 28, 0.42)';
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // Veiled cool moon halo peeking through storm clouds
        const mg = ctx.createRadialGradient(340, 82, 4, 340, 82, 56);
        mg.addColorStop(0.0, 'rgba(205, 228, 255, 0.88)');
        mg.addColorStop(0.24, 'rgba(140, 185, 240, 0.34)');
        mg.addColorStop(1.0, 'rgba(10, 22, 45, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(340, 82, 56, 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.ownedResources.push(tex);
      mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
    } else {
      mat = new THREE.MeshBasicMaterial({ color: 0x06101e, side: THREE.BackSide, fog: false, depthWrite: false });
    }
    this.ownedResources.push(geom, mat);
    const sky = new THREE.Mesh(geom, mat);
    sky.name = 'arena_night_storm_sky';
    this.stormSkyMesh = sky;
    this.root.add(sky);
  }

  private addSkyAndLighting(nightRain = false): void {
    if (nightRain) {
      this.addNightStormSky();
      const hemi = new THREE.HemisphereLight(0x4c6e96, 0x162234, this.hemiBaseIntensity);
      this.stormHemiLight = hemi;
      this.root.add(hemi);

      const moon = new THREE.DirectionalLight(0x9bc4f5, this.moonBaseIntensity);
      moon.position.set(28, 36, -26);
      moon.castShadow = this.currentQuality !== 'low';
      const isUltra = this.currentQuality === 'ultra';
      moon.shadow.mapSize.width = isUltra ? 2048 : 1024;
      moon.shadow.mapSize.height = isUltra ? 2048 : 1024;
      moon.shadow.camera.near = 10;
      moon.shadow.camera.far = 98;
      moon.shadow.camera.left = -26;
      moon.shadow.camera.right = 26;
      moon.shadow.camera.top = 26;
      moon.shadow.camera.bottom = -26;
      moon.shadow.radius = isUltra ? 3.8 : 3.2;
      moon.shadow.bias = -0.0003;
      moon.shadow.normalBias = isUltra ? 0.024 : 0.036;
      this.sunLight = moon;
      this.root.add(moon);

      // Cool marine sky fill + upward wet-deck sea bounce GI (zero Golden Hour orange!)
      const marineFill = new THREE.DirectionalLight(0x2f588a, 0.26);
      marineFill.position.set(-22, 16, 24);
      marineFill.castShadow = false;
      this.root.add(marineFill);

      const seaBounce = new THREE.DirectionalLight(0x1e3c60, 0.16);
      seaBounce.position.set(0, -16, 0);
      seaBounce.castShadow = false;
      this.root.add(seaBounce);
      return;
    }

    this.goldenHourSky = new GoldenHourSky();
    this.root.add(this.goldenHourSky.mesh);

    // Warm low-sun key / cool slate sky fill / upward sunlit-floor bounce GI (~12.7 deg sun).
    const hemi = new THREE.HemisphereLight(0x5c7ca8, 0x4d3a2c, 0.32);
    this.root.add(hemi);

    const sun = new THREE.DirectionalLight(0xffb05c, 4.3);
    sun.position.copy(GOLDEN_HOUR_SUN_DIR).multiplyScalar(56);
    sun.castShadow = this.currentQuality !== 'low';
    const isUltra = this.currentQuality === 'ultra';
    sun.shadow.mapSize.width = isUltra ? 2048 : 1024;
    sun.shadow.mapSize.height = isUltra ? 2048 : 1024;
    sun.shadow.camera.near = 14;
    sun.shadow.camera.far = 96;
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    sun.shadow.radius = isUltra ? 4.0 : 3.4;
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = isUltra ? 0.024 : 0.036;
    this.sunLight = sun;
    this.root.add(sun);

    // Anti-solar cool blue-gray sky fill so shadowed planes stay crisp slate blue-gray.
    const skyFill = new THREE.DirectionalLight(0x6e9bd4, 0.34);
    skyFill.position.set(
      -GOLDEN_HOUR_SUN_DIR.x * 36,
      22,
      -GOLDEN_HOUR_SUN_DIR.z * 36,
    );
    skyFill.castShadow = false;
    this.root.add(skyFill);

    // Lightweight upward warm bounce GI simulating sunlit rooftop irradiance onto soffits & undersides.
    const floorBounce = new THREE.DirectionalLight(0xd99254, 0.24);
    floorBounce.position.set(
      GOLDEN_HOUR_SUN_DIR.x * 16,
      -18,
      GOLDEN_HOUR_SUN_DIR.z * 16,
    );
    floorBounce.castShadow = false;
    this.root.add(floorBounce);
  }
}
