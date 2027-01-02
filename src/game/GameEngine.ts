import * as THREE from 'three/webgpu';
import {
  createArenaBlueprint,
  getMapMeta,
  type ArenaBlueprint,
} from '../arena/ArenaBlueprint.ts';
import { ArenaBuilder } from '../arena/ArenaBuilder.ts';
import { GOLDEN_HOUR_SUN_DIR } from '../arena/GoldenHourSky.ts';
import { AssetLibrary } from '../assets/AssetLibrary.ts';
import { ProceduralAudio } from '../audio/ProceduralAudio.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { AdaptivePerformanceGovernor } from '../core/AdaptivePerformance.ts';
import { CameraShake } from '../core/CameraShake.ts';
import { EventBus } from '../core/EventBus.ts';
import { InputManager } from '../core/InputManager.ts';
import { isCompactViewport, isTouchDevice } from '../core/isMobile.ts';
import { PostFXPipeline } from '../core/PostFXPipeline.ts';
import { requestFullscreenSafe } from '../core/SafariViewportLock.ts';
import {
  getLogicalViewportSize,
  VIEWPORT_CHANGE_EVENT,
} from '../core/ViewportOrientation.ts';
import {
  createRenderer,
  getTargetPixelRatio,
  resolveDefaultQuality,
} from '../core/RendererFactory.ts';
import type {
  DamageIndicatorArc,
  DamageNumberPopup,
  GraphicsQuality,
  HudState,
  KillFeedEntry,
  LoadoutPair,
  MapId,
  MatchConfig,
  RadarBlip,
  ScoreboardRow,
  TeamId,
  Vec3,
  WeaponId,
  WorldNameplate,
} from '../core/Types.ts';
import { BlockCharacterMesh, raycastCharacter } from '../entities/BlockCharacterMesh.ts';
import { EntityManager } from '../entities/EntityManager.ts';
import { ClientPrediction } from '../net/ClientPrediction.ts';
import { NetworkClient } from '../net/NetworkClient.ts';
import { RemoteCombatants } from '../net/RemoteCombatants.ts';
import { createCharacterState, stepCharacterPhysics } from '../physics/CharacterPhysics.ts';
import { DebrisPhysics } from '../physics/DebrisPhysics.ts';
import { WorldCollider } from '../physics/WorldCollider.ts';
import {
  getFfaWinnerId,
  getMatchRuleLimits,
  NET_CONFIG,
  type NetCubeSnapshot,
  type NetInputCommand,
  type ServerPacket,
} from '../shared/Protocol.ts';
import {
  createShotSeed,
  generatePelletDirections,
  RecoilController,
} from '../shared/RecoilPattern.ts';
import { HudController } from '../ui/HudController.ts';
import { LoadingOverlay } from '../ui/LoadingOverlay.ts';
import {
  loadSavedLoadout,
  MenuController,
  type OnlineLobbyCreateOptions,
} from '../ui/MenuController.ts';
import { MenuStage3D } from '../ui/MenuStage3D.ts';
import { loadAutoFirePref, MobileControls } from '../ui/MobileControls.ts';
import { loadUserSettings, type UserSettings } from '../ui/SettingsStore.ts';
import { CombatVFX } from '../vfx/CombatVFX.ts';
import {
  EVO_DEATH_RETENTION_MIN_KILLS,
  getNextEvoCubes,
  getUpgradedWeaponName,
  getWeaponVfxProfile,
  WEAPON_STATS,
} from '../weapons/WeaponStats.ts';
import { WeaponSystem } from '../weapons/WeaponSystem.ts';

type GamePhase = 'menu' | 'playing' | 'paused' | 'ended';

const FIXED_DT = 1 / 60;
const BASE_FOV = 78;
const SPRINT_FOV = 83;
const TAC_SPRINT_FOV = 87.5;
const SLIDE_FOV = 89;
const VM_HIP_FOV = 66;
const VM_SPRINT_FOV_BOOST = 4.5;
const VM_TAC_SPRINT_FOV_BOOST = 7.5;
const VM_SLIDE_FOV_BOOST = 8.5;

interface WorldDamagePopup {
  id: number;
  worldPos: THREE.Vector3;
  amount: number;
  headshot: boolean;
  cracked: boolean;
  kill: boolean;
  age: number;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private renderer!: THREE.WebGPURenderer;
  private postFx: PostFXPipeline | null = null;
  private perfGovernor = new AdaptivePerformanceGovernor();
  private desktopEnvLoaded = false;
  private lastLowFxDom = false;
  private lastAppliedDpr = 1;
  private vmKeyLight: THREE.DirectionalLight | null = null;
  private currentQuality: GraphicsQuality = 'low';
  private backend: 'WebGPU' | 'WebGL 2' = 'WebGPU';
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(
    BASE_FOV,
    getLogicalViewportSize().width / getLogicalViewportSize().height,
    0.06,
    480,
  );
  private vmScene = new THREE.Scene();
  private vmCamera = new THREE.PerspectiveCamera(
    VM_HIP_FOV,
    getLogicalViewportSize().width / getLogicalViewportSize().height,
    0.01,
    10,
  );

  private bus = new EventBus();
  private assets = new AssetLibrary();
  private palette = new PlasticPalette();
  private geomFactory = new BrickGeometryFactory();
  private brickBuilder: BrickBuilder;
  private world = new WorldCollider();
  private arenaBlueprint: ArenaBlueprint;
  private arenaBuilder: ArenaBuilder;
  private debris: DebrisPhysics;
  private vfx = new CombatVFX();
  private audio = new ProceduralAudio();
  private weapons: WeaponSystem;
  private entities: EntityManager;
  private input: InputManager;
  private hud: HudController;
  private loading: LoadingOverlay;
  private menu: MenuController;
  private menuStage: MenuStage3D;
  private baseFov = BASE_FOV;
  private mobileControls: MobileControls | null = null;
  private isTouch = false;
  private isMobileRenderer = false;
  private recoil = new RecoilController();
  private shake = new CameraShake();

  // Phase 2 Multiplayer State
  private net = new NetworkClient();
  private prediction = new ClientPrediction();
  private remotes: RemoteCombatants;
  private isOnline = false;
  private roomCode: string | null = null;
  private localNetId: string | null = null;
  private netInputStep = 0;
  private pendingSendCmds: NetInputCommand[] = [];
  private recentSentCmds: NetInputCommand[] = [];
  private visualCorrectionOffset: Vec3 = { x: 0, y: 0, z: 0 };
  private prevPlayerPos: Vec3 = { x: 0, y: 0, z: 0 };
  private prevEyeHeight = 1.62;
  private nextFireSeq = 1;
  private netCubes: NetCubeSnapshot[] = [];
  private netRedScore = 0;
  private netBlueScore = 0;
  private netKillFeed: KillFeedEntry[] = [];
  private nextNetFeedId = 1;

  private phase: GamePhase = 'menu';
  private config: MatchConfig = {
    mode: 'tdm',
    matchRule: 'kills',
    mapId: 'neonBlocks',
    difficulty: 'normal',
    playerTeam: 'red',
    loadout: loadSavedLoadout(),
    graphicsQuality: undefined,
    autoFire: loadAutoFirePref(),
    scoreLimit: NET_CONFIG.SCORE_LIMIT,
    timeLimitSec: 0,
    sensitivity: 1.0,
    volume: 0.7,
  };

  private timeRemainingSec = 0;
  private matchElapsedSec = 0;
  private accumulator = 0;
  private lastTimeMs = 0;
  private simTime = 0;
  private menuOrbitAngle = 0;
  private mapPreviewId: MapId | null = null;
  private isTransitioning = false;
  private transitionSeq = 0;
  private rafId = 0;

