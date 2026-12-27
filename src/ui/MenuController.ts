import type {
  Difficulty,
  GameMode,
  GraphicsQuality,
  LoadoutPair,
  MatchConfig,
  MatchSummary,
  TeamId,
  WeaponCategory,
  WeaponId,
} from '../core/Types.ts';
import { DEFAULT_LOADOUT, type RoomSummary, sanitizeLoadoutPair } from '../shared/Protocol.ts';
import { ALL_WEAPON_IDS } from '../weapons/WeaponBlueprints.ts';
import { WEAPON_CATEGORIES, WEAPON_STATS } from '../weapons/WeaponStats.ts';
import { loadAutoFirePref, saveAutoFirePref } from './MobileControls.ts';

const LOADOUT_STORAGE_KEY = 'brickshot_loadout_v2';
const QUALITY_STORAGE_KEY = 'brickshot_quality_v1';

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
  difficulty: Difficulty;
  fillBots: boolean;
  loadout: LoadoutPair;
}

export class MenuController {
  private root: HTMLElement;
  private config: MatchConfig;
  private tab: 'local' | 'online' = 'local';
  private editingSlot: 0 | 1 = 0;
  private activeCategory: WeaponCategory = 'rifle';
  private nickname = 'OPERADOR';
  private fillBots = true;
  private joinCode = '';
  private serverUrl = '';
  private rooms: RoomSummary[] = [];
  private lobbyError = '';

  private onStart: (cfg: MatchConfig) => void;
  private onResume: () => void;
  private onSettingsChange: (cfg: MatchConfig) => void;
  private onCreateOnlineRoom: (opts: OnlineLobbyCreateOptions) => void;
  private onJoinOnlineRoom: (code: string, name: string, team: TeamId, loadout: LoadoutPair) => void;
  private onRefreshRooms: () => void;
  private onLeaveToMenu: () => void;
  private onServerUrlChange?: (url: string) => void;

