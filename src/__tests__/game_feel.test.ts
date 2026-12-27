import { describe, expect, it } from 'vitest';
import { ProceduralAudio } from '../audio/ProceduralAudio.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import {
  CameraShake,
  MAX_SHAKE_PITCH_RAD,
  MAX_SHAKE_ROLL_RAD,
  MAX_SHAKE_YAW_RAD,
} from '../core/CameraShake.ts';
import { EventBus } from '../core/EventBus.ts';
import { InputManager } from '../core/InputManager.ts';
import { WeaponSystem } from '../weapons/WeaponSystem.ts';

describe('Paso 5 Game Feel (CameraShake, Smooth ADS, Sensitivity Scaling & Audio)', () => {
  it('bounds trauma CameraShake, attenuates cleanly in ADS, and decays back to exact 0', () => {
    const shake = new CameraShake();
    expect(shake.pitch).toBe(0);
    expect(shake.yaw).toBe(0);
    expect(shake.roll).toBe(0);

    shake.addTrauma(5.0);
    expect(shake.getTrauma()).toBe(1.0);
    shake.update(0.016, 0);
    expect(Math.abs(shake.pitch)).toBeLessThanOrEqual(MAX_SHAKE_PITCH_RAD);
    expect(Math.abs(shake.yaw)).toBeLessThanOrEqual(MAX_SHAKE_YAW_RAD);
    expect(Math.abs(shake.roll)).toBeLessThanOrEqual(MAX_SHAKE_ROLL_RAD);
    expect(Number.isFinite(shake.pitch + shake.yaw + shake.roll)).toBe(true);

    // ADS reduces shake amplitude by 65%.
    const hipPitch = new CameraShake();
    const adsPitch = new CameraShake();
    hipPitch.addTrauma(0.8);
    adsPitch.addTrauma(0.8);
    hipPitch.update(0.02, 0);
    adsPitch.update(0.02, 1.0);
    expect(Math.abs(adsPitch.pitch)).toBeCloseTo(Math.abs(hipPitch.pitch) * 0.35, 5);

    // Decays smoothly to exact zero.
    for (let i = 0; i < 40; i++) {
      shake.update(0.02, 0);
    }
    expect(shake.getTrauma()).toBe(0);
    expect(shake.pitch).toBe(0);
    expect(shake.yaw).toBe(0);
    expect(shake.roll).toBe(0);

    shake.addTrauma(0.5);
    shake.reset();
    expect(shake.getTrauma()).toBe(0);
  });

  it('eases ADS smoothly with S-curve and emits adsChange only on state transitions', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const bus = new EventBus();
    const events: boolean[] = [];
    bus.on('adsChange', ({ active }) => events.push(active));

    const sys = new WeaponSystem(builder, bus, palette);
    sys.resetForNewMatch(['brick8Rail', 'snap9']);

    const base = {
      fireHeld: false,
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

    // Enter ADS (smoothstep starts slower than linear at t=0.25).
    sys.update(0.04, 0.04, { ...base, adsHeld: true });
    const midEnter = sys.getAdsBlend();
    expect(midEnter).toBeGreaterThan(0);
    expect(midEnter).toBeLessThan(0.25);
    expect(events).toEqual([true]);

    for (let i = 0; i < 20; i++) {
      sys.update(0.02, 0.06 + i * 0.02, { ...base, adsHeld: true });
    }
    expect(sys.getAdsBlend()).toBeCloseTo(1.0, 4);
    expect(events).toEqual([true]);

    // Exit ADS cleanly.
    sys.update(0.04, 0.5, { ...base, adsHeld: false });
    expect(sys.getAdsBlend()).toBeLessThan(1.0);
    expect(events).toEqual([true, false]);

    for (let i = 0; i < 20; i++) {
      sys.update(0.02, 0.52 + i * 0.02, { ...base, adsHeld: false });
    }
    expect(sys.getAdsBlend()).toBe(0);

    palette.dispose();
    geom.dispose();
  });

  it('scales touch look sensitivity proportionally in ADS and resets on resetState()', () => {
    const fakeCanvas = {} as HTMLCanvasElement;
    const input = new InputManager(fakeCanvas, () => 'boltAwp', () => ['boltAwp', 'snap9']);
    input.setTouchMode(true);

    input.setAdsSensitivityScale(1.0);
    input.addTouchLookDelta(100, 0);
    const hipYaw = input.sampleFrame().yawDelta;

    input.setAdsSensitivityScale(0.5);
    input.addTouchLookDelta(100, 0);
    const adsYaw = input.sampleFrame().yawDelta;
    expect(adsYaw).toBeCloseTo(hipYaw * 0.5, 5);

    // Clamp bounds [0.25, 1.0].
    input.setAdsSensitivityScale(0.05);
    input.addTouchLookDelta(100, 0);
    expect(input.sampleFrame().yawDelta).toBeCloseTo(hipYaw * 0.25, 5);

    input.resetState();
    input.addTouchLookDelta(100, 0);
    expect(input.sampleFrame().yawDelta).toBeCloseTo(hipYaw, 5);
  });

  it('handles layered hit, headshot, kill, slideCancel, and adsChange events safely in headless Node', () => {
    const bus = new EventBus();
    const audio = new ProceduralAudio();
    audio.attachBus(bus);

    expect(() => {
      bus.emit('adsChange', { active: true, weaponId: 'brick8Rail' });
      bus.emit('adsChange', { active: false, weaponId: 'brick8Rail' });
      bus.emit('hit', { headshot: false, kill: false, distance: 12 });
      bus.emit('hit', { headshot: true, kill: false, distance: 18 });
      bus.emit('hit', { headshot: true, kill: true, distance: 25 });
      bus.emit('slideCancel', { speed: 11.4 });
    }).not.toThrow();
  });
});
