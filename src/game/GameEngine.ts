import * as THREE from 'three/webgpu';
import { createBrickboxArena, type ArenaBlueprint } from '../arena/ArenaBlueprint.ts';
import { ArenaBuilder } from '../arena/ArenaBuilder.ts';
import { ProceduralAudio } from '../audio/ProceduralAudio.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import { InputManager } from '../core/InputManager.ts';
import { createRenderer } from '../core/RendererFactory.ts';
import type {
  DamageNumberPopup,
  HudState,
  KillFeedEntry,
  MatchConfig,
  RadarBlip,
  ScoreboardRow,
  TeamId,
  Vec3,
  WorldNameplate,
} from '../core/Types.ts';
import { EntityManager } from '../entities/EntityManager.ts';
import { ClientPrediction } from '../net/ClientPrediction.ts';
import { NetworkClient } from '../net/NetworkClient.ts';
import { RemoteCombatants } from '../net/RemoteCombatants.ts';
import { createCharacterState, stepCharacterPhysics } from '../physics/CharacterPhysics.ts';
import { DebrisPhysics } from '../physics/DebrisPhysics.ts';
import { WorldCollider } from '../physics/WorldCollider.ts';
import type { NetCubeSnapshot, ServerPacket } from '../shared/Protocol.ts';
import {
  createShotSeed,
  generatePelletDirections,
  RecoilController,
} from '../shared/RecoilPattern.ts';
import { HudController } from '../ui/HudController.ts';
import { MenuController, type OnlineLobbyCreateOptions } from '../ui/MenuController.ts';
import { CombatVFX } from '../vfx/CombatVFX.ts';
import { getNextEvoCubes, WEAPON_STATS } from '../weapons/WeaponStats.ts';
import { WeaponSystem } from '../weapons/WeaponSystem.ts';

type GamePhase = 'menu' | 'playing' | 'paused' | 'ended';

