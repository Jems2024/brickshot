import { getMapMeta, MAP_CATALOG } from '../arena/ArenaBlueprint.ts';
import {
  isForcedLandscapeActive,
  mapClientPointInRectToLogical,
  mapPointerDeltaToLogical,
} from '../core/ViewportOrientation.ts';
import type {
  Difficulty,
  GameMode,
  GraphicsQuality,
  LoadoutPair,
  MapId,
  MatchConfig,
  MatchRule,
  MatchSummary,
  MenuPageId,
  RendererPreference,
  ScoreboardRow,
  TeamId,
  WeaponCategory,
  WeaponId,
} from '../core/Types.ts';
import {
  DEFAULT_LOADOUT,
  getMatchRuleLimits,
  type RoomSummary,
  sanitizeLoadoutPair,
} from '../shared/Protocol.ts';
import { ALL_WEAPON_IDS } from '../weapons/WeaponBlueprints.ts';
import { WEAPON_CATEGORIES, WEAPON_STATS } from '../weapons/WeaponStats.ts';
import {
  DEFAULT_USER_SETTINGS,
  loadUserSettings,
  resetUserSettings,
  saveUserSettings,
  type UserSettings,
} from './SettingsStore.ts';

const LOADOUT_STORAGE_KEY = 'brickshot_loadout_v2';
const QUALITY_STORAGE_KEY = 'brickshot_quality_v1';
const APP_VERSION = 'v1.4.0';

type SettingsTabId = 'graphics' | 'gameplay' | 'controls' | 'audio';

const WEAPON_DESCRIPTIONS: Record<WeaponId, string> = {
  snap9: 'Pistola modular compacta de rápida respuesta con compensador táctico celeste y cargador extendido.',
  eagle50: 'Pistola pesada de gran calibre con corredera metálica reforzada y altísimo impacto en media distancia.',
  arcBlaster: 'Subfusil táctico ágil con riel superior largo, empuñadura vertical y excelente cadencia.',
  brickP90: 'Subfusil bullpup compacto con cargador superior translúcido de 50 proyectiles para combate cercano.',
  brick8Rail: 'Fusil modular de medio alcance con alta cadencia y control de retroceso por bloques.',
  ak47: 'Fusil clásico de alto daño por impacto con bloques tono madera y cargador curvo naranja.',
  brickPump12: 'Escopeta de bombeo devastadora en corto alcance con corredera naranja y recarga cartucho a cartucho.',
  auto12: 'Escopeta automática con tambor masivo de 20 cartuchos diseñada para limpiar pasillos rápidamente.',
  boltAwp: 'Francotirador de cerrojo de precisión extrema con chasis verde oliva y mira telescópica modular.',
  block50Cal: 'Fusil antimaterial semiautomático con freno de boca de tres cámaras y máximo daño base.',
};

function categoryIconSvg(cat: WeaponCategory): string {
  switch (cat) {
    case 'pistol':
      return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 8h15l2 3H10l-1 8H5l1-7H3z"/></svg>';
    case 'smg':
      return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 9h17v4H13l-1 6H9l1-6H6l-2 4H2zM19 10h3v2h-3"/></svg>';
    case 'rifle':
      return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 10h22v2h-7l-2 6h-3l1-6H7l-3 5H1zM10 7h5v3h-5z"/></svg>';
    case 'shotgun':
      return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 10h20v3H8l-4 5H1v-3l3-2H2zM12 13h5v2h-5z"/></svg>';
    case 'sniper':
      return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 11h22v2H9l-4 5H2v-2l2-3H1zM8 7h8v2H8z"/></svg>';
  }
}

export function loadSavedQuality(): GraphicsQuality | null {
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'low' || raw === 'high' || raw === 'ultra') return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveQuality(q: GraphicsQuality): void {
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, q);
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function loadSavedLoadout(): LoadoutPair {
  try {
    const raw = localStorage.getItem(LOADOUT_STORAGE_KEY);
    if (!raw) return [...DEFAULT_LOADOUT];
    return sanitizeLoadoutPair(JSON.parse(raw));
  } catch {
    return [...DEFAULT_LOADOUT];
  }
}