  // Game-feel & Feedback
  private hitmarkerTimer = 0;
  private hitmarkerKind: 'body' | 'head' | 'kill' = 'body';
  private damageFlash = 0;
  private damageAngleRad = 0;
  private damageIndicators: DamageIndicatorArc[] = [];
  private nextDamageIndicatorId = 1;
  private lastHitPacketDamageMs = 0;
  private killBannerTimer = 0;
  private killBannerText = '';
  private evoBannerTimer = 0;
  private evoBannerText = '';
  private stepDistAccum = 0;
  private wasSliding = false;
  private slideCameraRoll = 0;
  private slideCancelFovBoost = 0;
  private slideCancelPitchKick = 0;
  private fpsSmoothed = 60;
  private dmgPopups: WorldDamagePopup[] = [];
  private nextDmgId = 1;
  private projVec = new THREE.Vector3();
  private tmpEye = new THREE.Vector3();
  private tmpFwd = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpEnd = new THREE.Vector3();
  private tmpOrigin = new THREE.Vector3();
  private tmpNamePos = new THREE.Vector3();
  private tmpVel = new THREE.Vector3();
  private tmpUp = new THREE.Vector3(0, 2.2, 0);
  private tmpNormal = new THREE.Vector3();
  private tmpShellOrigin = new THREE.Vector3();
  private tmpCamUp = new THREE.Vector3();
  private tmpMuzzleAligned = new THREE.Vector3();
  private tmpAutoCenter = new THREE.Vector3();
  private tmpAutoToTarget = new THREE.Vector3();
  private autoFireLockAccum = 0;
  private autoFireHoldTimer = 0;
  private autoFireLocked = false;
  private debugEl: HTMLDivElement | null = null;
  private lookdevActive = false;
  private lookdevFrames = 0;
  private lookdevGroup: THREE.Group | null = null;
  private lookdevTroopers: BlockCharacterMesh[] = [];
  private lookdevMapId: MapId = 'neonBlocks';
  private firstGestureUnlockHandler: (() => void) | null = null;
  private lastPhysSteps = 0;
  private lastFrameMs = 0;
  private debugAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    menuRoot: HTMLElement,
    mobileRoot?: HTMLElement,
  ) {
    this.canvas = canvas;
    this.isTouch = isTouchDevice();
    this.loading = new LoadingOverlay(menuRoot.parentElement);
    this.brickBuilder = new BrickBuilder(this.geomFactory, this.palette);
    this.arenaBlueprint = createArenaBlueprint('neonBlocks');
    this.arenaBuilder = new ArenaBuilder(this.geomFactory, this.palette);
    this.debris = new DebrisPhysics(this.geomFactory, this.palette, this.bus);
    this.weapons = new WeaponSystem(this.brickBuilder, this.bus, this.palette);
    this.entities = new EntityManager(this.arenaBlueprint, this.brickBuilder, this.palette, this.bus);
    this.remotes = new RemoteCombatants(this.brickBuilder, this.palette);

    const savedSettings = loadUserSettings();
    this.baseFov = savedSettings.fov;
    this.config = {
      mode: 'tdm',
      matchRule: 'kills',
      mapId: 'neonBlocks',
      difficulty: 'normal',
      playerTeam: savedSettings.team,
      loadout: loadSavedLoadout(),
      graphicsQuality: savedSettings.graphicsQuality,
      autoFire: savedSettings.autoFire,
      fov: savedSettings.fov,
      invertY: savedSettings.invertY,
      bloomEnabled: savedSettings.bloomEnabled,
      floorReflections: savedSettings.floorReflections,
      showFps: savedSettings.showFps,
      showReticle: savedSettings.showReticle,
      sfxVolume: savedSettings.sfxVolume,
      uiVolume: savedSettings.uiVolume,
      musicVolume: savedSettings.musicVolume,
      sfxMuted: savedSettings.sfxMuted,
      musicMuted: savedSettings.musicMuted,
      preferredRenderer: savedSettings.preferredRenderer,
      nickname: savedSettings.nickname,
      scoreLimit: NET_CONFIG.SCORE_LIMIT,
      timeLimitSec: 0,
      sensitivity: savedSettings.sensitivity,
      volume: savedSettings.masterVolume,
    };

    this.menuStage = new MenuStage3D(
      this.brickBuilder,
      this.geomFactory,
      this.palette,
      this.isTouch || isCompactViewport(),
    );
    this.menuStage.setSelectedTeam(this.config.playerTeam);
    this.menuStage.setPrimaryWeapon(this.config.loadout[0]);
    this.menuStage.setPreviewWeapon(this.config.loadout[0]);

    this.input = new InputManager(
      canvas,
      () => this.weapons.getActiveId(),
      () => this.weapons.getLoadout(),
    );
    this.input.setTouchMode(this.isTouch);
    this.input.setTouchAutoFireEnabled(Boolean(this.config.autoFire));
    this.input.setSensitivity(this.config.sensitivity);
    this.input.setInvertY(Boolean(this.config.invertY));
    this.audio.setVolume(this.config.volume);
    this.audio.setSfxVolume(savedSettings.sfxVolume);
    this.audio.setUiVolume(savedSettings.uiVolume);
    this.audio.setMusicVolume(savedSettings.musicVolume);
    this.audio.setSfxMuted(savedSettings.sfxMuted);
    this.audio.setMusicMuted(savedSettings.musicMuted);

    this.hud = new HudController(
      hudRoot,
      () => {
        if (this.phase === 'playing') {
          this.audio.unlock();
          this.input.requestPointerLock();
        }
      },
      {
        onWeaponSelect: (id) => {
          this.audio.unlock();
          this.input.triggerWeaponSwitch(id);
          this.input.setTouchAds(false);
          this.mobileControls?.syncAdsState(false);
        },
        onWeaponCycle: () => {
          this.audio.unlock();
          const pair = this.weapons.getLoadout();
          const next = this.weapons.getActiveId() === pair[0] ? pair[1] : pair[0];
          this.input.triggerWeaponSwitch(next);
          this.input.setTouchAds(false);
          this.mobileControls?.syncAdsState(false);
        },
        onPauseClick: () => {
          this.pauseMatch();
        },
      },
    );
    this.hud.setTouchMode(this.isTouch);
    this.hud.setDisplayOptions({
      showFps: this.config.showFps,
      showReticle: this.config.showReticle,
    });

    if (mobileRoot && this.isTouch) {
      this.mobileControls = new MobileControls(
        mobileRoot,
        this.input,
        () => this.audio.unlock(),
        (enabled) => {
          this.config.autoFire = enabled;
          this.menu.setAutoFire(enabled);
        },
      );
    }

    this.menu = new MenuController(menuRoot, this.config, {
      onStart: (cfg) => this.startLocalMatch(cfg),
      onResume: () => this.resumeMatch(),
      onSettingsChange: (cfg) => {
        this.config = { ...cfg };
        this.input.setSensitivity(cfg.sensitivity);
        this.audio.setVolume(cfg.volume);
        if (cfg.graphicsQuality && cfg.graphicsQuality !== this.currentQuality) {
          this.applyGraphicsQuality(cfg.graphicsQuality);
        }
        if (typeof cfg.autoFire === 'boolean') {
          this.input.setTouchAutoFireEnabled(cfg.autoFire);
          this.mobileControls?.syncAutoFireState(cfg.autoFire);
        }
      },
      onUserSettingsChange: (s: UserSettings) => this.applyUserSettings(s),
      onPageChange: (page) => {
        this.menuStage.setPage(page);
        if (this.phase === 'menu' && this.mapPreviewId === null) {
          this.scene.environmentIntensity = page === 'team' ? 0.14 : 0.62;
        }
      },
      onTeamChange: (team) => {
        this.audio.unlock();
        this.audio.playTeamSwitch(team);
        this.config.playerTeam = team;
        this.menuStage.setSelectedTeam(team);
      },
      onArsenalPreviewWeapon: (id) => {
        this.menuStage.setPreviewWeapon(id);
      },
      onLoadoutChange: (pair) => {
        this.config.loadout = pair;
        this.menuStage.setPrimaryWeapon(pair[0]);
      },
      onStageDrag: (dx, dy) => {
        this.menuStage.drag(dx, dy);
      },
      onStageZoom: (delta) => {
        this.menuStage.zoomWeapon(delta);
      },
      onStageRotateKey: (deltaYaw) => {
        this.menuStage.rotateTeam(deltaYaw);
      },
      onUiClick: (accent) => {
        this.audio.unlock();
        this.audio.playUiClick(Boolean(accent));
      },
      onCreateOnlineRoom: (opts) => { void this.createOnlineRoom(opts); },
      onJoinOnlineRoom: (code, name, team, loadout) => { void this.joinOnlineRoom(code, name, team, loadout); },
      onRefreshRooms: () => { void this.refreshOnlineRooms(); },
      onLeaveToMenu: () => this.leaveToMenu(),
      onMapPreview: (mapId) => this.setMapPreview(mapId),
      initialServerUrl: this.net.getCustomServerUrl(),
      onServerUrlChange: (url) => {
        this.net.setCustomServerUrl(url);
        this.menu.setServerUrl(this.net.getCustomServerUrl());
      },
    });

    this.bindBusEvents();
    this.bindNetworkEvents();
    // Apply lightweight initial quality before first build so mobile never constructs TSL floor shaders on boot.
    this.arenaBuilder.setQuality(this.isTouch || isCompactViewport() ? 'low' : 'high');
    this.buildWorld();
    this.setupSceneGraph();

    this.input.onLockChange((locked) => {
      if (!locked && this.phase === 'playing') {
        this.pauseMatch();
      }
    });

    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);
    window.addEventListener(VIEWPORT_CHANGE_EVENT, this.onResize);
  }

  private applyUserSettings(s: UserSettings): void {
    this.baseFov = s.fov;
    this.input.setSensitivity(s.sensitivity);
    this.input.setInvertY(s.invertY);
    this.input.setTouchAutoFireEnabled(s.autoFire);
    this.mobileControls?.syncAutoFireState(s.autoFire);
    this.audio.setVolume(s.masterVolume);
    this.audio.setSfxVolume(s.sfxVolume);
    this.audio.setUiVolume(s.uiVolume);
    this.audio.setMusicVolume(s.musicVolume);
    this.audio.setSfxMuted(s.sfxMuted);
    this.audio.setMusicMuted(s.musicMuted);
    this.postFx?.setBloomEnabled(s.bloomEnabled);
    this.arenaBuilder.setFloorReflectionsEnabled(s.floorReflections);
    this.hud.setDisplayOptions({
      showFps: s.showFps,
      showReticle: s.showReticle,
    });
    if (s.graphicsQuality !== this.currentQuality) {
      this.applyGraphicsQuality(s.graphicsQuality);
    }
  }

  async init(): Promise<void> {
    this.loading.show({
      mode: 'full',
      title: 'BRICKSHOT',
      badge: 'INICIALIZANDO',
      subtitle: 'CARGANDO MOTOR 3D',
      detail: 'Inicializando WebGPU / WebGL 2...',
      progress: 12,
    });

    const mobileEnv = this.isTouch || isCompactViewport();
    const bundle = await createRenderer(this.canvas, this.config.preferredRenderer);
    this.renderer = bundle.renderer;
    this.backend = bundle.backend;
    this.isMobileRenderer = bundle.isMobile || mobileEnv;
    this.renderer.autoClear = false;
    this.postFx = new PostFXPipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.vmScene,
      this.vmCamera,
    );
    this.postFx.setAtmospherePreset(this.arenaBlueprint.id);

    const saved = loadUserSettings();
    const initialQuality =
      this.isMobileRenderer && !saved.qualityUserSelected
        ? 'low'
        : (this.config.graphicsQuality ?? resolveDefaultQuality(this.isMobileRenderer, this.backend));
    this.config.graphicsQuality = initialQuality;
    this.postFx.setBloomEnabled(this.isMobileRenderer && !saved.qualityUserSelected ? false : (this.config.bloomEnabled ?? true));
    this.arenaBuilder.setFloorReflectionsEnabled(
      this.isMobileRenderer && !saved.qualityUserSelected ? false : (this.config.floorReflections ?? true),
    );
    this.menu.setGraphicsQuality(initialQuality);
    this.menu.setBackendStatus(this.backend, this.net.connected);
    this.applyGraphicsQuality(initialQuality);

    this.audio.setVolume(saved.masterVolume);
    this.audio.setSfxVolume(saved.sfxVolume);
    this.audio.setUiVolume(saved.uiVolume);
    this.audio.setMusicVolume(saved.musicVolume);
    this.audio.setSfxMuted(saved.sfxMuted);
    this.audio.setMusicMuted(saved.musicMuted);
    this.audio.setMusicPaused(false);
    this.audio.setMusicState('menu');
    this.audio.tryAutoStart();
    this.bindFirstGestureAudioUnlock();
    this.prevPlayerPos = { ...this.entities.player.state.pos };
    this.prevEyeHeight = this.entities.player.state.eyeHeight;

    if (new URLSearchParams(window.location.search).get('debug') === '1') {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:12px;top:156px;z-index:99;padding:6px 10px;background:rgba(6,10,18,0.82);border:1px solid rgba(0,242,254,0.45);color:#7dd3fc;font:700 11px/1.35 monospace;pointer-events:none;white-space:pre;';
      document.body.appendChild(el);
      this.debugEl = el;
    }

    this.loading.setProgress(32, 'Cargando personajes tácticos...');
    let charsReady = false;
    const charPromise = this.assets.loadCharacters().then(() => {
      charsReady = true;
    });
    await Promise.race([
      charPromise,
      new Promise<void>((resolve) => setTimeout(resolve, 3200)),
    ]);

    const applyChars = async (): Promise<void> => {
      await this.menuStage.applyAssetsProgressive(this.assets);
      this.entities.setAssetLibrary(this.assets);
      this.remotes.setAssetLibrary(this.assets);
    };

    if (charsReady) {
      this.loading.setProgress(68, 'Preparando soldados y escenario...');
      await applyChars();
    } else {
      void charPromise.then(() => applyChars());
    }

    const urlParams = new URLSearchParams(window.location.search);
    const lookdevParam = urlParams.get('lookdev');
    if (lookdevParam === 'neonBlocks' || lookdevParam === 'cargoShip' || lookdevParam === 'brickHouse') {
      const qParam = urlParams.get('q');
      const targetQ: GraphicsQuality =
        qParam === 'low' || qParam === 'high' || qParam === 'ultra' ? qParam : 'ultra';
      this.lookdevActive = true;
      this.lookdevMapId = lookdevParam;
      this.lookdevFrames = 0;
      for (const id of ['hud-root', 'mobile-controls-root', 'menu-root', 'loading-root']) {
        const node = document.getElementById(id);
        if (node) node.style.display = 'none';
      }
      this.loading.hide(true);
      this.currentQuality = targetQ;
      if (targetQ !== 'low') {
        await this.loadDesktopEnvironmentIfNeeded();
      }
      this.applyGraphicsQuality(targetQ);
      this.menuStage.setVisible(false);
      this.debris.group.visible = false;
      this.vfx.root.visible = false;
      this.entities.botRoot.visible = false;
      this.remotes.root.visible = false;
      this.weapons.viewModelRoot.visible = false;
      this.buildWorld(lookdevParam);
      this.arenaBuilder.setBackdropOnly(false);

      const presets: Record<
        MapId,
        {
          cam: [number, number, number];
          target: [number, number, number];
          fov: number;
          red: { pos: [number, number, number]; yaw: number };
          blue: { pos: [number, number, number]; yaw: number };
        }
      > = {
        neonBlocks: {
          cam: [8.5, 4.4, 15.5],
          target: [-1.0, 2.0, -3.5],
          fov: 54,
          red: { pos: [-2.2, 0, 5.2], yaw: 2.76 },
          blue: { pos: [2.4, 0, 6.4], yaw: 3.55 },
        },
        cargoShip: {
          cam: [8.2, 4.2, 14.5],
          target: [-1.2, 2.4, -4.5],
          fov: 54,
          red: { pos: [-1.6, 0, 5.4], yaw: 2.82 },
          blue: { pos: [2.2, 0, 6.6], yaw: 3.55 },
        },
        brickHouse: {
          cam: [-10.5, 6.4, 17.5],
          target: [2.5, 3.2, -3.5],
          fov: 60,
          red: { pos: [-2.5, 0, 7.6], yaw: 2.67 },
          blue: { pos: [2.2, 0, 6.8], yaw: 3.50 },
        },
      };
      const preset = presets[lookdevParam];
      this.camera.fov = preset.fov;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(preset.cam[0], preset.cam[1], preset.cam[2]);
      this.camera.lookAt(preset.target[0], preset.target[1], preset.target[2]);

      const group = new THREE.Group();
      group.name = 'lookdev_reference_troopers';
      const rimOn = lookdevParam === 'cargoShip' || lookdevParam === 'brickHouse';
      const redT = new BlockCharacterMesh('red', 'brick8Rail', this.brickBuilder, this.palette, this.assets);
      redT.setShowcasePose('combat');
      redT.setNightRimBoost(rimOn);
      redT.updateVisual(0.016, { x: preset.red.pos[0], y: preset.red.pos[1], z: preset.red.pos[2] }, preset.red.yaw, 0, { grounded: true });
      const blueT = new BlockCharacterMesh('blue', 'brick8Rail', this.brickBuilder, this.palette, this.assets);
      blueT.setShowcasePose('combat');
      blueT.setNightRimBoost(rimOn);
      blueT.updateVisual(0.016, { x: preset.blue.pos[0], y: preset.blue.pos[1], z: preset.blue.pos[2] }, preset.blue.yaw, 0, { grounded: true });
      group.add(redT.root, blueT.root);
      this.lookdevGroup = group;
      this.lookdevTroopers = [redT, blueT];
      this.scene.add(group);

      this.arenaBuilder.update(0.016, 4.2, this.camera.position);
      this.lastTimeMs = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    this.arenaBuilder.setBackdropOnly(true);
    this.debris.group.visible = false;
    this.vfx.root.visible = false;
    this.entities.botRoot.visible = false;
    this.remotes.root.visible = false;
    this.menuStage.setVisible(true);
    this.menuStage.snapCamera(this.camera);
    const previewSummary = urlParams.get('previewSummary');
    if (previewSummary === 'win' || previewSummary === 'loss' || previewSummary === 'draw') {
      const isWin = previewSummary === 'win';
      const isDraw = previewSummary === 'draw';
      this.audio.setMusicState(isWin ? 'victory' : isDraw ? 'menu' : 'defeat');
      this.menu.showMatchSummary({
        winnerText: isDraw ? '¡EMPATE!' : isWin ? '¡VICTORIA!' : '¡DERROTA!',
        winnerTeam: isDraw ? 'draw' : isWin ? 'blue' : 'red',
        won: isWin,
        redScore: isDraw ? 42 : isWin ? 33 : 58,
        blueScore: isDraw ? 42 : isWin ? 58 : 33,
        kills: isWin ? 41 : 18,
        deaths: isWin ? 7 : 14,
        maxStreak: isWin ? 13 : 5,
        cubesCollected: isWin ? 133 : 64,
        mode: 'tdm',
        difficulty: 'normal',
        playerTeam: 'blue',
        mapName: 'NEON BLOCKS',
        scoreboard: isWin
          ? [
              { id: 'p', name: 'JUGADOR_01', team: 'blue', kills: 41, deaths: 7, cubes: 133, pingMs: 0, isBot: false, isLocal: true },
              { id: 'b1', name: 'BOT_BLUE_02', team: 'blue', kills: 35, deaths: 9, cubes: 92, pingMs: null, isBot: true, isLocal: false },
              { id: 'r1', name: 'BOT_RED_01', team: 'red', kills: 28, deaths: 11, cubes: 74, pingMs: null, isBot: true, isLocal: false },
            ]
          : [
              { id: 'r1', name: 'BOT_RED_01', team: 'red', kills: 38, deaths: 11, cubes: 112, pingMs: null, isBot: true, isLocal: false },
              { id: 'p', name: 'JUGADOR_01', team: 'blue', kills: 18, deaths: 14, cubes: 64, pingMs: 0, isBot: false, isLocal: true },
              { id: 'b1', name: 'BOT_BLUE_02', team: 'blue', kills: 15, deaths: 12, cubes: 52, pingMs: null, isBot: true, isLocal: false },
            ],
      });
    } else {
      this.menu.showStartMenu();
    }

    this.loading.setProgress(88, 'Compilando gráficos del menú...');
    await LoadingOverlay.waitForPaint();
    this.renderCurrentFrame(false, true);

    this.loading.setProgress(100, '¡Listo!');
    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
    this.loading.hide();

    // Load desktop CC0 HDRI/PBR/props in the background without blocking first frame.
    void this.loadDesktopEnvironmentIfNeeded();
  }

  private async yieldFrame(): Promise<void> {
    if (typeof requestAnimationFrame === 'function') {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }

  private getKeyLightAzimuth(mapId: MapId): number {
    if (mapId === 'brickHouse') return Math.atan2(-(-31), 44);
    if (mapId === 'cargoShip') return Math.atan2(-(-26), 28);
    return Math.atan2(-GOLDEN_HOUR_SUN_DIR.z, GOLDEN_HOUR_SUN_DIR.x);
  }

  private async loadDesktopEnvironmentIfNeeded(): Promise<void> {
    if (this.isMobileRenderer || this.currentQuality === 'low' || this.desktopEnvLoaded) return;
    this.desktopEnvLoaded = true;
    await this.assets.loadEnvironmentAndProps();
    await this.yieldFrame();

    const hdri = this.assets.getEnvironmentTexture();
    if (hdri) {
      this.scene.environment = hdri;
      this.vmScene.environment = hdri;
      const envYaw = this.getKeyLightAzimuth(this.arenaBlueprint.id);
      this.scene.environmentRotation.set(0, envYaw, 0);
      this.vmScene.environmentRotation.set(0, Math.atan2(-GOLDEN_HOUR_SUN_DIR.z, GOLDEN_HOUR_SUN_DIR.x), 0);
    }
    this.palette.applyExternalPbrMaps({
      concreteWall: this.assets.getPbrTexture('concreteWall'),
      brushedMetal: this.assets.getPbrTexture('brushedMetal'),
    });
    await this.yieldFrame();
    this.arenaBuilder.applyAssets(this.assets);
    this.weapons.applyGlbAssets(this.assets);
  }

  private syncPerfLowFxClass(disableBlur: boolean): void {
    this.lastLowFxDom = disableBlur;
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('perf-low-fx', disableBlur);
    }
  }

  private applyGraphicsQuality(quality: GraphicsQuality): void {
    this.currentQuality = quality;
    const baseDpr = getTargetPixelRatio(this.isMobileRenderer, quality);
    this.perfGovernor.configure(this.isMobileRenderer, quality, baseDpr);
    this.lastAppliedDpr = baseDpr;
    this.palette.setLowQualityMode(quality === 'low');
    this.syncPerfLowFxClass(this.perfGovernor.shouldDisableBackdropBlur());
    if (this.renderer) {
      const vp = getLogicalViewportSize();
      this.renderer.shadowMap.enabled = quality !== 'low';
      this.renderer.setPixelRatio(baseDpr);
      this.renderer.setSize(vp.width, vp.height, false);
    }
    if (this.vmKeyLight) {
      this.vmKeyLight.castShadow = false;
    }
    this.arenaBuilder.setQuality(quality);
    this.postFx?.setQuality(quality);
    this.postFx?.setAdaptiveAoReduced(false);
    this.vfx.setQuality(quality);
    if (!this.isMobileRenderer && quality !== 'low' && !this.desktopEnvLoaded) {
      void this.loadDesktopEnvironmentIfNeeded();
    }
  }

  private setupSceneGraph(): void {
    this.scene.environment = this.palette.getEnvironmentTexture();
    this.scene.environmentIntensity = 0.22;
    this.scene.environmentRotation.set(0, this.getKeyLightAzimuth('neonBlocks'), 0);
    this.scene.fog = new THREE.FogExp2(0xd6a57c, 0.0042);
    this.scene.add(this.arenaBuilder.root);
    this.scene.add(this.debris.group);
    this.scene.add(this.entities.botRoot);
    this.scene.add(this.remotes.root);
    this.scene.add(this.vfx.root);
    this.scene.add(this.menuStage.root);

    this.scene.add(this.camera);

    // Dedicated viewmodel pass with desaturated Golden Hour 3-point lighting.
    this.vmScene.environment = this.palette.getEnvironmentTexture();
    this.vmScene.environmentIntensity = 0.78;
    this.vmScene.add(new THREE.HemisphereLight(0x7892b5, 0x4c4036, 0.85));
    const vmKey = new THREE.DirectionalLight(0xffba74, 2.55);
    vmKey.position.set(-3.2, 4.4, 2.5);
    vmKey.castShadow = false;
    vmKey.shadow.mapSize.set(1024, 1024);
    vmKey.shadow.camera.near = 0.5;
    vmKey.shadow.camera.far = 12;
    vmKey.shadow.camera.left = -0.55;
    vmKey.shadow.camera.right = 0.55;
    vmKey.shadow.camera.top = 0.55;
    vmKey.shadow.camera.bottom = -0.55;
    vmKey.shadow.bias = -0.0012;
    this.vmKeyLight = vmKey;
    this.vmScene.add(vmKey);
    const vmRim = new THREE.DirectionalLight(0x7a96b8, 0.78);
    vmRim.position.set(3.4, 2.1, -2.4);
    this.vmScene.add(vmRim);
    this.vmScene.add(this.vmCamera);
    this.vmCamera.add(this.weapons.viewModelRoot);
    this.weapons.viewModelRoot.visible = false;
  }

  private setMapPreview(mapId: MapId | null): void {
    void this.setMapPreviewAsync(mapId);
  }

  private async setMapPreviewAsync(mapId: MapId | null): Promise<void> {
    if (mapId !== null) {
      if (this.arenaBlueprint.id === mapId) {
        // Fast path: map already built, just reveal arena geometry without rebuilding or loading flash.
        this.transitionSeq++;
        this.isTransitioning = false;
        this.mapPreviewId = mapId;
        this.menuStage.setVisualsVisible(false);
        this.arenaBuilder.setBackdropOnly(false);
        this.debris.group.visible = false;
        this.vfx.root.visible = false;
        this.arenaBuilder.resetDestructibles(this.arenaBlueprint, this.world);
        this.positionMapPreviewCamera(mapId);
        this.loading.hide(true);
        return;
      }

      const seq = ++this.transitionSeq;
      this.isTransitioning = true;
      const meta = getMapMeta(mapId);
      this.loading.show({
        mode: 'map',
        title: meta.name,
        badge: meta.tag,
        subtitle: 'CARGANDO VISTA PREVIA',
        detail: 'Construyendo bloques del escenario...',
        progress: 22,
      });

      await LoadingOverlay.waitForPaint();
      if (seq !== this.transitionSeq) return;

      this.mapPreviewId = mapId;
      this.menuStage.setVisualsVisible(false);
      this.arenaBuilder.setBackdropOnly(false);
      this.debris.group.visible = false;
      this.vfx.root.visible = false;
      this.buildWorld(mapId);
      this.loading.setProgress(72, 'Preparando iluminación y clima...');

      await this.yieldFrame();
      if (seq !== this.transitionSeq) return;

      this.positionMapPreviewCamera(mapId);
      this.loading.setProgress(94, 'Compilando vista previa GPU...');
      this.renderCurrentFrame(false, true);
      this.loading.setProgress(100, 'Vista previa lista');
      this.isTransitioning = false;
      this.lastTimeMs = performance.now();
      this.loading.hide();
      return;
    }

    if (this.phase !== 'menu') return;
    if (this.arenaBlueprint.id === 'neonBlocks') {
      this.transitionSeq++;
      this.isTransitioning = false;
      this.mapPreviewId = null;
      this.arenaBuilder.setBackdropOnly(true);
      this.debris.group.visible = false;
      this.vfx.root.visible = false;
      this.menuStage.setVisualsVisible(true);
      this.menuStage.snapCamera(this.camera);
      this.loading.hide(true);
      return;
    }

    const seq = ++this.transitionSeq;
    this.isTransitioning = true;
    this.loading.show({
      mode: 'map',
      title: 'NEON BLOCKS',
      badge: 'MENÚ',
      subtitle: 'VOLVIENDO AL LOBBY',
      detail: 'Restaurando escenario del menú...',
      progress: 35,
    });
    await LoadingOverlay.waitForPaint();
    if (seq !== this.transitionSeq) return;

    this.mapPreviewId = null;
    this.buildWorld('neonBlocks');
    this.arenaBuilder.setBackdropOnly(true);
    this.debris.group.visible = false;
    this.vfx.root.visible = false;
    this.menuStage.setVisualsVisible(true);
    this.menuStage.snapCamera(this.camera);
    this.loading.setProgress(88, 'Preparando menú...');
    this.renderCurrentFrame(false, true);
    this.loading.setProgress(100, '¡Listo!');
    this.isTransitioning = false;
    this.lastTimeMs = performance.now();
    this.loading.hide();
  }

  private positionMapPreviewCamera(mapId: MapId): void {
    const toys = mapId === 'brickHouse';
    const fov = toys ? 73 : 56;
    if (Math.abs(this.camera.fov - fov) > 0.1) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    if (toys) {
      // Pan from the carpet facing the bed. A full outdoor orbit clips through the furniture.
      this.camera.position.set(7 * Math.cos(this.menuOrbitAngle), 8.4, 31);
      this.camera.lookAt(0, 7.15, 0);
      return;
    }
    const orbitR = mapId === 'cargoShip' ? 24.0 : 21.0;
    this.camera.position.set(
      Math.cos(this.menuOrbitAngle * 0.85) * orbitR,
      10.6 + Math.sin(this.menuOrbitAngle * 0.6) * 0.8,
      Math.sin(this.menuOrbitAngle * 0.85) * orbitR,
    );
    this.camera.lookAt(0, mapId === 'cargoShip' ? 4.65 : 3.85, 0);
  }

  private buildWorld(mapId?: MapId): void {
    const targetId = mapId ?? this.arenaBlueprint.id;
    const switchedMap = targetId !== this.arenaBlueprint.id;
    if (switchedMap) {
      this.arenaBlueprint = createArenaBlueprint(targetId);
      this.entities.setArena(this.arenaBlueprint);
    }
    const isNightRain = this.arenaBlueprint.environment === 'nightRain';
    this.scene.environmentRotation.set(0, this.getKeyLightAzimuth(targetId), 0);
    this.postFx?.setAtmospherePreset(targetId);
    if (isNightRain) {
      this.scene.fog = new THREE.FogExp2(0x050d1a, 0.0095);
      this.scene.environmentIntensity = 0.08;
      this.vmScene.environmentIntensity = 0.22;
    } else if (targetId === 'brickHouse') {
      this.scene.fog = new THREE.FogExp2(0xe2b486, 0.0018);
      this.scene.environmentIntensity = 0.20;
      this.vmScene.environmentIntensity = 0.78;
    } else {
      this.scene.fog = new THREE.FogExp2(0xd6a57c, 0.0030);
      this.scene.environmentIntensity = 0.22;
      this.vmScene.environmentIntensity = 0.78;
    }
    if (this.vmKeyLight) {
      this.vmKeyLight.color.setHex(isNightRain ? 0x88baff : 0xffba74);
      this.vmKeyLight.intensity = isNightRain ? 1.65 : 2.55;
    }
    if (targetId === 'brickHouse') {
      // Keep team colors distinct against the multicolored plastic.
      this.entities.setNightVisibilityBoost(true);
      this.remotes.setNightVisibilityBoost(true);
    } else {
      this.entities.setNightVisibilityBoost(isNightRain);
      this.remotes.setNightVisibilityBoost(isNightRain);
    }
    this.audio.setRainAmbience(isNightRain);
    this.world.setBrickDestroyedHandler((brickId, center, color) => {
      this.arenaBuilder.hideDestructibleBrick(brickId);
      this.debris.spawnBrickBurst(center, 7, color, 5.2, 0.28);
      this.bus.emit('brickBreak', { brickId, position: center, color });
    });
    this.arenaBuilder.build(this.arenaBlueprint, this.world);
    if (switchedMap) {
      if (this.assets.hasEnvironmentAssets() && !this.isMobileRenderer && this.currentQuality !== 'low') {
        this.arenaBuilder.applyAssets(this.assets);
      }
      this.arenaBuilder.setQuality(this.currentQuality);
    }
  }

  private bindBusEvents(): void {
    this.audio.attachBus(this.bus);

    this.bus.on('hit', ({ headshot, kill, cracked, amount, point }) => {
      this.hitmarkerTimer = kill ? 0.36 : headshot ? 0.24 : 0.17;
      this.hitmarkerKind = kill ? 'kill' : headshot ? 'head' : 'body';
      if (kill) this.shake.addTrauma(0.12);
      else if (headshot) this.shake.addTrauma(0.08);
      if (point && amount && amount > 0) {
        this.spawnDamageNumber(point, amount, headshot, Boolean(cracked), kill);
      }
    });

    this.bus.on('kill', ({ killerId, victimId, victimName, headshot }) => {
      if (killerId === this.entities.player.id || (this.isOnline && killerId === this.localNetId)) {
        this.killBannerTimer = 1.1;
        this.killBannerText = headshot
          ? `¡BAJA A LA CABEZA! ${victimName}`
          : `ELIMINADO ${victimName}`;
        if (!this.isOnline && this.entities.player.streak > 0 && this.entities.player.streak % 3 === 0) {
          this.weapons.addCubes(1);
          this.entities.player.cubesCollected++;
        }
      }
      if (!this.isOnline && victimId === this.entities.player.id) {
        this.weapons.applyDeathReset(this.entities.player.kills);
      }
    });

    this.bus.on('weaponEvolve', ({ weaponId, level, isPlayer }) => {
      if (isPlayer) {
        this.shake.addTrauma(level === 4 ? 0.32 : 0.22);
        this.evoBannerTimer = level === 4 ? 3.2 : 2.6;
        const upgraded = getUpgradedWeaponName(weaponId, level);
        this.evoBannerText =
          level === 4
            ? `¡OMEGA-BRICK NV. 4 MÍTICO! → ${upgraded}`
            : level === 3
              ? `¡PACK-A-BRICK NV. 3! → ${upgraded}`
              : `¡OVERCLOCK NV. 2! → ${upgraded}`;
      }
    });

    this.bus.on('weaponDowngrade', ({ level, keptTier, isPlayer }) => {
      if (isPlayer) {
        this.evoBannerTimer = 2.4;
        this.evoBannerText = keptTier
          ? `ELIMINADO · CONSERVAS NV. ${level} (${EVO_DEATH_RETENTION_MIN_KILLS}+ BAJAS)`
          : 'ELIMINADO · ARMA REINICIADA A NV. 1';
      }
    });

    this.bus.on('reloadStart', () => this.shake.addReloadImpulse(-0.005, 0.012));
    this.bus.on('reloadMagOut', () => this.shake.addReloadImpulse(-0.009, -0.014));
    this.bus.on('reloadMagIn', () => this.shake.addReloadImpulse(0.014, 0.012));
    this.bus.on('reloadBoltRack', () => this.shake.addReloadImpulse(-0.01, -0.016));
    this.bus.on('reloadComplete', () => this.shake.addReloadImpulse(0.005, 0.004));

    this.bus.on('playerDamage', ({ amount, fromPos }) => {
      this.damageFlash = Math.min(1.0, this.damageFlash + Math.max(0.32, amount / 45));
      this.shake.addTrauma(Math.min(0.8, 0.35 + amount / 65));
      const dx = fromPos.x - this.entities.player.state.pos.x;
      const dz = fromPos.z - this.entities.player.state.pos.z;
      this.damageAngleRad = Math.atan2(dx, dz);
      const cos = Math.cos(this.entities.player.state.yaw);
      const sin = Math.sin(this.entities.player.state.yaw);
      const rx = dx * cos - dz * sin;
      const sideSign = Math.abs(rx) > 0.25 ? (rx > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
      this.shake.addHitFlinch(amount, sideSign, this.weapons.getAdsBlend());
      this.pushDamageIndicator(fromPos, amount);
    });
  }

  private pushDamageIndicator(fromPos: Vec3, amount: number): void {
    const pos = this.entities.player.state.pos;
    const ang = Math.atan2(fromPos.x - pos.x, fromPos.z - pos.z);
    const intensity = Math.min(1, 0.45 + amount / 50);
    for (const existing of this.damageIndicators) {
      const existingAng = Math.atan2(existing.fromPos.x - pos.x, existing.fromPos.z - pos.z);
      const diff = Math.abs(Math.atan2(Math.sin(ang - existingAng), Math.cos(ang - existingAng)));
      if (diff <= 0.38) {
        existing.fromPos = { ...fromPos };
        existing.life = 1;
        existing.intensity = Math.max(existing.intensity, intensity);
        return;
      }
    }
    this.damageIndicators.push({
      id: this.nextDamageIndicatorId++,
      fromPos: { ...fromPos },
      intensity,
      life: 1,
    });
    if (this.damageIndicators.length > 6) {
      let minIdx = 0;
      for (let i = 1; i < this.damageIndicators.length; i++) {
        if (this.damageIndicators[i].life < this.damageIndicators[minIdx].life) {
          minIdx = i;
        }
      }
      this.damageIndicators.splice(minIdx, 1);
    }
  }

  private bindNetworkEvents(): void {
    this.net.onPacket = (pkt: ServerPacket) => this.handleServerPacket(pkt);
    this.net.onStatusChange = (connected) => {
      this.menu.setBackendStatus(this.backend, connected);
      if (!connected && this.isOnline && (this.phase === 'playing' || this.phase === 'paused')) {
        this.handleLostConnection();
      }
    };
  }

  private handleLostConnection(): void {
    this.leaveToMenu();
    this.menu.setLobbyError('Se perdió la conexión con el servidor.');
    this.menu.showStartMenu();
  }

  private async refreshOnlineRooms(): Promise<void> {
    try {
      await this.net.connect((hint) => this.menu.setLobbyError(hint));
      this.net.send({ type: 'c:list_rooms' });
    } catch (err) {
      this.menu.setLobbyError(
        err instanceof Error ? err.message : 'Servidor multijugador no disponible en este puerto.',
      );
    }
  }

  private async createOnlineRoom(opts: OnlineLobbyCreateOptions): Promise<void> {
    this.loading.show({
      mode: 'full',
      title: 'MULTIJUGADOR ONLINE',
      badge: 'CONECTANDO',
      subtitle: 'SERVIDOR DE SALAS',
      detail: 'Estableciendo conexión para crear sala...',
      progress: 22,
    });
    try {
      await this.net.connect((hint) => this.menu.setLobbyError(hint));
      this.loading.setProgress(48, 'Creando sala de combate...');
      this.net.send({
        type: 'c:create_room',
        name: opts.name,
        team: opts.team,
        mode: opts.mode,
        matchRule: opts.matchRule,
        mapId: opts.mapId,
        difficulty: opts.difficulty,
        fillBots: opts.fillBots,
        loadout: opts.loadout,
      });
    } catch (err) {
      this.loading.hide(true);
      if (this.mapPreviewId !== null) {
        this.menu.showStartMenu();
      }
      this.menu.setLobbyError(
        err instanceof Error ? err.message : 'No se pudo conectar para crear sala.',
      );
    }
  }

  private async joinOnlineRoom(
    roomCode: string,
    name: string,
    team: TeamId,
    loadout: LoadoutPair,
  ): Promise<void> {
    this.loading.show({
      mode: 'full',
      title: 'MULTIJUGADOR ONLINE',
      badge: roomCode,
      subtitle: 'SERVIDOR DE SALAS',
      detail: `Conectando a la sala ${roomCode}...`,
      progress: 22,
    });
    try {
      await this.net.connect((hint) => this.menu.setLobbyError(hint));
      this.loading.setProgress(48, 'Entrando a la sala...');
      this.net.send({ type: 'c:join_room', roomCode, name, team, loadout });
    } catch (err) {
      this.loading.hide(true);
      this.menu.setLobbyError(
        err instanceof Error ? err.message : 'No se pudo conectar para unirse a la sala.',
      );
    }
  }

  private handleServerPacket(pkt: ServerPacket): void {
    switch (pkt.type) {
      case 's:rooms':
        this.menu.setLobbyError('');
        this.menu.setRooms(pkt.rooms);
        break;

      case 's:error':
        this.loading.hide(true);
        if (this.phase === 'menu' && this.mapPreviewId !== null) {
          this.menu.showStartMenu();
        }
        this.menu.setLobbyError(pkt.message);
        break;

      case 's:welcome': {
        void this.enterOnlineMatchAsync(pkt);
        break;
      }

      case 's:snapshot': {
        if (!this.isOnline || !this.localNetId || this.isTransitioning) return;
        this.netCubes = pkt.cubes;
        this.netRedScore = pkt.redScore;
        this.netBlueScore = pkt.blueScore;
        this.timeRemainingSec = pkt.timeRemainingSec;

        const me = pkt.players.find((pl) => pl.id === this.localNetId);
        if (me) {
          if (
            me.hp < this.entities.player.hp &&
            me.alive &&
            performance.now() - this.lastHitPacketDamageMs > 180
          ) {
            this.damageFlash = Math.min(0.9, this.damageFlash + 0.45);
          }
          this.entities.player.hp = me.hp;
          this.entities.player.maxHp = me.maxHp;
          this.entities.player.alive = me.alive;
          this.entities.player.respawnTimer = me.respawnTimer;
          this.entities.player.kills = me.kills;
          this.entities.player.deaths = me.deaths;
          this.entities.player.streak = me.streak;
          if (me.streak > this.entities.player.maxStreak) {
            this.entities.player.maxStreak = me.streak;
          }
          if (me.cubes > this.entities.player.cubesCollected) {
            this.entities.player.cubesCollected = me.cubes;
          }
          if (me.cubes > this.weapons.getCubes()) {
            this.weapons.addCubes(me.cubes - this.weapons.getCubes());
          } else if (me.cubes < this.weapons.getCubes()) {
            const prevLv = this.weapons.getEvolutionLevel();
            const nextLv = this.weapons.setCubes(me.cubes, true);
            if (nextLv < prevLv) {
              this.bus.emit('weaponDowngrade', {
                weaponId: this.weapons.getActiveId(),
                prevLevel: prevLv,
                level: nextLv,
                keptTier: nextLv > 1,
                isPlayer: true,
              });
            }
          }
          this.prediction.reconcile(
            this.entities.player.state,
            me,
            this.world,
            this.visualCorrectionOffset,
          );
        }

        this.remotes.pushSnapshot(pkt.players, this.localNetId, this.debris, pkt.serverTime);
        if (pkt.matchEnded && (this.phase === 'playing' || this.phase === 'paused')) {
          this.finishMatch(pkt.winnerTeam ?? undefined, pkt.winnerId);
        }
        break;
      }

      case 's:hit': {
        if (!this.isOnline) return;
        const isMe = pkt.shooterId === this.localNetId;
        const originVec = isMe
          ? this.vmLocalToWorldAligned(this.weapons.getMuzzleLocalVmPosition(), this.tmpOrigin)
          : (this.remotes.getMuzzleWorldPos(pkt.shooterId) ?? this.tmpOrigin.set(pkt.origin.x, pkt.origin.y, pkt.origin.z));
        const col = WEAPON_STATS[pkt.weaponId].tracerColor;
        const vfxProfile = getWeaponVfxProfile(pkt.weaponId);
        const firstEnd = pkt.ends[0];
        if (firstEnd && !isMe) {
          this.remotes.triggerShoot(pkt.shooterId);
          const dir = this.tmpDir.set(firstEnd.x, firstEnd.y, firstEnd.z).sub(originVec).normalize();
          this.vfx.flashMuzzle(originVec, col, dir, vfxProfile.flashSize, false);
        }
        for (const end of pkt.ends) {
          const eVec = this.tmpEnd.set(end.x, end.y, end.z);
          this.vfx.spawnTracer(originVec, eVec, col, 0.085, vfxProfile.streakLen);
          const shotDir = this.tmpDir.set(end.x - pkt.origin.x, end.y - pkt.origin.y, end.z - pkt.origin.z);
          const shotDist = shotDir.length();
          if (pkt.damage > 0) {
            if (shotDist > 1e-4) {
              this.tmpNormal.copy(shotDir).multiplyScalar(-1 / shotDist);
            } else {
              this.tmpNormal.set(0, 1, 0);
            }
            this.vfx.spawnSurfaceImpact(
              eVec,
              this.tmpNormal,
              pkt.headshot ? 'headshot' : 'armor',
              undefined,
              vfxProfile.heavyImpact,
            );
          } else if (shotDist > 1e-4) {
            shotDir.multiplyScalar(1 / shotDist);
            const wallHit = this.world.raycast(pkt.origin, shotDir, shotDist + 0.35);
            if (wallHit) {
              this.tmpNormal.set(wallHit.normal.x, wallHit.normal.y, wallHit.normal.z);
              this.vfx.spawnSurfaceImpact(
                eVec,
                this.tmpNormal,
                wallHit.kind === 'destructible' ? 'brick' : 'concrete',
                wallHit.kind === 'destructible' ? col : undefined,
                vfxProfile.heavyImpact,
              );
            } else {
              this.tmpNormal.copy(shotDir).negate();
              this.vfx.spawnSurfaceImpact(eVec, this.tmpNormal, 'concrete', undefined, vfxProfile.heavyImpact);
            }
          }
        }
        if (isMe && pkt.damage > 0) {
          this.bus.emit('hit', {
            headshot: pkt.headshot,
            kill: pkt.killed,
            cracked: pkt.cracked,
            amount: pkt.damage,
            point: pkt.ends[0],
            distance: 10,
          });
        } else if (!isMe) {
          if (pkt.victimId === this.localNetId && pkt.damage > 0) {
            this.lastHitPacketDamageMs = performance.now();
            this.bus.emit('playerDamage', { amount: pkt.damage, fromPos: { ...pkt.origin } });
          }
          this.bus.emit('shot', {
            weaponId: pkt.weaponId,
            isPlayer: false,
            position: { ...pkt.origin },
          });
        }
        break;
      }

      case 's:kill': {
        this.netKillFeed.unshift({
          id: this.nextNetFeedId++,
          killerName: pkt.killerName,
          killerTeam: pkt.killerTeam,
          victimName: pkt.victimName,
          victimTeam: pkt.victimTeam,
          weaponId: pkt.weaponId,
          headshot: pkt.headshot,
          timestamp: performance.now(),
        });
        if (this.netKillFeed.length > 5) this.netKillFeed.length = 5;
        this.bus.emit('kill', pkt);
        break;
      }

      case 's:brick_break':
        this.arenaBuilder.hideDestructibleBrick(pkt.brickId);
        this.world.deactivateBrick(pkt.brickId);
        this.debris.spawnBrickBurst(pkt.position, 7, pkt.color, 5.2, 0.28);
        this.bus.emit('brickBreak', pkt);
        break;

      case 's:cube_pickup':
        if (pkt.collectorId === this.localNetId) {
          const delta = pkt.cubes - this.weapons.getCubes();
          if (delta > 0) this.weapons.addCubes(delta);
          this.bus.emit('cubePickup', { entityId: pkt.collectorId, totalCubes: pkt.cubes, isPlayer: true });
        }
        break;
    }
  }

  private spawnDamageNumber(
    worldPos: Vec3,
    amount: number,
    headshot: boolean,
    cracked: boolean,
    kill: boolean,
  ): void {
    this.dmgPopups.push({
      id: this.nextDmgId++,
      worldPos: new THREE.Vector3(
        worldPos.x + (Math.random() - 0.5) * 0.28,
        worldPos.y + 0.15,
        worldPos.z + (Math.random() - 0.5) * 0.28,
      ),
      amount,
      headshot,
      cracked,
      kill,
      age: 0,
    });
    if (this.dmgPopups.length > 16) this.dmgPopups.shift();
  }

  private async enterOnlineMatchAsync(pkt: Extract<ServerPacket, { type: 's:welcome' }>): Promise<void> {
    const seq = ++this.transitionSeq;
    this.isTransitioning = true;
    this.mapPreviewId = null;
    this.menu.setLobbyError('');
    this.menu.hide();
    this.hud.setVisible(false);
    if (this.isTouch) {
      requestFullscreenSafe();
    }

    const mapId = pkt.mapId ?? 'neonBlocks';
    const mapMeta = getMapMeta(mapId);
    const rule = pkt.matchRule ?? 'kills';
    this.loading.show({
      mode: 'full',
      title: mapMeta.name,
      badge: `ONLINE · ${rule === 'time' ? '5 MIN' : '100 KILLS'}`,
      subtitle: `SALA ${pkt.roomCode}`,
      detail: 'Sincronizando escenario...',
      progress: 40,
    });

    await LoadingOverlay.waitForPaint();
    if (seq !== this.transitionSeq) return;

    this.isOnline = true;
    this.roomCode = pkt.roomCode;
    this.localNetId = pkt.playerId;
    this.config.mode = pkt.mode;
    this.config.matchRule = rule;
    this.config.mapId = mapId;
    const onlineLimits = getMatchRuleLimits(this.config.matchRule);
    this.config.scoreLimit = onlineLimits.scoreLimit;
    this.config.timeLimitSec = onlineLimits.timeLimitSec;
    this.config.difficulty = pkt.difficulty;
    this.config.playerTeam = pkt.team;
    this.config.loadout = pkt.loadout;

    // Reuse persistent arena & reset destructible bricks (zero VRAM leak).
    this.buildWorld(this.config.mapId);
    for (const bid of pkt.destroyedBricks) {
      this.arenaBuilder.hideDestructibleBrick(bid);
      this.world.deactivateBrick(bid);
    }
    this.entities.botRoot.visible = false;
    this.remotes.clear();
    this.remotes.root.visible = true;
    this.arenaBuilder.setBackdropOnly(false);
    this.debris.group.visible = true;
    this.vfx.root.visible = true;
    this.menuStage.setVisible(false);
    this.debris.clear();
    this.vfx.clear();
    this.prediction.clear();
    this.pendingSendCmds.length = 0;
    this.recentSentCmds.length = 0;
    this.visualCorrectionOffset = { x: 0, y: 0, z: 0 };
    this.slideCameraRoll = 0;
    this.slideCancelFovBoost = 0;
    this.slideCancelPitchKick = 0;
    this.recoil.reset();
    this.shake.reset();
    this.weapons.resetForNewMatch(pkt.loadout);
    this.weapons.setTeam(pkt.team);
    this.dmgPopups.length = 0;
    this.damageIndicators.length = 0;
    this.lastHitPacketDamageMs = 0;
    this.damageFlash = 0;
    this.audio.updateLowHealth(1, false, 0);
    this.netCubes = [];
    this.netKillFeed.length = 0;

    this.timeRemainingSec = this.config.matchRule === 'time' ? this.config.timeLimitSec : 0;
    this.matchElapsedSec = 0;
    this.autoFireLockAccum = 0;
    this.autoFireHoldTimer = 0;
    this.autoFireLocked = false;
    this.entities.player.id = pkt.playerId;
    this.entities.player.team = pkt.team;
    this.entities.player.state = createCharacterState(pkt.spawn, pkt.yaw);
    this.prevPlayerPos = { ...pkt.spawn };
    this.prevEyeHeight = this.entities.player.state.eyeHeight;
    this.entities.player.hp = 100;
    this.entities.player.alive = true;

    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(pkt.spawn.x, pkt.spawn.y + this.entities.player.state.eyeHeight, pkt.spawn.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(0, pkt.yaw, 0);

    this.audio.unlock();
    this.audio.setVolume(this.config.volume);
    this.audio.setMusicPaused(false);
    this.audio.setMusicState('combat', mapId);
    this.weapons.viewModelRoot.visible = true;

    this.loading.setProgress(72, 'Compilando gráficos de combate...');
    await this.yieldFrame();
    if (seq !== this.transitionSeq) return;

    this.renderCurrentFrame(true, false);
    this.renderCurrentFrame(true, false);

    this.loading.setProgress(100, '¡A combatir!');
    await this.yieldFrame();
    if (seq !== this.transitionSeq) return;

    this.isTransitioning = false;
    if (!this.net.connected) {
      this.loading.hide(true);
      this.handleLostConnection();
      return;
    }
    this.accumulator = 0;
    this.lastTimeMs = performance.now();
    this.phase = 'playing';
    this.hud.setVisible(true);
    this.mobileControls?.setVisible(this.isTouch);
    this.input.setAllowPointerLock(!this.isTouch);
    this.loading.hide();
    if (!this.isTouch) {
      this.input.requestPointerLock();
    }
  }

  startLocalMatch(cfg: MatchConfig): void {
    if (this.isTouch) {
      requestFullscreenSafe();
    }
    void this.startLocalMatchAsync(cfg);
  }

  private async startLocalMatchAsync(cfg: MatchConfig): Promise<void> {
    const seq = ++this.transitionSeq;
    this.isTransitioning = true;
    this.mapPreviewId = null;

    const rule = cfg.matchRule ?? 'kills';
    const ruleLimits = getMatchRuleLimits(rule);
    const mapId: MapId = cfg.mapId ?? 'neonBlocks';
    const mapMeta = getMapMeta(mapId);
    const ruleBadge = rule === 'time' ? '5 MIN' : '100 KILLS';

    this.menu.hide();
    this.hud.setVisible(false);
    this.loading.show({
      mode: 'full',
      title: mapMeta.name,
      badge: `${cfg.mode === 'tdm' ? 'TDM' : 'SOLO'} · ${ruleBadge}`,
      subtitle: 'PREPARANDO PARTIDA',
      detail: 'Configurando escenario...',
      progress: 14,
    });

    await LoadingOverlay.waitForPaint();
    if (seq !== this.transitionSeq) return;

    this.isOnline = false;
    this.roomCode = null;
    this.localNetId = null;
    this.net.disconnect();
    this.remotes.clear();
    this.remotes.root.visible = false;
    this.menuStage.setVisible(false);

    this.config = {
      ...cfg,
      matchRule: rule,
      mapId,
      scoreLimit: cfg.scoreLimit > 0 && rule === 'kills' ? cfg.scoreLimit : ruleLimits.scoreLimit,
      timeLimitSec:
        cfg.timeLimitSec > 0 && rule === 'time' ? cfg.timeLimitSec : ruleLimits.timeLimitSec,
    };
    this.audio.unlock();
    this.audio.setVolume(cfg.volume);
    this.audio.setMusicPaused(false);
    this.audio.setMusicState('combat', mapId);
    this.input.setSensitivity(cfg.sensitivity);

    this.buildWorld(mapId);
    this.arenaBuilder.setBackdropOnly(false);
    this.loading.setProgress(34, 'Desplegando escuadrones...');
    await this.yieldFrame();
    if (seq !== this.transitionSeq) return;

    await this.entities.setupMatchProgressive(
      cfg.mode,
      cfg.difficulty,
      cfg.playerTeam,
      this.world,
      (frac) => {
        if (seq === this.transitionSeq) {
          this.loading.setProgress(34 + Math.round(frac * 34), 'Desplegando escuadrones...');
        }
      },
    );
    if (seq !== this.transitionSeq) return;

    this.loading.setProgress(74, 'Preparando armamento y física...');
    if (new URLSearchParams(window.location.search).get('corner') === '1') {
      this.entities.player.state = createCharacterState({ x: -3.2, y: 0.1, z: -3.2 }, Math.PI * 0.25);
    }
    this.prevPlayerPos = { ...this.entities.player.state.pos };
    this.prevEyeHeight = this.entities.player.state.eyeHeight;
    this.visualCorrectionOffset = { x: 0, y: 0, z: 0 };
    this.debris.clear();
    this.vfx.clear();
    this.recoil.reset();
    this.shake.reset();
    this.weapons.resetForNewMatch(cfg.loadout);
    this.weapons.setTeam(cfg.playerTeam);
    this.dmgPopups.length = 0;
    this.netCubes = [];

    this.timeRemainingSec = rule === 'time' ? this.config.timeLimitSec : 0;
    this.matchElapsedSec = 0;
    this.hitmarkerTimer = 0;
    this.damageFlash = 0;
    this.damageIndicators.length = 0;
    this.lastHitPacketDamageMs = 0;
    this.audio.updateLowHealth(1, false, 0);
    this.killBannerTimer = 0;
    this.evoBannerTimer = 0;
    this.slideCameraRoll = 0;
    this.slideCancelFovBoost = 0;
    this.slideCancelPitchKick = 0;
    this.autoFireLockAccum = 0;
    this.autoFireHoldTimer = 0;
    this.autoFireLocked = false;

    const pState = this.entities.player.state;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(pState.pos.x, pState.pos.y + pState.eyeHeight, pState.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(pState.pitch, pState.yaw, 0);

    this.entities.botRoot.visible = true;
    this.debris.group.visible = true;
    this.vfx.root.visible = true;
    this.weapons.viewModelRoot.visible = true;

    this.loading.setProgress(88, 'Compilando gráficos de combate...');
    await this.yieldFrame();
    if (seq !== this.transitionSeq) return;

    this.renderCurrentFrame(true, false);
    this.renderCurrentFrame(true, false);

    this.loading.setProgress(100, '¡A combatir!');
    await this.yieldFrame();
    if (seq !== this.transitionSeq) return;

    this.isTransitioning = false;
    this.accumulator = 0;
    this.lastTimeMs = performance.now();
    this.phase = 'playing';
    this.hud.setVisible(true);
    this.mobileControls?.setVisible(this.isTouch);
    this.input.setAllowPointerLock(!this.isTouch);
    this.loading.hide();
    if (!this.isTouch) this.input.requestPointerLock();
  }

  private leaveToMenu(): void {
    void this.leaveToMenuAsync();
  }

  private async leaveToMenuAsync(): Promise<void> {
    const needsRebuild = this.arenaBlueprint.id !== 'neonBlocks';
    const seq = ++this.transitionSeq;

    if (needsRebuild) {
      this.isTransitioning = true;
      this.hud.setVisible(false);
      this.mobileControls?.setVisible(false);
      this.loading.show({
        mode: 'full',
        title: 'BRICKSHOT',
        badge: 'MENÚ',
        subtitle: 'VOLVIENDO AL MENÚ',
        detail: 'Restaurando escenario principal...',
        progress: 35,
      });
      await LoadingOverlay.waitForPaint();
      if (seq !== this.transitionSeq) return;
    }

    this.phase = 'menu';
    this.mapPreviewId = null;
    if (needsRebuild) {
      this.buildWorld('neonBlocks');
    } else {
      this.audio.setRainAmbience(false);
    }
    this.input.setAllowPointerLock(false);
    this.input.exitPointerLock();
    this.input.resetState();
    this.autoFireLockAccum = 0;
    this.autoFireHoldTimer = 0;
    this.autoFireLocked = false;
    this.slideCameraRoll = 0;
    this.slideCancelFovBoost = 0;
    this.slideCancelPitchKick = 0;
    this.shake.reset();
    this.damageFlash = 0;
    this.damageIndicators.length = 0;
    this.lastHitPacketDamageMs = 0;
    this.netCubes = [];
    this.audio.updateLowHealth(1, false, 0);
    this.audio.setMusicPaused(false);
    this.audio.setMusicState('menu');
    this.mobileControls?.setVisible(false);
    this.hud.setVisible(false);
    this.weapons.viewModelRoot.visible = false;
    this.entities.botRoot.visible = false;
    this.remotes.root.visible = false;
    this.arenaBuilder.setBackdropOnly(true);
    this.debris.group.visible = false;
    this.vfx.root.visible = false;
    this.menuStage.setVisible(true);
    this.menuStage.snapCamera(this.camera);
    if (this.isOnline) {
      this.net.disconnect();
      this.remotes.clear();
      this.isOnline = false;
      this.roomCode = null;
    }

    if (needsRebuild) {
      this.loading.setProgress(85, 'Preparando menú...');
      await this.yieldFrame();
      if (seq !== this.transitionSeq) return;
      this.renderCurrentFrame(false, true);
      this.loading.setProgress(100, '¡Listo!');
      this.isTransitioning = false;
      this.lastTimeMs = performance.now();
      this.loading.hide();
    }
  }

  private pauseMatch(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.input.setAllowPointerLock(false);
    this.input.resetState();
    this.autoFireLockAccum = 0;
    this.autoFireHoldTimer = 0;
    this.autoFireLocked = false;
    this.slideCameraRoll = 0;
    this.slideCancelFovBoost = 0;
    this.slideCancelPitchKick = 0;
    this.shake.reset();
    this.damageFlash = 0;
    this.damageIndicators.length = 0;
    this.lastHitPacketDamageMs = 0;
    this.netCubes = [];
    this.audio.updateLowHealth(1, false, 0);
    // Lower active combat music volume by half while paused (keep track playing!).
    this.audio.setMusicPaused(true);
    this.mobileControls?.setVisible(false);
    this.menu.showPauseMenu(this.isOnline ? this.roomCode : null);
  }

  private resumeMatch(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.audio.setMusicPaused(false);
    this.phase = 'playing';
    this.menu.hide();
    this.mobileControls?.setVisible(this.isTouch);
    this.input.setAllowPointerLock(!this.isTouch);
    if (!this.isTouch) this.input.requestPointerLock();
  }

  private finishMatch(forcedWinner?: TeamId | 'draw', forcedWinnerId?: string | null): void {
    this.phase = 'ended';
    this.input.setAllowPointerLock(false);
    this.input.exitPointerLock();
    this.input.resetState();
    this.autoFireLockAccum = 0;
    this.autoFireHoldTimer = 0;
    this.autoFireLocked = false;
    this.slideCameraRoll = 0;
    this.slideCancelFovBoost = 0;
    this.slideCancelPitchKick = 0;
    this.shake.reset();
    this.damageFlash = 0;
    this.damageIndicators.length = 0;
    this.lastHitPacketDamageMs = 0;
    this.netCubes = [];
    this.audio.updateLowHealth(1, false, 0);
    this.audio.setMusicPaused(false);
    this.mobileControls?.setVisible(false);
    this.hud.setVisible(false);
    this.weapons.viewModelRoot.visible = false;
    this.arenaBuilder.setBackdropOnly(false);
    this.debris.group.visible = true;
    this.vfx.root.visible = true;

    const r = this.isOnline ? this.netRedScore : this.entities.redScore;
    const b = this.isOnline ? this.netBlueScore : this.entities.blueScore;
    const pTeam = this.config.playerTeam;
    const scoreboard = this.buildCurrentScoreboard();
    const solo = this.config.mode === 'ffa';
    // Older servers omit winnerId. Use the final individual scores in that case.
    const winnerId = solo && forcedWinnerId === undefined ? getFfaWinnerId(scoreboard) : forcedWinnerId;
    const winnerTeam = solo
      ? (winnerId == null ? 'draw' : null)
      : forcedWinner ?? (r > b ? 'red' : b > r ? 'blue' : 'draw');
    const won = solo ? scoreboard.some(row => row.isLocal && row.id === winnerId) : winnerTeam === pTeam;
    const winnerText = winnerTeam === 'draw' ? '¡EMPATE!' : won ? '¡VICTORIA!' : '¡DERROTA!';
    const mapName = getMapMeta(this.config.mapId ?? 'neonBlocks').name;

    this.audio.setMusicState(won ? 'victory' : winnerTeam === 'draw' ? 'menu' : 'defeat');

    this.bus.emit('matchEnd', { winnerTeam, playerWon: won });
    this.menu.showMatchSummary({
      winnerText,
      winnerTeam,
      won,
      redScore: r,
      blueScore: b,
      kills: this.entities.player.kills,
      deaths: this.entities.player.deaths,
      maxStreak: this.entities.player.maxStreak,
      cubesCollected: this.entities.player.cubesCollected,
      mode: this.config.mode,
      difficulty: this.config.difficulty,
      playerTeam: pTeam,
      mapName,
      scoreboard,
    });
  }

  private buildCurrentScoreboard(): ScoreboardRow[] {
    const p = this.entities.player;
    const localDisplayName = this.config.nickname?.trim() || (p.name === 'TÚ' ? 'JUGADOR_01' : p.name);
    const rows: ScoreboardRow[] = [
      {
        id: this.isOnline ? (this.localNetId ?? p.id) : p.id,
        name: localDisplayName,
        team: p.team,
        kills: p.kills,
        deaths: p.deaths,
        cubes: p.cubesCollected,
        pingMs: this.isOnline ? this.net.pingMs : 0,
        isBot: false,
        isLocal: true,
      },
    ];
    if (this.isOnline) {
      for (const entry of this.remotes.getAll()) {
        const st = entry.latest;
        rows.push({
          id: st.id,
          name: st.name,
          team: st.team,
          kills: st.kills,
          deaths: st.deaths,
          cubes: st.cubes,
          pingMs: st.isBot ? null : st.pingMs,
          isBot: st.isBot,
          isLocal: false,
        });
      }
    } else {
      for (const bot of this.entities.bots) {
        rows.push({
          id: bot.id,
          name: bot.name,
          team: bot.team,
          kills: bot.kills,
          deaths: bot.deaths,
          cubes: bot.cubes,
          pingMs: null,
          isBot: true,
          isLocal: false,
        });
      }
    }
    return rows;
  }

  private vmLocalToWorldAligned(localVm: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    this.camera.updateMatrixWorld();
    if (this.weapons.isSniperScopeActive()) {
      return out.set(0, -0.07, -0.48).applyMatrix4(this.camera.matrixWorld);
    }
    const worldTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const vmTan = Math.tan(THREE.MathUtils.degToRad(this.vmCamera.fov * 0.5));
    const fovRatio = THREE.MathUtils.clamp(worldTan / Math.max(1e-4, vmTan), 0.45, 1.85);
    return out
      .set(localVm.x * fovRatio, localVm.y * fovRatio, localVm.z)
      .applyMatrix4(this.camera.matrixWorld);
  }

  private ejectPlayerShell(weaponId: WeaponId): void {
    const origin = this.vmLocalToWorldAligned(
      this.weapons.getBreechLocalVmPosition(),
      this.tmpShellOrigin,
    );
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.tmpCamUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.tmpFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.vfx.spawnShellCasing(
      origin,
      this.tmpRight,
      this.tmpCamUp,
      this.tmpFwd,
      getWeaponVfxProfile(weaponId).shellKind,
    );
  }

  private onResize = (): void => {
    const { width: w, height: h } = getLogicalViewportSize();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vmCamera.aspect = w / h;
    this.vmCamera.updateProjectionMatrix();
    if (this.renderer) {
      const targetDpr = this.perfGovernor.getTargetDpr();
      this.lastAppliedDpr = targetDpr;
      this.renderer.setPixelRatio(targetDpr);
      this.renderer.setSize(w, h, false);
    }
  };

  private renderCurrentFrame(showVm: boolean, isMenuRender: boolean): void {
    if (!this.renderer) return;
    if (this.postFx) {
      this.postFx.render(showVm, isMenuRender);
      return;
    }
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (showVm) {
      this.renderer.clearDepth();
      this.renderer.render(this.vmScene, this.vmCamera);
    }
  }

  private loop = (nowMs: number): void => {
    if (this.lookdevActive) {
      if (this.lookdevFrames === 0) {
        this.arenaBuilder.update(0.016, 4.2, this.camera.position);
      }
      if (this.renderer) {
        this.renderCurrentFrame(false, false);
      }
      this.lookdevFrames++;
      if (this.lookdevFrames >= 8) {
        const w = window as unknown as Record<string, unknown>;
        w.__brickshotLookdevInfo = {
          mapId: this.lookdevMapId,
          quality: this.currentQuality,
          backend: this.backend,
        };
        w.__brickshotLookdevReady = true;
      }
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    if (this.isTransitioning) {
      this.lastTimeMs = nowMs;
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.lastFrameMs = this.lastFrameMs * 0.85 + rawDt * 1000 * 0.15;
    this.fpsSmoothed = this.fpsSmoothed * 0.9 + (1 / rawDt) * 0.1;

    if (this.phase === 'playing') {
      const p = this.entities.player;
      // Per-frame decoupled mouse look (full refresh rate, unaffected by hitstop).
      if (p.alive) {
        const look = this.input.consumeLookDelta();
        p.state.yaw += look.yawDelta;
        p.state.pitch = THREE.MathUtils.clamp(
          p.state.pitch + look.pitchDelta,
          -Math.PI * 0.48,
          Math.PI * 0.48,
        );
      }

      this.accumulator += rawDt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT) {
        this.prevPlayerPos.x = p.state.pos.x;
        this.prevPlayerPos.y = p.state.pos.y;
        this.prevPlayerPos.z = p.state.pos.z;
        this.prevEyeHeight = p.state.eyeHeight;
        this.fixedStep(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }
      this.lastPhysSteps = steps;

      // Render-rate camera interpolation + decaying online error offset + step smoothing.
      const alpha = this.accumulator / FIXED_DT;
      const corrDecay = Math.exp(-rawDt * 12);
      this.visualCorrectionOffset.x *= corrDecay;
      this.visualCorrectionOffset.y *= corrDecay;
      this.visualCorrectionOffset.z *= corrDecay;
      if (Math.abs(this.visualCorrectionOffset.x) < 0.001) this.visualCorrectionOffset.x = 0;
      if (Math.abs(this.visualCorrectionOffset.y) < 0.001) this.visualCorrectionOffset.y = 0;
      if (Math.abs(this.visualCorrectionOffset.z) < 0.001) this.visualCorrectionOffset.z = 0;

      const rx = this.prevPlayerPos.x + (p.state.pos.x - this.prevPlayerPos.x) * alpha + this.visualCorrectionOffset.x;
      const ry = this.prevPlayerPos.y + (p.state.pos.y - this.prevPlayerPos.y) * alpha + this.visualCorrectionOffset.y;
      const rz = this.prevPlayerPos.z + (p.state.pos.z - this.prevPlayerPos.z) * alpha + this.visualCorrectionOffset.z;
      const rEye = this.prevEyeHeight + (p.state.eyeHeight - this.prevEyeHeight) * alpha + p.state.stepVisualOffset;
      const targetRoll = p.state.sliding ? 0.052 : 0;
      this.slideCameraRoll += (targetRoll - this.slideCameraRoll) * (1 - Math.exp(-rawDt * 14));

      // Render-rate smooth ADS/sprint/tac-sprint/slide FOV + uniform FOV-proportional aim sensitivity.
      const adsBlendNow = this.weapons.getAdsBlend();
      const wStatsNow = WEAPON_STATS[this.weapons.getActiveId()];
      const sprintFovNow = this.baseFov + (SPRINT_FOV - BASE_FOV);
      const tacSprintFovNow = this.baseFov + (TAC_SPRINT_FOV - BASE_FOV);
      const slideFovNow = this.baseFov + (SLIDE_FOV - BASE_FOV);
      const hipFovNow = p.state.sliding
        ? slideFovNow
        : p.state.tacticalSprinting
          ? tacSprintFovNow
          : p.state.sprinting
            ? sprintFovNow
            : this.baseFov;
      const targetWorldFov = THREE.MathUtils.lerp(
        hipFovNow + this.slideCancelFovBoost,
        wStatsNow.adsWorldFov,
        adsBlendNow,
      );
      const fovLerp = 1 - Math.exp(-rawDt * 18);
      if (Math.abs(this.camera.fov - targetWorldFov) > 0.03) {
        this.camera.fov += (targetWorldFov - this.camera.fov) * fovLerp;
        this.camera.updateProjectionMatrix();
      }
      const vmHipDynamic =
        VM_HIP_FOV +
        (p.state.sliding
          ? VM_SLIDE_FOV_BOOST
          : p.state.tacticalSprinting
            ? VM_TAC_SPRINT_FOV_BOOST
            : p.state.sprinting
              ? VM_SPRINT_FOV_BOOST
              : 0);
      const targetVmFovNow = THREE.MathUtils.lerp(vmHipDynamic, wStatsNow.adsVmFov, adsBlendNow);
      if (Math.abs(this.vmCamera.fov - targetVmFovNow) > 0.03) {
        this.vmCamera.fov += (targetVmFovNow - this.vmCamera.fov) * fovLerp;
        this.vmCamera.updateProjectionMatrix();
      }
      const baseTan = Math.tan(THREE.MathUtils.degToRad(this.baseFov * 0.5));
      const curTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      this.input.setAdsSensitivityScale(THREE.MathUtils.clamp(curTan / baseTan, 0.3, 1.0));

      this.shake.update(rawDt, adsBlendNow);
      const bobPhaseNow = this.weapons.getSprintBobPhase();
      const groundedRunFactor =
        p.state.grounded && !p.state.sliding
          ? Math.min(1, Math.hypot(p.state.vel.x, p.state.vel.z) / 9.4) * (1 - adsBlendNow)
          : 0;
      const sprintBobRoll =
        groundedRunFactor *
        (p.state.tacticalSprinting ? 0.011 : p.state.sprinting ? 0.0055 : 0.0018) *
        Math.cos(bobPhaseNow);
      const sprintBobY =
        groundedRunFactor *
        (p.state.tacticalSprinting ? 0.022 : p.state.sprinting ? 0.012 : 0.004) *
        Math.abs(Math.sin(bobPhaseNow));

      this.camera.position.set(rx, ry + rEye - sprintBobY, rz);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = p.state.yaw + this.shake.yaw + this.shake.flinchYaw;
      this.camera.rotation.x = THREE.MathUtils.clamp(
        p.state.pitch +
          this.slideCancelPitchKick +
          this.shake.pitch +
          this.shake.flinchPitch +
          this.shake.reloadPitch,
        -Math.PI * 0.49,
        Math.PI * 0.49,
      );
      const shipSwellRoll = this.arenaBlueprint.isCargoShip
        ? Math.sin(this.simTime * 0.92) * 0.014 * (1 - adsBlendNow * 0.65)
        : 0;
      this.camera.rotation.z =
        this.slideCameraRoll +
        sprintBobRoll +
        this.recoil.cameraRoll +
        this.shake.roll +
        this.shake.flinchRoll +
        this.shake.reloadRoll +
        shipSwellRoll;
      this.audio.updateListener(
        this.camera.position,
        this.camera.rotation.y,
        this.camera.rotation.x,
      );

      this.hud.update(this.buildHudState());
    } else if (this.phase === 'menu') {
      this.menuOrbitAngle += rawDt * 0.16;
      if (this.mapPreviewId !== null) {
        this.positionMapPreviewCamera(this.mapPreviewId);
      } else {
        this.menuStage.update(rawDt, this.camera);
      }
    } else if (this.phase === 'ended') {
      this.menuOrbitAngle += rawDt * 0.16;
      // Showcase camera sweeping across the full upgraded arena toward the Golden Hour skyline.
      this.camera.position.set(
        6.8 + Math.cos(this.menuOrbitAngle) * 5.2,
        5.6 + Math.sin(this.menuOrbitAngle * 1.1) * 0.45,
        7.2 + Math.sin(this.menuOrbitAngle) * 4.8,
      );
      this.camera.lookAt(-5.5, 2.1, -5.5);
      this.vfx.update(rawDt, this.camera.position);
    }

    this.arenaBuilder.update(rawDt, this.simTime + this.menuOrbitAngle, this.camera.position);
    const thunder = this.arenaBuilder.consumePendingThunder();
    if (thunder) {
      this.audio.playThunder(thunder.delaySec, thunder.intensity);
    }

    if (this.phase === 'menu' || this.phase === 'playing') {
      const perf = this.perfGovernor.update(rawDt);
      if (perf.dprChanged && this.renderer && Math.abs(perf.targetDpr - this.lastAppliedDpr) >= 0.02) {
        const vp = getLogicalViewportSize();
        this.lastAppliedDpr = perf.targetDpr;
        this.renderer.setPixelRatio(perf.targetDpr);
        this.renderer.setSize(vp.width, vp.height, false);
      }
      if (perf.disableBackdropBlur !== this.lastLowFxDom) {
        this.syncPerfLowFxClass(perf.disableBackdropBlur);
      }
      this.postFx?.setAdaptiveAoReduced(perf.reduceUltraAo);
    }

    if (this.renderer) {
      const showVm = this.phase === 'playing' && !this.weapons.isSniperScopeActive();
      const isMenuRender = this.phase === 'menu';
      this.renderCurrentFrame(showVm, isMenuRender);
    }

    if (this.debugEl) {
      this.debugAccum += rawDt;
      if (this.debugAccum >= 0.2) {
        this.debugAccum = 0;
        const info = (this.renderer as unknown as { info?: { render?: { calls?: number; triangles?: number } } }).info?.render;
        const ping = this.isOnline && this.net.pingMs !== null ? `${Math.round(this.net.pingMs)}ms` : 'local';
        this.debugEl.textContent =
          `FRAME: ${this.lastFrameMs.toFixed(1)} ms (${Math.round(this.fpsSmoothed)} FPS)\n` +
          `DRAWS: ${info?.calls ?? '-'} | TRIS: ${info?.triangles ?? '-'}\n` +
          `PHYS : ${this.lastPhysSteps} step | PEND: ${this.prediction.getPendingCount()}\n` +
          `NET  : ${ping} | ${this.backend}`;
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private fixedStep(dt: number): void {
    this.simTime += dt;
    if (!this.isOnline) {
      if ((this.config.matchRule ?? 'kills') === 'time') {
        this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
      } else {
        this.matchElapsedSec += dt;
      }
    }

    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * (this.entities.player.alive ? 1.65 : 4.0));
    if (!this.entities.player.alive) {
      this.damageIndicators.length = 0;
    } else {
      for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
        this.damageIndicators[i].life -= dt / 1.15;
        if (this.damageIndicators[i].life <= 0) {
          this.damageIndicators.splice(i, 1);
        }
      }
    }
    this.audio.updateLowHealth(
      this.entities.player.maxHp > 0 ? this.entities.player.hp / this.entities.player.maxHp : 1,
      this.entities.player.alive,
      dt,
    );
    this.killBannerTimer = Math.max(0, this.killBannerTimer - dt);
    this.evoBannerTimer = Math.max(0, this.evoBannerTimer - dt);

    for (let i = this.dmgPopups.length - 1; i >= 0; i--) {
      this.dmgPopups[i].age += dt;
      if (this.dmgPopups[i].age >= 0.72) this.dmgPopups.splice(i, 1);
    }

    const frame = this.input.sampleFrame();
    const p = this.entities.player;
    const activeWId = this.weapons.getActiveId();

    // Look rotation + delayed deterministic recoil recovery.
    if (p.alive) {
      p.state.yaw += frame.yawDelta;
      p.state.pitch += frame.pitchDelta;
      const rec = this.recoil.update(dt, activeWId);
      p.state.pitch = THREE.MathUtils.clamp(
        p.state.pitch + rec.recoverPitch,
        -Math.PI * 0.48,
        Math.PI * 0.48,
      );
      p.state.yaw += rec.recoverYaw;

      const moveInput = {
        forward: frame.forward,
        right: frame.right,
        jump: frame.jump,
        sprint: frame.sprint,
        crouch: frame.crouch,
        moveSpeedMult: WEAPON_STATS[activeWId].moveSpeedMult,
        adsHeld: frame.ads,
        fireHeld: frame.fire || this.autoFireLocked || frame.melee || this.weapons.isMeleeActive(),
      };

      stepCharacterPhysics(p.state, moveInput, this.world, dt);

      if (this.isOnline) {
        const seq = this.prediction.getNextSeq();
        const cmd: NetInputCommand = {
          seq,
          dt,
          forward: frame.forward,
          right: frame.right,
          jump: frame.jump,
          sprint: frame.sprint,
          crouch: frame.crouch,
          ads: moveInput.adsHeld,
          yaw: p.state.yaw,
          pitch: p.state.pitch,
          weaponId: activeWId,
        };
        this.prediction.record({ seq, dt, move: moveInput, yaw: p.state.yaw, pitch: p.state.pitch });
        this.pendingSendCmds.push(cmd);
        this.netInputStep++;
        if (this.netInputStep >= 2 || frame.jump) {
          this.netInputStep = 0;
          const batch = [...this.recentSentCmds, ...this.pendingSendCmds];
          this.net.send({ type: 'c:input', cmds: batch });
          // Keep last 2 commands as packet-loss redundancy.
          this.recentSentCmds = batch.slice(-2);
          this.pendingSendCmds.length = 0;
        }
        if (frame.reload) {
          this.net.send({ type: 'c:reload', weaponId: activeWId });
        }
      }

      if (p.state.justSlideCanceled) {
        this.slideCancelFovBoost = 4.5;
        this.slideCancelPitchKick = 0.022;
        this.slideCameraRoll -= 0.032;
        this.weapons.addSlideCancelPop();
        this.bus.emit('slideCancel', { speed: Math.hypot(p.state.vel.x, p.state.vel.z) });
      }
      this.slideCancelFovBoost *= Math.exp(-dt * 7.5);
      if (this.slideCancelFovBoost < 0.02) this.slideCancelFovBoost = 0;
      this.slideCancelPitchKick *= Math.exp(-dt * 12);
      if (Math.abs(this.slideCancelPitchKick) < 1e-4) this.slideCancelPitchKick = 0;

      if (p.state.lastLandingSpeed > 3.5) {
        this.weapons.addLandingDip(p.state.lastLandingSpeed);
        if (p.state.lastLandingSpeed > 5.0) {
          this.shake.addTrauma(Math.min(0.28, (p.state.lastLandingSpeed - 4.2) * 0.032));
        }
        this.bus.emit('footstep', { sprint: true, slide: false });
      }
      if (p.state.sliding && !this.wasSliding) {
        this.bus.emit('footstep', { sprint: true, slide: true });
      }
      this.wasSliding = p.state.sliding;

      const horizSpeed = Math.hypot(p.state.vel.x, p.state.vel.z);
      if (p.state.grounded && !p.state.sliding && horizSpeed > 1.8) {
        this.stepDistAccum += horizSpeed * dt;
        if (this.stepDistAccum >= (p.state.sprinting ? 2.6 : 2.1)) {
          this.stepDistAccum = 0;
          this.bus.emit('footstep', { sprint: p.state.sprinting, slide: false });
        }
      }
    }

    if (!this.isOnline) {
      this.entities.updatePlayerVitals(dt, this.world);
    }

    // Sync camera to player eye + smooth slide roll & tactile recoil roll punch.
    this.camera.position.set(p.state.pos.x, p.state.pos.y + p.state.eyeHeight, p.state.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = p.state.yaw;
    this.camera.rotation.x = p.state.pitch + this.slideCancelPitchKick;
    this.camera.rotation.z = this.slideCameraRoll + this.recoil.cameraRoll;

    // Mobile auto-fire: wall-occluded raycast + ergonomic touch cone hysteresis.
    if (this.input.isTouchAutoFireEnabled() && p.alive) {
      const targetNow = this.hasEnemyInCrosshair(WEAPON_STATS[activeWId].range);
      if (targetNow) {
        this.autoFireLockAccum += dt;
        this.autoFireHoldTimer = 0.09;
      } else {
        this.autoFireLockAccum = 0;
        this.autoFireHoldTimer = Math.max(0, this.autoFireHoldTimer - dt);
      }
      this.autoFireLocked =
        (targetNow && this.autoFireLockAccum >= 0.045) || this.autoFireHoldTimer > 0;
      this.input.setTouchAutoFireHeld(this.autoFireLocked);
    } else {
      this.autoFireLockAccum = 0;
      this.autoFireHoldTimer = 0;
      this.autoFireLocked = false;
      this.input.setTouchAutoFireHeld(false);
    }

    const speedRatio = Math.min(1, Math.hypot(p.state.vel.x, p.state.vel.z) / 9.4);
    const fireRes = this.weapons.update(dt, this.simTime, {
      fireHeld: frame.fire,
      autoFireTarget: this.autoFireLocked,
      adsHeld: frame.ads,
      reloadPressed: frame.reload,
      inspectPressed: frame.inspect,
      meleePressed: frame.melee,
      switchTo: frame.weaponSwitch,
      speedRatio,
      strafeRatio: frame.right,
      velY: p.state.vel.y,
      isGrounded: p.state.grounded,
      isSprinting: p.state.sprinting,
      isTacticalSprinting: p.state.tacticalSprinting,
      isSliding: p.state.sliding,
      isMantling: p.state.mantling,
      yawDelta: frame.yawDelta,
      pitchDelta: frame.pitchDelta,
      alive: p.alive,
    });

    if (this.weapons.consumeMeleeSwingStarted()) {
      this.shake.addReloadImpulse(-0.016, 0.026);
      if (p.alive && p.state.grounded) {
        const lungeOrigin = this.tmpEye.set(
          p.state.pos.x,
          p.state.pos.y + p.state.eyeHeight,
          p.state.pos.z,
        );
        const lungeFwd = this.tmpFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
        const targetPos = !this.isOnline
          ? this.entities.findMeleeLungeTarget(lungeOrigin, lungeFwd, 3.0, this.world)
          : null;
        if (targetPos) {
          const dx = targetPos.x - p.state.pos.x;
          const dz = targetPos.z - p.state.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          p.state.vel.x = (dx / d) * 6.8;
          p.state.vel.z = (dz / d) * 6.8;
        }
      }
    }

    const meleeRes = this.weapons.consumeMeleeImpact();
    if (meleeRes && p.alive) {
      const eyeOrigin = this.tmpEye.set(
        p.state.pos.x,
        p.state.pos.y + p.state.eyeHeight,
        p.state.pos.z,
      );
      const baseFwd = this.tmpFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      if (this.isOnline) {
        this.net.send({
          type: 'c:melee',
          fireSeq: this.nextFireSeq++,
          weaponId: meleeRes.weaponId,
          yaw: p.state.yaw,
          pitch: p.state.pitch,
          shotServerTime: this.net.getEstimatedServerTime(),
        });
        const localWall = this.world.raycast(eyeOrigin, baseFwd, meleeRes.range);
        if (localWall) {
          this.weapons.addMeleeHitKick();
          this.shake.addTrauma(0.18);
          this.tmpNormal.set(localWall.normal.x, localWall.normal.y, localWall.normal.z);
          this.tmpEnd.set(localWall.point.x, localWall.point.y, localWall.point.z);
          this.vfx.spawnSurfaceImpact(
            this.tmpEnd,
            this.tmpNormal,
            localWall.kind === 'destructible' ? 'brick' : 'concrete',
            undefined,
            localWall.kind === 'destructible',
          );
          this.bus.emit('meleeHit', {
            target: localWall.kind === 'destructible' ? 'brick' : 'wall',
            kill: false,
          });
        }
      } else {
        const hit = this.entities.handlePlayerMelee(
          eyeOrigin,
          baseFwd,
          meleeRes.range,
          meleeRes.damage,
          meleeRes.brickDamage,
          meleeRes.weaponId,
          this.world,
          this.debris,
          this.vfx,
        );
        if (hit.hit) {
          this.weapons.addMeleeHitKick();
          this.shake.addTrauma(hit.target === 'enemy' ? 0.34 : 0.18);
        }
      }
    }

    const adsBlend = this.weapons.getAdsBlend();
    this.weapons.viewModelRoot.visible = this.phase === 'playing' && !this.weapons.isSniperScopeActive();

    const eject = this.weapons.consumeEjectEvent();
    if (eject) {
      this.camera.updateMatrixWorld();
      const ejectWorld = eject.positionLocalVm.clone().applyMatrix4(this.camera.matrixWorld);
      this.tmpRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      this.tmpVel.copy(this.tmpRight).multiplyScalar(2.4 + Math.random()).add(this.tmpUp);
      this.debris.spawnReloadPiece(ejectWorld, this.tmpVel, eject.color);
    }

    const cycleShellWeapon = this.weapons.consumeCycleShellEvent();
    if (cycleShellWeapon) {
      this.ejectPlayerShell(cycleShellWeapon);
    }

    if (fireRes && fireRes.fired) {
      const kickScale = adsBlend > 0.5 ? 0.65 : 1.0;
      const kick = this.recoil.registerShot(fireRes.weaponId, kickScale);
      p.state.pitch = THREE.MathUtils.clamp(p.state.pitch + kick.pitchRad, -Math.PI * 0.48, Math.PI * 0.48);
      p.state.yaw += kick.yawRad;

      this.bus.emit('shot', {
        weaponId: fireRes.weaponId,
        isPlayer: true,
        evolution: fireRes.evolution,
      });

      const fireSeq = this.nextFireSeq++;
      const vfxProfile = getWeaponVfxProfile(fireRes.weaponId);
      const flashSize =
        fireRes.evolution === 4
          ? 'heavy'
          : fireRes.evolution === 3 && vfxProfile.flashSize === 'compact'
            ? 'standard'
            : fireRes.evolution === 3
              ? 'heavy'
              : vfxProfile.flashSize;
      const fireTrauma =
        flashSize === 'heavy' ? 0.36 : flashSize === 'standard' ? 0.2 : 0.13;
      this.shake.addTrauma(fireTrauma);
      const scoped = this.weapons.isSniperScopeActive();
      const muzzleWorld = this.vmLocalToWorldAligned(fireRes.muzzleLocalVm, this.tmpMuzzleAligned);
      const eyeOrigin = this.tmpEye.copy(this.camera.position);
      const baseFwd = this.tmpFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

      if (WEAPON_STATS[fireRes.weaponId].cycleAction === 'none') {
        this.ejectPlayerShell(fireRes.weaponId);
      }

      if (!scoped) {
        this.vfx.flashMuzzle(muzzleWorld, fireRes.tracerColor, baseFwd, flashSize, true);
      }

      if (this.isOnline) {
        this.net.send({
          type: 'c:fire',
          fireSeq,
          weaponId: fireRes.weaponId,
          yaw: p.state.yaw,
          pitch: p.state.pitch,
          ads: adsBlend > 0.5,
          shotServerTime: this.net.getEstimatedServerTime(),
        });
      } else {
        const seed = createShotSeed(fireRes.weaponId, fireSeq, 0);
        const dirs = generatePelletDirections(
          { x: baseFwd.x, y: baseFwd.y, z: baseFwd.z },
          fireRes.spreadDeg,
          fireRes.pellets,
          seed,
        );
        for (const d of dirs) {
          this.tmpDir.set(d.x, d.y, d.z);
          this.entities.handlePlayerShotRay(
            eyeOrigin,
            this.tmpDir,
            fireRes.range,
            fireRes.damage,
            fireRes.headshotMult,
            fireRes.weaponId,
            muzzleWorld,
            fireRes.tracerColor,
            this.world,
            this.debris,
            this.vfx,
            fireRes.streakLenMult,
          );
        }
      }
    }

    if (this.isOnline) {
      this.remotes.update(dt, this.net.getEstimatedServerTime());
      this.debris.update(dt, this.world, [], () => {}, true);
      this.debris.syncNetCubes(this.netCubes, dt);
    } else {
      this.entities.updateBots(dt, this.world, this.debris, this.vfx);
      const collectors = [
        { id: p.id, pos: p.state.pos, isPlayer: true, active: p.alive },
        ...this.entities.bots.map((b) => ({ id: b.id, pos: b.state.pos, isPlayer: false, active: b.alive })),
      ];
      this.debris.update(dt, this.world, collectors, (collectorId, isPlayer) => {
        if (isPlayer) {
          p.cubesCollected++;
          this.weapons.addCubes(1);
          this.bus.emit('cubePickup', { entityId: collectorId, totalCubes: p.cubesCollected, isPlayer: true });
          p.hp = Math.min(p.maxHp, p.hp + 10);
        } else {
          const bot = this.entities.bots.find((b) => b.id === collectorId);
          if (bot) {
            bot.cubes++;
            this.entities.notifyBotCubePickup(bot);
            this.bus.emit('cubePickup', { entityId: collectorId, totalCubes: bot.cubes, isPlayer: false });
          }
        }
      });

      const rule = this.config.matchRule ?? 'kills';
      if (rule === 'time') {
        if (this.timeRemainingSec <= 0) {
          this.finishMatch();
        }
      } else {
        const killCapReached =
          this.config.mode === 'ffa'
            ? p.kills >= this.config.scoreLimit ||
              this.entities.bots.some((b) => b.kills >= this.config.scoreLimit)
            : this.entities.redScore >= this.config.scoreLimit ||
              this.entities.blueScore >= this.config.scoreLimit;
        if (killCapReached) {
          this.finishMatch();
        }
      }
    }

    this.vfx.update(dt, this.camera.position);
  }

  private hasEnemyInCrosshair(maxRange: number): boolean {
    const p = this.entities.player;
    if (!p.alive) return false;
    const eyeOrigin = this.tmpEye.set(
      p.state.pos.x,
      p.state.pos.y + p.state.eyeHeight,
      p.state.pos.z,
    );
    const aimDir = this.tmpFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const wallHit = this.world.raycast(eyeOrigin, aimDir, maxRange);
    const wallDist = wallHit ? wallHit.distance : maxRange;
    const ffa = this.config.mode === 'ffa';
    const tolSq = 0.56 * 0.56;

    const checkCandidate = (pos: Vec3, height: number): boolean => {
      if (raycastCharacter(eyeOrigin, aimDir, wallDist, pos, height).hit) {
        return true;
      }
      this.tmpAutoCenter.set(pos.x, pos.y + height * 0.56, pos.z);
      this.tmpAutoToTarget.subVectors(this.tmpAutoCenter, eyeOrigin);
      const proj = this.tmpAutoToTarget.dot(aimDir);
      if (proj > 0.35 && proj < wallDist) {
        const perpSq = this.tmpAutoToTarget.lengthSq() - proj * proj;
        if (
          perpSq <= tolSq &&
          this.world.hasLineOfSight(eyeOrigin, { x: pos.x, y: pos.y + height * 0.65, z: pos.z })
        ) {
          return true;
        }
      }
      return false;
    };

    if (this.isOnline) {
      for (const entry of this.remotes.getAll()) {
        if (!entry.latest.alive) continue;
        if (!ffa && entry.latest.team === p.team) continue;
        if (checkCandidate(entry.mesh.root.position, entry.latest.height)) return true;
      }
    } else {
      for (const bot of this.entities.bots) {
        if (!bot.alive || bot.spawnInvuln > 0) continue;
        if (!ffa && bot.team === p.team) continue;
        if (checkCandidate(bot.state.pos, bot.state.height)) return true;
      }
    }
    return false;
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    this.projVec.copy(worldPos).project(this.camera);
    if (this.projVec.z < -1 || this.projVec.z > 1) return { x: 0, y: 0, visible: false };
    return {
      x: (this.projVec.x + 1) * 0.5,
      y: (-this.projVec.y + 1) * 0.5,
      visible: this.projVec.x >= -1.05 && this.projVec.x <= 1.05 && this.projVec.y >= -1.05 && this.projVec.y <= 1.05,
    };
  }

  private buildHudState(): HudState {
    const p = this.entities.player;
    const activeWpn = this.weapons.getActiveBlueprint();
    const activeState = this.weapons.getActiveState();
    const slots = this.weapons.getSlotsHud();
    const activeSlot = slots.find((s) => s.id === activeWpn.id)!;

    // Project floating damage numbers.
    const damageNumbers: DamageNumberPopup[] = [];
    for (const d of this.dmgPopups) {
      const sp = this.projectToScreen(d.worldPos);
      if (sp.visible) {
        damageNumbers.push({
          id: d.id,
          screenX: sp.x,
          screenY: sp.y,
          amount: d.amount,
          headshot: d.headshot,
          cracked: d.cracked,
          kill: d.kill,
          age: d.age,
        });
      }
    }

    // Project tactical nameplates with LOS/center-aim declutter so names don't pile over the crosshair.
    const nameplates: WorldNameplate[] = [];
    const radarBlips: RadarBlip[] = [];
    const pEye: Vec3 = {
      x: p.state.pos.x,
      y: p.state.pos.y + p.state.eyeHeight,
      z: p.state.pos.z,
    };
    const scoreboard: ScoreboardRow[] = [
      {
        id: p.id,
        name: p.name,
        team: p.team,
        kills: p.kills,
        deaths: p.deaths,
        cubes: p.cubesCollected,
        pingMs: this.isOnline ? this.net.pingMs : 0,
        isBot: false,
        isLocal: true,
      },
    ];

    if (this.isOnline) {
      for (const entry of this.remotes.getAll()) {
        const st = entry.latest;
        scoreboard.push({
          id: st.id,
          name: st.name,
          team: st.team,
          kills: st.kills,
          deaths: st.deaths,
          cubes: st.cubes,
          pingMs: st.isBot ? null : st.pingMs,
          isBot: st.isBot,
          isLocal: false,
        });
        if (!st.alive) continue;
        radarBlips.push({ x: st.pos.x, z: st.pos.z, team: st.team, isPlayer: false });
        const isAlly = this.config.mode === 'tdm' && st.team === p.team;
        if (isAlly || entry.recentlyHitTimer > 0) {
          const distXZ = Math.hypot(st.pos.x - p.state.pos.x, st.pos.z - p.state.pos.z);
          if (isAlly && distXZ > 22) continue;
          const inLos = this.world.hasLineOfSight(pEye, { x: st.pos.x, y: st.pos.y + 1.5, z: st.pos.z });
          if (!isAlly && !inLos) continue;
          this.tmpNamePos.set(st.pos.x, st.pos.y + st.height + 0.24, st.pos.z);
          const sp = this.projectToScreen(this.tmpNamePos);
          if (sp.visible) {
            if (isAlly && !inLos && Math.hypot(sp.x - 0.5, sp.y - 0.5) < 0.14) continue;
            nameplates.push({
              id: st.id,
              name: st.name,
              team: st.team,
              screenX: sp.x,
              screenY: sp.y,
              hp: st.hp,
              maxHp: st.maxHp,
              isAlly,
              isBot: st.isBot,
              recentlyHit: entry.recentlyHitTimer > 0,
            });
          }
        }
      }
      for (const c of this.netCubes) {
        radarBlips.push({ x: c.pos.x, z: c.pos.z, team: 'red', isPlayer: false, isCube: true });
      }
    } else {
      for (const bot of this.entities.bots) {
        scoreboard.push({
          id: bot.id,
          name: bot.name,
          team: bot.team,
          kills: bot.kills,
          deaths: bot.deaths,
          cubes: bot.cubes,
          pingMs: null,
          isBot: true,
          isLocal: false,
        });
        if (!bot.alive) continue;
        const isAlly = this.config.mode === 'tdm' && bot.team === p.team;
        if (isAlly || bot.recentlyHitTimer > 0) {
          const distXZ = Math.hypot(bot.state.pos.x - p.state.pos.x, bot.state.pos.z - p.state.pos.z);
          if (isAlly && distXZ > 22) continue;
          const inLos = this.world.hasLineOfSight(pEye, {
            x: bot.state.pos.x,
            y: bot.state.pos.y + 1.5,
            z: bot.state.pos.z,
          });
          if (!isAlly && !inLos) continue;
          this.tmpNamePos.set(bot.state.pos.x, bot.state.pos.y + bot.state.height + 0.24, bot.state.pos.z);
          const sp = this.projectToScreen(this.tmpNamePos);
          if (sp.visible) {
            if (isAlly && !inLos && Math.hypot(sp.x - 0.5, sp.y - 0.5) < 0.14) continue;
            nameplates.push({
              id: bot.id,
              name: bot.name,
              team: bot.team,
              screenX: sp.x,
              screenY: sp.y,
              hp: bot.hp,
              maxHp: bot.maxHp,
              isAlly,
              isBot: true,
              recentlyHit: bot.recentlyHitTimer > 0,
            });
          }
        }
      }
      radarBlips.push(...this.entities.getRadarBlips(this.debris));
    }

    return {
      hp: p.hp,
      maxHp: p.maxHp,
      alive: p.alive,
      respawnTimer: p.respawnTimer,
      activeWeapon: activeWpn.id,
      weaponName: this.weapons.getActiveDisplayName(),
      ammo: activeState.ammo,
      maxAmmo: activeSlot.maxAmmo,
      reserveLabel: '∞',
      evolution: this.weapons.getEvolutionLevel(),
      cubes: this.weapons.getCubes(),
      nextEvoCubes: getNextEvoCubes(this.weapons.getCubes()),
      streak: p.streak,
      isAds: this.weapons.getAdsBlend() > 0.55,
      crosshairTargetLocked: this.autoFireLocked,
      crosshairSpreadPx: this.weapons.getCrosshairSpreadPx(
        Math.min(1, Math.hypot(p.state.vel.x, p.state.vel.z) / 9.4),
        p.state.grounded,
        p.state.sprinting,
        p.state.tacticalSprinting,
        p.state.sliding,
      ),
      sniperScopeActive: this.weapons.isSniperScopeActive(),
      sniperScopeTint: this.weapons.getSniperScopeTint(),
      isSprinting: p.state.sprinting,
      isTacticalSprinting: p.state.tacticalSprinting,
      isSliding: p.state.sliding,
      reload: this.weapons.getReloadHudState(),
      hitmarkerTimer: this.hitmarkerTimer,
      hitmarkerKind: this.hitmarkerKind,
      damageFlash: this.damageFlash,
      damageAngleRad: this.damageAngleRad,
      damageIndicators: this.damageIndicators,
      killBannerTimer: this.killBannerTimer,
      killBannerText: this.killBannerText,
      evoBannerTimer: this.evoBannerTimer,
      evoBannerText: this.evoBannerText,
      redScore: this.isOnline ? this.netRedScore : this.entities.redScore,
      blueScore: this.isOnline ? this.netBlueScore : this.entities.blueScore,
      scoreLimit: this.config.scoreLimit,
      timeRemainingSec: this.isOnline
        ? this.timeRemainingSec
        : (this.config.matchRule ?? 'kills') === 'time'
          ? this.timeRemainingSec
          : this.matchElapsedSec,
      matchRule: this.config.matchRule ?? 'kills',
      playerKills: p.kills,
      playerDeaths: p.deaths,
      playerTeam: this.config.playerTeam,
      mode: this.config.mode,
      difficulty: this.config.difficulty,
      slots,
      killFeed: this.isOnline ? this.netKillFeed : this.entities.killFeed,
      radarBlips,
      playerPos: p.state.pos,
      playerYaw: p.state.yaw,
      fps: this.fpsSmoothed,
      backend: this.backend,
      pointerLocked: this.input.isLocked(),
      matchEnded: this.phase === 'ended',
      winnerText: '',
      isOnline: this.isOnline,
      roomCode: this.roomCode,
      mapName: this.arenaBlueprint.name,
      pingMs: this.net.pingMs,
      damageNumbers,
      nameplates,
      scoreboardOpen: this.input.isTabHeld(),
      scoreboard,
    };
  }

  private bindFirstGestureAudioUnlock(): void {
    if (this.firstGestureUnlockHandler || typeof window === 'undefined') return;
    const detach = (): void => {
      if (!this.firstGestureUnlockHandler) return;
      window.removeEventListener('pointerdown', this.firstGestureUnlockHandler, true);
      window.removeEventListener('touchend', this.firstGestureUnlockHandler, true);
      window.removeEventListener('click', this.firstGestureUnlockHandler, true);
      window.removeEventListener('keydown', this.firstGestureUnlockHandler, true);
      this.firstGestureUnlockHandler = null;
    };
    const handler = (): void => {
      this.audio.unlock();
      // Keep listeners alive on iOS Safari until AudioContext actually reaches 'running'.
      if (this.audio.isContextRunning()) {
        detach();
      } else {
        window.setTimeout(() => {
          if (this.audio.isContextRunning()) detach();
        }, 80);
      }
    };
    this.firstGestureUnlockHandler = handler;
    window.addEventListener('pointerdown', handler, { passive: true, capture: true });
    window.addEventListener('touchend', handler, { passive: true, capture: true });
    window.addEventListener('click', handler, { passive: true, capture: true });
    window.addEventListener('keydown', handler, { passive: true, capture: true });
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    window.visualViewport?.removeEventListener('resize', this.onResize);
    window.removeEventListener(VIEWPORT_CHANGE_EVENT, this.onResize);
    if (this.firstGestureUnlockHandler) {
      window.removeEventListener('pointerdown', this.firstGestureUnlockHandler, true);
      window.removeEventListener('touchend', this.firstGestureUnlockHandler, true);
      window.removeEventListener('click', this.firstGestureUnlockHandler, true);
      window.removeEventListener('keydown', this.firstGestureUnlockHandler, true);
      this.firstGestureUnlockHandler = null;
    }
    this.debugEl?.remove();
    for (const t of this.lookdevTroopers) t.dispose();
    this.lookdevTroopers.length = 0;
    this.lookdevGroup?.removeFromParent();
    this.lookdevGroup = null;
    this.mobileControls?.dispose();
    this.menu.dispose();
    this.menuStage.dispose();
    this.net.disconnect();
    this.input.dispose();
    this.postFx?.dispose();
    this.arenaBuilder.dispose();
    this.palette.dispose();
    this.geomFactory.dispose();
    this.renderer?.dispose();
  }
}
