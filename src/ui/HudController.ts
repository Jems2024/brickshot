import type { HudState, Vec3, WeaponId } from '../core/Types.ts';
import { getLogicalViewportSize } from '../core/ViewportOrientation.ts';
import { EVO_THRESHOLDS } from '../weapons/WeaponStats.ts';

export type LowHealthTier = 'normal' | 'caution' | 'warning' | 'critical';

export interface LowHealthState {
  tier: LowHealthTier;
  severity: number;
  showBanner: boolean;
  bannerText: string;
  tagText: string;
  criticalLatched: boolean;
  redOverlayOpacity: number;
}

/**
 * Returns the camera-relative horizontal angle (radians) from the player to an attacker.
 * 0 = straight ahead (top), +π/2 = right, ±π = behind (bottom), -π/2 = left.
 */
export function computeRelativeDamageAngleRad(
  playerPos: Vec3,
  playerYaw: number,
  fromPos: Vec3,
): number {
  const dx = fromPos.x - playerPos.x;
  const dz = fromPos.z - playerPos.z;
  const cos = Math.cos(playerYaw);
  const sin = Math.sin(playerYaw);
  const rx = dx * cos - dz * sin;
  const forward = -(dx * sin + dz * cos);
  return Math.atan2(rx, forward);
}

/**
 * Classifies player HP into HUD warning tiers and visual severity [0..1].
 * Dropping to <= 20% latches a persistent full-screen red overlay until HP recovers to >= 95%.
 */
export function computeLowHealthState(
  hp: number,
  maxHp: number,
  alive: boolean,
  wasCriticalLatched = false,
): LowHealthState {
  if (!alive || maxHp <= 0) {
    return {
      tier: 'normal',
      severity: 0,
      showBanner: false,
      bannerText: '',
      tagText: 'SALUD',
      criticalLatched: false,
      redOverlayOpacity: 0,
    };
  }
  const ratio = hp / maxHp;
  const latched = ratio <= 0.2 ? true : wasCriticalLatched && ratio < 0.95;

  if (ratio <= 0.2) {
    return {
      tier: 'critical',
      severity: Math.min(1, 0.75 + ((0.2 - Math.max(0, ratio)) / 0.2) * 0.25),
      showBanner: true,
      bannerText: '¡SALUD CRÍTICA!',
      tagText: 'CRÍTICO',
      criticalLatched: true,
      redOverlayOpacity: 1.0,
    };
  }
  if (latched) {
    const recoverT = Math.min(1, Math.max(0, (ratio - 0.2) / 0.75));
    const redOverlayOpacity = 0.88 - recoverT * 0.5;
    const severity = 0.85 - recoverT * 0.47;
    const stillLow = ratio <= 0.45;
    return {
      tier: stillLow ? 'critical' : 'warning',
      severity,
      showBanner: true,
      bannerText: stillLow ? 'SALUD BAJA · BUSCA COBERTURA' : 'RECUPERANDO SALUD...',
      tagText: stillLow ? 'SALUD BAJA' : 'RECUPERANDO',
      criticalLatched: true,
      redOverlayOpacity,
    };
  }
  if (ratio <= 0.35) {
    return {
      tier: 'warning',
      severity: Math.min(1, Math.max(0, (0.35 - ratio) / 0.35)),
      showBanner: true,
      bannerText: 'SALUD BAJA · BUSCA COBERTURA',
      tagText: 'SALUD BAJA',
      criticalLatched: false,
      redOverlayOpacity: 0.42,
    };
  }
  if (ratio <= 0.6) {
    return {
      tier: 'caution',
      severity: 0,
      showBanner: false,
      bannerText: '',
      tagText: 'DAÑADO',
      criticalLatched: false,
      redOverlayOpacity: 0,
    };
  }
  return {
    tier: 'normal',
    severity: 0,
    showBanner: false,
    bannerText: '',
    tagText: 'SALUD',
    criticalLatched: false,
    redOverlayOpacity: 0,
  };
}

export class HudController {
  private root: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private radarCtx!: CanvasRenderingContext2D | null;
  private onRelockClick: () => void;
  private onWeaponSelect?: (id: WeaponId) => void;
  private onWeaponCycle?: () => void;
  private onPauseClick?: () => void;
  private touchMode = false;