function saveLoadout(pair: LoadoutPair): void {
  try {
    localStorage.setItem(LOADOUT_STORAGE_KEY, JSON.stringify(pair));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export interface OnlineLobbyCreateOptions {
  name: string;
  team: TeamId;
  mode: GameMode;
  matchRule: MatchRule;
  mapId: MapId;
  difficulty: Difficulty;
  fillBots: boolean;
  loadout: LoadoutPair;
}

export interface MenuCallbacks {
  onStart: (cfg: MatchConfig) => void;
  onResume: () => void;
  onSettingsChange: (cfg: MatchConfig) => void;
  onCreateOnlineRoom: (opts: OnlineLobbyCreateOptions) => void;
  onJoinOnlineRoom: (code: string, name: string, team: TeamId, loadout: LoadoutPair) => void;
  onRefreshRooms: () => void;
  onLeaveToMenu: () => void;
  onServerUrlChange?: (url: string) => void;
  initialServerUrl?: string;
  onPageChange?: (page: MenuPageId) => void;
  onTeamChange?: (team: TeamId) => void;
  onArsenalPreviewWeapon?: (id: WeaponId) => void;
  onLoadoutChange?: (pair: LoadoutPair) => void;
  onUserSettingsChange?: (settings: UserSettings) => void;
  onStageDrag?: (dx: number, dy: number) => void;
  onStageZoom?: (delta: number) => void;
  onStageRotateKey?: (deltaYaw: number) => void;
  onUiClick?: (accent?: boolean) => void;
  onMapPreview?: (mapId: MapId | null) => void;
}

export interface SummaryLeaderboardRow extends ScoreboardRow {
  points: number;
}

export function computeSummaryPoints(kills: number, cubes: number): number {
  return Math.max(0, Math.round(kills + Math.floor(Math.max(0, cubes) / 8)));
}

export function buildSummaryLeaderboard(
  rows: ScoreboardRow[],
  limit = 5,
): SummaryLeaderboardRow[] {
  return rows
    .map((r) => ({ ...r, points: computeSummaryPoints(r.kills, r.cubes) }))
    .sort((a, b) => b.points - a.points || b.kills - a.kills || a.deaths - b.deaths)
    .slice(0, Math.max(1, limit));
}

function escapeSummaryHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class MenuController {
  private root: HTMLElement;
  private config: MatchConfig;
  private settings: UserSettings;
  private page: MenuPageId = 'play';
  private settingsTab: SettingsTabId = 'graphics';
  private tab: 'local' | 'online' = 'local';
  private editingSlot: 0 | 1 = 0;
  private activeCategory: WeaponCategory = 'rifle';
  private previewWeaponId: WeaponId;
  private fillBots = true;
  private selectedRule: MatchRule | null = null;
  private ruleWarning = false;
  private mapPickerMode: 'local' | 'online' | null = null;
  private previewsPreloaded = false;
  private joinCode = '';
  private serverUrl = '';
  private rooms: RoomSummary[] = [];
  private lobbyError = '';
  private activeBackendLabel: 'WebGPU' | 'WebGL 2' = 'WebGPU';
  private wsConnected = false;
  private menuVisible = false;
  private savedFlashTimer: number | null = null;
  private copyLinkFeedback = false;

  private cbs: MenuCallbacks;

  private keyHandler = (e: KeyboardEvent): void => {
    if (!this.menuVisible) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'Escape' && this.mapPickerMode !== null) {
      e.preventDefault();
      this.cbs.onUiClick?.();
      this.mapPickerMode = null;
      this.cbs.onMapPreview?.(null);
      this.showStartMenu();
      return;
    }
    if (e.code === 'Escape' && this.page !== 'play') {
      e.preventDefault();
      this.cbs.onUiClick?.();
      this.setPage('play');
      return;
    }
    if (this.page === 'team') {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        if (this.config.playerTeam !== 'red') {
          this.selectTeam('red');
          this.syncTeamCardsUi();
        }
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        if (this.config.playerTeam !== 'blue') {
          this.selectTeam('blue');
          this.syncTeamCardsUi();
        }
      }
    }
  };

  constructor(root: HTMLElement, initialConfig: MatchConfig, callbacks: MenuCallbacks) {
    this.root = root;
    this.cbs = callbacks;
    this.settings = loadUserSettings();
    this.config = {
      ...initialConfig,
      matchRule: initialConfig.matchRule ?? 'kills',
      mapId: initialConfig.mapId ?? 'neonBlocks',
      ...getMatchRuleLimits(initialConfig.matchRule ?? 'kills'),
      playerTeam: initialConfig.playerTeam ?? this.settings.team,
      loadout: sanitizeLoadoutPair(initialConfig.loadout ?? loadSavedLoadout()),
      graphicsQuality: initialConfig.graphicsQuality ?? this.settings.graphicsQuality,
      autoFire: initialConfig.autoFire ?? this.settings.autoFire,
      sensitivity: initialConfig.sensitivity ?? this.settings.sensitivity,
      volume: initialConfig.volume ?? this.settings.masterVolume,
      fov: initialConfig.fov ?? this.settings.fov,
      invertY: initialConfig.invertY ?? this.settings.invertY,
      bloomEnabled: initialConfig.bloomEnabled ?? this.settings.bloomEnabled,
      floorReflections: initialConfig.floorReflections ?? this.settings.floorReflections,
      showFps: initialConfig.showFps ?? this.settings.showFps,
      showReticle: initialConfig.showReticle ?? this.settings.showReticle,
      sfxVolume: initialConfig.sfxVolume ?? this.settings.sfxVolume,
      uiVolume: initialConfig.uiVolume ?? this.settings.uiVolume,
      musicVolume: initialConfig.musicVolume ?? this.settings.musicVolume,
      sfxMuted: initialConfig.sfxMuted ?? this.settings.sfxMuted,
      musicMuted: initialConfig.musicMuted ?? this.settings.musicMuted,
      preferredRenderer: initialConfig.preferredRenderer ?? this.settings.preferredRenderer,
      nickname: initialConfig.nickname ?? this.settings.nickname,
    };
    this.settings.team = this.config.playerTeam;
    this.previewWeaponId = this.config.loadout[0];
    this.activeCategory = WEAPON_STATS[this.previewWeaponId].category;
    this.serverUrl = callbacks.initialServerUrl ?? '';

    const urlRoom = new URLSearchParams(window.location.search).get('room');
    if (urlRoom) {
      this.tab = 'online';
      this.joinCode = urlRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.keyHandler);
    }
  }

  getPage(): MenuPageId {
    return this.page;
  }

  setPage(page: MenuPageId): void {
    if (this.mapPickerMode !== null) {
      this.mapPickerMode = null;
      this.cbs.onMapPreview?.(null);
    }
    this.page = page;
    this.cbs.onPageChange?.(page);
    if (page === 'arsenal') {
      this.cbs.onArsenalPreviewWeapon?.(this.previewWeaponId);
    }
    this.showStartMenu();
  }

  setBackendStatus(backend: 'WebGPU' | 'WebGL 2', wsConnected: boolean): void {
    this.activeBackendLabel = backend;
    this.wsConnected = wsConnected;
    const chip = this.root.querySelector('#cm-status-text');
    if (chip) {
      chip.textContent = wsConnected ? '[WS] ONLINE' : `${backend.toUpperCase()} ACTIVO`;
    }
    const hw = this.root.querySelector('#cm-hw-status');
    if (hw) {
      hw.textContent = `${backend.toUpperCase()} ACTIVO`;
    }
  }

  setRooms(rooms: RoomSummary[]): void {
    this.rooms = rooms;
    const listEl = this.root.querySelector('#lobby-rooms-list');
    if (listEl) {
      listEl.innerHTML = this.renderRoomRows();
      this.bindRoomJoinButtons();
    }
  }

  setServerUrl(url: string): void {
    this.serverUrl = url;
    const input = this.root.querySelector('#lobby-server-url') as HTMLInputElement | null;
    if (input && input.value !== url) {
      input.value = url;
    }
  }

  setLobbyError(msg: string): void {
    this.lobbyError = msg;
    const errEl = this.root.querySelector('#lobby-error');
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.toggle('visible', Boolean(msg));
    }
  }

  setGraphicsQuality(q: GraphicsQuality): void {
    this.config.graphicsQuality = q;
    this.settings.graphicsQuality = q;
  }

  setAutoFire(enabled: boolean): void {
    this.config.autoFire = enabled;
    this.settings.autoFire = enabled;
  }

  hide(): void {
    if (this.mapPickerMode !== null) {
      this.mapPickerMode = null;
      this.cbs.onMapPreview?.(null);
    }
    this.menuVisible = false;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
  }

  private emitConfigSync(): void {
    this.config.graphicsQuality = this.settings.graphicsQuality;
    this.config.autoFire = this.settings.autoFire;
    this.config.sensitivity = this.settings.sensitivity;
    this.config.volume = this.settings.masterVolume;
    this.config.fov = this.settings.fov;
    this.config.invertY = this.settings.invertY;
    this.config.bloomEnabled = this.settings.bloomEnabled;
    this.config.floorReflections = this.settings.floorReflections;
    this.config.showFps = this.settings.showFps;
    this.config.showReticle = this.settings.showReticle;
    this.config.sfxVolume = this.settings.sfxVolume;
    this.config.uiVolume = this.settings.uiVolume;
    this.config.musicVolume = this.settings.musicVolume;
    this.config.sfxMuted = this.settings.sfxMuted;
    this.config.musicMuted = this.settings.musicMuted;
    this.config.preferredRenderer = this.settings.preferredRenderer;
    this.config.playerTeam = this.settings.team;
    this.config.nickname = this.settings.nickname;
    this.cbs.onUserSettingsChange?.({ ...this.settings });
    this.cbs.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
  }

  private selectTeam(team: TeamId): void {
    this.config.playerTeam = team;
    this.settings.team = team;
    saveUserSettings(this.settings);
    this.cbs.onTeamChange?.(team);
    this.emitConfigSync();
  }

  private selectWeaponForActiveSlot(id: WeaponId): void {
    const otherSlot: 0 | 1 = this.editingSlot === 0 ? 1 : 0;
    const cur: LoadoutPair = [this.config.loadout[0], this.config.loadout[1]];
    if (cur[otherSlot] === id) {
      cur[otherSlot] = cur[this.editingSlot];
      cur[this.editingSlot] = id;
    } else {
      cur[this.editingSlot] = id;
    }
    this.config.loadout = sanitizeLoadoutPair(cur);
    saveLoadout(this.config.loadout);
    this.cbs.onLoadoutChange?.([...this.config.loadout] as LoadoutPair);
    this.emitConfigSync();
  }

  private buildShareUrl(roomCode?: string): string {
    const params = new URLSearchParams();
    if (roomCode) params.set('room', roomCode);
    if (this.serverUrl) params.set('server', this.serverUrl);
    const qs = params.toString();
    return qs ? `${window.location.origin}/?${qs}` : `${window.location.origin}/`;
  }

  private renderTopbar(): string {
    const navItems: { id: MenuPageId; label: string }[] = [
      { id: 'play', label: 'JUGAR' },
      { id: 'team', label: 'EQUIPO' },
      { id: 'arsenal', label: 'ARSENAL' },
      { id: 'settings', label: 'AJUSTES' },
    ];
    const statusText = this.wsConnected
      ? '[WS] ONLINE'
      : `${this.activeBackendLabel.toUpperCase()} ACTIVO`;

    return `
      <header class="cm-topbar">
        <div class="cm-brand" data-nav="play">
          <span class="cm-logo-cube" aria-hidden="true"></span>
          <span class="cm-brand-text">BRICK<span class="cm-brand-accent">SHOT</span></span>
        </div>
        <nav class="cm-nav" aria-label="Menú principal">
          ${navItems
            .map(
              (item) => `
            <button type="button" class="cm-nav-btn ${this.page === item.id ? 'active' : ''}" data-nav="${item.id}">
              <span>${item.label}</span>
              ${this.page === item.id ? '<i class="cm-nav-dot"></i>' : ''}
            </button>`,
            )
            .join('')}
        </nav>
        <div class="cm-status">
          <span class="cm-user-pill">
            <i class="cm-dot ${this.wsConnected ? 'online' : ''}"></i>
            <span id="cm-status-text">${statusText}</span>
          </span>
          <span class="cm-user-name">${this.settings.nickname}</span>
          <span class="cm-ver">${APP_VERSION}</span>
        </div>
      </header>
    `;
  }

  private renderRoomRows(): string {
    if (this.rooms.length === 0) {
      return '<div class="room-empty">Sin salas activas. Crea una y comparte el link.</div>';
    }
    return this.rooms
      .map(
        (r) => `
        <div class="room-row">
          <div>
            <b style="color:#00f0ff">${r.roomCode}</b>
            <span class="room-meta">${r.mode === 'tdm' ? 'TDM' : 'SOLO'} · ${getMapMeta(r.mapId ?? 'neonBlocks').name} · ${r.matchRule === 'time' ? '3 MIN' : '50 KILLS'} · ${r.humans}J+${r.bots}B</span>
          </div>
          <button type="button" class="cm-chip active" data-join-code="${r.roomCode}">UNIRSE</button>
        </div>`,
      )
      .join('');
  }

  private bindRoomJoinButtons(): void {
    this.root.querySelectorAll('[data-join-code]').forEach((el) => {
      el.addEventListener('click', () => {
        this.cbs.onUiClick?.(true);
        const code = (el as HTMLElement).dataset.joinCode ?? '';
        this.cbs.onJoinOnlineRoom(
          code,
          this.settings.nickname,
          this.config.playerTeam,
          [...this.config.loadout] as LoadoutPair,
        );
      });
    });
  }

  private renderRulePicker(): string {
    const warn = this.ruleWarning && this.selectedRule === null;
    const reqTag =
      this.selectedRule === null
        ? '<span class="cm-rule-req">OBLIGATORIO</span>'
        : '';
    return `
      <div class="cm-field">
        <span class="cm-field-lbl">ELIGE TIPO DE PARTIDA${reqTag}</span>
        <div class="cm-rule-grid">
          <button type="button" class="cm-rule-card ${this.selectedRule === 'kills' ? 'active' : ''} ${warn ? 'needs-pick' : ''}" data-rule="kills">
            <span class="cm-rule-top">
              <span class="cm-rule-title">POR KILLS</span>
              <span class="cm-rule-badge">50</span>
            </span>
            <span class="cm-rule-sub">Primero en 50 bajas</span>
          </button>
          <button type="button" class="cm-rule-card ${this.selectedRule === 'time' ? 'active' : ''} ${warn ? 'needs-pick' : ''}" data-rule="time">
            <span class="cm-rule-top">
              <span class="cm-rule-title">POR TIEMPO</span>
              <span class="cm-rule-badge">3 MIN</span>
            </span>
            <span class="cm-rule-sub">Más bajas en 03:00</span>
          </button>
        </div>
        <div class="cm-rule-hint ${warn ? 'visible' : ''}" id="cm-rule-hint">Selecciona primero si quieres jugar por 50 Kills o por 3 Minutos.</div>
      </div>
    `;
  }

  private renderPlayPage(): string {
    const prim = WEAPON_STATS[this.config.loadout[0]];
    const sec = WEAPON_STATS[this.config.loadout[1]];
    const teamLabel = this.config.playerTeam === 'red' ? 'ROJO' : 'AZUL';
    const ruleSummary =
      this.selectedRule === 'time'
        ? '3 MIN'
        : this.selectedRule === 'kills'
          ? '50 KILLS'
          : 'ELIGE KILLS O TIEMPO';
    const playCtaLabel =
      this.selectedRule === 'time'
        ? '▶ JUGAR · 3 MINUTOS'
        : this.selectedRule === 'kills'
          ? '▶ JUGAR · 50 KILLS'
          : 'ELIGE KILLS O TIEMPO PARA JUGAR';

    const modeBody =
      this.tab === 'local'
        ? `
          <div class="cm-field">
            <span class="cm-field-lbl">DIFICULTAD</span>
            <div class="cm-seg-inline">
              <button type="button" class="cm-chip ${this.config.difficulty === 'easy' ? 'active' : ''}" data-diff="easy">FÁCIL</button>
              <button type="button" class="cm-chip ${this.config.difficulty === 'normal' ? 'active' : ''}" data-diff="normal">NORMAL</button>
              <button type="button" class="cm-chip ${this.config.difficulty === 'veteran' ? 'active' : ''}" data-diff="veteran">VETERANO</button>
            </div>
          </div>

          <div class="cm-field">
            <span class="cm-field-lbl">MODO</span>
            <div class="cm-seg-inline">
              <button type="button" class="cm-chip ${this.config.mode === 'tdm' ? 'active' : ''}" data-mode="tdm">EQUIPO VS EQUIPO</button>
              <button type="button" class="cm-chip ${this.config.mode === 'ffa' ? 'active' : ''}" data-mode="ffa">SOLO VS BOTS</button>
            </div>
          </div>

          ${this.renderRulePicker()}

          <div class="cm-summary-line">
            EQUIPO <b>${teamLabel}</b> · ${ruleSummary} · ${prim.displayName} / ${sec.displayName}
          </div>

          <button type="button" class="cm-btn-cta ${this.selectedRule === null ? 'locked' : ''}" id="btn-play">${playCtaLabel}</button>
        `
        : `
          <div class="cm-field-row">
            <input id="lobby-nick" class="cm-input" maxlength="16" value="${this.settings.nickname}" placeholder="Operador..." />
            <button type="button" class="cm-chip ${this.fillBots ? 'active' : ''}" id="btn-toggle-bots">${this.fillBots ? 'BOTS SÍ' : 'BOTS NO'}</button>
          </div>
          <div class="cm-seg-inline">
            <button type="button" class="cm-chip ${this.config.mode === 'tdm' ? 'active' : ''}" data-mode="tdm">TDM</button>
            <button type="button" class="cm-chip ${this.config.mode === 'ffa' ? 'active' : ''}" data-mode="ffa">SOLO</button>
            <button type="button" class="cm-chip ${this.config.difficulty === 'easy' ? 'active' : ''}" data-diff="easy">FÁCIL</button>
            <button type="button" class="cm-chip ${this.config.difficulty === 'normal' ? 'active' : ''}" data-diff="normal">NORM</button>
            <button type="button" class="cm-chip ${this.config.difficulty === 'veteran' ? 'active' : ''}" data-diff="veteran">VET</button>
          </div>
          ${this.renderRulePicker()}
          <div class="cm-online-actions">
            <button type="button" class="cm-btn-cta cm-btn-sm ${this.selectedRule === null ? 'locked' : ''}" id="btn-create-room">CREAR SALA</button>
            <input id="lobby-code" class="cm-input cm-code-input" maxlength="6" value="${this.joinCode}" placeholder="CÓDIGO" />
            <button type="button" class="cm-btn-ghost" id="btn-join-room">UNIRSE</button>
          </div>
          <div class="lobby-error ${this.lobbyError ? 'visible' : ''}" id="lobby-error">${this.lobbyError}</div>
          <details class="cm-details" ${this.serverUrl ? 'open' : ''}>
            <summary>SERVIDOR WS & LINK COMPARTIBLE</summary>
            <div class="cm-details-body">
              <input id="lobby-server-url" class="cm-input" value="${this.serverUrl}" placeholder="https://brickshot.onrender.com" />
              <button type="button" class="cm-btn-ghost cm-btn-full" id="btn-copy-lobby-link">${this.copyLinkFeedback ? '¡LINK COPIADO!' : 'COPIAR LINK SALA'}</button>
            </div>
          </details>
          <div class="cm-rooms-head">
            <span>SALAS ACTIVAS</span>
            <button type="button" class="cm-mini-btn" id="btn-refresh-rooms">ACTUALIZAR</button>
          </div>
          <div class="rooms-list cm-rooms-list" id="lobby-rooms-list">${this.renderRoomRows()}</div>
        `;

    return `
      <main class="cm-page cm-page-play">
        <section class="cm-glass cm-play-panel">
          <div class="cm-mode-tabs">
            <button type="button" class="cm-mode-tab ${this.tab === 'local' ? 'active' : ''}" id="tab-local">LOCAL (BOTS)</button>
            <button type="button" class="cm-mode-tab ${this.tab === 'online' ? 'active' : ''}" id="tab-online">MULTIJUGADOR ONLINE</button>
          </div>
          ${modeBody}
        </section>

        <div class="cm-play-shortcuts">
          <button type="button" class="cm-mini-link" data-nav="team">EQUIPO: <b class="${this.config.playerTeam === 'red' ? 't-red' : 't-blue'}">${teamLabel}</b></button>
          <button type="button" class="cm-mini-link" data-nav="arsenal">ARMAMENTO: <b>${prim.displayName} / ${sec.displayName}</b></button>
        </div>

        <div class="cm-hw-badge">
          <div><i class="cm-dot online"></i> <span id="cm-hw-status">${this.activeBackendLabel.toUpperCase()} ACTIVO</span></div>
          <small>${APP_VERSION} // 60 FPS</small>
        </div>
      </main>
    `;
  }

  private renderTeamPage(): string {
    const isRed = this.config.playerTeam === 'red';
    return `
      <main class="cm-page cm-page-team">
        <div class="cm-stage-title">SELECCIÓN DE EQUIPO</div>
        <div class="cm-stage-drag" id="cm-stage-drag" title="Arrastra para rotar o toca el otro equipo"></div>

        <div class="cm-team-cards">
          <button type="button" class="cm-team-card team-red ${isRed ? 'selected' : ''}" data-select-team="red" aria-pressed="${isRed}">
            <div class="cm-team-card-row">
              <span class="cm-team-dot"></span>
              <span class="cm-team-name">EQUIPO ROJO</span>
            </div>
            <div class="cm-team-sub">ASALTO TÁCTICO</div>
            <span class="cm-team-btn ${isRed ? 'equipped' : ''}">
              ${isRed ? '✓ EQUIPADO' : 'ELEGIR'}
            </span>
          </button>

          <button type="button" class="cm-team-card team-blue ${!isRed ? 'selected' : ''}" data-select-team="blue" aria-pressed="${!isRed}">
            <div class="cm-team-card-row">
              <span class="cm-team-dot"></span>
              <span class="cm-team-name">EQUIPO AZUL</span>
            </div>
            <div class="cm-team-sub">ASALTO TÁCTICO</div>
            <span class="cm-team-btn ${!isRed ? 'equipped' : ''}">
              ${!isRed ? '✓ EQUIPADO' : 'ELEGIR'}
            </span>
          </button>
        </div>

        <footer class="cm-stage-footer">
          <button type="button" class="cm-footer-key" data-nav="play"><kbd>ESC</kbd> VOLVER</button>
          <span class="cm-rotate-hint"><kbd>A</kbd> / <kbd>D</kbd> · TOCAR O ARRASTRAR</span>
          <span class="cm-footer-spacer"></span>
        </footer>
      </main>
    `;
  }

  private syncTeamCardsUi(): void {
    const isRed = this.config.playerTeam === 'red';
    this.root.querySelectorAll('[data-select-team]').forEach((el) => {
      const btn = el as HTMLElement;
      const team = btn.dataset.selectTeam as TeamId;
      const selected = team === (isRed ? 'red' : 'blue');
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
      const pill = btn.querySelector('.cm-team-btn');
      if (pill) {
        pill.classList.toggle('equipped', selected);
        pill.textContent = selected ? '✓ EQUIPADO' : 'ELEGIR';
      }
    });
  }

  private renderSegmentedBar(pct: number): string {
    const total = 10;
    const filled = Math.max(1, Math.min(total, Math.round((pct / 100) * total)));
    let html = '<div class="cm-seg-bar">';
    for (let i = 0; i < total; i++) {
      html += `<i class="${i < filled ? 'on' : ''}"></i>`;
    }
    return `${html}</div>`;
  }

  private renderArsenalPage(): string {
    const catTabs = WEAPON_CATEGORIES.map(
      (c) =>
        `<button type="button" class="cm-cat-pill ${this.activeCategory === c.id ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`,
    ).join('');

    const weaponsInCat = ALL_WEAPON_IDS.map((id) => WEAPON_STATS[id]).filter(
      (st) => st.category === this.activeCategory,
    );

    const listHtml = weaponsInCat
      .map((st) => {
        const slotIdx = this.config.loadout.indexOf(st.id);
        const isPreview = st.id === this.previewWeaponId;
        const badge =
          slotIdx === 0
            ? '<span class="cm-eq-badge">EQUIPADO · 1</span>'
            : slotIdx === 1
              ? '<span class="cm-eq-badge sec">EQUIPADO · 2</span>'
              : '';
        return `
          <button type="button" class="cm-wpn-item ${isPreview ? 'selected' : ''}" data-preview-wpn="${st.id}">
            <div class="cm-wpn-icon">${categoryIconSvg(st.category)}</div>
            <div class="cm-wpn-meta">
              <b>${st.displayName}</b>
              <small>${st.subtitle.toUpperCase()}</small>
            </div>
            ${badge}
          </button>`;
      })
      .join('');

    const st = WEAPON_STATS[this.previewWeaponId];
    const totalDmg = st.damage * st.pellets;
    const dmgPct = Math.min(100, Math.round((totalDmg / 150) * 100));
    const rpmPct = Math.min(100, Math.round((st.rpm / 900) * 100));
    const rngPct = Math.min(100, Math.round((st.range / 185) * 100));
    const magPct = Math.min(100, Math.round((st.magSize / 50) * 100));
    const dmgLabel = st.pellets > 1 ? `${st.damage}×${st.pellets}` : String(st.damage);
    const eqSlot = this.config.loadout.indexOf(st.id);
    const equipBtnLabel =
      eqSlot === this.editingSlot
        ? `✓ EQUIPADO EN RANURA ${this.editingSlot + 1}`
        : `EQUIPAR EN RANURA ${this.editingSlot + 1} →`;

    return `
      <main class="cm-page cm-page-arsenal">
        <aside class="cm-glass cm-arsenal-left">
          <div class="cm-cat-pills">${catTabs}</div>
          <div class="cm-slot-switch">
            <button type="button" class="cm-slot-btn ${this.editingSlot === 0 ? 'active' : ''}" data-edit-slot="0">
              <span>1</span> PRIMARIA
            </button>
            <button type="button" class="cm-slot-btn ${this.editingSlot === 1 ? 'active' : ''}" data-edit-slot="1">
              <span>2</span> SECUNDARIA
            </button>
          </div>
          <div class="cm-wpn-list">${listHtml}</div>
        </aside>

        <div class="cm-stage-drag" id="cm-stage-drag" title="Arrastra para rotar 360° · Rueda para zoom">
          <div class="cm-rot-badge">↻ 360° <span>ROTACIÓN</span></div>
        </div>

        <aside class="cm-glass cm-corners cm-arsenal-right">
          <div class="cm-arsenal-cat">${st.categoryLabel}</div>
          <div class="cm-arsenal-name">${st.displayName}</div>
          <div class="cm-arsenal-sub">${st.subtitle.toUpperCase()} · EVO NV. 1–4</div>

          <div class="cm-stat-row">
            <div><span>DAÑO</span><b>${dmgLabel}</b></div>
            ${this.renderSegmentedBar(dmgPct)}
          </div>
          <div class="cm-stat-row">
            <div><span>CADENCIA</span><b>${st.cadenceLabel}</b></div>
            ${this.renderSegmentedBar(rpmPct)}
          </div>
          <div class="cm-stat-row">
            <div><span>ALCANCE</span><b>${st.rangeLabel}</b></div>
            ${this.renderSegmentedBar(rngPct)}
          </div>
          <div class="cm-stat-row">
            <div><span>CARGADOR</span><b>${st.magSize}</b></div>
            ${this.renderSegmentedBar(magPct)}
          </div>

          <p class="cm-arsenal-desc">${WEAPON_DESCRIPTIONS[st.id]}</p>
          <button type="button" class="cm-btn-cta cm-btn-full" id="btn-equip-wpn">${equipBtnLabel}</button>
        </aside>
      </main>
    `;
  }

  private renderToggle(id: string, checked: boolean): string {
    return `
      <button type="button" class="cm-toggle ${checked ? 'on' : ''}" data-toggle="${id}" role="switch" aria-checked="${checked}">
        <span>${checked ? 'ON' : 'OFF'}</span>
        <i></i>
      </button>`;
  }

  private renderSettingsPage(): string {
    const s = this.settings;
    const rendererChanged = s.preferredRenderer !== (this.activeBackendLabel === 'WebGPU' ? 'webgpu' : 'webgl2');

    let bodyHtml = '';
    if (this.settingsTab === 'graphics') {
      bodyHtml = `
        <div class="cm-set-title">PANTALLA Y GRÁFICOS</div>
        <div class="cm-set-row">
          <span>CALIDAD GRÁFICA</span>
          <div class="cm-seg-inline">
            <button type="button" class="cm-chip ${s.graphicsQuality === 'low' ? 'active' : ''}" data-set-gfx="low">${s.graphicsQuality === 'low' ? '✓ ' : ''}BAJO</button>
            <button type="button" class="cm-chip ${s.graphicsQuality === 'high' ? 'active' : ''}" data-set-gfx="high">${s.graphicsQuality === 'high' ? '✓ ' : ''}MEDIO</button>
            <button type="button" class="cm-chip ${s.graphicsQuality === 'ultra' ? 'active' : ''}" data-set-gfx="ultra">${s.graphicsQuality === 'ultra' ? '✓ ' : ''}ALTO</button>
          </div>
        </div>
        <div class="cm-set-row">
          <span>RENDERIZADOR${rendererChanged ? ' <em class="cm-reload-hint">· recarga para aplicar</em>' : ''}</span>
          <div class="cm-seg-inline">
            <button type="button" class="cm-chip ${s.preferredRenderer === 'webgpu' ? 'active' : ''}" data-set-renderer="webgpu">WEBGPU</button>
            <button type="button" class="cm-chip ${s.preferredRenderer === 'webgl2' ? 'active' : ''}" data-set-renderer="webgl2">WEBGL2</button>
          </div>
        </div>
        <div class="cm-set-row"><span>BLOOM NEÓN</span>${this.renderToggle('bloomEnabled', s.bloomEnabled)}</div>
        <div class="cm-set-row"><span>REFLEJOS SUELO</span>${this.renderToggle('floorReflections', s.floorReflections)}</div>
        <div class="cm-set-row"><span>MOSTRAR FPS</span>${this.renderToggle('showFps', s.showFps)}</div>
      `;
    } else if (this.settingsTab === 'gameplay') {
      bodyHtml = `
        <div class="cm-set-title">JUGABILIDAD Y CÁMARA</div>
        <div class="cm-set-row">
          <span>CAMPO DE VISIÓN (FOV)</span>
          <div class="cm-slider-wrap">
            <input type="range" class="cm-slider" id="set-fov" min="70" max="110" step="1" value="${s.fov}" />
            <b id="set-fov-val">${s.fov}°</b>
          </div>
        </div>
        <div class="cm-set-row">
          <span>SENSIBILIDAD RATÓN</span>
          <div class="cm-slider-wrap">
            <input type="range" class="cm-slider" id="set-sens" min="0.3" max="3.0" step="0.1" value="${s.sensitivity}" />
            <b id="set-sens-val">${s.sensitivity.toFixed(1)}</b>
          </div>
        </div>
        <div class="cm-set-row"><span>INVERTIR EJE Y</span>${this.renderToggle('invertY', s.invertY)}</div>
        <div class="cm-set-row"><span>MOSTRAR RETÍCULO</span>${this.renderToggle('showReticle', s.showReticle)}</div>
        <div class="cm-set-row"><span>AUTO-DISPARO (MÓVIL)</span>${this.renderToggle('autoFire', s.autoFire)}</div>
      `;
    } else if (this.settingsTab === 'controls') {
      const binds = [
        ['WASD', 'Moverse'],
        ['Shift', 'Sprint táctico'],
        ['C / Ctrl', 'Agacharse / Slide'],
        ['Espacio', 'Saltar / Slide Cancel'],
        ['Clic Izq', 'Disparar'],
        ['Clic Der', 'Apuntar (ADS / Mira)'],
        ['R', 'Recargar arma'],
        ['1 / 2 / Q', 'Cambiar arma equipada'],
        ['F', 'Inspeccionar arma'],
        ['TAB / Esc', 'Marcador / Pausa'],
      ];
      bodyHtml = `
        <div class="cm-set-title">CONTROLES (PC Y MÓVIL)</div>
        <div class="cm-binds-grid">
          ${binds.map(([k, desc]) => `<div class="cm-bind-row"><kbd>${k}</kbd><span>${desc}</span></div>`).join('')}
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="cm-set-title">MEZCLA DE AUDIO</div>
        <div class="cm-set-row">
          <span>VOLUMEN GENERAL</span>
          <div class="cm-slider-wrap">
            <input type="range" class="cm-slider" id="set-master" min="0" max="1" step="0.05" value="${s.masterVolume}" />
            <b id="set-master-val">${Math.round(s.masterVolume * 100)}%</b>
          </div>
        </div>
        <div class="cm-set-row">
          <span>EFECTOS (SFX)</span>
          <div class="cm-slider-wrap cm-audio-ctrl${s.sfxMuted ? ' is-muted' : ''}">
            <input type="range" class="cm-slider" id="set-sfx" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
            <b id="set-sfx-val">${s.sfxMuted ? 'MUTE' : `${Math.round(s.sfxVolume * 100)}%`}</b>
            <button type="button" class="cm-mute-btn${s.sfxMuted ? ' active' : ''}" id="btn-mute-sfx" aria-pressed="${s.sfxMuted}" title="Silenciar efectos">${s.sfxMuted ? 'SILENCIADO' : 'SILENCIAR'}</button>
          </div>
        </div>
        <div class="cm-set-row">
          <span>SONIDO DE INTERFAZ</span>
          <div class="cm-slider-wrap">
            <input type="range" class="cm-slider" id="set-ui" min="0" max="1" step="0.05" value="${s.uiVolume}" />
            <b id="set-ui-val">${Math.round(s.uiVolume * 100)}%</b>
          </div>
        </div>
        <div class="cm-set-row">
          <span>MÚSICA</span>
          <div class="cm-slider-wrap cm-audio-ctrl${s.musicMuted ? ' is-muted' : ''}">
            <input type="range" class="cm-slider" id="set-music" min="0" max="1" step="0.05" value="${s.musicVolume}" />
            <b id="set-music-val">${s.musicMuted ? 'MUTE' : `${Math.round(s.musicVolume * 100)}%`}</b>
            <button type="button" class="cm-mute-btn${s.musicMuted ? ' active' : ''}" id="btn-mute-music" aria-pressed="${s.musicMuted}" title="Silenciar música">${s.musicMuted ? 'SILENCIADO' : 'SILENCIAR'}</button>
          </div>
        </div>
      `;
    }

    const tabs: { id: SettingsTabId; label: string }[] = [
      { id: 'graphics', label: 'GRÁFICOS' },
      { id: 'gameplay', label: 'JUGABILIDAD' },
      { id: 'controls', label: 'CONTROLES' },
      { id: 'audio', label: 'AUDIO' },
    ];

    return `
      <main class="cm-page cm-page-settings">
        <div class="cm-glass cm-corners cm-settings-card">
          <aside class="cm-set-nav">
            ${tabs
              .map(
                (t) =>
                  `<button type="button" class="cm-set-nav-btn ${this.settingsTab === t.id ? 'active' : ''}" data-set-tab="${t.id}">${t.label}</button>`,
              )
              .join('')}
          </aside>
          <section class="cm-set-body">
            ${bodyHtml}
            <div class="cm-set-actions">
              <button type="button" class="cm-btn-ghost" id="btn-set-reset">RESTABLECER</button>
              <button type="button" class="cm-btn-cta cm-btn-sm" id="btn-set-save">GUARDAR CAMBIOS</button>
            </div>
          </section>
        </div>
      </main>
    `;
  }

  private bindStageDragEvents(): void {
    const dragZone = this.root.querySelector('#cm-stage-drag') as HTMLElement | null;
    if (!dragZone) return;

    let dragging = false;
    let movedDist = 0;
    let lastX = 0;
    let lastY = 0;

    dragZone.addEventListener('pointerdown', (e) => {
      if (e.target !== dragZone) return;
      dragging = true;
      movedDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      dragZone.setPointerCapture(e.pointerId);
    });
    dragZone.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const rawDx = e.clientX - lastX;
      const rawDy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      const mapped = mapPointerDeltaToLogical(rawDx, rawDy, isForcedLandscapeActive());
      movedDist += Math.hypot(mapped.dx, mapped.dy);
      this.cbs.onStageDrag?.(mapped.dx, mapped.dy);
    });
    const end = (e: PointerEvent): void => {
      if (dragging && this.page === 'team' && movedDist < 8) {
        const rect = dragZone.getBoundingClientRect();
        const local = mapClientPointInRectToLogical(
          e.clientX,
          e.clientY,
          rect,
          isForcedLandscapeActive(),
        );
        const relX = local.x / Math.max(1, local.width);
        const tappedSide: TeamId | null = relX < 0.38 ? 'red' : relX > 0.62 ? 'blue' : null;
        if (tappedSide && tappedSide !== this.config.playerTeam) {
          this.selectTeam(tappedSide);
          this.syncTeamCardsUi();
        }
      }
      dragging = false;
    };
    dragZone.addEventListener('pointerup', end);
    dragZone.addEventListener('pointercancel', end);
    dragZone.addEventListener(
      'wheel',
      (e) => {
        if (this.page !== 'arsenal') return;
        e.preventDefault();
        this.cbs.onStageZoom?.(e.deltaY);
      },
      { passive: false },
    );
  }

  preloadMapPreviews(): void {
    if (this.previewsPreloaded || typeof Image === 'undefined') return;
    this.previewsPreloaded = true;
    for (const m of MAP_CATALOG) {
      const img = new Image();
      img.decoding = 'async';
      img.src = m.previewUrl;
    }
  }

  private getMapConfirmLabel(mapId: MapId): string {
    const mapMeta = getMapMeta(mapId);
    return this.mapPickerMode === 'online'
      ? `▶ CREAR SALA · ${mapMeta.name}`
      : `▶ JUGAR EN ${mapMeta.name}`;
  }

  private syncMapPickerSelection(picked: MapId): boolean {
    const panoNodes = Array.from(this.root.querySelectorAll('[data-pano-map]'));
    const confirmBtn = this.root.querySelector('#btn-map-confirm') as HTMLElement | null;
    if (panoNodes.length === 0 || !confirmBtn) return false;
    const canToggle = panoNodes.every((n) => typeof n.classList?.toggle === 'function');
    if (!canToggle) return false;

    for (const node of panoNodes) {
      const el = node as HTMLElement;
      el.classList.toggle('active', el.dataset.panoMap === picked);
    }
    this.root.querySelectorAll('[data-pick-map]').forEach((node) => {
      const el = node as HTMLElement;
      const selected = el.dataset.pickMap === picked;
      el.classList?.toggle?.('selected', selected);
      el.setAttribute?.('aria-pressed', String(selected));
      const stateEl = el.querySelector?.('.mp-state');
      if (stateEl) {
        stateEl.textContent = selected ? '✓ EN VISTA PREVIA' : 'VER MAPA';
      }
    });
    confirmBtn.textContent = this.getMapConfirmLabel(picked);
    return true;
  }

  private renderMapPicker(): string {
    const currentMap = this.config.mapId ?? 'neonBlocks';
    const ruleLabel = this.selectedRule === 'time' ? '3 MIN' : '50 KILLS';
    const modeLabel = this.mapPickerMode === 'online' ? 'ONLINE' : 'LOCAL';
    const confirmLabel = this.getMapConfirmLabel(currentMap);

    const panoLayersHtml = MAP_CATALOG.map(
      (m) => `
        <div class="mp-pano-layer mp-pano-${m.id} ${m.id === currentMap ? 'active' : ''}" data-pano-map="${m.id}">
          <div class="mp-pano-track">
            <img class="mp-pano-img" src="${m.previewUrl}" alt="" decoding="async" draggable="false" />
            <img class="mp-pano-img" src="${m.previewUrl}" alt="" decoding="async" draggable="false" />
          </div>
        </div>
      `,
    ).join('');

    const cardsHtml = MAP_CATALOG.map((m, idx) => {
      const selected = m.id === currentMap;
      return `
        <button type="button" class="mp-card ${selected ? 'selected' : ''}" data-pick-map="${m.id}" aria-pressed="${selected}">
          <div class="mp-card-top">
            <span class="mp-idx">0${idx + 1}</span>
            <span class="mp-tag">${m.tag}</span>
          </div>
          <div class="mp-name">${m.name}</div>
          <div class="mp-sub">${m.subtitle}</div>
          <div class="mp-state">${selected ? '✓ EN VISTA PREVIA' : 'VER MAPA'}</div>
        </button>
      `;
    }).join('');

    return `
      <div class="mp-shell" role="dialog" aria-label="Seleccionar mapa">
        <div class="mp-pano-stage" aria-hidden="true">
          ${panoLayersHtml}
          <div class="mp-pano-vignette"></div>
        </div>
        <header class="mp-top">
          <div class="mp-top-left">
            <span class="mp-kicker">BRICKSHOT // ESCENARIOS</span>
            <h1 class="mp-title">ELIGE EL MAPA</h1>
          </div>
          <div class="mp-pills">
            <span class="mp-pill">${modeLabel}</span>
            <span class="mp-pill mp-pill-accent">${ruleLabel}</span>
          </div>
        </header>

        <section class="mp-dock">
          <div class="mp-cards">${cardsHtml}</div>
          <footer class="mp-actions">
            <button type="button" class="mp-btn mp-btn-back" id="btn-map-back">← VOLVER</button>
            <button type="button" class="mp-btn mp-btn-play" id="btn-map-confirm">${confirmLabel}</button>
          </footer>
        </section>
      </div>
    `;
  }

  showStartMenu(): void {
    this.menuVisible = true;
    this.root.classList.remove('hidden');

    if (this.mapPickerMode !== null) {
      this.root.innerHTML = this.renderMapPicker();
      this.root.querySelectorAll('[data-pick-map]').forEach((el) => {
        el.addEventListener('click', () => {
          const picked = (el as HTMLElement).dataset.pickMap as MapId;
          this.cbs.onUiClick?.();
          this.config.mapId = picked;
          this.cbs.onMapPreview?.(picked);
          if (!this.syncMapPickerSelection(picked)) {
            this.showStartMenu();
          }
        });
      });
      this.root.querySelector('#btn-map-back')?.addEventListener('click', () => {
        this.cbs.onUiClick?.();
        this.mapPickerMode = null;
        this.cbs.onMapPreview?.(null);
        this.showStartMenu();
      });
      this.root.querySelector('#btn-map-confirm')?.addEventListener('click', () => {
        const mode = this.mapPickerMode;
        const rule: MatchRule = this.selectedRule ?? 'kills';
        const mapId: MapId = this.config.mapId ?? 'neonBlocks';
        this.cbs.onUiClick?.(true);
        // Clear mapPickerMode first so hide() does not reset the preview back to neonBlocks.
        this.mapPickerMode = null;
        if (mode === 'online') {
          saveUserSettings(this.settings);
          this.lobbyError = '';
          this.cbs.onCreateOnlineRoom({
            name: this.settings.nickname,
            team: this.config.playerTeam,
            mode: this.config.mode,
            matchRule: rule,
            mapId,
            difficulty: this.config.difficulty,
            fillBots: this.fillBots,
            loadout: [...this.config.loadout] as LoadoutPair,
          });
        } else {
          this.cbs.onStart({
            ...this.config,
            mapId,
            matchRule: rule,
            ...getMatchRuleLimits(rule),
            loadout: [...this.config.loadout] as LoadoutPair,
          });
        }
      });
      return;
    }

    let pageHtml = '';
    if (this.page === 'play') pageHtml = this.renderPlayPage();
    else if (this.page === 'team') pageHtml = this.renderTeamPage();
    else if (this.page === 'arsenal') pageHtml = this.renderArsenalPage();
    else pageHtml = this.renderSettingsPage();

    this.root.innerHTML = `
      <div class="cm-shell cm-bg-${this.page}">
        ${this.renderTopbar()}
        ${pageHtml}
      </div>
    `;

    // Global nav buttons
    this.root.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => {
        const next = (el as HTMLElement).dataset.nav as MenuPageId;
        this.cbs.onUiClick?.();
        this.setPage(next);
      });
    });

    if (this.page === 'play') {
      this.root.querySelector('#tab-local')?.addEventListener('click', () => {
        this.cbs.onUiClick?.();
        this.tab = 'local';
        this.lobbyError = '';
        this.showStartMenu();
      });
      this.root.querySelector('#tab-online')?.addEventListener('click', () => {
        this.cbs.onUiClick?.();
        this.tab = 'online';
        this.showStartMenu();
        this.cbs.onRefreshRooms();
      });

      this.root.querySelectorAll('[data-mode]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          this.config.mode = (el as HTMLElement).dataset.mode as GameMode;
          this.showStartMenu();
        });
      });

      this.root.querySelectorAll('[data-map]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          this.config.mapId = (el as HTMLElement).dataset.map as MapId;
          this.showStartMenu();
        });
      });

      this.root.querySelectorAll('[data-rule]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          const rule = ((el as HTMLElement).dataset.rule === 'time' ? 'time' : 'kills') as MatchRule;
          this.selectedRule = rule;
          this.ruleWarning = false;
          this.lobbyError = '';
          this.config.matchRule = rule;
          const limits = getMatchRuleLimits(rule);
          this.config.scoreLimit = limits.scoreLimit;
          this.config.timeLimitSec = limits.timeLimitSec;
          this.showStartMenu();
        });
      });

      this.root.querySelectorAll('[data-diff]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          this.config.difficulty = (el as HTMLElement).dataset.diff as Difficulty;
          this.showStartMenu();
        });
      });

      if (this.tab === 'local') {
        this.root.querySelector('#btn-play')?.addEventListener('click', () => {
          if (!this.selectedRule) {
            this.ruleWarning = true;
            this.cbs.onUiClick?.();
            this.showStartMenu();
            return;
          }
          this.cbs.onUiClick?.(true);
          this.mapPickerMode = 'local';
          this.cbs.onMapPreview?.(this.config.mapId ?? 'neonBlocks');
          this.showStartMenu();
        });
      } else {
        const nickInput = this.root.querySelector('#lobby-nick') as HTMLInputElement | null;
        nickInput?.addEventListener('input', () => {
          this.settings.nickname = nickInput.value.trim().slice(0, 16) || DEFAULT_USER_SETTINGS.nickname;
          this.config.nickname = this.settings.nickname;
        });

        const codeInput = this.root.querySelector('#lobby-code') as HTMLInputElement | null;
        codeInput?.addEventListener('input', () => {
          this.joinCode = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
          codeInput.value = this.joinCode;
        });

        const serverInput = this.root.querySelector('#lobby-server-url') as HTMLInputElement | null;
        const syncServerUrl = (): void => {
          if (!serverInput) return;
          this.serverUrl = serverInput.value.trim();
          this.cbs.onServerUrlChange?.(this.serverUrl);
        };
        serverInput?.addEventListener('change', syncServerUrl);
        serverInput?.addEventListener('blur', syncServerUrl);

        this.root.querySelector('#btn-copy-lobby-link')?.addEventListener('click', () => {
          syncServerUrl();
          this.cbs.onUiClick?.(true);
          navigator.clipboard?.writeText(this.buildShareUrl(this.joinCode || undefined)).catch(() => {});
          this.copyLinkFeedback = true;
          const btn = this.root.querySelector('#btn-copy-lobby-link');
          if (btn) btn.textContent = '¡LINK COPIADO!';
          window.setTimeout(() => { this.copyLinkFeedback = false; }, 1600);
        });

        this.root.querySelector('#btn-toggle-bots')?.addEventListener('click', () => {
          syncServerUrl();
          this.cbs.onUiClick?.();
          this.fillBots = !this.fillBots;
          this.showStartMenu();
        });

        this.root.querySelector('#btn-refresh-rooms')?.addEventListener('click', () => {
          syncServerUrl();
          this.cbs.onUiClick?.();
          this.cbs.onRefreshRooms();
        });

        this.root.querySelector('#btn-create-room')?.addEventListener('click', () => {
          syncServerUrl();
          if (!this.selectedRule) {
            this.ruleWarning = true;
            this.lobbyError = 'Selecciona primero si la sala es por 50 Kills o por 3 Minutos.';
            this.cbs.onUiClick?.();
            this.showStartMenu();
            return;
          }
          this.cbs.onUiClick?.(true);
          saveUserSettings(this.settings);
          this.lobbyError = '';
          this.mapPickerMode = 'online';
          this.cbs.onMapPreview?.(this.config.mapId ?? 'neonBlocks');
          this.showStartMenu();
        });

        this.root.querySelector('#btn-join-room')?.addEventListener('click', () => {
          syncServerUrl();
          if (this.joinCode.length < 4) {
            this.setLobbyError('Introduce un código válido de sala (6 caracteres).');
            return;
          }
          this.cbs.onUiClick?.(true);
          saveUserSettings(this.settings);
          this.lobbyError = '';
          this.cbs.onJoinOnlineRoom(
            this.joinCode,
            this.settings.nickname,
            this.config.playerTeam,
            [...this.config.loadout] as LoadoutPair,
          );
        });

        this.bindRoomJoinButtons();
      }
    } else if (this.page === 'team') {
      this.bindStageDragEvents();
      this.root.querySelectorAll('[data-select-team]').forEach((el) => {
        el.addEventListener('click', () => {
          const nextTeam = (el as HTMLElement).dataset.selectTeam as TeamId;
          if (nextTeam !== this.config.playerTeam) {
            this.selectTeam(nextTeam);
            this.syncTeamCardsUi();
          } else {
            this.cbs.onUiClick?.(true);
          }
        });
      });
    } else if (this.page === 'arsenal') {
      this.bindStageDragEvents();
      this.root.querySelectorAll('[data-cat]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          this.activeCategory = (el as HTMLElement).dataset.cat as WeaponCategory;
          const first = ALL_WEAPON_IDS.find((id) => WEAPON_STATS[id].category === this.activeCategory);
          if (first) {
            this.previewWeaponId = first;
            this.cbs.onArsenalPreviewWeapon?.(first);
          }
          this.showStartMenu();
        });
      });

      this.root.querySelectorAll('[data-edit-slot]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          const idx = Number((el as HTMLElement).dataset.editSlot) === 1 ? 1 : 0;
          this.editingSlot = idx;
          this.showStartMenu();
        });
      });

      this.root.querySelectorAll('[data-preview-wpn]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          const id = (el as HTMLElement).dataset.previewWpn as WeaponId;
          this.previewWeaponId = id;
          this.cbs.onArsenalPreviewWeapon?.(id);
          this.showStartMenu();
        });
      });

      this.root.querySelector('#btn-equip-wpn')?.addEventListener('click', () => {
        this.cbs.onUiClick?.(true);
        this.selectWeaponForActiveSlot(this.previewWeaponId);
        this.showStartMenu();
      });
    } else if (this.page === 'settings') {
      this.root.querySelectorAll('[data-set-tab]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          this.settingsTab = (el as HTMLElement).dataset.setTab as SettingsTabId;
          this.showStartMenu();
        });
      });

      this.root.querySelectorAll('[data-set-gfx]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          this.settings.graphicsQuality = (el as HTMLElement).dataset.setGfx as GraphicsQuality;
          this.settings.qualityUserSelected = true;
          this.emitConfigSync();
          this.showStartMenu();
        });
      });

      this.root.querySelectorAll('[data-set-renderer]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          this.settings.preferredRenderer = (el as HTMLElement).dataset.setRenderer as RendererPreference;
          this.emitConfigSync();
          this.showStartMenu();
        });
      });

      this.root.querySelectorAll('[data-toggle]').forEach((el) => {
        el.addEventListener('click', () => {
          this.cbs.onUiClick?.();
          const key = (el as HTMLElement).dataset.toggle as keyof UserSettings;
          if (typeof this.settings[key] === 'boolean') {
            (this.settings[key] as boolean) = !this.settings[key];
            this.emitConfigSync();
            this.showStartMenu();
          }
        });
      });

      const bindSlider = (id: string, valId: string, fmt: (v: number) => string, apply: (v: number) => void): void => {
        const input = this.root.querySelector(id) as HTMLInputElement | null;
        const valEl = this.root.querySelector(valId);
        if (!input || !valEl) return;
        input.addEventListener('input', () => {
          const v = parseFloat(input.value);
          valEl.textContent = fmt(v);
          apply(v);
          this.emitConfigSync();
        });
      };

      bindSlider('#set-fov', '#set-fov-val', (v) => `${Math.round(v)}°`, (v) => { this.settings.fov = Math.round(v); });
      bindSlider('#set-sens', '#set-sens-val', (v) => v.toFixed(1), (v) => { this.settings.sensitivity = v; });
      bindSlider('#set-master', '#set-master-val', (v) => `${Math.round(v * 100)}%`, (v) => { this.settings.masterVolume = v; saveUserSettings(this.settings); });
      bindSlider('#set-sfx', '#set-sfx-val', (v) => (this.settings.sfxMuted ? 'MUTE' : `${Math.round(v * 100)}%`), (v) => { this.settings.sfxVolume = v; if (v > 0 && this.settings.sfxMuted) { this.settings.sfxMuted = false; } saveUserSettings(this.settings); });
      bindSlider('#set-ui', '#set-ui-val', (v) => `${Math.round(v * 100)}%`, (v) => { this.settings.uiVolume = v; saveUserSettings(this.settings); });
      bindSlider('#set-music', '#set-music-val', (v) => (this.settings.musicMuted ? 'MUTE' : `${Math.round(v * 100)}%`), (v) => { this.settings.musicVolume = v; if (v > 0 && this.settings.musicMuted) { this.settings.musicMuted = false; } saveUserSettings(this.settings); });

      this.root.querySelector('#btn-mute-sfx')?.addEventListener('click', () => {
        this.settings.sfxMuted = !this.settings.sfxMuted;
        saveUserSettings(this.settings);
        this.emitConfigSync();
        this.cbs.onUiClick?.();
        this.showStartMenu();
      });

      this.root.querySelector('#btn-mute-music')?.addEventListener('click', () => {
        this.settings.musicMuted = !this.settings.musicMuted;
        saveUserSettings(this.settings);
        this.emitConfigSync();
        this.cbs.onUiClick?.();
        this.showStartMenu();
      });

      this.root.querySelector('#btn-set-reset')?.addEventListener('click', () => {
        this.cbs.onUiClick?.();
        const prevTeam = this.settings.team;
        const prevNick = this.settings.nickname;
        this.settings = { ...resetUserSettings(), team: prevTeam, nickname: prevNick };
        saveUserSettings(this.settings);
        this.emitConfigSync();
        this.showStartMenu();
      });

      this.root.querySelector('#btn-set-save')?.addEventListener('click', () => {
        this.cbs.onUiClick?.(true);
        saveUserSettings(this.settings);
        this.emitConfigSync();
        const btn = this.root.querySelector('#btn-set-save');
        if (btn) btn.textContent = '¡GUARDADO!';
        if (this.savedFlashTimer !== null) window.clearTimeout(this.savedFlashTimer);
        this.savedFlashTimer = window.setTimeout(() => {
          const b = this.root.querySelector('#btn-set-save');
          if (b) b.textContent = 'GUARDAR CAMBIOS';
        }, 1500);
      });
    }
  }

  showPauseMenu(onlineRoomCode: string | null = null): void {
    this.menuVisible = false;
    this.root.classList.remove('hidden');
    const shareBtn = onlineRoomCode
      ? `<button type="button" class="cm-btn-ghost cm-btn-full" id="btn-copy-room">COPIAR LINK SALA (${onlineRoomCode})</button>`
      : '';

    this.root.innerHTML = `
      <div class="cm-modal-scrim">
        <div class="cm-glass cm-corners cm-pause-card">
          <div class="cm-pause-head">
            <div class="cm-brand-text" style="font-size:28px">PAUSA</div>
            <span class="cm-tag">${onlineRoomCode ? `SALA ${onlineRoomCode}` : 'ESC'}</span>
          </div>

          <div class="cm-set-row">
            <span>SENSIBILIDAD</span>
            <div class="cm-slider-wrap">
              <input type="range" class="cm-slider" id="opt-sens" min="0.3" max="3.0" step="0.1" value="${this.settings.sensitivity}" />
              <b id="opt-sens-val">${this.settings.sensitivity.toFixed(1)}</b>
            </div>
          </div>
          <div class="cm-set-row">
            <span>VOLUMEN</span>
            <div class="cm-slider-wrap">
              <input type="range" class="cm-slider" id="opt-vol" min="0" max="1" step="0.05" value="${this.settings.masterVolume}" />
              <b id="opt-vol-val">${Math.round(this.settings.masterVolume * 100)}%</b>
            </div>
          </div>
          <div class="cm-set-row">
            <span>CALIDAD</span>
            <div class="cm-seg-inline">
              <button type="button" class="cm-chip ${this.settings.graphicsQuality === 'low' ? 'active' : ''}" data-gfx="low">BAJO</button>
              <button type="button" class="cm-chip ${this.settings.graphicsQuality === 'high' ? 'active' : ''}" data-gfx="high">MEDIO</button>
              <button type="button" class="cm-chip ${this.settings.graphicsQuality === 'ultra' ? 'active' : ''}" data-gfx="ultra">ALTO</button>
            </div>
          </div>
          <div class="cm-set-row">
            <span>AUTO-DISPARO (MÓVIL)</span>
            ${this.renderToggle('autoFire', this.settings.autoFire)}
          </div>

          ${shareBtn}

          <div class="cm-pause-actions">
            <button type="button" class="cm-btn-cta cm-btn-sm" id="btn-resume">SEGUIR</button>
            ${onlineRoomCode ? '' : '<button type="button" class="cm-btn-ghost" id="btn-restart">REINICIAR</button>'}
            <button type="button" class="cm-btn-ghost" id="btn-home">MENÚ</button>
          </div>
        </div>
      </div>
    `;

    const sensInput = this.root.querySelector('#opt-sens') as HTMLInputElement;
    const sensVal = this.root.querySelector('#opt-sens-val')!;
    sensInput.addEventListener('input', () => {
      this.settings.sensitivity = parseFloat(sensInput.value);
      sensVal.textContent = this.settings.sensitivity.toFixed(1);
      saveUserSettings(this.settings);
      this.emitConfigSync();
    });

    const volInput = this.root.querySelector('#opt-vol') as HTMLInputElement;
    const volVal = this.root.querySelector('#opt-vol-val')!;
    volInput.addEventListener('input', () => {
      this.settings.masterVolume = parseFloat(volInput.value);
      volVal.textContent = `${Math.round(this.settings.masterVolume * 100)}%`;
      saveUserSettings(this.settings);
      this.emitConfigSync();
    });

    this.root.querySelectorAll('[data-gfx]').forEach((el) => {
      el.addEventListener('click', () => {
        this.settings.graphicsQuality = (el as HTMLElement).dataset.gfx as GraphicsQuality;
        this.settings.qualityUserSelected = true;
        saveUserSettings(this.settings);
        this.emitConfigSync();
        this.showPauseMenu(onlineRoomCode);
      });
    });

    this.root.querySelector('[data-toggle="autoFire"]')?.addEventListener('click', () => {
      this.settings.autoFire = !this.settings.autoFire;
      saveUserSettings(this.settings);
      this.emitConfigSync();
      this.showPauseMenu(onlineRoomCode);
    });

    const copyBtn = this.root.querySelector('#btn-copy-room') as HTMLButtonElement | null;
    if (copyBtn && onlineRoomCode) {
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(this.buildShareUrl(onlineRoomCode)).catch(() => {});
        copyBtn.textContent = `¡LINK COPIADO! ${onlineRoomCode}`;
      });
    }

    this.root.querySelector('#btn-resume')?.addEventListener('click', () => this.cbs.onResume());
    this.root.querySelector('#btn-restart')?.addEventListener('click', () =>
      this.cbs.onStart({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair }),
    );
    this.root.querySelector('#btn-home')?.addEventListener('click', () => {
      this.cbs.onLeaveToMenu();
      this.page = 'play';
      this.cbs.onPageChange?.('play');
      this.showStartMenu();
    });
  }

  showMatchSummary(summary: MatchSummary): void {
    this.menuVisible = false;
    this.root.classList.remove('hidden');

    const isDraw = summary.winnerTeam === 'draw';
    const isWin = !isDraw && summary.won;
    const outcomeClass = isDraw ? 'ms-draw' : isWin ? 'ms-win' : 'ms-loss';
    const redWon = !isDraw && (summary.winnerTeam === 'red' || summary.redScore > summary.blueScore);
    const blueWon = !isDraw && (summary.winnerTeam === 'blue' || summary.blueScore > summary.redScore);
    const mapLabel = (summary.mapName ?? 'NEON BLOCKS').toUpperCase();

    const fallbackRows: ScoreboardRow[] = [
      {
        id: 'local',
        name: this.settings.nickname?.trim() || 'JUGADOR_01',
        team: summary.playerTeam,
        kills: summary.kills,
        deaths: summary.deaths,
        cubes: summary.cubesCollected,
        pingMs: 0,
        isBot: false,
        isLocal: true,
      },
    ];
    const leaderboard = buildSummaryLeaderboard(
      summary.scoreboard && summary.scoreboard.length > 0 ? summary.scoreboard : fallbackRows,
      5,
    );

    const rowsHtml = leaderboard
      .map((row, idx) => {
        const cleanName = row.name.trim() || 'JUGADOR';
        const showYou = row.isLocal && !cleanName.includes('(TÚ)');
        const rowClass = [
          'ms-board-row',
          idx === 0 ? 'is-top' : '',
          row.isLocal ? 'is-local' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `
          <div class="${rowClass}">
            <div class="ms-board-player">
              <span class="ms-board-rank">${idx + 1}.</span>
              <span class="ms-board-name">${escapeSummaryHtml(cleanName)}${showYou ? ' <span class="ms-you">(TÚ)</span>' : ''}</span>
            </div>
            <div class="ms-board-kd">${row.kills} BAJAS / ${row.deaths} MUERTES</div>
            <div class="ms-board-score">
              <span class="ms-board-cubes">${row.cubes} CUBOS</span>
              <span class="ms-board-dot">•</span>
              <span class="ms-board-pts">${row.points} PTS</span>
            </div>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="cm-modal-scrim ms-scrim">
        <div class="ms-scrim-tag">BRICKSHOT // RESUMEN DE PARTIDA</div>
        <div class="ms-card ${outcomeClass}" role="dialog" aria-modal="true" aria-label="${escapeSummaryHtml(summary.winnerText)}">
          <span class="ms-corner ms-corner-tl" aria-hidden="true"></span>
          <span class="ms-corner ms-corner-tr" aria-hidden="true"></span>
          <span class="ms-corner ms-corner-bl" aria-hidden="true"></span>
          <span class="ms-corner ms-corner-br" aria-hidden="true"></span>

          <header class="ms-header">
            <h1 class="ms-title">${escapeSummaryHtml(summary.winnerText)}</h1>
            <div class="ms-subtitle">PARTIDA FINALIZADA • ${escapeSummaryHtml(mapLabel)}</div>
          </header>

          <section class="ms-teams-bar" aria-label="Marcador de equipos">
            <div class="ms-team-box ms-team-red${redWon ? ' is-winner' : ''}">
              ${redWon ? '<span class="ms-winner-pill ms-winner-red">GANADOR</span>' : ''}
              <span class="ms-team-name">EQUIPO ROJO</span>
              <span class="ms-team-score"><span class="ms-bracket">[</span> ${summary.redScore} <span class="ms-bracket">]</span></span>
            </div>
            <div class="ms-vs" aria-hidden="true">VS</div>
            <div class="ms-team-box ms-team-blue${blueWon ? ' is-winner' : ''}">
              ${blueWon ? '<span class="ms-winner-pill ms-winner-blue">GANADOR</span>' : ''}
              <span class="ms-team-score"><span class="ms-bracket">[</span> ${summary.blueScore} <span class="ms-bracket">]</span></span>
              <span class="ms-team-name">EQUIPO AZUL</span>
            </div>
          </section>

          <section class="ms-stats-grid" aria-label="Estadísticas personales">
            <div class="ms-stat-card">
              <svg class="ms-stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="12" cy="12" r="7.5" />
                <circle cx="12" cy="12" r="2.2" />
                <path d="M12 2.2v4M12 17.8v4M2.2 12h4M17.8 12h4" />
              </svg>
              <div class="ms-stat-num">${summary.kills}</div>
              <div class="ms-stat-lbl">BAJAS</div>
            </div>
            <div class="ms-stat-card">
              <svg class="ms-stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M12 3a7 7 0 0 0-7 7c0 2.7 1.5 4.4 2.8 5.2V18a1.5 1.5 0 0 0 1.5 1.5h5.4A1.5 1.5 0 0 0 16.2 18v-2.8C17.5 14.4 19 12.7 19 10a7 7 0 0 0-7-7Z" />
                <circle cx="9.2" cy="10.8" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="14.8" cy="10.8" r="1.4" fill="currentColor" stroke="none" />
                <path d="M10.5 16v2M13.5 16v2" />
              </svg>
              <div class="ms-stat-num">${summary.deaths}</div>
              <div class="ms-stat-lbl">MUERTES</div>
            </div>
            <div class="ms-stat-card">
              <svg class="ms-stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M12 3 4.2 7.5v9L12 21l7.8-4.5v-9L12 3Z" fill="currentColor" fill-opacity="0.22" />
                <path d="M12 12 4.2 7.5M12 12l7.8-4.5M12 12v9" />
              </svg>
              <div class="ms-stat-num">${summary.cubesCollected}</div>
              <div class="ms-stat-lbl">CUBOS</div>
            </div>
            <div class="ms-stat-card">
              <svg class="ms-stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M12.6 2.8c.4 3.4-2.1 5.2-3.4 6.9a5.8 5.8 0 1 0 9.6 4.4c0-2.5-1.5-5.1-3.3-6.4-.3 1.4-1.1 2.2-2.1 2.4.7-2.2.8-5.1-.8-7.3Z" fill="currentColor" fill-opacity="0.28" />
              </svg>
              <div class="ms-stat-num">${summary.maxStreak}</div>
              <div class="ms-stat-lbl">RACHA MÁX</div>
            </div>
          </section>

          <section class="ms-board" aria-label="Marcador final">
            <div class="ms-board-title">MARCADOR</div>
            <div class="ms-board-list">${rowsHtml}</div>
          </section>

          <footer class="ms-actions">
            <button type="button" class="ms-btn ms-btn-secondary" id="btn-home">MENÚ</button>
            <button type="button" class="ms-btn ms-btn-primary" id="btn-rematch">¡OTRA PARTIDA!</button>
          </footer>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-rematch')?.addEventListener('click', () => {
      this.cbs.onUiClick?.(true);
      this.cbs.onStart({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
    });
    this.root.querySelector('#btn-home')?.addEventListener('click', () => {
      this.cbs.onUiClick?.();
      this.cbs.onLeaveToMenu();
      this.page = 'play';
      this.cbs.onPageChange?.('play');
      this.showStartMenu();
    });
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.keyHandler);
    }
    if (this.savedFlashTimer !== null) {
      window.clearTimeout(this.savedFlashTimer);
      this.savedFlashTimer = null;
    }
  }
}
