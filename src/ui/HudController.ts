import type { HudState } from '../core/Types.ts';

export class HudController {
  private root: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private radarCtx!: CanvasRenderingContext2D | null;
  private onRelockClick: () => void;

  private els!: {
    vignette: HTMLElement;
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
    snapWrap: HTMLElement;
    snapWindow: HTMLElement;
    snapNeedle: HTMLElement;
    snapFeedback: HTMLElement;
    hpCard: HTMLElement;
    hpAlert: HTMLElement;
    hpVal: HTMLElement;
    hpBar: HTMLElement;
    evoLevel: HTMLElement;
    evoCubes: HTMLElement;
    evoBar: HTMLElement;
    streak: HTMLElement;
    weaponName: HTMLElement;
    overclockChip: HTMLElement;
    ammoCur: HTMLElement;
    ammoMax: HTMLElement;
    slots: HTMLElement;
    lockHint: HTMLElement;
  };

  private lastFeedKey = '';
  private lastSlotsKey = '';

  constructor(root: HTMLElement, onRelockClick: () => void) {
    this.root = root;
    this.onRelockClick = onRelockClick;
    this.renderShell();
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="hud-damage-vignette" id="hud-vignette"></div>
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
          <canvas id="hud-radar" width="132" height="132"></canvas>
        </div>
        <div class="hud-kd" id="hud-kd">B 0 · M 0</div>
      </div>

      <div class="hud-top-right">
        <div class="hud-perf-badge">
          <span id="hud-online-badge" style="display:none;color:#00f2fe"></span>
          <span id="hud-fps">60 FPS</span>
          <span class="backend-chip" id="hud-backend">WebGPU</span>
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

      <div class="hud-snap-wrap" id="hud-snap-wrap">
        <div class="snap-label">¡SNAP! [R / CLIC]</div>
        <div class="snap-track">
          <div class="snap-window" id="hud-snap-window"></div>
          <div class="snap-needle" id="hud-snap-needle"></div>
        </div>
      </div>
      <div class="snap-feedback" id="hud-snap-feedback"></div>

      <div class="hud-tab-board" id="hud-tab-board">
        <div class="tab-title">TABLA TÁCTICA</div>
        <div id="hud-tab-body"></div>
      </div>

      <div class="hud-lock-hint" id="hud-lock-hint">Clic para bloquear ratón y seguir jugando</div>

      <div class="hud-bottom-left">
        <div class="hud-card hud-card-hp" id="hud-hp-card">
          <div class="hp-alert-badge" id="hud-hp-alert">!</div>
          <div class="hp-row">
            <span class="hp-val" id="hud-hp-val">100</span>
            <span class="hp-tag">SALUD</span>
          </div>
          <div class="bar-bg"><div class="bar-fill-hp" id="hud-hp-bar" style="width:100%"></div></div>
        </div>
        <div class="hud-card">
          <div class="evo-header">
            <span class="evo-level" id="hud-evo-level">EVO NV. 1</span>
            <span class="evo-cubes" id="hud-evo-cubes">0 / 4 CUBOS</span>
          </div>
          <div class="bar-bg"><div class="bar-fill-evo" id="hud-evo-bar" style="width:0%"></div></div>
          <div class="streak-pill" id="hud-streak"><span>RACHA: 0</span><span>BRICKBOX</span></div>
        </div>
      </div>

      <div class="hud-bottom-right">
        <div class="hud-card weapon-panel">
          <div class="weapon-name-row">
            <span class="overclock-chip" id="hud-overclock">OVERCLOCK</span>
            <span class="weapon-name" id="hud-weapon-name">SNAP-9</span>
          </div>
          <div class="ammo-row">
            <span class="ammo-cur" id="hud-ammo-cur">24</span>
            <span class="ammo-max" id="hud-ammo-max">/ 24</span>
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
      snapWrap: this.root.querySelector('#hud-snap-wrap')!,
      snapWindow: this.root.querySelector('#hud-snap-window')!,
      snapNeedle: this.root.querySelector('#hud-snap-needle')!,
      snapFeedback: this.root.querySelector('#hud-snap-feedback')!,
      hpCard: this.root.querySelector('#hud-hp-card')!,
      hpAlert: this.root.querySelector('#hud-hp-alert')!,
      hpVal: this.root.querySelector('#hud-hp-val')!,
      hpBar: this.root.querySelector('#hud-hp-bar')!,
      evoLevel: this.root.querySelector('#hud-evo-level')!,
      evoCubes: this.root.querySelector('#hud-evo-cubes')!,
      evoBar: this.root.querySelector('#hud-evo-bar')!,
      streak: this.root.querySelector('#hud-streak')!,
      weaponName: this.root.querySelector('#hud-weapon-name')!,
      overclockChip: this.root.querySelector('#hud-overclock')!,
      ammoCur: this.root.querySelector('#hud-ammo-cur')!,
      ammoMax: this.root.querySelector('#hud-ammo-max')!,
      slots: this.root.querySelector('#hud-slots')!,
      lockHint: this.root.querySelector('#hud-lock-hint')!,
    };

