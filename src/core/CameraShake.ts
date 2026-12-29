export const MAX_SHAKE_PITCH_RAD = 0.018;
export const MAX_SHAKE_YAW_RAD = 0.014;
export const MAX_SHAKE_ROLL_RAD = 0.022;
const TRAUMA_DECAY_RATE = 2.6;

/**
 * Bounded deterministic trauma-based camera micro-shake (zero Three.js imports,
 * zero allocations). Automatically attenuated by 65% in ADS to protect aim precision.
 */
export class CameraShake {
  private trauma = 0;
  private time = 0;
  pitch = 0;
  yaw = 0;
  roll = 0;
  flinchPitch = 0;
  flinchYaw = 0;
  flinchRoll = 0;
  reloadPitch = 0;
  reloadRoll = 0;

  addTrauma(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /**
   * Adds a sharp directional camera kick (aim punch) when the player takes damage.
   * Keeps 65% strength in ADS so incoming hits are unmistakably felt.
   */
  addHitFlinch(amount: number, sideSign: number, adsBlend = 0): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const strength = Math.min(1, 0.45 + Math.max(0, amount) / 45);
    const adsScale = 1 - Math.max(0, Math.min(1, adsBlend)) * 0.35;
    const dir = sideSign >= 0 ? 1 : -1;
    this.flinchPitch = Math.max(-0.12, Math.min(0.12, this.flinchPitch + (0.036 + 0.038 * strength) * adsScale));
    this.flinchYaw = Math.max(-0.09, Math.min(0.09, this.flinchYaw + dir * (0.02 + 0.024 * strength) * adsScale));
    this.flinchRoll = Math.max(-0.15, Math.min(0.15, this.flinchRoll + dir * (0.048 + 0.056 * strength) * adsScale));
  }

  /**
   * Subtle synchronized micro-impulse (~1.5° max) for reload weight (mag-out, seat, bolt rack).
   */
  addReloadImpulse(pitchRad: number, rollRad: number): void {
    if (Number.isFinite(pitchRad)) {
      this.reloadPitch = Math.max(-0.026, Math.min(0.026, this.reloadPitch + pitchRad));
    }
    if (Number.isFinite(rollRad)) {
      this.reloadRoll = Math.max(-0.032, Math.min(0.032, this.reloadRoll + rollRad));
    }
  }

  getTrauma(): number {
    return this.trauma;
  }

  reset(): void {
    this.trauma = 0;
    this.pitch = 0;
    this.yaw = 0;
    this.roll = 0;
    this.flinchPitch = 0;
    this.flinchYaw = 0;
    this.flinchRoll = 0;
    this.reloadPitch = 0;
    this.reloadRoll = 0;
  }

  update(rawDt: number, adsBlend = 0): void {
    const dt = Math.min(0.05, Math.max(0, Number.isFinite(rawDt) ? rawDt : 0));

    // Smooth exponential recovery for directional hit flinch & reload impulses (independent of trauma).
    const flinchDecay = Math.exp(-dt * 10.5);
    this.flinchPitch *= flinchDecay;
    this.flinchYaw *= flinchDecay;
    this.flinchRoll *= flinchDecay;
    if (Math.abs(this.flinchPitch) < 1e-4) this.flinchPitch = 0;
    if (Math.abs(this.flinchYaw) < 1e-4) this.flinchYaw = 0;
    if (Math.abs(this.flinchRoll) < 1e-4) this.flinchRoll = 0;

    const reloadDecay = Math.exp(-dt * 12.5);
    this.reloadPitch *= reloadDecay;
    this.reloadRoll *= reloadDecay;
    if (Math.abs(this.reloadPitch) < 1e-4) this.reloadPitch = 0;
    if (Math.abs(this.reloadRoll) < 1e-4) this.reloadRoll = 0;

    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY_RATE * dt);
    if (this.trauma <= 1e-4) {
      this.trauma = 0;
      this.pitch = 0;
      this.yaw = 0;
      this.roll = 0;
      return;
    }

    this.time += dt;
    const adsClamped = Math.max(0, Math.min(1, adsBlend));
    const amp = this.trauma * this.trauma * (1 - adsClamped * 0.65);

    this.pitch =
      (Math.sin(this.time * 31.4) * 0.65 + Math.sin(this.time * 57.1 + 1.1) * 0.35) *
      MAX_SHAKE_PITCH_RAD *
      amp;
    this.yaw =
      (Math.cos(this.time * 26.8 + 0.7) * 0.65 + Math.sin(this.time * 49.3 + 2.4) * 0.35) *
      MAX_SHAKE_YAW_RAD *
      amp;
    this.roll =
      (Math.sin(this.time * 22.5 + 1.9) * 0.65 + Math.cos(this.time * 43.7) * 0.35) *
      MAX_SHAKE_ROLL_RAD *
      amp;
  }
}
