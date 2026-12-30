import type { GraphicsQuality } from './Types.ts';

const SCALE_STEPS = [1.0, 0.88, 0.76, 0.66, 0.58] as const;

export interface AdaptivePerfStep {
  dprChanged: boolean;
  targetDpr: number;
  disableBackdropBlur: boolean;
  reduceUltraAo: boolean;
}

/**
 * Pure, DOM-free adaptive DPR & effect governor tuned to keep frame pacing
 * fluid on both PC (including integrated GPUs) and mobile across all quality tiers.
 */
export class AdaptivePerformanceGovernor {
  private quality: GraphicsQuality = 'low';
  private baseDpr = 1;
  private minDpr = 0.72;
  private emaFrameMs = 16.67;
  private lowFpsAccum = 0;
  private highFpsAccum = 0;
  private cooldownSec = 0;
  private tier = 0;

  configure(isMobile: boolean, quality: GraphicsQuality, baseDpr: number): void {
    this.quality = quality;
    this.baseDpr = Math.max(0.5, baseDpr);
    this.minDpr = isMobile ? 0.65 : 0.72;
    this.emaFrameMs = 16.67;
    this.lowFpsAccum = 0;
    this.highFpsAccum = 0;
    this.cooldownSec = 1.2;
    this.tier = 0;
  }

  getTier(): number {
    return this.tier;
  }

  getTargetDpr(): number {
    const scaled = this.baseDpr * SCALE_STEPS[this.tier];
    return Math.max(this.minDpr, Math.min(this.baseDpr, Number(scaled.toFixed(2))));
  }

  shouldDisableBackdropBlur(): boolean {
    return this.quality === 'low' || this.tier >= 1;
  }

  shouldReduceUltraAo(): boolean {
    return this.quality === 'ultra' && this.tier >= 3;
  }

  update(rawDtSec: number): AdaptivePerfStep {
    if (!Number.isFinite(rawDtSec) || rawDtSec <= 0 || rawDtSec > 0.12) {
      return {
        dprChanged: false,
        targetDpr: this.getTargetDpr(),
        disableBackdropBlur: this.shouldDisableBackdropBlur(),
        reduceUltraAo: this.shouldReduceUltraAo(),
      };
    }

    this.emaFrameMs = this.emaFrameMs * 0.9 + rawDtSec * 1000 * 0.1;
    this.cooldownSec = Math.max(0, this.cooldownSec - rawDtSec);
    let dprChanged = false;

    if (this.emaFrameMs > 20.5) {
      this.lowFpsAccum += rawDtSec;
      this.highFpsAccum = 0;
      if (
        this.lowFpsAccum >= 1.1 &&
        this.cooldownSec <= 0 &&
        this.tier < SCALE_STEPS.length - 1
      ) {
        this.tier++;
        this.lowFpsAccum = 0;
        this.cooldownSec = 1.8;
        dprChanged = true;
      }
    } else if (this.emaFrameMs < 17.4) {
      this.highFpsAccum += rawDtSec;
      this.lowFpsAccum = 0;
      if (this.highFpsAccum >= 3.2 && this.cooldownSec <= 0 && this.tier > 0) {
        this.tier--;
        this.highFpsAccum = 0;
        this.cooldownSec = 2.5;
        dprChanged = true;
      }
    } else {
      const decay = Math.max(0, 1 - rawDtSec * 1.5);
      this.lowFpsAccum *= decay;
      this.highFpsAccum *= decay;
    }

    return {
      dprChanged,
      targetDpr: this.getTargetDpr(),
      disableBackdropBlur: this.shouldDisableBackdropBlur(),
      reduceUltraAo: this.shouldReduceUltraAo(),
    };
  }
}