    this.els.lockHint.addEventListener('click', () => this.onRelockClick());
    this.setVisible(false);
  }

  update(s: HudState): void {
    this.els.redScore.textContent = String(s.redScore);
    this.els.blueScore.textContent = String(s.blueScore);
    const secs = Math.max(0, Math.ceil(s.timeRemainingSec));
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    this.els.timer.textContent = `${mm}:${ss}`;
    this.els.goal.textContent = s.mode === 'tdm' ? `OBJ ${s.scoreLimit}` : `SOLO · ${s.scoreLimit}`;
    this.els.kd.textContent = `B ${s.playerKills} · M ${s.playerDeaths}`;
    this.els.fps.textContent = `${Math.round(s.fps)} FPS`;
    this.els.backend.textContent = s.backend;

    if (s.isOnline && s.roomCode) {
      this.els.onlineBadge.style.display = 'inline';
      const pingText = s.pingMs !== null ? `${Math.round(s.pingMs)}ms` : '...';
      this.els.onlineBadge.textContent = `SALA ${s.roomCode} · ${pingText}`;
    } else {
      this.els.onlineBadge.style.display = 'none';
    }

    // Damage vignette
    this.els.vignette.style.opacity = s.damageFlash > 0 ? String(Math.min(1, s.damageFlash)) : '0';

    // Respawn
    this.els.respawn.classList.toggle('visible', !s.alive && !s.matchEnded);
    if (!s.alive) {
      this.els.respawnTime.textContent = `Reapareciendo en ${s.respawnTimer.toFixed(1)}s...`;
    }

    // Crosshair hides cleanly in ADS so player looks straight through 3D holographic sight.
    this.els.crosshair.classList.toggle('ads-dim', s.isAds);
    this.els.hitmarker.classList.toggle('visible', s.hitmarkerTimer > 0);
    this.els.hitmarker.classList.toggle('head', s.hitmarkerKind === 'head');
    this.els.hitmarker.classList.toggle('kill', s.hitmarkerKind === 'kill');

    // Floating Damage Numbers!
    if (s.damageNumbers.length > 0) {
      this.els.dmgLayer.innerHTML = s.damageNumbers
        .map((d) => {
          const cls = d.kill ? 'dmg-kill' : d.cracked ? 'dmg-crack' : d.headshot ? 'dmg-head' : 'dmg-body';
          const lift = d.age * 46;
          const opacity = Math.max(0, 1 - d.age / 0.72);
          const tag = d.cracked ? `CRACK! ${d.amount}` : d.headshot ? `★ ${d.amount}` : String(d.amount);
          return `<div class="dmg-num ${cls}" style="left:${(d.screenX * 100).toFixed(1)}%;top:calc(${(d.screenY * 100).toFixed(1)}% - ${lift.toFixed(0)}px);opacity:${opacity.toFixed(2)}">${tag}</div>`;
        })
        .join('');
    } else if (this.els.dmgLayer.innerHTML) {
      this.els.dmgLayer.innerHTML = '';
    }

    // 3D Projected Tactical Nameplates (Allies + Recently Damaged Enemies)
    if (s.nameplates.length > 0) {
      this.els.nameplates.innerHTML = s.nameplates
        .map((n) => {
          const pct = Math.max(0, Math.min(100, (n.hp / n.maxHp) * 100));
          const teamCls = n.isAlly ? 'np-ally' : 'np-enemy';
          return `<div class="nameplate ${teamCls}" style="left:${(n.screenX * 100).toFixed(1)}%;top:${(n.screenY * 100).toFixed(1)}%"><div class="np-name">${n.name}</div><div class="np-bar"><div class="np-fill" style="width:${pct}%"></div></div></div>`;
        })
        .join('');
    } else if (this.els.nameplates.innerHTML) {
      this.els.nameplates.innerHTML = '';
    }

    // Live TAB Scoreboard
    this.els.scoreboardModal.classList.toggle('visible', s.scoreboardOpen);
    if (s.scoreboardOpen) {
      const sorted = [...s.scoreboard].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      this.els.scoreboardBody.innerHTML = sorted
        .map((r) => {
          const tc = r.team === 'red' ? 'sb-red' : 'sb-blue';
          const me = r.isLocal ? ' sb-local' : '';
          return `<div class="sb-row ${tc}${me}"><span>${r.name}${r.isBot ? ' <em style="opacity:0.6">[BOT]</em>' : ''}</span><span>${r.kills}</span><span>${r.deaths}</span><span>${r.cubes}</span><span>${r.pingMs !== null ? `${Math.round(r.pingMs)}ms` : '-'}</span></div>`;
        })
        .join('');
    }

    // Banners
    this.els.killBanner.classList.toggle('visible', s.killBannerTimer > 0);
    if (s.killBannerTimer > 0) this.els.killBanner.textContent = s.killBannerText;
    this.els.evoBanner.classList.toggle('visible', s.evoBannerTimer > 0);
    if (s.evoBannerTimer > 0) this.els.evoBanner.textContent = s.evoBannerText;

    // Snap Reload bar
    this.els.snapWrap.classList.toggle('visible', s.reload.active);
    if (s.reload.active) {
      this.els.snapWindow.style.left = `${s.reload.windowStart * 100}%`;
      this.els.snapWindow.style.width = `${(s.reload.windowEnd - s.reload.windowStart) * 100}%`;
      this.els.snapNeedle.style.left = `${s.reload.progress * 100}%`;
    }

    this.els.snapFeedback.classList.toggle('visible', s.reload.feedbackTimer > 0 && s.reload.feedback !== 'none');
    this.els.snapFeedback.classList.toggle('perfect', s.reload.feedback === 'perfect');
    this.els.snapFeedback.classList.toggle('jammed', s.reload.feedback === 'jammed');
    if (s.reload.feedback === 'perfect') this.els.snapFeedback.textContent = '¡SNAP PERFECTO! OVERCLOCK';
    else if (s.reload.feedback === 'jammed') this.els.snapFeedback.textContent = '¡TRABADO!';

    this.els.lockHint.classList.toggle('visible', !s.pointerLocked && !s.matchEnded);

    // Health
    const hpInt = Math.ceil(s.hp);
    const hpPct = Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100));
    const isDamaged = hpInt < 95 || s.damageFlash > 0.05;
    this.els.hpVal.textContent = String(hpInt);
    this.els.hpBar.style.width = `${hpPct}%`;
    this.els.hpBar.classList.toggle('low', isDamaged);
    this.els.hpCard.classList.toggle('damaged', isDamaged);
    this.els.hpAlert.classList.toggle('visible', isDamaged);

    // Evolution
    this.els.evoLevel.textContent = `EVO NV. ${s.evolution}`;
    if (s.nextEvoCubes === null) {
      this.els.evoCubes.textContent = `${s.cubes} CUBOS · MÁX`;
      this.els.evoBar.style.width = '100%';
    } else {
      const prevFloor = s.evolution === 1 ? 0 : 4;
      const pct = Math.max(0, Math.min(100, ((s.cubes - prevFloor) / (s.nextEvoCubes - prevFloor)) * 100));
      this.els.evoCubes.textContent = `${s.cubes} / ${s.nextEvoCubes} CUBOS`;
      this.els.evoBar.style.width = `${pct}%`;
    }
    this.els.streak.innerHTML = `<span>RACHA: ${s.streak}</span><span>${s.isSliding ? 'SLIDE' : s.isSprinting ? 'SPRINT' : 'BRICKBOX'}</span>`;

    // Active weapon
    this.els.weaponName.textContent = s.weaponName;
    this.els.overclockChip.classList.toggle('visible', s.overclockCharges > 0);
    if (s.overclockCharges > 0) {
      this.els.overclockChip.textContent = `OVERCLOCK ×${s.overclockCharges}`;
    }
    this.els.ammoCur.textContent = s.activeWeapon === 'sword' ? '∞' : String(s.ammo);
    this.els.ammoCur.classList.toggle('low', s.activeWeapon !== 'sword' && s.ammo <= Math.ceil(s.maxAmmo * 0.25));
    this.els.ammoMax.textContent = s.activeWeapon === 'sword' ? 'HOJA' : `/ ${s.maxAmmo}`;

    // Weapon slots
    const slotsKey = `${s.activeWeapon}|${s.slots.map((x) => `${x.id}:${x.ammo}`).join(',')}`;
    if (slotsKey !== this.lastSlotsKey) {
      this.lastSlotsKey = slotsKey;
      this.els.slots.innerHTML = s.slots
        .map(
          (slot) =>
            `<div class="w-slot ${slot.id === s.activeWeapon ? 'active' : ''}"><span class="slot-key">${slot.slot}</span><span>${slot.label}</span></div>`,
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

    this.drawRadar(s);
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

    ctx.strokeStyle = 'rgba(0, 242, 254, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 6); ctx.lineTo(cx, size - 6);
    ctx.moveTo(6, cy); ctx.lineTo(size - 6, cy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.23, 0, Math.PI * 2);
    ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    const fovGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.44);
    fovGrad.addColorStop(0, 'rgba(0, 242, 254, 0.24)');
    fovGrad.addColorStop(1, 'rgba(0, 242, 254, 0.02)');
    ctx.fillStyle = fovGrad;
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
        ctx.fillStyle = '#f5b816';
        ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
      } else {
        ctx.fillStyle = blip.team === s.playerTeam ? '#00f2fe' : '#ff4757';
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();
  }
}
