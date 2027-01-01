import * as THREE from 'three/webgpu';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import type { BrickBuilder } from '../bricks/BrickBuilder.ts';
import type { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { MenuPageId, TeamId, WeaponId } from '../core/Types.ts';
import { BlockCharacterMesh } from '../entities/BlockCharacterMesh.ts';
import { WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';

const STAGE_Y = 14.0;
export const TEAM_SWAP_DURATION_SEC = 0.7;

const TEAM_HERO_POS = { x: 0.0, y: 0.10, z: 0.55 };
const TEAM_BACK_RED_POS = { x: -1.68, y: 0.04, z: -1.55 };
const TEAM_BACK_BLUE_POS = { x: 1.68, y: 0.04, z: -1.55 };
const TEAM_HERO_SCALE = 1.15;
const TEAM_BACK_SCALE = 0.72;
const TEAM_BACK_DIM = 0.76;

const TEAM_RED_HEX = 0xff4e2a;
const TEAM_BLUE_HEX = 0x00e8ff;
const TEAM_SPOT_LIGHT_HEX = 0xffe074;
const TEAM_SPOT_BEAM_HEX = 0xffd24a;

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

const CAMERA_PRESETS: Record<MenuPageId, CameraPreset> = {
  play: {
    // Medium shot (plano medio): waist/upper thighs to above helmet beside left panel.
    pos: new THREE.Vector3(0.20, STAGE_Y + 1.38, 2.04),
    target: new THREE.Vector3(0.20, STAGE_Y + 1.24, 0.0),
    fov: 40,
  },
  team: {
    // Framed so helmet, boots and full glowing floor halo all sit cleanly above bottom cards.
    pos: new THREE.Vector3(0.0, STAGE_Y + 1.28, 4.95),
    target: new THREE.Vector3(0.0, STAGE_Y + 0.88, 0.20),
    fov: 45,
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

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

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

      if (r < 0.9) {
        alpha = Math.max(alpha, (1 - r / 0.9) * 0.16);
      }

      const outer = Math.abs(r - 0.84);
      if (outer < 0.032) {
        const k = 1 - outer / 0.032;
        alpha = Math.max(alpha, k * 0.98);
        core = Math.max(core, k * 0.72);
      }

      const inner = Math.abs(r - 0.69);
      if (inner < 0.016) {
        const k = 1 - inner / 0.016;
        alpha = Math.max(alpha, k * 0.72);
      }

      if (r > 0.72 && r < 0.81) {
        const normAng = (angle + Math.PI) / (Math.PI * 2);
        const tick = Math.abs(((normAng * 48) % 1) - 0.5);
        if (tick < 0.12) {
          alpha = Math.max(alpha, 0.55);
        }
      }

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

      const edge = Math.min(u, 1 - u, v, 1 - v);
      if (edge < 0.03) {
        alpha = Math.max(alpha, (1 - edge / 0.03) * 0.95);
      } else if (edge < 0.07) {
        alpha = Math.max(alpha, (1 - edge / 0.07) * 0.25);
      }

      const cellU = (u * 4) % 1 - 0.5;
      const cellV = (v * 4) % 1 - 0.5;
      const cr = Math.hypot(cellU, cellV);
      if (Math.abs(cr - 0.26) < 0.045) {
        alpha = Math.max(alpha, 0.72);
      }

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

function createSpotlightBeamTexture(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    // v = 1 at top narrow aperture, v = 0 at floor base
    const v = y / (size - 1);
    const verticalFade = Math.pow(v, 0.65) * Math.min(1, (1 - v) * 6.0 + 0.12);
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(Math.max(0, Math.min(1, verticalFade)) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createSoftBlurDiscTexture(rCol: number, gCol: number, bCol: number, size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x - c) / c, (y - c) / c);
      const a = Math.max(0, 1 - Math.pow(Math.min(1, r), 1.65));
      const idx = (y * size + x) * 4;
      data[idx] = rCol;
      data[idx + 1] = gCol;
      data[idx + 2] = bCol;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface TeamShowcaseState {
  selectedTeam: TeamId;
  swapProgress: number;
  heroScale: number;
  backScale: number;
  heroDim: number;
  backDim: number;
  heroPos: { x: number; y: number; z: number };
  backPos: { x: number; y: number; z: number };
  heroWeaponId: WeaponId;
  heroWeaponVisible: boolean;
  backWeaponVisible: boolean;
  spotBeamHex: number;
}

/**
 * Single-context 3D live showcase rendered inside the main GameEngine scene
 * while `phase === 'menu'`. Positioned cleanly above the combat arena at y = 14
 * so the skyline frames the lobby, dramatic spotlight team selection & 360° arsenal.
 */
export class MenuStage3D {
  readonly root = new THREE.Group();

  private stageVisualsGroup = new THREE.Group();
  private lobbyGroup = new THREE.Group();
  private teamGroup = new THREE.Group();
  private arsenalGroup = new THREE.Group();

  private stageKeyLight: THREE.DirectionalLight;
  private stageFillLight: THREE.DirectionalLight;

  private lobbySoldiers: Record<TeamId, BlockCharacterMesh>;
  private teamSoldiers: Record<TeamId, BlockCharacterMesh>;
  private lobbyPadMesh: THREE.Mesh;
  private arsenalRingMesh: THREE.Mesh;

  // Dramatic spotlight Team Selection stage nodes
  private heroHaloMesh: THREE.Mesh;
  private heroHaloMat: THREE.MeshBasicMaterial;
  private backHaloMesh: THREE.Mesh;
  private backHaloMat: THREE.MeshBasicMaterial;
  private backBlurVeil: THREE.Mesh;
  private teamSpotLight: THREE.SpotLight;
  private teamBeamMat: THREE.MeshBasicMaterial;
  private teamHeroRimLight: THREE.PointLight;
  private swapFlashMesh: THREE.Mesh;
  private swapFlashMat: THREE.MeshBasicMaterial;

  private weaponPivots = new Map<WeaponId, THREE.Group>();
  private arsenalStagePivot = new THREE.Group();

  private page: MenuPageId = 'play';
  private selectedTeam: TeamId = 'blue';
  private previewWeaponId: WeaponId = 'brick8Rail';
  private primaryWeaponId: WeaponId = 'brick8Rail';
  private brickBuilder: BrickBuilder;
  private palette: PlasticPalette;

  private teamYaw = 0;
  private teamIdleTimer = 0;
  private swapActive = false;
  private swapProgress = 1;
  private swapFromTeam: TeamId = 'red';
  private swapToTeam: TeamId = 'blue';
  private presentationTriggered = true;

  private currentTeamColor = new THREE.Color(TEAM_BLUE_HEX);
  private targetTeamColor = new THREE.Color(TEAM_BLUE_HEX);
  private redColor = new THREE.Color(TEAM_RED_HEX);
  private blueColor = new THREE.Color(TEAM_BLUE_HEX);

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
    this.stageVisualsGroup.name = 'menu_stage_visuals';
    this.root.add(this.stageVisualsGroup);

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
    this.stageVisualsGroup.add(deck);
    this.ownedDisposables.push(deckGeom, deckMat);

    const studGeom = geomFactory.getStudGeometry();
    const studCols = mobile ? 9 : 14;
    const studRows = mobile ? 5 : 9;
    const studStep = mobile ? 1.62 : 1.06;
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
        dummy.scale.set(mobile ? 1.55 : 1.45, 0.16, mobile ? 1.55 : 1.45);
        dummy.updateMatrix();
        studInst.setMatrixAt(si++, dummy.matrix);
      }
    }
    studInst.instanceMatrix.needsUpdate = true;
    this.stageVisualsGroup.add(studInst);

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
      this.stageVisualsGroup.add(m);
    };

    addDecorBlock(-5.6, 0, -2.6, 2.4, 2.0, 1.2, darkWallMat);
    addDecorBlock(-4.8, 0, -1.7, 1.0, 0.9, 0.9, redAccentMat);
    addDecorBlock(-5.6, 1.15, -1.96, 2.0, 0.09, 0.06, orangeStripMat);
    addDecorBlock(5.6, 0, -2.6, 2.4, 2.0, 1.2, darkWallMat);
    addDecorBlock(4.8, 0, -1.7, 1.0, 0.9, 0.9, blueAccentMat);
    addDecorBlock(5.6, 1.15, -1.96, 2.0, 0.09, 0.06, cyanStripMat);
    addDecorBlock(0, 0, -5.6, 15.8, 0.48, 0.42, darkWallMat);
    addDecorBlock(0, 0.49, -5.42, 8.0, 0.05, 0.05, cyanStripMat);

    this.stageKeyLight = new THREE.DirectionalLight(0xffcb99, 1.55);
    this.stageKeyLight.position.set(4.5, 6.0, 5.5);
    this.root.add(this.stageKeyLight);

    this.stageFillLight = new THREE.DirectionalLight(0x88b4e6, 0.9);
    this.stageFillLight.position.set(-4.5, 3.8, 4.0);
    this.root.add(this.stageFillLight);

    // ==================== HOLOGRAPHIC TEXTURES ====================
    const texSize = mobile ? 128 : 256;
    const cyanRingTex = createHoloRingTexture(0, 232, 255, texSize);
    const whiteRingTex = createHoloRingTexture(255, 255, 255, texSize);
    const padTex = createHoloStudPadTexture(texSize);
    const beamTex = createSpotlightBeamTexture(128);
    const flashTex = createSoftBlurDiscTexture(255, 255, 255, 128);
    const blurVeilTex = createSoftBlurDiscTexture(6, 10, 20, 128);
    this.ownedDisposables.push(cyanRingTex, whiteRingTex, padTex, beamTex, flashTex, blurVeilTex);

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
    const arsenalRingMat = new THREE.MeshBasicMaterial({
      map: cyanRingTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownedDisposables.push(padGeom, padMat, ringGeom, arsenalRingMat);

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
    this.stageVisualsGroup.add(this.lobbyGroup);

    // ==================== PAGE 2: DRAMATIC SPOTLIGHT TEAM SELECTION (EQUIPO) ====================
    const plinthGeom = new THREE.CylinderGeometry(0.92, 1.04, 0.1, mobile ? 20 : 36);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x131823,
      roughness: 0.24,
      metalness: 0.68,
    });
    this.ownedDisposables.push(plinthGeom, plinthMat);

    // Dark theatre backdrop shroud keeping everything outside the spotlight much darker
    const shroudGeom = new THREE.PlaneGeometry(24, 12);
    const shroudMat = new THREE.MeshBasicMaterial({
      color: 0x04070e,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const shroud = new THREE.Mesh(shroudGeom, shroudMat);
    shroud.position.set(0, 3.2, -3.4);
    this.teamGroup.add(shroud);
    this.ownedDisposables.push(shroudGeom, shroudMat);

    // Hero centered pedestal
    const heroPlinth = new THREE.Mesh(plinthGeom, plinthMat);
    heroPlinth.position.set(TEAM_HERO_POS.x, 0.05, TEAM_HERO_POS.z);
    this.teamGroup.add(heroPlinth);

    // Tintable hero floor halo + subtle dimmed rear halo
    this.heroHaloMat = new THREE.MeshBasicMaterial({
      map: whiteRingTex,
      color: TEAM_BLUE_HEX,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.heroHaloMesh = new THREE.Mesh(ringGeom, this.heroHaloMat);
    this.heroHaloMesh.rotation.x = -Math.PI * 0.5;
    this.heroHaloMesh.position.set(TEAM_HERO_POS.x, 0.112, TEAM_HERO_POS.z);
    this.heroHaloMesh.scale.setScalar(1.18);
    this.teamGroup.add(this.heroHaloMesh);

    this.backHaloMat = new THREE.MeshBasicMaterial({
      map: whiteRingTex,
      color: TEAM_RED_HEX,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.backHaloMesh = new THREE.Mesh(ringGeom, this.backHaloMat);
    this.backHaloMesh.rotation.x = -Math.PI * 0.5;
    this.backHaloMesh.position.set(TEAM_BACK_RED_POS.x, 0.055, TEAM_BACK_RED_POS.z);
    this.backHaloMesh.scale.setScalar(0.68);
    this.teamGroup.add(this.backHaloMesh);

    // Subtle swap pulse flash ring centered under the spotlight
    const flashGeom = new THREE.PlaneGeometry(2.6, 2.6);
    this.swapFlashMat = new THREE.MeshBasicMaterial({
      map: flashTex,
      color: TEAM_BLUE_HEX,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.swapFlashMesh = new THREE.Mesh(flashGeom, this.swapFlashMat);
    this.swapFlashMesh.rotation.x = -Math.PI * 0.5;
    this.swapFlashMesh.position.set(TEAM_HERO_POS.x, 0.13, TEAM_HERO_POS.z);
    this.teamGroup.add(this.swapFlashMesh);
    this.ownedDisposables.push(this.heroHaloMat, this.backHaloMat, flashGeom, this.swapFlashMat);

    // Overhead hero yellow spotlight kept on root so active light count stays invariant across menu tabs
    this.teamSpotLight = new THREE.SpotLight(TEAM_SPOT_LIGHT_HEX, 0, 11, 0.46, 0.72, 1.3);
    this.teamSpotLight.position.set(0, 4.35, TEAM_HERO_POS.z + 0.35);
    this.teamSpotLight.target.position.set(TEAM_HERO_POS.x, 0.95, TEAM_HERO_POS.z);
    this.root.add(this.teamSpotLight, this.teamSpotLight.target);

    const beamGeom = new THREE.CylinderGeometry(0.28, 1.48, 4.25, 28, 1, true);
    this.teamBeamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      color: TEAM_SPOT_BEAM_HEX,
      transparent: true,
      opacity: 0.20,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamMesh = new THREE.Mesh(beamGeom, this.teamBeamMat);
    beamMesh.position.set(TEAM_HERO_POS.x, 2.22, TEAM_HERO_POS.z);
    this.teamGroup.add(beamMesh);
    this.ownedDisposables.push(beamGeom, this.teamBeamMat);

    // Team-colored backlight / rim light kept on root so shaders never recompile on first EQUIPO click
    this.teamHeroRimLight = new THREE.PointLight(TEAM_BLUE_HEX, 0, 5.8);
    this.teamHeroRimLight.position.set(TEAM_HERO_POS.x, 1.85, TEAM_HERO_POS.z - 1.25);
    this.root.add(this.teamHeroRimLight);

    // Soft depth-blur haze veil hovering just in front of the unselected rear soldier
    const veilGeom = new THREE.PlaneGeometry(2.0, 2.5);
    const veilMat = new THREE.MeshBasicMaterial({
      map: blurVeilTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.backBlurVeil = new THREE.Mesh(veilGeom, veilMat);
    this.backBlurVeil.position.set(TEAM_BACK_RED_POS.x, 0.95, TEAM_BACK_RED_POS.z + 0.58);
    this.teamGroup.add(this.backBlurVeil);
    this.ownedDisposables.push(veilGeom, veilMat);

    // Independent material instances (sharedArmor = false) so dimming never affects lobby or combat!
    const teamRed = new BlockCharacterMesh('red', this.primaryWeaponId, brickBuilder, palette, undefined, false, false);
    teamRed.setShowcasePose('team');
    const teamBlue = new BlockCharacterMesh('blue', this.primaryWeaponId, brickBuilder, palette, undefined, false, false);
    teamBlue.setShowcasePose('team');
    this.teamSoldiers = { red: teamRed, blue: teamBlue };
    this.teamGroup.add(teamRed.root, teamBlue.root);
    this.stageVisualsGroup.add(this.teamGroup);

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

    this.ensureWeaponPreview(this.previewWeaponId);
    this.stageVisualsGroup.add(this.arsenalGroup);

    this.applyVisibility();
    this.syncTeamStageTransforms(1);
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
    const worldMaxDim = (maxDim / Math.max(1e-4, bp.scale)) * bp.worldScale;
    const targetSpan = THREE.MathUtils.clamp(worldMaxDim * 1.45, 0.44, 1.82);
    const normScale = targetSpan / maxDim;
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

    // Darken global stage lights dramatically on Team Selection so the spotlight dominates.
    // Keep teamSpotLight and teamHeroRimLight visible across all menu tabs and modulate intensity only.
    if (this.page === 'team') {
      this.stageKeyLight.intensity = 0.22;
      this.stageFillLight.intensity = 0.14;
      this.teamSpotLight.intensity = 28;
      this.teamHeroRimLight.intensity = 13;
    } else {
      this.stageKeyLight.intensity = 1.55;
      this.stageFillLight.intensity = 0.90;
      this.teamSpotLight.intensity = 0;
      this.teamHeroRimLight.intensity = 0;
    }

    this.lobbySoldiers.red.root.visible = this.selectedTeam === 'red';
    this.lobbySoldiers.blue.root.visible = this.selectedTeam === 'blue';

    if (this.page === 'arsenal') {
      this.ensureWeaponPreview(this.previewWeaponId);
    }
    for (const [id, pivot] of this.weaponPivots.entries()) {
      pivot.visible = id === this.previewWeaponId;
    }
  }

  private getBackPos(team: TeamId): { x: number; y: number; z: number } {
    return team === 'red' ? TEAM_BACK_RED_POS : TEAM_BACK_BLUE_POS;
  }

  private syncTeamStageTransforms(progress: number): void {
    const e = easeInOutCubic(progress);
    const arcSin = Math.sin(e * Math.PI);

    const heroTeam = this.selectedTeam;
    const backTeam: TeamId = heroTeam === 'red' ? 'blue' : 'red';
    const heroSoldier = this.teamSoldiers[heroTeam];
    const backSoldier = this.teamSoldiers[backTeam];

    // Equipped primary weapon displays only on the selected center hero.
    heroSoldier.setWeaponVisible(true);
    backSoldier.setWeaponVisible(false);

    if (this.swapActive && progress < 1) {
      const fromBack = this.getBackPos(this.swapToTeam);
      const toBack = this.getBackPos(this.swapFromTeam);

      const heroArcX = arcSin * (this.swapToTeam === 'red' ? -0.72 : 0.72);
      const heroArcZ = arcSin * 0.48;
      const hx = THREE.MathUtils.lerp(fromBack.x, TEAM_HERO_POS.x, e) + heroArcX;
      const hy = THREE.MathUtils.lerp(fromBack.y, TEAM_HERO_POS.y, e);
      const hz = THREE.MathUtils.lerp(fromBack.z, TEAM_HERO_POS.z, e) + heroArcZ;
      const hScale = THREE.MathUtils.lerp(TEAM_BACK_SCALE, TEAM_HERO_SCALE, e);
      const hDim = THREE.MathUtils.lerp(TEAM_BACK_DIM, 0, e);

      const backArcX = arcSin * (this.swapFromTeam === 'red' ? -0.35 : 0.35);
      const backArcZ = -arcSin * 0.35;
      const bx = THREE.MathUtils.lerp(TEAM_HERO_POS.x, toBack.x, e) + backArcX;
      const by = THREE.MathUtils.lerp(TEAM_HERO_POS.y, toBack.y, e);
      const bz = THREE.MathUtils.lerp(TEAM_HERO_POS.z, toBack.z, e) + backArcZ;
      const bScale = THREE.MathUtils.lerp(TEAM_HERO_SCALE, TEAM_BACK_SCALE, e);
      const bDim = THREE.MathUtils.lerp(0, TEAM_BACK_DIM, e);

      heroSoldier.root.position.set(hx, hy, hz);
      heroSoldier.root.scale.setScalar(hScale);
      heroSoldier.setStageDim(hDim);

      backSoldier.root.position.set(bx, by, bz);
      backSoldier.root.scale.setScalar(bScale);
      backSoldier.setStageDim(bDim);

      this.backHaloMesh.position.set(bx, 0.055, bz);
      this.backBlurVeil.position.set(bx, 0.95, bz + 0.58);
    } else {
      const bSlot = this.getBackPos(backTeam);
      heroSoldier.root.position.set(TEAM_HERO_POS.x, TEAM_HERO_POS.y, TEAM_HERO_POS.z);
      heroSoldier.root.scale.setScalar(TEAM_HERO_SCALE);
      heroSoldier.setStageDim(0);

      backSoldier.root.position.set(bSlot.x, bSlot.y, bSlot.z);
      backSoldier.root.scale.setScalar(TEAM_BACK_SCALE);
      backSoldier.setStageDim(TEAM_BACK_DIM);

      this.backHaloMesh.position.set(bSlot.x, 0.055, bSlot.z);
      this.backBlurVeil.position.set(bSlot.x, 0.95, bSlot.z + 0.58);
    }
  }

  getTeamShowcaseState(): TeamShowcaseState {
    const heroTeam = this.selectedTeam;
    const backTeam: TeamId = heroTeam === 'red' ? 'blue' : 'red';
    const hero = this.teamSoldiers[heroTeam];
    const back = this.teamSoldiers[backTeam];
    return {
      selectedTeam: heroTeam,
      swapProgress: this.swapProgress,
      heroScale: hero.root.scale.x,
      backScale: back.root.scale.x,
      heroDim: hero.getStageDim(),
      backDim: back.getStageDim(),
      heroPos: { x: hero.root.position.x, y: hero.root.position.y, z: hero.root.position.z },
      backPos: { x: back.root.position.x, y: back.root.position.y, z: back.root.position.z },
      heroWeaponId: hero.getWeaponId(),
      heroWeaponVisible: hero.isWeaponVisible(),
      backWeaponVisible: back.isWeaponVisible(),
      spotBeamHex: this.teamBeamMat.color.getHex(),
    };
  }

  getMenuLights(): {
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    spot: THREE.SpotLight;
    rim: THREE.PointLight;
  } {
    return {
      key: this.stageKeyLight,
      fill: this.stageFillLight,
      spot: this.teamSpotLight,
      rim: this.teamHeroRimLight,
    };
  }

  applyAssets(assets: AssetLibrary): void {
    if (!assets.getMeshyCharacter('red') && !assets.getMeshyCharacter('blue')) return;
    this.replaceSoldierGroup(assets, 'lobby');
    this.replaceSoldierGroup(assets, 'team');
    this.finishApplyAssets();
  }

  async applyAssetsProgressive(assets: AssetLibrary): Promise<void> {
    if (!assets.getMeshyCharacter('red') && !assets.getMeshyCharacter('blue')) return;
    this.replaceSoldierGroup(assets, 'lobby');
    this.applyVisibility();
    if (typeof requestAnimationFrame === 'function') {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    this.replaceSoldierGroup(assets, 'team');
    this.finishApplyAssets();
  }

  private replaceSoldierGroup(assets: AssetLibrary, which: 'lobby' | 'team'): void {
    const isLobby = which === 'lobby';
    const group = isLobby ? this.lobbyGroup : this.teamGroup;
    const map = isLobby ? this.lobbySoldiers : this.teamSoldiers;
    for (const team of ['red', 'blue'] as const) {
      const prev = map[team];
      group.remove(prev.root);
      prev.dispose();
      const next = new BlockCharacterMesh(
        team,
        this.primaryWeaponId,
        this.brickBuilder,
        this.palette,
        assets,
        false,
        isLobby,
      );
      next.setShowcasePose(which);
      map[team] = next;
      group.add(next.root);
    }
  }

  private finishApplyAssets(): void {
    this.applyVisibility();
    this.syncTeamStageTransforms(this.swapProgress);
    if (this.page === 'team') {
      this.teamSoldiers[this.selectedTeam].triggerPresentationPose();
    }
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (visible) {
      this.stageVisualsGroup.visible = true;
      this.applyVisibility();
    }
  }

  /**
   * Hides stage geometry and zeroes menu light intensities without toggling light visibility,
   * avoiding GPU shader recompilations when switching between the lobby and live map previews.
   */
  setVisualsVisible(visible: boolean): void {
    this.stageVisualsGroup.visible = visible;
    if (!visible) {
      this.stageKeyLight.intensity = 0;
      this.stageFillLight.intensity = 0;
      this.teamSpotLight.intensity = 0;
      this.teamHeroRimLight.intensity = 0;
    } else {
      this.applyVisibility();
    }
  }

  areVisualsVisible(): boolean {
    return this.root.visible && this.stageVisualsGroup.visible;
  }

  setPage(page: MenuPageId): void {
    const enteringTeam = page === 'team' && this.page !== 'team';
    this.page = page;
    this.applyVisibility();
    if (enteringTeam) {
      this.teamYaw = 0;
      this.swapActive = false;
      this.swapProgress = 1;
      this.presentationTriggered = true;
      this.currentTeamColor.copy(this.selectedTeam === 'red' ? this.redColor : this.blueColor);
      this.targetTeamColor.copy(this.currentTeamColor);
      this.syncTeamStageTransforms(1);
      this.teamSoldiers[this.selectedTeam].triggerPresentationPose();
    }
  }

  getPage(): MenuPageId {
    return this.page;
  }

  setSelectedTeam(team: TeamId, animate = true): void {
    if (team === this.selectedTeam) return;
    const prev = this.selectedTeam;
    this.selectedTeam = team;
    this.targetTeamColor.copy(team === 'red' ? this.redColor : this.blueColor);

    if (this.page === 'team' && animate) {
      this.swapFromTeam = prev;
      this.swapToTeam = team;
      this.swapProgress = 0;
      this.swapActive = true;
      this.presentationTriggered = false;
      this.teamYaw = 0;
      this.teamIdleTimer = 0;
      this.syncTeamStageTransforms(0);
    } else {
      this.swapActive = false;
      this.swapProgress = 1;
      this.presentationTriggered = true;
      this.currentTeamColor.copy(this.targetTeamColor);
      this.syncTeamStageTransforms(1);
    }
    this.applyVisibility();
  }

  setPrimaryWeapon(weaponId: WeaponId): void {
    this.primaryWeaponId = weaponId;
    this.lobbySoldiers.red.setWeapon(weaponId, this.brickBuilder);
    this.lobbySoldiers.blue.setWeapon(weaponId, this.brickBuilder);
    this.teamSoldiers.red.setWeapon(weaponId, this.brickBuilder);
    this.teamSoldiers.blue.setWeapon(weaponId, this.brickBuilder);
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
      this.teamIdleTimer = 2.6;
    } else if (this.page === 'arsenal') {
      this.weaponYaw += dx * 0.012;
      this.weaponPitch = THREE.MathUtils.clamp(this.weaponPitch + dy * 0.008, -0.65, 0.65);
      this.weaponIdleTimer = 2.5;
    }
  }

  rotateTeam(deltaYaw: number): void {
    this.teamYaw += deltaYaw;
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
      const baseYaw = activeSoldier.isUsingMeshyRig() ? Math.PI + 0.37 : -0.28;
      activeSoldier.updateVisual(
        dt,
        { x: 0.62, y: 0.02, z: 0.0 },
        baseYaw + Math.sin(this.animTime * 0.55) * 0.06,
        0,
      );
      this.lobbyPadMesh.rotation.z = this.animTime * 0.14;
    } else if (this.page === 'team') {
      // Advance 0.7s swap animation
      if (this.swapActive) {
        this.swapProgress = Math.min(1, this.swapProgress + dt / TEAM_SWAP_DURATION_SEC);
        if (!this.presentationTriggered && this.swapProgress >= 0.72) {
          this.presentationTriggered = true;
          this.teamSoldiers[this.selectedTeam].triggerPresentationPose();
        }
        if (this.swapProgress >= 1) {
          this.swapActive = false;
        }
      }

      // Gently recenter hero facing forward when idle (no awkward endless back-turn!)
      if (this.teamIdleTimer > 0) {
        this.teamIdleTimer = Math.max(0, this.teamIdleTimer - dt);
      } else if (Math.abs(this.teamYaw) > 0.002) {
        this.teamYaw *= Math.exp(-dt * 2.2);
      }

      this.syncTeamStageTransforms(this.swapProgress);

      const heroTeam = this.selectedTeam;
      const backTeam: TeamId = heroTeam === 'red' ? 'blue' : 'red';
      const heroSoldier = this.teamSoldiers[heroTeam];
      const backSoldier = this.teamSoldiers[backTeam];

      const e = easeInOutCubic(this.swapProgress);
      const swapTurn = this.swapActive ? (1 - e) * (heroTeam === 'red' ? 0.55 : -0.55) : 0;
      const heroBaseYaw = heroSoldier.isUsingMeshyRig() ? Math.PI + 0.34 : 0;
      const backBaseYaw = backSoldier.isUsingMeshyRig() ? Math.PI : 0;
      const backFaceAngle = backTeam === 'red' ? 0.34 : -0.34;

      heroSoldier.updateVisual(
        dt,
        { x: heroSoldier.root.position.x, y: heroSoldier.root.position.y, z: heroSoldier.root.position.z },
        heroBaseYaw + this.teamYaw + swapTurn + Math.sin(this.animTime * 0.55) * 0.04,
        0,
      );
      backSoldier.updateVisual(
        dt,
        { x: backSoldier.root.position.x, y: backSoldier.root.position.y, z: backSoldier.root.position.z },
        backBaseYaw + backFaceAngle,
        0,
      );

      // Smooth team color transition across spotlight, beam, rim backlight & floor halos
      const colorRate = 1 - Math.exp(-dt * 9.0);
      this.currentTeamColor.lerp(this.targetTeamColor, colorRate);
      const backTargetCol = heroTeam === 'red' ? this.blueColor : this.redColor;

      this.heroHaloMat.color.copy(this.currentTeamColor);
      this.backHaloMat.color.copy(backTargetCol);
      this.teamHeroRimLight.color.copy(this.currentTeamColor);
      // Keep overhead spotlight and beam golden yellow while halos & backlight follow the team.
      this.teamSpotLight.color.setHex(TEAM_SPOT_LIGHT_HEX);
      this.teamBeamMat.color.setHex(TEAM_SPOT_BEAM_HEX);

      const flashEnv = this.swapActive ? Math.pow(Math.sin(this.swapProgress * Math.PI), 1.5) : 0;
      this.teamSpotLight.intensity = 28 + flashEnv * 12;
      this.teamBeamMat.opacity = 0.20 + flashEnv * 0.12;
      this.teamHeroRimLight.intensity = 13 + flashEnv * 6;
      this.swapFlashMat.color.copy(this.currentTeamColor);
      this.swapFlashMat.opacity = flashEnv * 0.58;
      this.swapFlashMesh.scale.setScalar(0.8 + this.swapProgress * 0.95);

      this.heroHaloMesh.rotation.z = this.animTime * 0.32;
      this.backHaloMesh.rotation.z = -this.animTime * 0.16;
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