  private els!: {
    vignette: HTMLElement;
    lowHpOverlay: HTMLElement;
    damageArcs: HTMLElement;
    lowHpBanner: HTMLElement;
    sniperScope: HTMLElement;
    dmgLayer: HTMLElement;
    nameplates: HTMLElement;
    scoreboardModal: HTMLElement;
    scoreboardBody: HTMLElement;
    respawn: HTMLElement;
    respawnTime: HTMLElement;
    redScore: HTMLElement;
    blueScore: HTMLElement;
    timer: HTMLElement;
    goal: HTMLElement;
    kd: HTMLElement;
    fps: HTMLElement;
    backend: HTMLElement;
    onlineBadge: HTMLElement;
    killFeed: HTMLElement;
    crosshair: HTMLElement;
    hitmarker: HTMLElement;
    killBanner: HTMLElement;
    evoBanner: HTMLElement;
    reloadWrap: HTMLElement;
    reloadBar: HTMLElement;
    hpCard: HTMLElement;
    hpAlert: HTMLElement;
    hpVal: HTMLElement;
    hpDelta: HTMLElement;
    hpTag: HTMLElement;
    hpTrail: HTMLElement;
    hpBar: HTMLElement;
    evoLevel: HTMLElement;
    evoCubes: HTMLElement;
    evoBar: HTMLElement;
    streakLabel: HTMLElement;
    streakState: HTMLElement;
    weaponName: HTMLElement;
    ammoCur: HTMLElement;
    ammoMax: HTMLElement;
    slots: HTMLElement;
    lockHint: HTMLElement;
    pauseBtn: HTMLButtonElement;
  };

  private dmgPool: HTMLDivElement[] = [];
  private dmgArcPool: HTMLDivElement[] = [];
  private nameplatePool: { root: HTMLDivElement; nameEl: HTMLDivElement; fillEl: HTMLDivElement }[] = [];
  private lastFeedKey = '';
  private lastSlotsKey = '';
  private lastBoardKey = '';
  private lastRadarDrawMs = 0;
  private lastFpsTextMs = 0;
  private radarFovGrad: CanvasGradient | null = null;
  private lastHitmarkerTimer = 0;
  private hitmarkerPeakDuration = 0.17;
  private showFps = true;
  private showReticle = true;
  private lastHp = 100;
  private trailHpPct = 100;
  private trailHoldUntilMs = 0;
  private recentDmgTotal = 0;
  private recentDmgExpiresMs = 0;
  private joltUntilMs = 0;
  private lastUpdateMs = 0;
  private criticalLatched = false;

  constructor(
    root: HTMLElement,
    onRelockClick: () => void,
    callbacks?: {
      onWeaponSelect?: (id: WeaponId) => void;
      onWeaponCycle?: () => void;
      onPauseClick?: () => void;
    },
  ) {
    this.root = root;
    this.onRelockClick = onRelockClick;
    this.onWeaponSelect = callbacks?.onWeaponSelect;
    this.onWeaponCycle = callbacks?.onWeaponCycle;
    this.onPauseClick = callbacks?.onPauseClick;
    this.renderShell();
  }

  setTouchMode(enabled: boolean): void {
    this.touchMode = enabled;
    this.root.classList.toggle('touch-mode', enabled);
  }

