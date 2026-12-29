import * as THREE from 'three/webgpu';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import type { BrickBuilder } from '../bricks/BrickBuilder.ts';
import type { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { MenuPageId, TeamId, WeaponId } from '../core/Types.ts';
import { BlockCharacterMesh } from '../entities/BlockCharacterMesh.ts';
import { WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';

const STAGE_Y = 14.0;

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

const CAMERA_PRESETS: Record<MenuPageId, CameraPreset> = {
  play: {
    pos: new THREE.Vector3(0.18, STAGE_Y + 1.24, 3.35),
    target: new THREE.Vector3(0.16, STAGE_Y + 0.96, 0.0),
    fov: 46,
  },
  team: {
    pos: new THREE.Vector3(0.0, STAGE_Y + 1.22, 4.35),
    target: new THREE.Vector3(0.0, STAGE_Y + 0.88, 0.0),
    fov: 44,
  },
  arsenal: {
    pos: new THREE.Vector3(0.0, STAGE_Y + 1.18, 2.75),
    target: new THREE.Vector3(0.0, STAGE_Y + 0.92, 0.0),
    fov: 42,
  },
  settings: {
    pos: new THREE.Vector3(2.8, STAGE_Y + 2.25, 5.2),
    target: new THREE.Vector3(-0.6, STAGE_Y + 0.75, -1.5),
    fov: 52,
  },
};

function createHoloRingTexture(
  rCol: number,
  gCol: number,
  bCol: number,
  size = 256,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - c) / c;
      const dy = (y - c) / c;
      const r = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);

      let alpha = 0;
      let core = 0;

      // Inner soft disk glow
      if (r < 0.9) {
        alpha = Math.max(alpha, (1 - r / 0.9) * 0.14);
      }

      // Main outer bright ring
      const outer = Math.abs(r - 0.84);
      if (outer < 0.032) {
        const k = 1 - outer / 0.032;
        alpha = Math.max(alpha, k * 0.98);
        core = Math.max(core, k * 0.7);
      }

      // Inner precision ring
      const inner = Math.abs(r - 0.69);
      if (inner < 0.016) {
        const k = 1 - inner / 0.016;
        alpha = Math.max(alpha, k * 0.72);
      }

      // Radial tick marks between inner and outer rings
      if (r > 0.72 && r < 0.81) {
        const normAng = (angle + Math.PI) / (Math.PI * 2);
        const tick = Math.abs(((normAng * 48) % 1) - 0.5);
        if (tick < 0.12) {
          alpha = Math.max(alpha, 0.55);
        }
      }

      // Dual subtle rotating arc segments near 0.92
      const outerArc = Math.abs(r - 0.92);
      if (outerArc < 0.014 && (Math.abs(angle) < 1.1 || Math.abs(Math.abs(angle) - Math.PI) < 0.75)) {
        alpha = Math.max(alpha, 0.52);
      }

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(THREE.MathUtils.lerp(rCol, 255, core * 0.55));
      data[idx + 1] = Math.round(THREE.MathUtils.lerp(gCol, 255, core * 0.55));
      data[idx + 2] = Math.round(THREE.MathUtils.lerp(bCol, 255, core * 0.55));
      data[idx + 3] = Math.round(Math.min(1, alpha) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createHoloStudPadTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const v = y / (size - 1);
      let alpha = 0;

      // Glowing outer square frame
      const edge = Math.min(u, 1 - u, v, 1 - v);
      if (edge < 0.03) {
        alpha = Math.max(alpha, (1 - edge / 0.03) * 0.95);
      } else if (edge < 0.07) {
        alpha = Math.max(alpha, (1 - edge / 0.07) * 0.25);
      }

      // 4x4 holographic stud circles
      const cellU = (u * 4) % 1 - 0.5;
      const cellV = (v * 4) % 1 - 0.5;
      const cr = Math.hypot(cellU, cellV);
      if (Math.abs(cr - 0.26) < 0.045) {
        alpha = Math.max(alpha, 0.72);
      }

      // Subtle inner grid lines
      if (Math.abs(cellU) > 0.47 || Math.abs(cellV) > 0.47) {
        alpha = Math.max(alpha, 0.22);
      }

      const idx = (y * size + x) * 4;
      data[idx] = 40;
      data[idx + 1] = 240;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(Math.min(1, alpha) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Single-context 3D live showcase rendered inside the main GameEngine scene
 * while `phase === 'menu'`. Positioned cleanly above the combat arena at y = 14
 * so the Golden Hour skyline frames the soldiers & 360° arsenal without clipping.
 */
export class MenuStage3D {
  readonly root = new THREE.Group();

  private lobbyGroup = new THREE.Group();
  private teamGroup = new THREE.Group();
  private arsenalGroup = new THREE.Group();

  private lobbySoldiers: Record<TeamId, BlockCharacterMesh>;
  private teamSoldiers: Record<TeamId, BlockCharacterMesh>;
  private redRingMat: THREE.MeshBasicMaterial;
  private blueRingMat: THREE.MeshBasicMaterial;
  private redRimLight: THREE.PointLight | null = null;
  private blueRimLight: THREE.PointLight | null = null;
  private lobbyPadMesh: THREE.Mesh;
  private redRingMesh: THREE.Mesh;
  private blueRingMesh: THREE.Mesh;
  private arsenalRingMesh: THREE.Mesh;

  private weaponPivots = new Map<WeaponId, THREE.Group>();
  private arsenalStagePivot = new THREE.Group();

  private page: MenuPageId = 'play';
  private selectedTeam: TeamId = 'blue';
  private previewWeaponId: WeaponId = 'brick8Rail';
  private primaryWeaponId: WeaponId = 'brick8Rail';
  private brickBuilder: BrickBuilder;
  private palette: PlasticPalette;

  private teamYaw = 0;
  private teamAutoSpin = true;
  private teamIdleTimer = 0;

  private weaponYaw = 0.62;
  private weaponPitch = 0.08;
  private weaponZoom = 1.0;
  private weaponIdleTimer = 0;
  private animTime = 0;

  private camPos = CAMERA_PRESETS.play.pos.clone();
  private camTarget = CAMERA_PRESETS.play.target.clone();
  private camFov = CAMERA_PRESETS.play.fov;

  private ownedDisposables: { dispose: () => void }[] = [];

  constructor(
    brickBuilder: BrickBuilder,
    geomFactory: BrickGeometryFactory,
    palette: PlasticPalette,
    mobile = false,
  ) {
    this.brickBuilder = brickBuilder;
    this.palette = palette;
    this.root.name = 'menu_stage_3d';
    this.root.position.set(0, STAGE_Y, 0);

    // ==================== ELEVATED STUDDED ROOFTOP DECK ====================
    const deckGeom = new THREE.BoxGeometry(16, 0.5, 11);
    const deckMat = mobile
      ? new THREE.MeshStandardMaterial({
          color: 0x1e2430,
          roughness: 0.38,
          metalness: 0.32,
        })
      : new THREE.MeshPhysicalNodeMaterial({
          color: 0x1e2430,
          roughness: 0.24,
          metalness: 0.36,
          clearcoat: 0.72,
          clearcoatRoughness: 0.14,
          envMapIntensity: 1.45,
        });
    const deck = new THREE.Mesh(deckGeom, deckMat);
    deck.position.set(0, -0.25, -0.5);
    deck.receiveShadow = !mobile;
    this.root.add(deck);
    this.ownedDisposables.push(deckGeom, deckMat);

    // Real instanced studs across the reflective studio deck (lighter grid on mobile)
    const studGeom = geomFactory.getStudGeometry();
    const studCols = mobile ? 10 : 22;
    const studRows = mobile ? 6 : 14;
    const studStep = mobile ? 1.45 : 0.68;
    const studInst = new THREE.InstancedMesh(studGeom, deckMat, studCols * studRows);
    studInst.receiveShadow = !mobile;
    const dummy = new THREE.Object3D();
    let si = 0;
    for (let ix = 0; ix < studCols; ix++) {
      for (let iz = 0; iz < studRows; iz++) {
        dummy.position.set(
          (ix - (studCols - 1) * 0.5) * studStep,
          -0.01,
          (iz - (studRows - 1) * 0.5) * studStep - 0.5,
        );
        dummy.scale.set(mobile ? 1.55 : 1.4, 0.16, mobile ? 1.55 : 1.4);
        dummy.updateMatrix();
        studInst.setMatrixAt(si++, dummy.matrix);
      }
    }
    studInst.instanceMatrix.needsUpdate = true;
    this.root.add(studInst);

    // Flanking architectural brick walls with subtle cyan & warm orange trim strips (Refs 3 & 4)
    const wallGeom = new THREE.BoxGeometry(1, 1, 1);
    const cyanStripMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    const orangeStripMat = new THREE.MeshBasicMaterial({ color: 0xff6a00 });
    const darkWallMat = palette.get('adGraphite');
    const redAccentMat = palette.get('darkRed');
    const blueAccentMat = palette.get('royalBlue');
    this.ownedDisposables.push(wallGeom, cyanStripMat, orangeStripMat);

    const addDecorBlock = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
    ): void => {
      const m = new THREE.Mesh(wallGeom, mat);
      m.position.set(x, y + h * 0.5, z);
      m.scale.set(w, h, d);
      m.castShadow = !mobile;
      m.receiveShadow = !mobile;
      this.root.add(m);
    };

    // Left flank brick cover + warm orange strip
    addDecorBlock(-5.6, 0, -2.6, 2.4, 2.0, 1.2, darkWallMat);
    addDecorBlock(-4.8, 0, -1.7, 1.0, 0.9, 0.9, redAccentMat);
    addDecorBlock(-5.6, 1.15, -1.96, 2.0, 0.09, 0.06, orangeStripMat);
    // Right flank brick cover + electric cyan strip
    addDecorBlock(5.6, 0, -2.6, 2.4, 2.0, 1.2, darkWallMat);
    addDecorBlock(4.8, 0, -1.7, 1.0, 0.9, 0.9, blueAccentMat);
    addDecorBlock(5.6, 1.15, -1.96, 2.0, 0.09, 0.06, cyanStripMat);
    // Low rear studio parapet keeping skyline wide open
    addDecorBlock(0, 0, -5.6, 15.8, 0.48, 0.42, darkWallMat);
    addDecorBlock(0, 0.49, -5.42, 8.0, 0.05, 0.05, cyanStripMat);

    // Subtle studio key & fill lights dedicated to the showcase
    const stageKey = new THREE.DirectionalLight(0xffcb99, 1.55);
    stageKey.position.set(4.5, 6.0, 5.5);
    this.root.add(stageKey);

    const stageCoolFill = new THREE.DirectionalLight(0x88b4e6, 0.9);
    stageCoolFill.position.set(-4.5, 3.8, 4.0);
    this.root.add(stageCoolFill);

    // ==================== HOLOGRAPHIC TEXTURES ====================
    const texSize = mobile ? 128 : 256;
    const cyanRingTex = createHoloRingTexture(0, 232, 255, texSize);
    const redRingTex = createHoloRingTexture(255, 92, 42, texSize);
    const padTex = createHoloStudPadTexture(texSize);
    this.ownedDisposables.push(cyanRingTex, redRingTex, padTex);

    const padGeom = new THREE.PlaneGeometry(1.75, 1.75);
    const padMat = new THREE.MeshBasicMaterial({
      map: padTex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringGeom = new THREE.PlaneGeometry(1.9, 1.9);
    this.redRingMat = new THREE.MeshBasicMaterial({
      map: redRingTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.blueRingMat = new THREE.MeshBasicMaterial({
      map: cyanRingTex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const arsenalRingMat = new THREE.MeshBasicMaterial({
      map: cyanRingTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownedDisposables.push(padGeom, padMat, ringGeom, this.redRingMat, this.blueRingMat, arsenalRingMat);

    // ==================== PAGE 1: LOBBY SHOWCASE (JUGAR) ====================
    this.lobbyPadMesh = new THREE.Mesh(padGeom, padMat);
    this.lobbyPadMesh.rotation.x = -Math.PI * 0.5;
    this.lobbyPadMesh.position.set(0.62, 0.04, 0.0);
    this.lobbyGroup.add(this.lobbyPadMesh);

    const lobbyRed = new BlockCharacterMesh('red', this.primaryWeaponId, brickBuilder, palette, undefined, false, true);
    lobbyRed.setShowcasePose('lobby');
    const lobbyBlue = new BlockCharacterMesh('blue', this.primaryWeaponId, brickBuilder, palette, undefined, false, true);
    lobbyBlue.setShowcasePose('lobby');
    this.lobbySoldiers = { red: lobbyRed, blue: lobbyBlue };
    this.lobbyGroup.add(lobbyRed.root, lobbyBlue.root);
    this.root.add(this.lobbyGroup);

    // ==================== PAGE 2: TEAM SELECTION (EQUIPO) ====================
    const plinthGeom = new THREE.CylinderGeometry(0.86, 0.94, 0.1, mobile ? 18 : 32);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x1a202c,
      roughness: 0.28,
      metalness: 0.62,
    });
    this.ownedDisposables.push(plinthGeom, plinthMat);

    const redPlinth = new THREE.Mesh(plinthGeom, plinthMat);
    redPlinth.position.set(-1.26, 0.05, 0.0);
    const bluePlinth = new THREE.Mesh(plinthGeom, plinthMat);
    bluePlinth.position.set(1.26, 0.05, 0.0);
    this.teamGroup.add(redPlinth, bluePlinth);

    this.redRingMesh = new THREE.Mesh(ringGeom, this.redRingMat);
    this.redRingMesh.rotation.x = -Math.PI * 0.5;
    this.redRingMesh.position.set(-1.26, 0.108, 0.0);
    this.blueRingMesh = new THREE.Mesh(ringGeom, this.blueRingMat);
    this.blueRingMesh.rotation.x = -Math.PI * 0.5;
    this.blueRingMesh.position.set(1.26, 0.108, 0.0);
    this.teamGroup.add(this.redRingMesh, this.blueRingMesh);

    const teamRed = new BlockCharacterMesh('red', this.primaryWeaponId, brickBuilder, palette, undefined, false, true);
    teamRed.setShowcasePose('team');
    const teamBlue = new BlockCharacterMesh('blue', this.primaryWeaponId, brickBuilder, palette, undefined, false, true);
    teamBlue.setShowcasePose('team');
    this.teamSoldiers = { red: teamRed, blue: teamBlue };
    this.teamGroup.add(teamRed.root, teamBlue.root);

    // Rim lights for Red (orange-red) & Blue (electric cyan) — desktop only to save mobile fragment cost.
    if (!mobile) {
      this.redRimLight = new THREE.PointLight(0xff6422, 5.5, 6.0);
      this.redRimLight.position.set(-2.25, 1.85, -1.15);
      this.blueRimLight = new THREE.PointLight(0x00e5ff, 5.5, 6.0);
      this.blueRimLight.position.set(2.25, 1.85, -1.15);
      this.teamGroup.add(this.redRimLight, this.blueRimLight);
    }
    this.root.add(this.teamGroup);

    // ==================== PAGE 3: ARSENAL 360° WORKBENCH ====================
    const benchGeom = new THREE.CylinderGeometry(1.1, 1.2, 0.12, mobile ? 20 : 36);
    const bench = new THREE.Mesh(benchGeom, plinthMat);
    bench.position.set(0, 0.06, 0);
    this.arsenalGroup.add(bench);
    this.ownedDisposables.push(benchGeom);

    this.arsenalRingMesh = new THREE.Mesh(ringGeom, arsenalRingMat);
    this.arsenalRingMesh.rotation.x = -Math.PI * 0.5;
    this.arsenalRingMesh.position.set(0, 0.13, 0);
    this.arsenalRingMesh.scale.setScalar(1.06);
    this.arsenalGroup.add(this.arsenalRingMesh);

    this.arsenalStagePivot.position.set(0, 0.96, 0);
    this.arsenalGroup.add(this.arsenalStagePivot);

    // Lazy-build weapon preview models on demand (keeps startup instant on phones!).
    this.ensureWeaponPreview(this.previewWeaponId);
    this.root.add(this.arsenalGroup);

    this.applyVisibility();
  }

  private ensureWeaponPreview(id: WeaponId): THREE.Group {
    const existing = this.weaponPivots.get(id);
    if (existing) return existing;

    const bp = WEAPON_BLUEPRINTS[id];
    const model = this.brickBuilder.buildModel(bp.specs, bp.scale);
    model.root.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(model.root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bbox.getSize(size);
    bbox.getCenter(center);

    const maxDim = Math.max(0.1, size.x, size.y, size.z);
    const normScale = 1.56 / maxDim;
    const wrapper = new THREE.Group();
    wrapper.name = `arsenal_preview_${id}`;
    model.root.scale.multiplyScalar(normScale);
    model.root.position.set(
      -center.x * normScale,
      -center.y * normScale,
      -center.z * normScale,
    );
    wrapper.add(model.root);
    wrapper.visible = id === this.previewWeaponId;
    this.weaponPivots.set(id, wrapper);
    this.arsenalStagePivot.add(wrapper);
    return wrapper;
  }

  private applyVisibility(): void {
    this.lobbyGroup.visible = this.page === 'play';
    this.teamGroup.visible = this.page === 'team';
    this.arsenalGroup.visible = this.page === 'arsenal';

    this.lobbySoldiers.red.root.visible = this.selectedTeam === 'red';
    this.lobbySoldiers.blue.root.visible = this.selectedTeam === 'blue';

    this.redRingMat.opacity = this.selectedTeam === 'red' ? 0.98 : 0.45;
    this.blueRingMat.opacity = this.selectedTeam === 'blue' ? 0.98 : 0.45;
    if (this.redRimLight) this.redRimLight.intensity = this.selectedTeam === 'red' ? 7.2 : 4.2;
    if (this.blueRimLight) this.blueRimLight.intensity = this.selectedTeam === 'blue' ? 7.2 : 4.2;

    if (this.page === 'arsenal') {
      this.ensureWeaponPreview(this.previewWeaponId);
    }
    for (const [id, pivot] of this.weaponPivots.entries()) {
      pivot.visible = id === this.previewWeaponId;
    }
  }

  applyAssets(assets: AssetLibrary): void {
    if (!assets.getMeshyCharacter('red') && !assets.getMeshyCharacter('blue')) return;

    for (const team of ['red', 'blue'] as const) {
      const prevLobby = this.lobbySoldiers[team];
      this.lobbyGroup.remove(prevLobby.root);
      prevLobby.dispose();
      const nextLobby = new BlockCharacterMesh(
        team,
        this.primaryWeaponId,
        this.brickBuilder,
        this.palette,
        assets,
        false,
        true,
      );
      nextLobby.setShowcasePose('lobby');
      this.lobbySoldiers[team] = nextLobby;
      this.lobbyGroup.add(nextLobby.root);

      const prevTeam = this.teamSoldiers[team];
      this.teamGroup.remove(prevTeam.root);
      prevTeam.dispose();
      const nextTeam = new BlockCharacterMesh(
        team,
        this.primaryWeaponId,
        this.brickBuilder,
        this.palette,
        assets,
        false,
        true,
      );
      nextTeam.setShowcasePose('team');
      this.teamSoldiers[team] = nextTeam;
      this.teamGroup.add(nextTeam.root);
    }

    this.applyVisibility();
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  setPage(page: MenuPageId): void {
    this.page = page;
    this.applyVisibility();
  }

  getPage(): MenuPageId {
    return this.page;
  }

  setSelectedTeam(team: TeamId): void {
    this.selectedTeam = team;
    this.applyVisibility();
  }

  setPrimaryWeapon(weaponId: WeaponId): void {
    this.primaryWeaponId = weaponId;
    this.lobbySoldiers.red.setWeapon(weaponId, this.brickBuilder);
    this.lobbySoldiers.blue.setWeapon(weaponId, this.brickBuilder);
  }

  setPreviewWeapon(weaponId: WeaponId): void {
    this.previewWeaponId = weaponId;
    this.weaponYaw = 0.62;
    this.weaponPitch = 0.08;
    this.weaponZoom = 1.0;
    this.applyVisibility();
  }

  getPreviewWeapon(): WeaponId {
    return this.previewWeaponId;
  }

  getWeaponRotation(): { yaw: number; pitch: number; zoom: number } {
    return { yaw: this.weaponYaw, pitch: this.weaponPitch, zoom: this.weaponZoom };
  }

  getTeamRotation(): number {
    return this.teamYaw;
  }

  drag(dx: number, dy: number): void {
    if (this.page === 'team') {
      this.teamYaw += dx * 0.011;
      this.teamAutoSpin = false;
      this.teamIdleTimer = 2.5;
    } else if (this.page === 'arsenal') {
      this.weaponYaw += dx * 0.012;
      this.weaponPitch = THREE.MathUtils.clamp(this.weaponPitch + dy * 0.008, -0.65, 0.65);
      this.weaponIdleTimer = 2.5;
    }
  }

  rotateTeam(deltaYaw: number): void {
    this.teamYaw += deltaYaw;
    this.teamAutoSpin = false;
    this.teamIdleTimer = 2.2;
  }

  zoomWeapon(delta: number): void {
    if (this.page !== 'arsenal') return;
    this.weaponZoom = THREE.MathUtils.clamp(this.weaponZoom - delta * 0.0012, 0.72, 1.45);
  }

  snapCamera(camera: THREE.PerspectiveCamera): void {
    const preset = CAMERA_PRESETS[this.page];
    this.camPos.copy(preset.pos);
    this.camTarget.copy(preset.target);
    this.camFov = preset.fov;
    camera.position.copy(this.camPos);
    camera.fov = this.camFov;
    camera.updateProjectionMatrix();
    camera.lookAt(this.camTarget);
  }

  update(rawDt: number, camera: THREE.PerspectiveCamera): void {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.animTime += dt;

    // Smooth camera preset transition
    const preset = CAMERA_PRESETS[this.page];
    const camLerp = 1 - Math.exp(-dt * 7.5);
    this.camPos.lerp(preset.pos, camLerp);
    this.camTarget.lerp(preset.target, camLerp);
    this.camFov += (preset.fov - this.camFov) * camLerp;

    camera.position.copy(this.camPos);
    if (Math.abs(camera.fov - this.camFov) > 0.02) {
      camera.fov = this.camFov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(this.camTarget);

    if (this.page === 'play') {
      const activeSoldier = this.lobbySoldiers[this.selectedTeam];
      const baseYaw = activeSoldier.isUsingMeshyRig() ? Math.PI - 0.28 : -0.28;
      activeSoldier.updateVisual(
        dt,
        { x: 0.62, y: 0.02, z: 0.0 },
        baseYaw + Math.sin(this.animTime * 0.55) * 0.06,
        0,
      );
      this.lobbyPadMesh.rotation.z = this.animTime * 0.14;
    } else if (this.page === 'team') {
      if (this.teamIdleTimer > 0) {
        this.teamIdleTimer = Math.max(0, this.teamIdleTimer - dt);
        if (this.teamIdleTimer === 0) this.teamAutoSpin = true;
      }
      if (this.teamAutoSpin) {
        this.teamYaw += dt * 0.42;
      }
      const redFacing = this.teamSoldiers.red.isUsingMeshyRig() ? Math.PI : 0;
      const blueFacing = this.teamSoldiers.blue.isUsingMeshyRig() ? Math.PI : 0;
      this.teamSoldiers.red.updateVisual(dt, { x: -1.26, y: 0.1, z: 0.0 }, redFacing + 0.22 + this.teamYaw, 0);
      this.teamSoldiers.blue.updateVisual(dt, { x: 1.26, y: 0.1, z: 0.0 }, blueFacing - 0.22 + this.teamYaw, 0);
      this.redRingMesh.rotation.z = this.animTime * 0.35;
      this.blueRingMesh.rotation.z = -this.animTime * 0.35;
    } else if (this.page === 'arsenal') {
      if (this.weaponIdleTimer > 0) {
        this.weaponIdleTimer = Math.max(0, this.weaponIdleTimer - dt);
      } else {
        this.weaponYaw += dt * 0.48;
      }
      this.arsenalStagePivot.position.y = 0.96 + Math.sin(this.animTime * 1.9) * 0.045;
      this.arsenalStagePivot.rotation.set(this.weaponPitch, this.weaponYaw, 0);
      this.arsenalStagePivot.scale.setScalar(this.weaponZoom);
      this.arsenalRingMesh.rotation.z = this.animTime * 0.3;
    }
  }

  dispose(): void {
    this.lobbySoldiers.red.dispose();
    this.lobbySoldiers.blue.dispose();
    this.teamSoldiers.red.dispose();
    this.teamSoldiers.blue.dispose();
    for (const d of this.ownedDisposables) d.dispose();
    this.ownedDisposables.length = 0;
  }
}