  constructor(
    root: HTMLElement,
    initialConfig: MatchConfig,
    callbacks: {
      onStart: (cfg: MatchConfig) => void;
      onResume: () => void;
      onSettingsChange: (cfg: MatchConfig) => void;
      onCreateOnlineRoom: (opts: OnlineLobbyCreateOptions) => void;
      onJoinOnlineRoom: (code: string, name: string, team: TeamId, loadout: LoadoutPair) => void;
      onRefreshRooms: () => void;
      onLeaveToMenu: () => void;
      onServerUrlChange?: (url: string) => void;
      initialServerUrl?: string;
    },
  ) {
    this.root = root;
    this.config = {
      ...initialConfig,
      loadout: sanitizeLoadoutPair(initialConfig.loadout ?? loadSavedLoadout()),
      autoFire: initialConfig.autoFire ?? loadAutoFirePref(),
    };
    this.activeCategory = WEAPON_STATS[this.config.loadout[0]].category;
    this.onStart = callbacks.onStart;
    this.onResume = callbacks.onResume;
    this.onSettingsChange = callbacks.onSettingsChange;
    this.onCreateOnlineRoom = callbacks.onCreateOnlineRoom;
    this.onJoinOnlineRoom = callbacks.onJoinOnlineRoom;
    this.onRefreshRooms = callbacks.onRefreshRooms;
    this.onLeaveToMenu = callbacks.onLeaveToMenu;
    this.onServerUrlChange = callbacks.onServerUrlChange;
    this.serverUrl = callbacks.initialServerUrl ?? '';

    const urlRoom = new URLSearchParams(window.location.search).get('room');
    if (urlRoom) {
      this.tab = 'online';
      this.joinCode = urlRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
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
  }

  setAutoFire(enabled: boolean): void {
    this.config.autoFire = enabled;
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
  }

  private selectWeaponForActiveSlot(id: WeaponId): void {
    const otherSlot: 0 | 1 = this.editingSlot === 0 ? 1 : 0;
    const cur: LoadoutPair = [this.config.loadout[0], this.config.loadout[1]];
    if (cur[otherSlot] === id) {
      // Swap so player always carries exactly 2 distinct weapons.
      cur[otherSlot] = cur[this.editingSlot];
      cur[this.editingSlot] = id;
    } else {
      cur[this.editingSlot] = id;
    }
    this.config.loadout = sanitizeLoadoutPair(cur);
    saveLoadout(this.config.loadout);
    this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
  }

  private renderRoomRows(): string {
    if (this.rooms.length === 0) {
      return '<div class="room-empty">No hay salas activas. Crea una y comparte el código.</div>';
    }
    return this.rooms
      .map(
        (r) => `
        <div class="room-row">
          <div>
            <b style="color:#00f2fe">${r.roomCode}</b>
            <span class="room-meta">${r.mode === 'tdm' ? 'TDM' : 'SOLO'} · ${r.difficulty.toUpperCase()} · ${r.humans}J + ${r.bots}B</span>
          </div>
          <button class="seg-btn active" data-join-code="${r.roomCode}" style="flex:0 0 auto;padding:5px 12px">UNIRSE</button>
        </div>`,
      )
      .join('');
  }

  private bindRoomJoinButtons(): void {
    this.root.querySelectorAll('[data-join-code]').forEach((el) => {
      el.addEventListener('click', () => {
        const code = (el as HTMLElement).dataset.joinCode ?? '';
        this.onJoinOnlineRoom(code, this.nickname, this.config.playerTeam, [...this.config.loadout] as LoadoutPair);
      });
    });
  }

  private renderLoadoutSection(): string {
    const primary = WEAPON_STATS[this.config.loadout[0]];
    const secondary = WEAPON_STATS[this.config.loadout[1]];

    const catTabs = WEAPON_CATEGORIES.map(
      (c) =>
        `<button type="button" class="lo-cat-btn ${this.activeCategory === c.id ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`,
    ).join('');

    const cards = ALL_WEAPON_IDS.map((id) => WEAPON_STATS[id])
      .filter((st) => st.category === this.activeCategory)
      .map((st) => {
        const slotIdx = this.config.loadout.indexOf(st.id);
        const equippedBadge =
          slotIdx === 0
            ? '<span class="lo-eq-badge s1">1 · PRIM</span>'
            : slotIdx === 1
              ? '<span class="lo-eq-badge s2">2 · SEC</span>'
              : '';
        const totalDmg = st.damage * st.pellets;
        const dmgPct = Math.min(100, Math.round((totalDmg / 150) * 100));
        const rpmPct = Math.min(100, Math.round((st.rpm / 900) * 100));
        const rngPct = Math.min(100, Math.round((st.range / 185) * 100));
        const magPct = Math.min(100, Math.round((st.magSize / 50) * 100));
        const dmgLabel = st.pellets > 1 ? `${st.damage}×${st.pellets}` : String(st.damage);

        return `
          <button type="button" class="lo-wpn-card ${slotIdx >= 0 ? 'equipped' : ''}" data-pick-wpn="${st.id}">
            <div class="lo-wpn-head">
              <div>
                <div class="lo-wpn-name">${st.displayName}</div>
                <div class="lo-wpn-sub">${st.subtitle}</div>
              </div>
              ${equippedBadge}
            </div>
            <div class="lo-stats">
              <div class="lo-stat"><span>DAÑO ${dmgLabel}</span><div class="lo-bar"><i style="width:${dmgPct}%"></i></div></div>
              <div class="lo-stat"><span>CAD ${st.cadenceLabel}</span><div class="lo-bar"><i style="width:${rpmPct}%"></i></div></div>
              <div class="lo-stat"><span>ALC ${st.rangeLabel}</span><div class="lo-bar"><i style="width:${rngPct}%"></i></div></div>
              <div class="lo-stat"><span>CARG ${st.magSize}/${st.magSize}</span><div class="lo-bar"><i style="width:${magPct}%"></i></div></div>
            </div>
          </button>`;
      })
      .join('');

    return `
      <div class="menu-group loadout-section">
        <div class="lo-header-row">
          <div class="menu-label">ARMAMENTO · ELIGE SOLO 2 ARMAS</div>
          <span class="lo-hint">Pulsa ranura 1 o 2 y elige un arma</span>
        </div>

        <div class="lo-slots-row">
          <button type="button" class="lo-slot-card ${this.editingSlot === 0 ? 'active' : ''}" data-edit-slot="0">
            <span class="lo-slot-num">1</span>
            <div class="lo-slot-meta">
              <small>PRIMARIA</small>
              <b>${primary.displayName}</b>
            </div>
            <span class="lo-slot-cat">${primary.categoryLabel}</span>
          </button>
          <button type="button" class="lo-slot-card ${this.editingSlot === 1 ? 'active' : ''}" data-edit-slot="1">
            <span class="lo-slot-num">2</span>
            <div class="lo-slot-meta">
              <small>SECUNDARIA</small>
              <b>${secondary.displayName}</b>
            </div>
            <span class="lo-slot-cat">${secondary.categoryLabel}</span>
          </button>
        </div>

        <div class="lo-cat-row">${catTabs}</div>
        <div class="lo-wpn-grid">${cards}</div>
      </div>
    `;
  }

  showStartMenu(): void {
    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-backdrop">
        <div class="menu-card menu-card-wide">
          <div class="brand-row">
            <div>
              <div class="brand-title">BRICKSHOT</div>
              <div class="brand-sub">Cyber-Voxel FPS · Arsenal Modular 10 Armas</div>
            </div>
            <div class="phase-badge">2 ARMAS · WEBGPU</div>
          </div>

          <div class="seg-row">
            <button class="seg-btn ${this.tab === 'local' ? 'active' : ''}" id="tab-local">LOCAL (BOTS)</button>
            <button class="seg-btn ${this.tab === 'online' ? 'active' : ''}" id="tab-online">MULTIJUGADOR ONLINE</button>
          </div>

          ${this.renderLoadoutSection()}

          ${this.tab === 'local' ? this.renderLocalBody() : this.renderOnlineBody()}

          <div class="controls-bar">
            <span><b>WASD</b> Moverse</span>
            <span><b>Shift</b> Sprint</span>
            <span><b>C / Ctrl</b> Slide</span>
            <span><b>Espacio</b> Saltar</span>
            <span><b>Clic Izq</b> Disparar</span>
            <span><b>Clic Der</b> ADS / Mira</span>
            <span><b>R</b> Recargar</span>
            <span><b>1 / 2 / Q</b> Cambiar arma</span>
            <span><b>F</b> Inspeccionar</span>
            <span><b>TAB</b> Marcador</span>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#tab-local')!.addEventListener('click', () => {
      this.tab = 'local';
      this.lobbyError = '';
      this.showStartMenu();
    });
    this.root.querySelector('#tab-online')!.addEventListener('click', () => {
      this.tab = 'online';
      this.showStartMenu();
      this.onRefreshRooms();
    });