  setDisplayOptions(opts: { showFps?: boolean; showReticle?: boolean }): void {
    if (typeof opts.showFps === 'boolean') {
      this.showFps = opts.showFps;
      if (this.els?.fps) this.els.fps.style.display = this.showFps ? '' : 'none';
      if (this.els?.backend) this.els.backend.style.display = this.showFps ? '' : 'none';
    }
    if (typeof opts.showReticle === 'boolean') {
      this.showReticle = opts.showReticle;
      if (this.els?.crosshair) this.els.crosshair.style.display = this.showReticle ? '' : 'none';
    }
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="hud-damage-vignette" id="hud-vignette"></div>
      <div class="hud-low-hp-overlay" id="hud-low-hp-overlay"></div>
      <div class="hud-damage-arcs" id="hud-damage-arcs"></div>
      <div class="hud-low-hp-banner" id="hud-low-hp-banner"></div>
      <div class="hud-sniper-scope" id="hud-sniper-scope">
        <div class="scope-frame">
          <div class="scope-studs-top"><i></i><i></i><i></i><i></i></div>
          <div class="scope-window">
            <svg viewBox="0 0 260 260" class="scope-reticle-svg" aria-hidden="true">
              <circle cx="130" cy="130" r="68" fill="none" stroke="#6baec0" stroke-width="1.3" opacity="0.76"/>
              <circle cx="130" cy="130" r="24" fill="none" stroke="#6baec0" stroke-width="1.1" opacity="0.86"/>
              <line x1="18" y1="130" x2="104" y2="130" stroke="#6baec0" stroke-width="1.2"/>
              <line x1="156" y1="130" x2="242" y2="130" stroke="#6baec0" stroke-width="1.2"/>
              <line x1="130" y1="18" x2="130" y2="104" stroke="#6baec0" stroke-width="1.2"/>
              <line x1="130" y1="156" x2="130" y2="242" stroke="#6baec0" stroke-width="1.2"/>
              <line x1="118" y1="168" x2="142" y2="168" stroke="#6baec0" stroke-width="1.1" opacity="0.7"/>
              <line x1="122" y1="186" x2="138" y2="186" stroke="#6baec0" stroke-width="1.0" opacity="0.55"/>
              <line x1="118" y1="92" x2="142" y2="92" stroke="#6baec0" stroke-width="1.1" opacity="0.7"/>
              <line x1="92" y1="118" x2="92" y2="142" stroke="#6baec0" stroke-width="1.1" opacity="0.7"/>
              <line x1="168" y1="118" x2="168" y2="142" stroke="#6baec0" stroke-width="1.1" opacity="0.7"/>
              <path d="M26 52 L26 26 L52 26 M208 26 L234 26 L234 52 M26 208 L26 234 L52 234 M208 234 L234 234 L234 208" fill="none" stroke="#6baec0" stroke-width="1.8" opacity="0.8"/>
              <circle cx="130" cy="130" r="2.2" fill="#6baec0"/>
            </svg>
          </div>
          <div class="scope-studs-bot"><i></i><i></i></div>
        </div>
      </div>
      <div class="hud-world-layer" id="hud-nameplates"></div>
      <div class="hud-world-layer" id="hud-dmg-layer"></div>

      <div class="hud-scoreboard">
        <div class="score-pill score-red" id="hud-score-red">0</div>
        <div class="score-center">
          <div class="score-timer" id="hud-timer">04:00</div>
          <div class="score-goal" id="hud-goal">OBJ 30</div>
        </div>
        <div class="score-pill score-blue" id="hud-score-blue">0</div>
      </div>

      <div class="hud-radar-wrap">
        <div class="radar-frame">
          <span class="radar-corner rc-tl"></span>
          <span class="radar-corner rc-tr"></span>
          <span class="radar-corner rc-bl"></span>
          <span class="radar-corner rc-br"></span>
          <canvas id="hud-radar" width="116" height="116"></canvas>
        </div>
        <div class="hud-kd" id="hud-kd">B 0 · M 0</div>
      </div>

      <div class="hud-top-right">
        <div class="hud-top-right-row">
          <div class="hud-perf-badge">
            <span id="hud-online-badge" style="display:none;color:var(--cyan)"></span>
            <span id="hud-fps">60 FPS</span>
            <span class="backend-chip" id="hud-backend">WebGPU</span>
          </div>
          <button type="button" class="hud-pause-btn" id="hud-pause-btn" aria-label="Pausa">❚❚</button>
        </div>
        <div class="hud-killfeed" id="hud-killfeed"></div>
      </div>

      <div class="hud-crosshair" id="hud-crosshair">
        <div class="ch-line ch-top"></div>
        <div class="ch-line ch-bot"></div>
        <div class="ch-line ch-left"></div>
        <div class="ch-line ch-right"></div>
        <div class="ch-dot"></div>
      </div>

      <div class="hud-hitmarker" id="hud-hitmarker">
        <div class="hm-seg hm-tl"></div>
        <div class="hm-seg hm-tr"></div>
        <div class="hm-seg hm-bl"></div>
        <div class="hm-seg hm-br"></div>
      </div>

      <div class="hud-evo-banner" id="hud-evo-banner"></div>
      <div class="hud-center-banner" id="hud-kill-banner"></div>

      <div class="hud-tab-board" id="hud-tab-board">
        <div class="tab-title">TABLA TÁCTICA</div>
        <div id="hud-tab-body"></div>
      </div>

      <div class="hud-lock-hint" id="hud-lock-hint">Clic para bloquear ratón y seguir jugando</div>

      <div class="hud-bottom-left">
        <div class="hud-card hud-card-hp" id="hud-hp-card">
          <div class="hp-alert-badge" id="hud-hp-alert">!</div>
          <div class="hp-row">
            <div class="hp-val-wrap">
              <span class="hp-val" id="hud-hp-val">100</span>
              <span class="hp-delta" id="hud-hp-delta"></span>
            </div>
            <span class="hp-tag" id="hud-hp-tag">SALUD</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill-hp-trail" id="hud-hp-trail" style="width:100%"></div>
            <div class="bar-fill-hp" id="hud-hp-bar" style="width:100%"></div>
          </div>
        </div>
        <div class="hud-card">
          <div class="evo-header">
            <span class="evo-level" id="hud-evo-level">EVO NV. 1</span>
            <span class="evo-cubes" id="hud-evo-cubes">0 / 4 CUBOS</span>
          </div>
          <div class="bar-bg"><div class="bar-fill-evo" id="hud-evo-bar" style="width:0%"></div></div>
          <div class="streak-pill" id="hud-streak"><span id="hud-streak-lbl">RACHA: 0</span><span id="hud-streak-state">NEON BLOCKS</span></div>
        </div>
      </div>

      <div class="hud-bottom-right">
        <div class="hud-card weapon-panel">
          <div class="weapon-name-row">
            <span class="weapon-name" id="hud-weapon-name">SNAP-9</span>
          </div>
          <div class="ammo-row">
            <span class="ammo-cur" id="hud-ammo-cur">24</span>
            <span class="ammo-max" id="hud-ammo-max">/ 24</span>
          </div>
          <div class="hud-reload-wrap" id="hud-reload-wrap">
            <div class="hud-reload-label">RECARGANDO...</div>
            <div class="bar-bg"><div class="bar-fill-reload" id="hud-reload-bar" style="width:0%"></div></div>
          </div>
        </div>
        <div class="weapon-slots" id="hud-slots"></div>
      </div>

      <div class="hud-respawn-overlay" id="hud-respawn">
        <div class="hud-respawn-title">ELIMINADO</div>
        <div id="hud-respawn-time" style="font-size:18px;font-weight:800;">Reapareciendo en 2.0s...</div>
      </div>
    `;

    this.radarCanvas = this.root.querySelector('#hud-radar') as HTMLCanvasElement;
    this.radarCtx = this.radarCanvas.getContext('2d');

    this.els = {
      vignette: this.root.querySelector('#hud-vignette')!,
      lowHpOverlay: this.root.querySelector('#hud-low-hp-overlay')!,
      damageArcs: this.root.querySelector('#hud-damage-arcs')!,
      lowHpBanner: this.root.querySelector('#hud-low-hp-banner')!,
      sniperScope: this.root.querySelector('#hud-sniper-scope')!,
      dmgLayer: this.root.querySelector('#hud-dmg-layer')!,
      nameplates: this.root.querySelector('#hud-nameplates')!,
      scoreboardModal: this.root.querySelector('#hud-tab-board')!,
      scoreboardBody: this.root.querySelector('#hud-tab-body')!,
      respawn: this.root.querySelector('#hud-respawn')!,
      respawnTime: this.root.querySelector('#hud-respawn-time')!,
      redScore: this.root.querySelector('#hud-score-red')!,
      blueScore: this.root.querySelector('#hud-score-blue')!,
      timer: this.root.querySelector('#hud-timer')!,
      goal: this.root.querySelector('#hud-goal')!,
      kd: this.root.querySelector('#hud-kd')!,
      fps: this.root.querySelector('#hud-fps')!,
      backend: this.root.querySelector('#hud-backend')!,
      onlineBadge: this.root.querySelector('#hud-online-badge')!,
      killFeed: this.root.querySelector('#hud-killfeed')!,
      crosshair: this.root.querySelector('#hud-crosshair')!,
      hitmarker: this.root.querySelector('#hud-hitmarker')!,
      killBanner: this.root.querySelector('#hud-kill-banner')!,
      evoBanner: this.root.querySelector('#hud-evo-banner')!,
      reloadWrap: this.root.querySelector('#hud-reload-wrap')!,
      reloadBar: this.root.querySelector('#hud-reload-bar')!,
      hpCard: this.root.querySelector('#hud-hp-card')!,
      hpAlert: this.root.querySelector('#hud-hp-alert')!,
      hpVal: this.root.querySelector('#hud-hp-val')!,
      hpDelta: this.root.querySelector('#hud-hp-delta')!,
      hpTag: this.root.querySelector('#hud-hp-tag')!,
      hpTrail: this.root.querySelector('#hud-hp-trail')!,
      hpBar: this.root.querySelector('#hud-hp-bar')!,
      evoLevel: this.root.querySelector('#hud-evo-level')!,
      evoCubes: this.root.querySelector('#hud-evo-cubes')!,
      evoBar: this.root.querySelector('#hud-evo-bar')!,
      streakLabel: this.root.querySelector('#hud-streak-lbl')!,
      streakState: this.root.querySelector('#hud-streak-state')!,
      weaponName: this.root.querySelector('#hud-weapon-name')!,
      ammoCur: this.root.querySelector('#hud-ammo-cur')!,
      ammoMax: this.root.querySelector('#hud-ammo-max')!,
      slots: this.root.querySelector('#hud-slots')!,
      lockHint: this.root.querySelector('#hud-lock-hint')!,
      pauseBtn: this.root.querySelector('#hud-pause-btn')!,
    };

    // Pre-allocate pooled DOM nodes for zero per-frame innerHTML churn.
    for (let i = 0; i < 6; i++) {
      const arcEl = document.createElement('div');
      arcEl.className = 'dmg-arc';
      arcEl.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M27 16 A40 40 0 0 1 73 16 L69 22 A34 34 0 0 0 31 22 Z" fill="#dc544c"/><path d="M44 10 L50 3 L56 10 Z" fill="#f0a89a"/></svg>`;
      this.els.damageArcs.appendChild(arcEl);
      this.dmgArcPool.push(arcEl);
    }