const FIXED_DT = 1 / 60;
const BASE_FOV = 78;
const SPRINT_FOV = 85;
const ADS_FOV = 56;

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
  private backend = 'WebGPU';
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.02, 260);

  private bus = new EventBus();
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
  private menu: MenuController;
  private recoil = new RecoilController();

  // Phase 2 Multiplayer State
  private net = new NetworkClient();
  private prediction = new ClientPrediction();
  private remotes: RemoteCombatants;
  private isOnline = false;
  private roomCode: string | null = null;
  private localNetId: string | null = null;
  private netInputTimer = 0;
  private nextFireSeq = 1;
  private netCubes: NetCubeSnapshot[] = [];
  private netRedScore = 0;
  private netBlueScore = 0;
  private netKillFeed: KillFeedEntry[] = [];
  private nextNetFeedId = 1;

  private phase: GamePhase = 'menu';
  private config: MatchConfig = {
    mode: 'tdm',
    difficulty: 'normal',
    playerTeam: 'red',
    scoreLimit: 30,
    timeLimitSec: 240,
    sensitivity: 1.0,
    volume: 0.7,
  };

  private timeRemainingSec = 240;
  private accumulator = 0;
  private lastTimeMs = 0;
  private simTime = 0;
  private menuOrbitAngle = 0;
  private rafId = 0;

  // Game-feel & Feedback
  private hitstopTimer = 0;
  private hitmarkerTimer = 0;
  private hitmarkerKind: 'body' | 'head' | 'kill' = 'body';
  private damageFlash = 0;
  private damageAngleRad = 0;
  private killBannerTimer = 0;
  private killBannerText = '';
  private evoBannerTimer = 0;
  private evoBannerText = '';
  private stepDistAccum = 0;
  private wasSliding = false;
  private fpsSmoothed = 60;
  private dmgPopups: WorldDamagePopup[] = [];
  private nextDmgId = 1;
  private projVec = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    menuRoot: HTMLElement,
  ) {
    this.canvas = canvas;
    this.brickBuilder = new BrickBuilder(this.geomFactory, this.palette);
    this.arenaBlueprint = createBrickboxArena();
    this.arenaBuilder = new ArenaBuilder(this.geomFactory, this.palette);
    this.debris = new DebrisPhysics(this.geomFactory, this.palette, this.bus);
    this.weapons = new WeaponSystem(this.brickBuilder, this.bus, this.palette);
    this.entities = new EntityManager(this.arenaBlueprint, this.brickBuilder, this.palette, this.bus);
    this.remotes = new RemoteCombatants(this.brickBuilder, this.palette);

    this.input = new InputManager(canvas, () => this.weapons.getActiveId());
    this.input.setSensitivity(this.config.sensitivity);

    this.hud = new HudController(hudRoot, () => {
      if (this.phase === 'playing') {
        this.audio.unlock();
        this.input.requestPointerLock();
      }
    });

    this.menu = new MenuController(menuRoot, this.config, {
      onStart: (cfg) => this.startLocalMatch(cfg),
      onResume: () => this.resumeMatch(),
      onSettingsChange: (cfg) => {
        this.config = { ...cfg };
        this.input.setSensitivity(cfg.sensitivity);
        this.audio.setVolume(cfg.volume);
      },
      onCreateOnlineRoom: (opts) => { void this.createOnlineRoom(opts); },
      onJoinOnlineRoom: (code, name, team) => { void this.joinOnlineRoom(code, name, team); },
      onRefreshRooms: () => { void this.refreshOnlineRooms(); },
      onLeaveToMenu: () => this.leaveToMenu(),
      initialServerUrl: this.net.getCustomServerUrl(),
      onServerUrlChange: (url) => {
        this.net.setCustomServerUrl(url);
        this.menu.setServerUrl(this.net.getCustomServerUrl());
      },
    });

    this.bindBusEvents();
    this.bindNetworkEvents();
    this.buildWorld();
    this.setupSceneGraph();

    this.input.onLockChange((locked) => {
      if (!locked && this.phase === 'playing') {
        this.pauseMatch();
      }
    });

    window.addEventListener('resize', this.onResize);
  }

  async init(): Promise<void> {
    const bundle = await createRenderer(this.canvas);
    this.renderer = bundle.renderer;
    this.backend = bundle.backend;

    this.entities.setupMatch(this.config.mode, this.config.difficulty, this.config.playerTeam, this.world);
    this.menu.showStartMenu();
    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private setupSceneGraph(): void {
    this.scene.environment = this.palette.getEnvironmentTexture();
    this.scene.fog = new THREE.FogExp2(0x221c35, 0.0072);
    this.scene.add(this.arenaBuilder.root);
    this.scene.add(this.debris.group);
    this.scene.add(this.entities.botRoot);
    this.scene.add(this.remotes.root);
    this.scene.add(this.vfx.root);

    this.scene.add(this.camera);
    this.camera.add(this.weapons.viewModelRoot);
    this.weapons.viewModelRoot.visible = false;
  }

  private buildWorld(): void {
    this.world.setBrickDestroyedHandler((brickId, center, color) => {
      this.arenaBuilder.hideDestructibleBrick(brickId);
      this.debris.spawnBrickBurst(center, 7, color, 5.2, 0.28);
      this.bus.emit('brickBreak', { brickId, position: center, color });
    });
    this.arenaBuilder.build(this.arenaBlueprint, this.world);
  }

  private bindBusEvents(): void {
    this.audio.attachBus(this.bus);

    this.bus.on('hit', ({ headshot, kill, cracked, amount, point }) => {
      this.hitmarkerTimer = kill ? 0.34 : 0.16;
      this.hitmarkerKind = kill ? 'kill' : headshot ? 'head' : 'body';
      if (point && amount && amount > 0) {
        this.spawnDamageNumber(point, amount, headshot, Boolean(cracked), kill);
      }
    });

    this.bus.on('kill', ({ killerId, victimName, headshot }) => {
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
    });

    this.bus.on('weaponEvolve', ({ level, isPlayer }) => {
      if (isPlayer) {
        this.evoBannerTimer = 1.9;
        this.evoBannerText = `¡ARMA EVOLUCIONADA A NV. ${level}!`;
      }
    });

    this.bus.on('reloadSnap', ({ weaponId, result }) => {
      if (this.isOnline) {
        this.net.send({ type: 'c:reload_snap', weaponId, perfect: result === 'perfect' });
      }
    });

    this.bus.on('playerDamage', ({ amount, fromPos }) => {
      this.damageFlash = Math.min(0.9, this.damageFlash + amount / 55);
      const dx = fromPos.x - this.entities.player.state.pos.x;
      const dz = fromPos.z - this.entities.player.state.pos.z;
      this.damageAngleRad = Math.atan2(dx, dz);
    });
  }

  private bindNetworkEvents(): void {
    this.net.onPacket = (pkt: ServerPacket) => this.handleServerPacket(pkt);
    this.net.onStatusChange = (connected) => {
      if (!connected && this.isOnline && this.phase === 'playing') {
        this.leaveToMenu();
        this.menu.setLobbyError('Se perdió la conexión con el servidor.');
        this.menu.showStartMenu();
      }
    };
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
    try {
      await this.net.connect((hint) => this.menu.setLobbyError(hint));
      this.net.send({
        type: 'c:create_room',
        name: opts.name,
        team: opts.team,
        mode: opts.mode,
        difficulty: opts.difficulty,
        fillBots: opts.fillBots,
      });
    } catch (err) {
      this.menu.setLobbyError(
        err instanceof Error ? err.message : 'No se pudo conectar para crear sala.',
      );
    }
  }

  private async joinOnlineRoom(roomCode: string, name: string, team: TeamId): Promise<void> {
    try {
      await this.net.connect((hint) => this.menu.setLobbyError(hint));
      this.net.send({ type: 'c:join_room', roomCode, name, team });
    } catch (err) {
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
        this.menu.setLobbyError(pkt.message);
        break;

      case 's:welcome': {
        this.menu.setLobbyError('');
        this.isOnline = true;
        this.roomCode = pkt.roomCode;
        this.localNetId = pkt.playerId;
        this.config.mode = pkt.mode;
        this.config.difficulty = pkt.difficulty;
        this.config.playerTeam = pkt.team;

        // Clean world, hide local bots, show remote combatants group.
        this.buildWorld();
        for (const bid of pkt.destroyedBricks) {
          this.arenaBuilder.hideDestructibleBrick(bid);
        }
        this.entities.botRoot.visible = false;
        this.remotes.clear();
        this.remotes.root.visible = true;
        this.debris.clear();
        this.prediction.clear();
        this.recoil.reset();
        this.weapons.resetForNewMatch();
        this.dmgPopups.length = 0;
        this.netKillFeed.length = 0;

        this.entities.player.id = pkt.playerId;
        this.entities.player.team = pkt.team;
        this.entities.player.state = createCharacterState(pkt.spawn, pkt.yaw);
        this.entities.player.hp = 100;
        this.entities.player.alive = true;

        this.audio.unlock();
        this.audio.setVolume(this.config.volume);
        this.phase = 'playing';
        this.weapons.viewModelRoot.visible = true;
        this.menu.hide();
        this.hud.setVisible(true);
        this.input.setAllowPointerLock(true);
        this.input.requestPointerLock();
        break;
      }

      case 's:snapshot': {
        if (!this.isOnline || !this.localNetId) return;
        this.netCubes = pkt.cubes;
        this.netRedScore = pkt.redScore;
        this.netBlueScore = pkt.blueScore;
        this.timeRemainingSec = pkt.timeRemainingSec;

        const me = pkt.players.find((pl) => pl.id === this.localNetId);
        if (me) {
          if (me.hp < this.entities.player.hp && me.alive) {
            this.damageFlash = Math.min(0.9, this.damageFlash + 0.45);
          }
          this.entities.player.hp = me.hp;
          this.entities.player.maxHp = me.maxHp;
          this.entities.player.alive = me.alive;
          this.entities.player.respawnTimer = me.respawnTimer;
          this.entities.player.kills = me.kills;
          this.entities.player.deaths = me.deaths;
          this.entities.player.streak = me.streak;
          this.entities.player.cubesCollected = me.cubes;
          this.prediction.reconcile(this.entities.player.state, me, this.world);
        }

        this.remotes.pushSnapshot(pkt.players, this.localNetId, this.debris);
        if (pkt.matchEnded && this.phase === 'playing') {
          this.finishMatch(pkt.winnerTeam ?? 'draw');
        }
        break;
      }

      case 's:hit': {
        if (!this.isOnline) return;
        const isMe = pkt.shooterId === this.localNetId;
        const originVec = isMe
          ? this.weapons.getMuzzleWorldPosition()
          : (this.remotes.getMuzzleWorldPos(pkt.shooterId) ?? new THREE.Vector3(pkt.origin.x, pkt.origin.y, pkt.origin.z));
        const col = WEAPON_STATS[pkt.weaponId].tracerColor;
        const firstEnd = pkt.ends[0];
        if (firstEnd) {
          const dir = new THREE.Vector3(firstEnd.x, firstEnd.y, firstEnd.z).sub(originVec).normalize();
          if (pkt.weaponId !== 'sword') this.vfx.flashMuzzle(originVec, col, dir);
          else this.vfx.spawnSlashArc(originVec, dir, 3.6, col);
        }
        for (const end of pkt.ends) {
          const eVec = new THREE.Vector3(end.x, end.y, end.z);
          if (pkt.weaponId !== 'sword') this.vfx.spawnTracer(originVec, eVec, col, 0.09);
          this.vfx.spawnImpactSparks(eVec, pkt.headshot ? 0xffd029 : pkt.damage > 0 ? 0xffffff : 0xe2e8f0, pkt.damage > 0 ? 7 : 4);
        }
        if (isMe && pkt.damage > 0) {
          if (pkt.weaponId === 'sword') this.hitstopTimer = 0.036;
          this.bus.emit('hit', {
            headshot: pkt.headshot,
            kill: pkt.killed,
            cracked: pkt.cracked,
            amount: pkt.damage,
            point: pkt.ends[0],
            distance: 10,
          });
        } else if (!isMe && pkt.weaponId !== 'sword') {
          this.bus.emit('shot', { weaponId: pkt.weaponId, isPlayer: false, overclock: false });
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

  startLocalMatch(cfg: MatchConfig): void {
    this.isOnline = false;
    this.roomCode = null;
    this.localNetId = null;
    this.net.disconnect();
    this.remotes.clear();
    this.remotes.root.visible = false;
    this.entities.botRoot.visible = true;

    this.config = { ...cfg };
    this.audio.unlock();
    this.audio.setVolume(cfg.volume);
    this.input.setSensitivity(cfg.sensitivity);

    this.buildWorld();
    this.debris.clear();
    this.recoil.reset();
    this.weapons.resetForNewMatch();
    this.entities.setupMatch(cfg.mode, cfg.difficulty, cfg.playerTeam, this.world);
    this.dmgPopups.length = 0;

    this.timeRemainingSec = cfg.timeLimitSec;
    this.hitmarkerTimer = 0;
    this.damageFlash = 0;
    this.killBannerTimer = 0;
    this.evoBannerTimer = 0;
    this.hitstopTimer = 0;
    this.phase = 'playing';
    this.weapons.viewModelRoot.visible = true;

    this.menu.hide();
    this.hud.setVisible(true);
    this.input.setAllowPointerLock(true);
    this.input.requestPointerLock();
  }

  private leaveToMenu(): void {
    this.phase = 'menu';
    this.input.setAllowPointerLock(false);
    this.input.exitPointerLock();
    this.hud.setVisible(false);
    this.weapons.viewModelRoot.visible = false;
    if (this.isOnline) {
      this.net.disconnect();
      this.remotes.clear();
      this.entities.botRoot.visible = true;
      this.isOnline = false;
      this.roomCode = null;
    }
  }

  private pauseMatch(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.input.setAllowPointerLock(false);
    this.menu.showPauseMenu(this.isOnline ? this.roomCode : null);
  }

  private resumeMatch(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.phase = 'playing';
    this.menu.hide();
    this.input.setAllowPointerLock(true);
    this.input.requestPointerLock();
  }

  private finishMatch(forcedWinner?: TeamId | 'draw'): void {
    this.phase = 'ended';
    this.input.setAllowPointerLock(false);
    this.input.exitPointerLock();
    this.hud.setVisible(false);
    this.weapons.viewModelRoot.visible = false;

    const r = this.isOnline ? this.netRedScore : this.entities.redScore;
    const b = this.isOnline ? this.netBlueScore : this.entities.blueScore;
    const pTeam = this.config.playerTeam;
    const winnerTeam = forcedWinner ?? (r > b ? 'red' : b > r ? 'blue' : 'draw');
    const won = winnerTeam === pTeam;
    const winnerText = winnerTeam === 'draw' ? 'EMPATE' : won ? '¡VICTORIA!' : 'DERROTA';

    this.bus.emit('matchEnd', { winnerTeam, playerWon: won });
    this.menu.showMatchSummary({
      winnerText,
      won,
      redScore: r,
      blueScore: b,
      kills: this.entities.player.kills,
      deaths: this.entities.player.deaths,
      maxStreak: this.entities.player.maxStreak,
      cubesCollected: this.entities.player.cubesCollected,
      snapReloads: this.weapons.getSnapReloadCount(),
      mode: this.config.mode,
      difficulty: this.config.difficulty,
      playerTeam: pTeam,
    });
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.renderer) {
      this.renderer.setSize(w, h, false);
    }
  };

  private loop = (nowMs: number): void => {
    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.fpsSmoothed = this.fpsSmoothed * 0.9 + (1 / rawDt) * 0.1;

    if (this.phase === 'playing') {
      // Crisp 36 ms melee hitstop slowdown for heavy sword impacts!
      const timeScale = this.hitstopTimer > 0 ? 0.12 : 1.0;
      if (this.hitstopTimer > 0) this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);

      this.accumulator += rawDt * timeScale;
      while (this.accumulator >= FIXED_DT) {
        this.fixedStep(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      this.hud.update(this.buildHudState());
    } else if (this.phase === 'menu' || this.phase === 'ended') {
      this.menuOrbitAngle += rawDt * 0.18;
      const dist = 24;
      this.camera.position.set(
        Math.cos(this.menuOrbitAngle) * dist,
        12.5 + Math.sin(this.menuOrbitAngle * 1.3) * 1.4,
        Math.sin(this.menuOrbitAngle) * dist,
      );
      this.camera.lookAt(0, 2.2, 0);
      this.vfx.update(rawDt);
    }

    this.arenaBuilder.update(rawDt, this.simTime + this.menuOrbitAngle);

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
    this.rafId = requestAnimationFrame(this.loop);
  };

  private fixedStep(dt: number): void {
    this.simTime += dt;
    if (!this.isOnline) {
      this.timeRemainingSec -= dt;
    }

    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.85);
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
        adsHeld: frame.ads && !WEAPON_STATS[activeWId].isMelee,
      };

      stepCharacterPhysics(p.state, moveInput, this.world, dt);

      if (this.isOnline) {
        const seq = this.prediction.getNextSeq();
        this.prediction.record({ seq, dt, move: moveInput, yaw: p.state.yaw, pitch: p.state.pitch });
        this.netInputTimer += dt;
        if (this.netInputTimer >= 1 / 30 || frame.jump) {
          this.netInputTimer = 0;
          this.net.send({
            type: 'c:input',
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
          });
        }
      }

      if (p.state.lastLandingSpeed > 3.5) {
        this.weapons.addLandingDip(p.state.lastLandingSpeed);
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

    // Sync camera to player eye + tactile recoil roll punch.
    this.camera.position.set(p.state.pos.x, p.state.pos.y + p.state.eyeHeight, p.state.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = p.state.yaw;
    this.camera.rotation.x = p.state.pitch;
    this.camera.rotation.z = (p.state.sliding ? 0.045 : 0) + this.recoil.cameraRoll;

    const speedRatio = Math.min(1, Math.hypot(p.state.vel.x, p.state.vel.z) / 9.4);
    const fireRes = this.weapons.update(dt, this.simTime, {
      fireHeld: frame.fire,
      adsHeld: frame.ads,
      reloadPressed: frame.reload,
      inspectPressed: frame.inspect,
      switchTo: frame.weaponSwitch,
      speedRatio,
      isGrounded: p.state.grounded,
      isSprinting: p.state.sprinting,
      isSliding: p.state.sliding,
      yawDelta: frame.yawDelta,
      pitchDelta: frame.pitchDelta,
      alive: p.alive,
    });

    const adsBlend = this.weapons.getAdsBlend();
    const targetFov = THREE.MathUtils.lerp(
      p.state.sprinting || p.state.sliding ? SPRINT_FOV : BASE_FOV,
      ADS_FOV,
      adsBlend,
    );
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 14));
      this.camera.updateProjectionMatrix();
    }

    const eject = this.weapons.consumeEjectEvent();
    if (eject) {
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      const vel = right.multiplyScalar(2.4 + Math.random()).add(new THREE.Vector3(0, 2.2, 0));
      this.debris.spawnReloadPiece(eject.positionWorld, vel, eject.color);
    }

    if (fireRes && fireRes.fired) {
      const kickScale = adsBlend > 0.5 ? 0.65 : 1.0;
      const kick = this.recoil.registerShot(fireRes.weaponId, kickScale);
      p.state.pitch = THREE.MathUtils.clamp(p.state.pitch + kick.pitchRad, -Math.PI * 0.48, Math.PI * 0.48);
      p.state.yaw += kick.yawRad;

      this.bus.emit('shot', {
        weaponId: fireRes.weaponId,
        isPlayer: true,
        overclock: fireRes.overclock,
      });

      const fireSeq = this.nextFireSeq++;
      const eyeOrigin = this.camera.position.clone();
      const baseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

      if (this.isOnline) {
        if (fireRes.isMelee && fireRes.isHeavy) {
          p.state.vel.x += baseFwd.x * 5.2;
          p.state.vel.z += baseFwd.z * 5.2;
        }
        this.net.send({
          type: 'c:fire',
          fireSeq,
          weaponId: fireRes.weaponId,
          yaw: p.state.yaw,
          pitch: p.state.pitch,
          ads: adsBlend > 0.5,
          heavy: fireRes.isHeavy,
          shotServerTime: this.net.getEstimatedServerTime(),
        });
      } else {
        if (fireRes.isMelee) {
          if (fireRes.isHeavy) {
            p.state.vel.x += baseFwd.x * 5.2;
            p.state.vel.z += baseFwd.z * 5.2;
          }
          const meleeRes = this.entities.handlePlayerMelee(
            eyeOrigin,
            baseFwd,
            fireRes.range,
            fireRes.damage,
            this.world,
            this.debris,
            this.vfx,
          );
          if (meleeRes.hit && fireRes.isHeavy) {
            this.hitstopTimer = 0.036;
          }
        } else {
          this.vfx.flashMuzzle(fireRes.muzzleWorld, fireRes.tracerColor, baseFwd);
          const seed = createShotSeed(fireRes.weaponId, fireSeq, 0);
          const dirs = generatePelletDirections(
            { x: baseFwd.x, y: baseFwd.y, z: baseFwd.z },
            fireRes.spreadDeg,
            fireRes.pellets,
            seed,
          );
          for (const d of dirs) {
            this.entities.handlePlayerShotRay(
              eyeOrigin,
              new THREE.Vector3(d.x, d.y, d.z),
              fireRes.range,
              fireRes.damage,
              fireRes.headshotMult,
              fireRes.weaponId,
              fireRes.muzzleWorld,
              fireRes.tracerColor,
              this.world,
              this.debris,
              this.vfx,
            );
          }
        }
      }
    }

    if (this.isOnline) {
      this.remotes.update(dt);
      this.debris.update(dt, this.world, [], () => {});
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

      if (
        this.entities.redScore >= this.config.scoreLimit ||
        this.entities.blueScore >= this.config.scoreLimit ||
        this.timeRemainingSec <= 0
      ) {
        this.finishMatch();
      }
    }

    this.vfx.update(dt);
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

    // Project tactical nameplates (allies always within 28m, enemies when recently hit).
    const nameplates: WorldNameplate[] = [];
    const radarBlips: RadarBlip[] = [];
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
          const sp = this.projectToScreen(new THREE.Vector3(st.pos.x, st.pos.y + 2.25, st.pos.z));
          if (sp.visible) {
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
          const sp = this.projectToScreen(new THREE.Vector3(bot.state.pos.x, bot.state.pos.y + 2.25, bot.state.pos.z));
          if (sp.visible) {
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
      weaponName: activeWpn.displayName,
      ammo: activeState.ammo,
      maxAmmo: activeSlot.maxAmmo,
      reserveLabel: activeWpn.isMelee ? 'HOJA' : '∞',
      evolution: this.weapons.getEvolutionLevel(),
      cubes: this.weapons.getCubes(),
      nextEvoCubes: getNextEvoCubes(this.weapons.getCubes()),
      streak: p.streak,
      overclockCharges: activeState.overclockCharges,
      isAds: this.weapons.getAdsBlend() > 0.55,
      isSprinting: p.state.sprinting,
      isSliding: p.state.sliding,
      reload: this.weapons.getReloadHudState(),
      hitmarkerTimer: this.hitmarkerTimer,
      hitmarkerKind: this.hitmarkerKind,
      damageFlash: this.damageFlash,
      damageAngleRad: this.damageAngleRad,
      killBannerTimer: this.killBannerTimer,
      killBannerText: this.killBannerText,
      evoBannerTimer: this.evoBannerTimer,
      evoBannerText: this.evoBannerText,
      redScore: this.isOnline ? this.netRedScore : this.entities.redScore,
      blueScore: this.isOnline ? this.netBlueScore : this.entities.blueScore,
      scoreLimit: this.config.scoreLimit,
      timeRemainingSec: this.timeRemainingSec,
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
      pingMs: this.net.pingMs,
      damageNumbers,
      nameplates,
      scoreboardOpen: this.input.isTabHeld(),
      scoreboard,
    };
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    this.net.disconnect();
    this.input.dispose();
    this.palette.dispose();
    this.geomFactory.dispose();
    this.renderer?.dispose();
  }
}
