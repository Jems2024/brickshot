import { describe, expect, it } from 'vitest';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import { InputManager } from '../core/InputManager.ts';
import { WeaponSystem } from '../weapons/WeaponSystem.ts';
import { getEffectiveStats } from '../weapons/WeaponStats.ts';

describe('Mobile Touch Input Controls & Auto-Fire', () => {
  it('merges analog thumbstick movement, auto-sprint, look delta, ADS toggle and weapon switch', () => {
    const fakeCanvas = {} as HTMLCanvasElement;
    const input = new InputManager(fakeCanvas, () => 'brick8Rail', () => ['brick8Rail', 'snap9']);
    input.setTouchMode(true);

    expect(input.isLocked()).toBe(true);

    input.setTouchMove(0, -0.95);
    input.addTouchLookDelta(20, -10);
    input.setTouchFire(true);
    expect(input.toggleTouchAds()).toBe(true);
    input.triggerReload();
    input.triggerWeaponSwitch('snap9');

    const frame = input.sampleFrame();
    expect(frame.forward).toBeCloseTo(0.95, 2);
    expect(frame.right).toBe(0);
    expect(frame.sprint).toBe(true);
    expect(frame.fire).toBe(true);
    expect(frame.ads).toBe(true);
    expect(frame.reload).toBe(true);
    expect(frame.weaponSwitch).toBe('snap9');
    expect(frame.yawDelta).toBeLessThan(0);
    expect(frame.pitchDelta).toBeGreaterThan(0);

    input.resetState();
    const after = input.sampleFrame();
    expect(after.forward).toBe(0);
    expect(after.fire).toBe(false);
    expect(after.ads).toBe(false);
    expect(after.sprint).toBe(false);
  });

  it('toggles touch auto-fire cleanly and clears it when disabled or reset', () => {
    const fakeCanvas = {} as HTMLCanvasElement;
    const input = new InputManager(fakeCanvas, () => 'brick8Rail', () => ['brick8Rail', 'snap9']);
    input.setTouchMode(true);
    input.setTouchAutoFireEnabled(true);
    expect(input.isTouchAutoFireEnabled()).toBe(true);

    input.setTouchAutoFireHeld(true);
    expect(input.sampleFrame().fire).toBe(true);

    input.setTouchAutoFireEnabled(false);
    expect(input.isTouchAutoFireEnabled()).toBe(false);
    input.setTouchAutoFireHeld(true);
    expect(input.sampleFrame().fire).toBe(false);

    input.setTouchAutoFireEnabled(true);
    input.setTouchAutoFireHeld(true);
    input.resetState();
    expect(input.sampleFrame().fire).toBe(false);
  });

  it('fires semi-auto weapons repeatedly when autoFireTarget stays locked', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const sys = new WeaponSystem(builder, new EventBus(), palette);
    sys.resetForNewMatch(['eagle50', 'snap9']);

    const baseOpts = {
      fireHeld: false,
      adsHeld: false,
      reloadPressed: false,
      inspectPressed: false,
      switchTo: null,
      speedRatio: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      alive: true,
    };

    // Clear brief equip dip.
    sys.update(0.25, 0.25, baseOpts);

    const shot1 = sys.update(0.016, 0.27, { ...baseOpts, autoFireTarget: true });
    expect(shot1?.fired).toBe(true);

    // Advance past semi-auto fire interval while keeping autoFireTarget held true.
    const interval = getEffectiveStats('eagle50', 1).fireIntervalSec;
    const shot2 = sys.update(interval + 0.05, 0.27 + interval + 0.05, {
      ...baseOpts,
      autoFireTarget: true,
    });
    expect(shot2?.fired).toBe(true);

    palette.dispose();
    geom.dispose();
  });
});