    for (let i = 0; i < 16; i++) {
      const el = document.createElement('div');
      el.className = 'dmg-num dmg-body';
      el.style.display = 'none';
      el.style.left = '0';
      el.style.top = '0';
      this.els.dmgLayer.appendChild(el);
      this.dmgPool.push(el);
    }

    for (let i = 0; i < 12; i++) {
      const root = document.createElement('div');
      root.className = 'nameplate np-enemy';
      root.style.display = 'none';
      root.style.left = '0';
      root.style.top = '0';
      const nameEl = document.createElement('div');
      nameEl.className = 'np-name';
      const bar = document.createElement('div');
      bar.className = 'np-bar';
      const fillEl = document.createElement('div');
      fillEl.className = 'np-fill';
      bar.appendChild(fillEl);
      root.appendChild(nameEl);
      root.appendChild(bar);
      this.els.nameplates.appendChild(root);
      this.nameplatePool.push({ root, nameEl, fillEl });
    }

    this.els.lockHint.addEventListener('click', () => this.onRelockClick());
    this.els.pauseBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onPauseClick?.();
    });
    this.els.slots.addEventListener('pointerdown', (e) => {
      const target = (e.target as HTMLElement).closest('[data-weapon-id]') as HTMLElement | null;
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      this.onWeaponSelect?.(target.dataset.weaponId as WeaponId);
    });
    const weaponPanel = this.root.querySelector('.weapon-panel');
    weaponPanel?.addEventListener('pointerdown', (e) => {
      if (!this.touchMode) return;
      e.preventDefault();
      e.stopPropagation();
      this.onWeaponCycle?.();
    });
    this.setVisible(false);
  }

  private setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  update(s: HudState): void {
    if (s.mode === 'ffa') {
      const bestRival = s.scoreboard.reduce((best, row) => row.isLocal ? best : Math.max(best, row.kills), 0);
      this.setText(this.els.redScore, `RIVAL ${bestRival}`);
      this.setText(this.els.blueScore, `TÚ ${s.playerKills}`);
    } else {
      this.setText(this.els.redScore, String(s.redScore));
      this.setText(this.els.blueScore, String(s.blueScore));
    }
    const secs = Math.max(0, Math.ceil(s.timeRemainingSec));
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    this.setText(this.els.timer, `${mm}:${ss}`);
    this.els.timer.classList.toggle('urgent', s.matchRule === 'time' && secs <= 15 && secs > 0);
    this.setText(
      this.els.goal,
      s.matchRule === 'time'
        ? s.mode === 'tdm'
          ? 'TIEMPO · 5 MIN'
          : 'SOLO · 5 MIN'
        : s.mode === 'tdm'
          ? `OBJ ${s.scoreLimit} KILLS`
          : `SOLO · ${s.scoreLimit} KILLS`,
    );
    this.setText(this.els.kd, `B ${s.playerKills} · M ${s.playerDeaths}`);
    this.setText(this.els.backend, s.backend);

    if (s.isOnline && s.roomCode) {
      if (this.els.onlineBadge.style.display !== 'inline') {
        this.els.onlineBadge.style.display = 'inline';
      }
      const pingText = s.pingMs !== null ? `${Math.round(s.pingMs)}ms` : '...';
      this.setText(this.els.onlineBadge, `SALA ${s.roomCode} · ${pingText}`);
    } else if (this.els.onlineBadge.style.display !== 'none') {
      this.els.onlineBadge.style.display = 'none';
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastFpsTextMs >= 250 || this.lastFpsTextMs === 0) {
      this.lastFpsTextMs = nowMs;
      this.setText(this.els.fps, `${Math.round(s.fps)} FPS`);
    }
    const dt = this.lastUpdateMs > 0 ? Math.min(0.1, (nowMs - this.lastUpdateMs) / 1000) : 0.016;
    this.lastUpdateMs = nowMs;

    // Damage vignette (immediate impact flash)
    this.els.vignette.style.opacity =
      s.damageFlash > 0 ? Math.min(1, s.damageFlash * 1.15).toFixed(3) : '0';

    // Directional hit arcs pointing toward attackers
    for (let i = 0; i < this.dmgArcPool.length; i++) {
      const el = this.dmgArcPool[i];
      const arc = s.damageIndicators[i];
      if (!arc || !s.alive) {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }
      const angle = computeRelativeDamageAngleRad(s.playerPos, s.playerYaw, arc.fromPos);
      const scale = 0.96 + arc.intensity * 0.1;
      const opacity = Math.max(0, arc.life * Math.min(1, 0.55 + arc.intensity * 0.45));
      el.style.transform = `translate(-50%, -50%) rotate(${angle.toFixed(4)}rad) scale(${scale.toFixed(3)})`;
      el.style.opacity = opacity.toFixed(3);
      if (el.style.display !== 'block') el.style.display = 'block';
    }

    // Persistent low-health red overlay (latches at <= 20% HP until health returns to >= 95%)
    const lowState = computeLowHealthState(s.hp, s.maxHp, s.alive, this.criticalLatched);
    this.criticalLatched = lowState.criticalLatched;
    this.els.lowHpOverlay.classList.toggle('active', lowState.redOverlayOpacity > 0);
    this.els.lowHpOverlay.classList.toggle('warning', lowState.tier === 'warning');
    this.els.lowHpOverlay.classList.toggle('critical', lowState.tier === 'critical');
    this.els.lowHpOverlay.classList.toggle('latched', lowState.criticalLatched);
    this.els.lowHpOverlay.style.setProperty('--low-hp-strength', lowState.severity.toFixed(3));
    this.els.lowHpOverlay.style.setProperty('--low-hp-opacity', lowState.redOverlayOpacity.toFixed(3));
    this.els.lowHpBanner.classList.toggle('visible', lowState.showBanner);
    this.els.lowHpBanner.classList.toggle('critical', lowState.tier === 'critical');
    if (lowState.showBanner && this.els.lowHpBanner.textContent !== lowState.bannerText) {
      this.els.lowHpBanner.textContent = lowState.bannerText;
    }

    // Respawn
    this.els.respawn.classList.toggle('visible', !s.alive && !s.matchEnded);
    if (!s.alive) {
      this.els.respawnTime.textContent = `Reapareciendo en ${s.respawnTimer.toFixed(1)}s...`;
    }

    // Crosshair dynamically expands with hipfire spread / sprint / recoil bloom and hides cleanly in ADS.
    this.els.crosshair.classList.toggle('ads-dim', s.isAds || s.sniperScopeActive);
    this.els.crosshair.classList.toggle('target-locked', s.crosshairTargetLocked);
    if (typeof s.crosshairSpreadPx === 'number' && Number.isFinite(s.crosshairSpreadPx)) {
      this.els.crosshair.style.setProperty('--ch-gap', `${s.crosshairSpreadPx.toFixed(1)}px`);
    }
    this.els.sniperScope.classList.toggle('visible', s.sniperScopeActive);
    this.els.sniperScope.classList.toggle('scope-olive', s.sniperScopeTint === 'olive');
    this.els.sniperScope.classList.toggle('scope-gray', s.sniperScopeTint !== 'olive');
    const hmActive = s.hitmarkerTimer > 0;
    this.els.hitmarker.classList.toggle('visible', hmActive);
    this.els.hitmarker.classList.toggle('head', s.hitmarkerKind === 'head');
    this.els.hitmarker.classList.toggle('kill', s.hitmarkerKind === 'kill');
    if (hmActive) {
      if (s.hitmarkerTimer > this.lastHitmarkerTimer + 0.01) {
        this.hitmarkerPeakDuration = Math.max(0.14, s.hitmarkerTimer);
      }
      const p = 1 - Math.min(1, s.hitmarkerTimer / this.hitmarkerPeakDuration);
      const easeOut = 1 - Math.pow(1 - p, 3);
      const peakScale = s.hitmarkerKind === 'kill' ? 1.34 : s.hitmarkerKind === 'head' ? 1.22 : 1.12;
      const scale = peakScale + (0.94 - peakScale) * easeOut;
      const opacity = p > 0.55 ? (1 - p) / 0.45 : 1;
      this.els.hitmarker.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
      this.els.hitmarker.style.opacity = opacity.toFixed(2);
    } else {
      this.els.hitmarker.style.opacity = '0';
      this.hitmarkerPeakDuration = 0.17;
    }
    this.lastHitmarkerTimer = s.hitmarkerTimer;

    // Floating Damage Numbers (pooled DOM nodes updated via transform/textContent).
    const { width: vw, height: vh } = getLogicalViewportSize();
    for (let i = 0; i < this.dmgPool.length; i++) {
      const el = this.dmgPool[i];
      const d = s.damageNumbers[i];
      if (!d) {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }
      const cls = d.kill ? 'dmg-num dmg-kill' : d.cracked ? 'dmg-num dmg-crack' : d.headshot ? 'dmg-num dmg-head' : 'dmg-num dmg-body';
      if (el.className !== cls) el.className = cls;
      const lift = d.age * 46;
      const opacity = Math.max(0, 1 - d.age / 0.72);
      const tag = d.cracked ? `CRACK! ${d.amount}` : d.headshot ? `★ ${d.amount}` : String(d.amount);
      if (el.textContent !== tag) el.textContent = tag;
      el.style.transform = `translate3d(${(d.screenX * vw).toFixed(1)}px, ${(d.screenY * vh - lift).toFixed(1)}px, 0) translate(-50%, -50%)`;
      el.style.opacity = opacity.toFixed(2);
      if (el.style.display !== 'block') el.style.display = 'block';
    }

    // 3D Projected Tactical Nameplates (pooled DOM nodes).
    for (let i = 0; i < this.nameplatePool.length; i++) {
      const slot = this.nameplatePool[i];
      const n = s.nameplates[i];
      if (!n) {
        if (slot.root.style.display !== 'none') slot.root.style.display = 'none';
        continue;
      }
      const cls = n.isAlly ? 'nameplate np-ally' : 'nameplate np-enemy';
      if (slot.root.className !== cls) slot.root.className = cls;
      if (slot.nameEl.textContent !== n.name) slot.nameEl.textContent = n.name;
      const pct = Math.max(0, Math.min(100, (n.hp / n.maxHp) * 100));
      slot.fillEl.style.width = `${pct.toFixed(0)}%`;
      slot.root.style.transform = `translate3d(${(n.screenX * vw).toFixed(1)}px, ${(n.screenY * vh).toFixed(1)}px, 0) translate(-50%, -50%)`;
      if (slot.root.style.display !== 'block') slot.root.style.display = 'block';
    }

    // Live TAB Scoreboard (rebuild only when key changes).
    this.els.scoreboardModal.classList.toggle('visible', s.scoreboardOpen);
    if (s.scoreboardOpen) {
      const boardKey = s.scoreboard
        .map((r) => `${r.id}:${r.kills}:${r.deaths}:${r.cubes}:${r.pingMs !== null ? Math.round(r.pingMs) : -1}`)
        .join('|');
      if (boardKey !== this.lastBoardKey) {
        this.lastBoardKey = boardKey;
        const sorted = [...s.scoreboard].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
        this.els.scoreboardBody.innerHTML = sorted
          .map((r) => {
            const tc = r.team === 'red' ? 'sb-red' : 'sb-blue';
            const me = r.isLocal ? ' sb-local' : '';
            return `<div class="sb-row ${tc}${me}"><span>${r.name}${r.isBot ? ' <em style="opacity:0.6">[BOT]</em>' : ''}</span><span>${r.kills}</span><span>${r.deaths}</span><span>${r.cubes}</span><span>${r.pingMs !== null ? `${Math.round(r.pingMs)}ms` : '-'}</span></div>`;
          })
          .join('');
      }
    }

    // Banners
    this.els.killBanner.classList.toggle('visible', s.killBannerTimer > 0);
    if (s.killBannerTimer > 0) this.els.killBanner.textContent = s.killBannerText;
    this.els.evoBanner.classList.toggle('visible', s.evoBannerTimer > 0);
    if (s.evoBannerTimer > 0) this.els.evoBanner.textContent = s.evoBannerText;

    // Classic clean reload indicator underneath ammo counter (Ref Image 3).
    this.els.reloadWrap.classList.toggle('visible', s.reload.active);
    if (s.reload.active) {
      this.els.reloadBar.style.width = `${(s.reload.progress * 100).toFixed(1)}%`;
    }

    this.els.lockHint.classList.toggle('visible', !this.touchMode && !s.pointerLocked && !s.matchEnded);

    // Health, trailing damage bar, delta readout, and low-health tiers
    const hpInt = Math.ceil(s.hp);
    const hpPct = s.maxHp > 0 ? Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100)) : 0;
    if (!s.alive) {
      this.trailHpPct = hpPct;
      this.recentDmgTotal = 0;
      this.joltUntilMs = 0;
    } else if (s.hp < this.lastHp - 0.1) {
      const lost = Math.max(1, Math.round(this.lastHp - s.hp));
      this.recentDmgTotal = nowMs < this.recentDmgExpiresMs ? this.recentDmgTotal + lost : lost;
      this.recentDmgExpiresMs = nowMs + 900;
      this.trailHoldUntilMs = nowMs + 220;
      this.joltUntilMs = nowMs + 240;
    } else if (s.hp > this.lastHp + 20) {
      this.trailHpPct = hpPct;
      this.recentDmgTotal = 0;
      this.joltUntilMs = 0;
    }
    if (hpPct > this.trailHpPct) {
      this.trailHpPct = hpPct;
    } else if (nowMs >= this.trailHoldUntilMs && this.trailHpPct > hpPct) {
      this.trailHpPct = Math.max(hpPct, this.trailHpPct - dt * 55);
    }
    this.lastHp = s.hp;

    const isDamaged = lowState.tier !== 'normal' || s.damageFlash > 0.05;
    const isLow = lowState.tier === 'warning' || lowState.tier === 'critical';
    const isCrit = lowState.tier === 'critical';
    const showDelta = s.alive && nowMs < this.recentDmgExpiresMs && this.recentDmgTotal > 0;

    this.els.hpVal.textContent = String(hpInt);
    this.els.hpVal.classList.toggle('critical', isCrit);
    this.els.hpTag.textContent = lowState.tagText;
    this.els.hpTag.classList.toggle('low', isLow);
    this.els.hpTag.classList.toggle('critical', isCrit);
    this.els.hpDelta.classList.toggle('visible', showDelta);
    if (showDelta) {
      const deltaTxt = `-${this.recentDmgTotal}`;
      if (this.els.hpDelta.textContent !== deltaTxt) {
        this.els.hpDelta.textContent = deltaTxt;
      }
    }
    this.els.hpTrail.style.width = `${this.trailHpPct.toFixed(1)}%`;
    this.els.hpBar.style.width = `${hpPct.toFixed(1)}%`;
    this.els.hpBar.classList.toggle('caution', lowState.tier === 'caution');
    this.els.hpBar.classList.toggle('low', lowState.tier === 'warning');
    this.els.hpBar.classList.toggle('critical', isCrit);
    this.els.hpCard.classList.toggle('damaged', isDamaged);
    this.els.hpCard.classList.toggle('low', isLow);
    this.els.hpCard.classList.toggle('critical', isCrit);
    this.els.hpCard.classList.toggle('hit-jolt', nowMs < this.joltUntilMs);
    this.els.hpAlert.classList.toggle('visible', isLow || s.damageFlash > 0.12);
    this.els.hpAlert.classList.toggle('critical', isCrit);

    // Evolution
    this.els.evoLevel.textContent =
      s.evolution === 4
        ? 'OMEGA-BRICK NV. 4'
        : s.evolution === 3
          ? 'PACK-A-BRICK NV. 3'
          : s.evolution === 2
            ? 'OVERCLOCK NV. 2'
            : 'EVO NV. 1';
    if (s.nextEvoCubes === null) {
      this.els.evoCubes.textContent = `${s.cubes} CUBOS · MÍTICO`;
      this.els.evoBar.style.width = '100%';
    } else {
      const prevFloor = EVO_THRESHOLDS[Math.max(0, s.evolution - 1)].cubes;
      const pct = Math.max(0, Math.min(100, ((s.cubes - prevFloor) / (s.nextEvoCubes - prevFloor)) * 100));
      this.els.evoCubes.textContent = `${s.cubes} / ${s.nextEvoCubes} CUBOS`;
      this.els.evoBar.style.width = `${pct}%`;
    }
    this.els.streakLabel.textContent = `RACHA: ${s.streak}`;
    this.els.streakState.textContent = s.isSliding
      ? 'SLIDE'
      : s.isTacticalSprinting
        ? 'TAC SPRINT'
        : s.isSprinting
          ? 'SPRINT'
          : (s.mapName || 'NEON BLOCKS');

    // Active weapon
    this.els.weaponName.textContent = s.weaponName;
    this.els.ammoCur.textContent = String(s.ammo);
    this.els.ammoCur.classList.toggle('low', s.ammo <= Math.ceil(s.maxAmmo * 0.25));
    this.els.ammoMax.textContent = `/ ${s.maxAmmo}`;

    // Weapon slots (rebuild only on active weapon, evolution tier, or loadout change)
    const slotsKey = `${s.activeWeapon}|${s.evolution}|${s.slots.map((x) => `${x.id}:${x.slot}:${x.label}`).join(',')}`;
    if (slotsKey !== this.lastSlotsKey) {
      this.lastSlotsKey = slotsKey;
      this.els.slots.innerHTML = s.slots
        .map(
          (slot) =>
            `<button type="button" data-weapon-id="${slot.id}" class="w-slot ${slot.id === s.activeWeapon ? 'active' : ''}"><span class="slot-key">${slot.slot}</span><span class="slot-label">${slot.label}</span></button>`,
        )
        .join('');
    }

    // Kill feed
    const feedKey = s.killFeed.map((k) => k.id).join(',');
    if (feedKey !== this.lastFeedKey) {
      this.lastFeedKey = feedKey;
      this.els.killFeed.innerHTML = s.killFeed
        .map((k) => {
          const kc = k.killerTeam === 'red' ? 'kf-red' : 'kf-blue';
          const vc = k.victimTeam === 'red' ? 'kf-red' : 'kf-blue';
          const hs = k.headshot ? ' ★' : '';
          return `<div class="kf-row"><span class="${kc}">${k.killerName}</span><span class="kf-wpn">${k.weaponId.toUpperCase()}${hs}</span><span class="${vc}">${k.victimName}</span></div>`;
        })
        .join('');
    }

    if (nowMs - this.lastRadarDrawMs >= 50) {
      this.lastRadarDrawMs = nowMs;
      this.drawRadar(s);
    }
  }

  private drawRadar(s: HudState): void {
    const ctx = this.radarCtx;
    if (!ctx) return;
    const size = this.radarCanvas.width;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const range = 22;
    const scale = (size * 0.44) / range;

    ctx.clearRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(212, 202, 186, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 6); ctx.lineTo(cx, size - 6);
    ctx.moveTo(6, cy); ctx.lineTo(size - 6, cy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.23, 0, Math.PI * 2);
    ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    if (!this.radarFovGrad) {
      const fovGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.44);
      fovGrad.addColorStop(0, 'rgba(92, 162, 180, 0.18)');
      fovGrad.addColorStop(1, 'rgba(92, 162, 180, 0.01)');
      this.radarFovGrad = fovGrad;
    }
    ctx.fillStyle = this.radarFovGrad;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, size * 0.44, -Math.PI / 2 - 0.56, -Math.PI / 2 + 0.56);
    ctx.closePath();
    ctx.fill();

    const cos = Math.cos(s.playerYaw);
    const sin = Math.sin(s.playerYaw);

    for (const blip of s.radarBlips) {
      const dx = blip.x - s.playerPos.x;
      const dz = blip.z - s.playerPos.z;
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      const px = cx + Math.max(-size * 0.44, Math.min(size * 0.44, rx * scale));
      const py = cy + Math.max(-size * 0.44, Math.min(size * 0.44, rz * scale));

      if (blip.isCube) {
        ctx.fillStyle = '#d4a259';
        ctx.fillRect(px - 2, py - 2, 4, 4);
      } else {
        ctx.fillStyle = s.mode === 'tdm' && blip.team === s.playerTeam ? '#6baec0' : '#cf5d56';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#ece8e0';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();
  }
}