    this.root.querySelectorAll('[data-edit-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number((el as HTMLElement).dataset.editSlot) === 1 ? 1 : 0;
        this.editingSlot = idx;
        this.activeCategory = WEAPON_STATS[this.config.loadout[idx]].category;
        this.showStartMenu();
      });
    });

    this.root.querySelectorAll('[data-cat]').forEach((el) => {
      el.addEventListener('click', () => {
        this.activeCategory = (el as HTMLElement).dataset.cat as WeaponCategory;
        this.showStartMenu();
      });
    });

    this.root.querySelectorAll('[data-pick-wpn]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.pickWpn as WeaponId;
        this.selectWeaponForActiveSlot(id);
        this.showStartMenu();
      });
    });

    this.root.querySelectorAll('[data-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        this.config.mode = (el as HTMLElement).dataset.mode as GameMode;
        this.showStartMenu();
      });
    });

    this.root.querySelectorAll('[data-diff]').forEach((el) => {
      el.addEventListener('click', () => {
        this.config.difficulty = (el as HTMLElement).dataset.diff as Difficulty;
        this.showStartMenu();
      });
    });

    this.root.querySelectorAll('[data-team]').forEach((el) => {
      el.addEventListener('click', () => {
        this.config.playerTeam = (el as HTMLElement).dataset.team as TeamId;
        this.showStartMenu();
      });
    });

    this.root.querySelectorAll('[data-gfx]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = (el as HTMLElement).dataset.gfx as GraphicsQuality;
        this.config.graphicsQuality = q;
        saveQuality(q);
        this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
        this.showStartMenu();
      });
    });

    this.root.querySelectorAll('[data-autofire]').forEach((el) => {
      el.addEventListener('click', () => {
        const enabled = (el as HTMLElement).dataset.autofire === '1';
        this.config.autoFire = enabled;
        saveAutoFirePref(enabled);
        this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
        this.showStartMenu();
      });
    });

    const sensInput = this.root.querySelector('#opt-sens') as HTMLInputElement | null;
    const sensVal = this.root.querySelector('#opt-sens-val');
    if (sensInput && sensVal) {
      sensInput.addEventListener('input', () => {
        this.config.sensitivity = parseFloat(sensInput.value);
        sensVal.textContent = this.config.sensitivity.toFixed(1);
        this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
      });
    }

    const volInput = this.root.querySelector('#opt-vol') as HTMLInputElement | null;
    const volVal = this.root.querySelector('#opt-vol-val');
    if (volInput && volVal) {
      volInput.addEventListener('input', () => {
        this.config.volume = parseFloat(volInput.value);
        volVal.textContent = `${Math.round(this.config.volume * 100)}%`;
        this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
      });
    }

    if (this.tab === 'local') {
      this.root.querySelector('#btn-play')!.addEventListener('click', () => {
        this.onStart({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
      });
    } else {
      const nickInput = this.root.querySelector('#lobby-nick') as HTMLInputElement;
      nickInput.addEventListener('input', () => { this.nickname = nickInput.value; });

      const codeInput = this.root.querySelector('#lobby-code') as HTMLInputElement;
      codeInput.addEventListener('input', () => {
        this.joinCode = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        codeInput.value = this.joinCode;
      });

      const serverInput = this.root.querySelector('#lobby-server-url') as HTMLInputElement | null;
      const syncServerUrl = (): void => {
        if (!serverInput) return;
        this.serverUrl = serverInput.value.trim();
        this.onServerUrlChange?.(this.serverUrl);
      };
      serverInput?.addEventListener('change', syncServerUrl);
      serverInput?.addEventListener('blur', syncServerUrl);

      this.root.querySelector('#btn-toggle-bots')!.addEventListener('click', () => {
        syncServerUrl();
        this.fillBots = !this.fillBots;
        this.showStartMenu();
      });

      this.root.querySelector('#btn-refresh-rooms')!.addEventListener('click', () => {
        syncServerUrl();
        this.onRefreshRooms();
      });

      this.root.querySelector('#btn-create-room')!.addEventListener('click', () => {
        syncServerUrl();
        this.lobbyError = '';
        this.onCreateOnlineRoom({
          name: this.nickname,
          team: this.config.playerTeam,
          mode: this.config.mode,
          difficulty: this.config.difficulty,
          fillBots: this.fillBots,
          loadout: [...this.config.loadout] as LoadoutPair,
        });
      });

      this.root.querySelector('#btn-join-room')!.addEventListener('click', () => {
        syncServerUrl();
        if (this.joinCode.length < 4) {
          this.setLobbyError('Introduce un código válido de sala (6 caracteres).');
          return;
        }
        this.lobbyError = '';
        this.onJoinOnlineRoom(this.joinCode, this.nickname, this.config.playerTeam, [...this.config.loadout] as LoadoutPair);
      });

      this.bindRoomJoinButtons();
    }
  }

  private renderQualityRow(): string {
    const q = this.config.graphicsQuality ?? 'high';
    const af = this.config.autoFire ?? loadAutoFirePref();
    return `
      <div class="menu-label" style="margin-top:4px">Calidad Gráfica</div>
      <div class="seg-row">
        <button type="button" class="seg-btn ${q === 'low' ? 'active' : ''}" data-gfx="low">MÓVIL</button>
        <button type="button" class="seg-btn ${q === 'high' ? 'active' : ''}" data-gfx="high">ALTO</button>
        <button type="button" class="seg-btn ${q === 'ultra' ? 'active' : ''}" data-gfx="ultra">ULTRA</button>
      </div>
      <div class="menu-label" style="margin-top:4px">Auto-Disparo (Móvil)</div>
      <div class="seg-row">
        <button type="button" class="seg-btn ${af ? 'active' : ''}" data-autofire="1">ACTIVADO</button>
        <button type="button" class="seg-btn ${!af ? 'active' : ''}" data-autofire="0">MANUAL</button>
      </div>
    `;
  }

  private renderLocalBody(): string {
    return `
      <div class="menu-grid">
        <div class="menu-group">
          <div class="menu-label">Modo de juego</div>
          <div class="seg-row">
            <button class="seg-btn ${this.config.mode === 'tdm' ? 'active' : ''}" data-mode="tdm">Equipo vs Equipo</button>
            <button class="seg-btn ${this.config.mode === 'ffa' ? 'active' : ''}" data-mode="ffa">Solo vs Bots</button>
          </div>
        </div>

        <div class="menu-group">
          <div class="menu-label">Dificultad de Bots</div>
          <div class="seg-row">
            <button class="seg-btn ${this.config.difficulty === 'easy' ? 'active' : ''}" data-diff="easy">Fácil</button>
            <button class="seg-btn ${this.config.difficulty === 'normal' ? 'active' : ''}" data-diff="normal">Normal</button>
            <button class="seg-btn ${this.config.difficulty === 'veteran' ? 'active' : ''}" data-diff="veteran">Veterano</button>
          </div>
        </div>

        <div class="menu-group">
          <div class="menu-label">Tu Equipo</div>
          <div class="seg-row">
            <button class="seg-btn team-red ${this.config.playerTeam === 'red' ? 'active' : ''}" data-team="red">Rojo</button>
            <button class="seg-btn team-blue ${this.config.playerTeam === 'blue' ? 'active' : ''}" data-team="blue">Azul</button>
          </div>
        </div>

        <div class="menu-group">
          <div class="menu-label">Ajustes</div>
          <div class="slider-row">
            <span>Sens.</span>
            <input type="range" id="opt-sens" min="0.4" max="2.5" step="0.1" value="${this.config.sensitivity}">
            <span id="opt-sens-val">${this.config.sensitivity.toFixed(1)}</span>
          </div>
          <div class="slider-row">
            <span>Vol.</span>
            <input type="range" id="opt-vol" min="0" max="1" step="0.05" value="${this.config.volume}">
            <span id="opt-vol-val">${Math.round(this.config.volume * 100)}%</span>
          </div>
          ${this.renderQualityRow()}
        </div>
      </div>

      <div class="cta-row">
        <button class="btn-primary" id="btn-play">¡JUGAR!</button>
      </div>
    `;
  }

  private renderOnlineBody(): string {
    return `
      <div class="menu-grid">
        <div class="menu-group">
          <div class="menu-label">Tu Operador</div>
          <input id="lobby-nick" class="cyber-input" maxlength="16" value="${this.nickname}" placeholder="Nombre..." />
          <div class="seg-row">
            <button class="seg-btn team-red ${this.config.playerTeam === 'red' ? 'active' : ''}" data-team="red">Rojo</button>
            <button class="seg-btn team-blue ${this.config.playerTeam === 'blue' ? 'active' : ''}" data-team="blue">Azul</button>
          </div>
        </div>

        <div class="menu-group">
          <div class="menu-label">Config. Sala</div>
          <div class="seg-row">
            <button class="seg-btn ${this.config.mode === 'tdm' ? 'active' : ''}" data-mode="tdm">TDM</button>
            <button class="seg-btn ${this.config.mode === 'ffa' ? 'active' : ''}" data-mode="ffa">SOLO</button>
            <button class="seg-btn ${this.fillBots ? 'active' : ''}" id="btn-toggle-bots">${this.fillBots ? 'BOTS SÍ' : 'BOTS NO'}</button>
          </div>
          <div class="seg-row">
            <button class="seg-btn ${this.config.difficulty === 'easy' ? 'active' : ''}" data-diff="easy">Fácil</button>
            <button class="seg-btn ${this.config.difficulty === 'normal' ? 'active' : ''}" data-diff="normal">Normal</button>
            <button class="seg-btn ${this.config.difficulty === 'veteran' ? 'active' : ''}" data-diff="veteran">Veterano</button>
          </div>
          ${this.renderQualityRow()}
        </div>
      </div>

      <div class="cta-row">
        <button class="btn-primary" id="btn-create-room" style="font-size:15px">CREAR SALA</button>
        <input id="lobby-code" class="cyber-input" style="max-width:130px;text-align:center;letter-spacing:2px;font-weight:900" maxlength="6" value="${this.joinCode}" placeholder="CÓDIGO" />
        <button class="btn-secondary" id="btn-join-room">UNIRSE</button>
      </div>

      <div class="lobby-error ${this.lobbyError ? 'visible' : ''}" id="lobby-error">${this.lobbyError}</div>

      <div class="menu-group">
        <div class="menu-label">Servidor WS (vacío = actual · en Vercel pega tu URL de Render)</div>
        <input id="lobby-server-url" class="cyber-input" value="${this.serverUrl}" placeholder="https://brickshot.onrender.com" />
      </div>

      <div class="menu-group">
        <div class="brand-row" style="gap:6px">
          <div class="menu-label">Salas Activas</div>
          <button class="seg-btn" id="btn-refresh-rooms" style="flex:0 0 auto;padding:3px 10px;font-size:10px">ACTUALIZAR</button>
        </div>
        <div class="rooms-list" id="lobby-rooms-list">${this.renderRoomRows()}</div>
      </div>
    `;
  }

  showPauseMenu(onlineRoomCode: string | null = null): void {
    this.root.classList.remove('hidden');
    const shareBtn = onlineRoomCode
      ? `<button class="btn-secondary" id="btn-copy-room" style="width:100%">COPIAR LINK SALA (${onlineRoomCode})</button>`
      : '';

    this.root.innerHTML = `
      <div class="menu-backdrop">
        <div class="menu-card" style="width:min(460px,100%)">
          <div class="brand-row">
            <div class="brand-title" style="font-size:34px">PAUSA</div>
            <div class="phase-badge">${onlineRoomCode ? `SALA ${onlineRoomCode}` : 'ESC'}</div>
          </div>

          <div class="menu-group">
            <div class="slider-row">
              <span>Sensibilidad</span>
              <input type="range" id="opt-sens" min="0.4" max="2.5" step="0.1" value="${this.config.sensitivity}">
              <span id="opt-sens-val">${this.config.sensitivity.toFixed(1)}</span>
            </div>
            <div class="slider-row">
              <span>Volumen</span>
              <input type="range" id="opt-vol" min="0" max="1" step="0.05" value="${this.config.volume}">
              <span id="opt-vol-val">${Math.round(this.config.volume * 100)}%</span>
            </div>
            ${this.renderQualityRow()}
          </div>

          ${shareBtn}

          <div class="cta-row">
            <button class="btn-primary" id="btn-resume">SEGUIR</button>
            ${onlineRoomCode ? '' : '<button class="btn-secondary" id="btn-restart">REINICIAR</button>'}
            <button class="btn-secondary" id="btn-home">MENÚ</button>
          </div>
        </div>
      </div>
    `;

    const sensInput = this.root.querySelector('#opt-sens') as HTMLInputElement;
    const sensVal = this.root.querySelector('#opt-sens-val')!;
    sensInput.addEventListener('input', () => {
      this.config.sensitivity = parseFloat(sensInput.value);
      sensVal.textContent = this.config.sensitivity.toFixed(1);
      this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
    });

    const volInput = this.root.querySelector('#opt-vol') as HTMLInputElement;
    const volVal = this.root.querySelector('#opt-vol-val')!;
    volInput.addEventListener('input', () => {
      this.config.volume = parseFloat(volInput.value);
      volVal.textContent = `${Math.round(this.config.volume * 100)}%`;
      this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
    });

    this.root.querySelectorAll('[data-gfx]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = (el as HTMLElement).dataset.gfx as GraphicsQuality;
        this.config.graphicsQuality = q;
        saveQuality(q);
        this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
        this.showPauseMenu(onlineRoomCode);
      });
    });

    this.root.querySelectorAll('[data-autofire]').forEach((el) => {
      el.addEventListener('click', () => {
        const enabled = (el as HTMLElement).dataset.autofire === '1';
        this.config.autoFire = enabled;
        saveAutoFirePref(enabled);
        this.onSettingsChange({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair });
        this.showPauseMenu(onlineRoomCode);
      });
    });

    const copyBtn = this.root.querySelector('#btn-copy-room') as HTMLButtonElement | null;
    if (copyBtn && onlineRoomCode) {
      copyBtn.addEventListener('click', () => {
        const params = new URLSearchParams({ room: onlineRoomCode });
        if (this.serverUrl) params.set('server', this.serverUrl);
        const shareUrl = `${window.location.origin}/?${params.toString()}`;
        navigator.clipboard?.writeText(shareUrl).catch(() => {});
        copyBtn.textContent = `¡LINK COPIADO! ${onlineRoomCode}`;
      });
    }

    this.root.querySelector('#btn-resume')!.addEventListener('click', () => this.onResume());
    this.root.querySelector('#btn-restart')?.addEventListener('click', () =>
      this.onStart({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair }),
    );
    this.root.querySelector('#btn-home')!.addEventListener('click', () => {
      this.onLeaveToMenu();
      this.showStartMenu();
    });
  }

  showMatchSummary(summary: MatchSummary): void {
    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-backdrop">
        <div class="menu-card" style="width:min(580px,100%)">
          <div class="brand-row">
            <div>
              <div class="brand-title" style="font-size:38px">${summary.winnerText}</div>
              <div class="brand-sub">Rojo ${summary.redScore} — ${summary.blueScore} Azul</div>
            </div>
            <div class="phase-badge">${summary.won ? '¡VICTORIA!' : 'REVANCHA'}</div>
          </div>

          <div class="summary-stats">
            <div class="stat-box"><div class="stat-num">${summary.kills}</div><div class="stat-lbl">BAJAS</div></div>
            <div class="stat-box"><div class="stat-num">${summary.deaths}</div><div class="stat-lbl">MUERTES</div></div>
            <div class="stat-box"><div class="stat-num">${summary.cubesCollected}</div><div class="stat-lbl">CUBOS</div></div>
            <div class="stat-box"><div class="stat-num">${summary.maxStreak}</div><div class="stat-lbl">RACHA MÁX</div></div>
          </div>

          <div class="cta-row">
            <button class="btn-primary" id="btn-rematch">¡OTRA PARTIDA!</button>
            <button class="btn-secondary" id="btn-home">MENÚ</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-rematch')!.addEventListener('click', () =>
      this.onStart({ ...this.config, loadout: [...this.config.loadout] as LoadoutPair }),
    );
    this.root.querySelector('#btn-home')!.addEventListener('click', () => {
      this.onLeaveToMenu();
      this.showStartMenu();
    });
  }
}
