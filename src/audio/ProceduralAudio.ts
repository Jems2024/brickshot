import type { EventBus } from '../core/EventBus.ts';
import type { WeaponEvolutionLevel, WeaponId } from '../core/Types.ts';
import { WEAPON_STATS } from '../weapons/WeaponStats.ts';

/**
 * Pure procedural Web Audio API synthesizer: category-distinct weapon reports,
 * authentic plastic toy *CLACK* transients, shotgun pump rack, sniper bolt cycle,
 * hitmarkers, cube pickups and evolution fanfares.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;
  private sfxVolume = 1.0;
  private uiVolume = 0.8;
  private lastBounceMs = 0;

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain) {
      this.masterGain.gain.value = this.volume;
    }
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
  }

  setUiVolume(vol: number): void {
    this.uiVolume = Math.max(0, Math.min(1, vol));
  }

  playUiClick(accent = false): void {
    if (!this.ctx || !this.masterGain || this.uiVolume <= 0.01) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startFreq = accent ? 1120 : 840;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(accent ? 640 : 480, t + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime((accent ? 0.14 : 0.09) * this.uiVolume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  attachBus(bus: EventBus): void {
    bus.on('shot', ({ weaponId, isPlayer, evolution }) => {
      this.playShot(weaponId, (isPlayer ? 1.0 : 0.25) * this.sfxVolume, evolution ?? 1);
    });
    bus.on('hit', ({ headshot, kill, cracked }) => {
      this.playHitmarker(headshot, kill);
      if (cracked && !kill) {
        this.playArmorCrack();
      }
    });
    bus.on('reloadStart', () => this.playPlasticClack(0.55, 660));
    bus.on('reloadMagIn', () => this.playPlasticClack(0.68, 960));
    bus.on('reloadComplete', () => this.playPlasticClack(0.52, 1140));
    bus.on('weaponCycle', ({ kind }) => {
      if (kind === 'pump') this.playPumpRack();
      else this.playBoltAction();
    });
    bus.on('cubePickup', ({ isPlayer }) => {
      if (isPlayer) this.playCubePickup();
    });
    bus.on('weaponEvolve', ({ level, isPlayer }) => {
      if (isPlayer) this.playEvolutionFanfare(level);
    });
    bus.on('weaponDowngrade', ({ level, isPlayer }) => {
      if (isPlayer) this.playEvolutionReset(level);
    });
    bus.on('brickBreak', () => this.playPlasticClack(0.65, 520));
    bus.on('brickBounce', ({ intensity }) => {
      const now = performance.now();
      if (now - this.lastBounceMs > 95) {
        this.lastBounceMs = now;
        this.playPlasticClack(0.18 * intensity, 1150 + Math.random() * 260);
      }
    });
    bus.on('footstep', ({ sprint, slide }) => {
      if (slide) this.playSlideWhoosh();
      else this.playPlasticClack(sprint ? 0.14 : 0.08, sprint ? 360 : 280);
    });
    bus.on('slideCancel', () => this.playSlideCancel());
    bus.on('adsChange', ({ active }) => this.playAdsTransition(active));
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 0.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private playShot(
    weaponId: WeaponId,
    volScale: number,
    evolution: WeaponEvolutionLevel = 1,
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const cat = WEAPON_STATS[weaponId].category;

    let oscType: OscillatorType = 'triangle';
    let baseFreq = 240;
    let endFreq = 48;
    let bodyDur = 0.12;
    let bodyVol = 0.34;
    let noiseFreq = 1400;
    let noiseQ = 1.1;
    let noiseDur = 0.1;
    let noiseVol = 0.3;

    if (weaponId === 'snap9') {
      baseFreq = 275;
      noiseFreq = 1750;
      bodyDur = 0.1;
      noiseDur = 0.085;
    } else if (weaponId === 'eagle50') {
      oscType = 'sawtooth';
      baseFreq = 140;
      endFreq = 38;
      bodyDur = 0.22;
      bodyVol = 0.48;
      noiseFreq = 1050;
      noiseQ = 0.9;
      noiseDur = 0.2;
      noiseVol = 0.42;
    } else if (weaponId === 'arcBlaster') {
      oscType = 'sawtooth';
      baseFreq = 215;
      noiseFreq = 1380;
      bodyDur = 0.09;
      bodyVol = 0.28;
      noiseDur = 0.08;
      noiseVol = 0.26;
    } else if (weaponId === 'brickP90') {
      oscType = 'triangle';
      baseFreq = 250;
      noiseFreq = 1850;
      bodyDur = 0.075;
      bodyVol = 0.25;
      noiseDur = 0.07;
      noiseVol = 0.24;
    } else if (weaponId === 'brick8Rail') {
      baseFreq = 170;
      noiseFreq = 1120;
      bodyDur = 0.14;
      bodyVol = 0.38;
      noiseDur = 0.13;
      noiseVol = 0.32;
    } else if (weaponId === 'ak47') {
      oscType = 'sawtooth';
      baseFreq = 132;
      endFreq = 40;
      bodyDur = 0.17;
      bodyVol = 0.42;
      noiseFreq = 820;
      noiseQ = 0.95;
      noiseDur = 0.16;
      noiseVol = 0.36;
    } else if (cat === 'shotgun') {
      oscType = 'sawtooth';
      baseFreq = weaponId === 'brickPump12' ? 98 : 118;
      endFreq = 30;
      bodyDur = weaponId === 'brickPump12' ? 0.28 : 0.21;
      bodyVol = weaponId === 'brickPump12' ? 0.56 : 0.44;
      noiseFreq = weaponId === 'brickPump12' ? 620 : 760;
      noiseQ = 0.7;
      noiseDur = weaponId === 'brickPump12' ? 0.26 : 0.18;
      noiseVol = weaponId === 'brickPump12' ? 0.5 : 0.4;
    } else if (cat === 'sniper') {
      oscType = 'sawtooth';
      baseFreq = weaponId === 'block50Cal' ? 84 : 112;
      endFreq = 26;
      bodyDur = weaponId === 'block50Cal' ? 0.42 : 0.34;
      bodyVol = weaponId === 'block50Cal' ? 0.65 : 0.58;
      noiseFreq = weaponId === 'block50Cal' ? 680 : 940;
      noiseQ = 0.65;
      noiseDur = weaponId === 'block50Cal' ? 0.4 : 0.32;
      noiseVol = weaponId === 'block50Cal' ? 0.55 : 0.48;
    }

    const osc = this.ctx.createOscillator();
    osc.type = oscType;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + bodyDur);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(bodyVol * volScale, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + bodyDur + 0.02);
    osc.connect(og).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + bodyDur + 0.03);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = noiseFreq;
    filter.Q.value = noiseQ;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(noiseVol * volScale, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + noiseDur);
    noise.connect(filter).connect(ng).connect(this.masterGain);
    noise.start(t);
    noise.stop(t + noiseDur + 0.02);

    // Pack-a-Brick audio signature (Call of Duty Zombies Pack-a-Punch style).
    if (evolution === 2) {
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(115, t);
      sub.frequency.exponentialRampToValueAtTime(42, t + 0.11);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.14 * volScale, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      sub.connect(sg).connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.13);

      const harm = this.ctx.createOscillator();
      harm.type = 'triangle';
      harm.frequency.setValueAtTime(920, t);
      harm.frequency.exponentialRampToValueAtTime(420, t + 0.075);
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.12 * volScale, t);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      harm.connect(hg).connect(this.masterGain);
      harm.start(t);
      harm.stop(t + 0.09);
    } else if (evolution === 3) {
      // Iconic Pack-a-Punch laser-infused harmonic sweep + deep cannon thump.
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(130, t);
      sub.frequency.exponentialRampToValueAtTime(36, t + 0.16);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.22 * volScale, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      sub.connect(sg).connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.18);

      const pew = this.ctx.createOscillator();
      pew.type = 'sine';
      pew.frequency.setValueAtTime(1620, t);
      pew.frequency.exponentialRampToValueAtTime(340, t + 0.135);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.16 * volScale, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.145);
      pew.connect(pg).connect(this.masterGain);
      pew.start(t);
      pew.stop(t + 0.155);

      const det = this.ctx.createOscillator();
      det.type = 'triangle';
      det.frequency.setValueAtTime(1180, t);
      det.frequency.exponentialRampToValueAtTime(260, t + 0.12);
      const dg = this.ctx.createGain();
      dg.gain.setValueAtTime(0.13 * volScale, t);
      dg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      det.connect(dg).connect(this.masterGain);
      det.start(t);
      det.stop(t + 0.14);
    } else if (evolution === 4) {
      // Mythic OMEGA-BRICK Tier IV Wonder-Weapon report (seismic sub + dual plasma sweeps + ring).
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(155, t);
      sub.frequency.exponentialRampToValueAtTime(28, t + 0.22);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.28 * volScale, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
      sub.connect(sg).connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.24);

      const pew1 = this.ctx.createOscillator();
      pew1.type = 'sine';
      pew1.frequency.setValueAtTime(2150, t);
      pew1.frequency.exponentialRampToValueAtTime(380, t + 0.16);
      const pg1 = this.ctx.createGain();
      pg1.gain.setValueAtTime(0.18 * volScale, t);
      pg1.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      pew1.connect(pg1).connect(this.masterGain);
      pew1.start(t);
      pew1.stop(t + 0.18);

      const pew2 = this.ctx.createOscillator();
      pew2.type = 'sawtooth';
      pew2.frequency.setValueAtTime(1420, t);
      pew2.frequency.exponentialRampToValueAtTime(240, t + 0.15);
      const pf = this.ctx.createBiquadFilter();
      pf.type = 'lowpass';
      pf.frequency.value = 2600;
      const pg2 = this.ctx.createGain();
      pg2.gain.setValueAtTime(0.14 * volScale, t);
      pg2.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      pew2.connect(pf).connect(pg2).connect(this.masterGain);
      pew2.start(t);
      pew2.stop(t + 0.17);

      const ring = this.ctx.createOscillator();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(2637, t + 0.015);
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.08 * volScale, t + 0.015);
      rg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      ring.connect(rg).connect(this.masterGain);
      ring.start(t + 0.015);
      ring.stop(t + 0.19);
    }
  }

  private playPumpRack(): void {
    this.playPlasticClackAt(0.55, 580, 0.14);
    this.playPlasticClackAt(0.62, 820, 0.31);
  }

  private playBoltAction(): void {
    this.playPlasticClackAt(0.36, 980, 0.18);
    this.playPlasticClackAt(0.45, 680, 0.3);
    this.playPlasticClackAt(0.48, 760, 0.5);
    this.playPlasticClackAt(0.55, 1180, 0.64);
  }

  private playPlasticClack(volume: number, freq: number): void {
    this.playPlasticClackAt(volume, freq, 0);
  }

  private playPlasticClackAt(volume: number, freq: number, offsetSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime + offsetSec;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.42, t + 0.042);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq * 1.1;
    filter.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume * this.sfxVolume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  private playHitmarker(headshot: boolean, kill: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const tick = this.ctx.createBufferSource();
      tick.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = headshot ? 3800 : 2400;
      bp.Q.value = headshot ? 2.8 : 2.0;
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(headshot ? 0.2 : 0.16, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      tick.connect(bp).connect(tg).connect(this.masterGain);
      tick.start(t);
      tick.stop(t + 0.038);
    }

    if (headshot) {
      // Bright metallic-polymer double harmonic ping.
      [1980, 2970].forEach((freq, idx) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.085);
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(idx === 0 ? 0.22 : 0.13, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        osc.connect(g).connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 0.1);
      });
    } else {
      // Punchy tactile body snap.
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.048);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.06);
    }

    if (kill) {
      // Low sub-punch.
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(155, t);
      sub.frequency.exponentialRampToValueAtTime(58, t + 0.11);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.28, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      sub.connect(sg).connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.13);

      // Two-step ascending kill confirmation chime.
      const k1 = this.ctx.createOscillator();
      k1.type = 'sine';
      k1.frequency.setValueAtTime(587, t + 0.025);
      k1.frequency.exponentialRampToValueAtTime(880, t + 0.11);
      const kg1 = this.ctx.createGain();
      kg1.gain.setValueAtTime(0.2, t + 0.025);
      kg1.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      k1.connect(kg1).connect(this.masterGain);
      k1.start(t + 0.025);
      k1.stop(t + 0.16);

      const k2 = this.ctx.createOscillator();
      k2.type = 'triangle';
      k2.frequency.setValueAtTime(1174, t + 0.065);
      const kg2 = this.ctx.createGain();
      kg2.gain.setValueAtTime(0.14, t + 0.065);
      kg2.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      k2.connect(kg2).connect(this.masterGain);
      k2.start(t + 0.065);
      k2.stop(t + 0.23);
    }
  }

  private playAdsTransition(entering: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const dur = entering ? 0.06 : 0.05;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(entering ? 650 : 950, t);
    filter.frequency.exponentialRampToValueAtTime(entering ? 1100 : 520, t + dur);
    filter.Q.value = 1.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(entering ? 0.042 : 0.03, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.008);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(t);
    src.stop(t + dur + 0.012);
  }

  private playArmorCrack(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2800, t);
    hp.frequency.exponentialRampToValueAtTime(4200, t + 0.14);
    hp.Q.value = 3.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.28, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    src.connect(hp).connect(ng).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.2);

    const freqs = [2200, 3420];
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + i * 0.02);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.16);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.14, t + i * 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + i * 0.02);
      osc.stop(t + 0.2);
    });
  }

  private playCubePickup(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, t);
    osc.frequency.exponentialRampToValueAtTime(1480, t + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  private playEvolutionFanfare(level: number): void {
    if (!this.ctx || !this.masterGain) return;
    // Crisp mechanical brick-snap assembly clacks before the power-up chime.
    this.playPlasticClackAt(0.45, 760, 0);
    this.playPlasticClackAt(0.55, 1140, 0.07);
    if (level === 4) {
      this.playPlasticClackAt(0.68, 1480, 0.13);
    }

    const t = this.ctx.currentTime + (level === 4 ? 0.16 : 0.11);
    const chord =
      level === 4
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0]
        : level === 3
          ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
          : [440, 554.37, 659.25];
    chord.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = level >= 3 && i >= 3 ? 'sine' : 'triangle';
      const step = level === 4 ? 0.055 : 0.065;
      osc.frequency.setValueAtTime(f, t + i * step);
      const g = this.ctx!.createGain();
      const dur = level === 4 ? 0.56 : level === 3 ? 0.42 : 0.34;
      g.gain.setValueAtTime(level === 4 ? 0.25 : level === 3 ? 0.24 : 0.2, t + i * step);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * step + dur);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + i * step);
      osc.stop(t + i * step + dur + 0.04);
    });
  }

  private playEvolutionReset(keptLevel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = keptLevel > 1 ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(keptLevel > 1 ? 420 : 380, t);
    osc.frequency.exponentialRampToValueAtTime(keptLevel > 1 ? 185 : 120, t + 0.34);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = keptLevel > 1 ? 1400 : 900;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(keptLevel > 1 ? 0.16 : 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  private playSlideWhoosh(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.28);
  }

  private playSlideCancel(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;

    // Upward air/cloth snap cutting the slide momentum.
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, t);
    filter.frequency.exponentialRampToValueAtTime(1450, t + 0.11);
    filter.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(filter).connect(ng).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.13);

    // Grounded sprint-plant thump.
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.065);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.14, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(og).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.08);

    this.playPlasticClackAt(0.18, 540, 0.02);
  }
}
