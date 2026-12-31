import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { FirstPersonHands } from '../weapons/FirstPersonHands.ts';
import { SpringAnimator } from '../weapons/SpringAnimator.ts';
import { ALL_WEAPON_IDS, WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';
import { WEAPON_STATS } from '../weapons/WeaponStats.ts';

describe('First person grip and framing', () => {
  const palette = new PlasticPalette();
  const builder = new BrickBuilder(new BrickGeometryFactory(), palette);

  it('keeps fingers articulated, the bracers team-colored and the mesh budget bounded', () => {
    const hands = new FirstPersonHands(palette);
    hands.setTeam('blue');
    for (const name of ['trigger_glove', 'support_glove']) {
      const glove = hands.root.getObjectByName(name)!;
      for (const digit of ['thumb', 'index', 'middle', 'ring', 'little']) {
        expect(glove.getObjectByName(digit + '_tip')?.parent?.name).toBe(digit);
      }
      const studs = glove.getObjectByName('bracer_studs') as THREE.Mesh;
      expect(studs.material).toBe(palette.get('royalBlue'));
      let triangles = 0,
        meshes = 0;
      glove.traverseVisible((node) => {
        if (node instanceof THREE.Mesh) {
          triangles += node.geometry.index.count / 3;
          meshes++;
          node.geometry.computeBoundingSphere();
          expect(Number.isFinite(node.geometry.boundingSphere.radius)).toBe(true);
        }
      });
      expect(triangles).toBeLessThan(5000);
      expect(meshes).toBeLessThanOrEqual(18);
    }
    hands.setTeam('red');
    expect((hands.root.getObjectByName('hand_guard') as THREE.Mesh).material).toBe(palette.get('red'));
  });

  it.each(ALL_WEAPON_IDS)('batches colored inserts by moving part for %s', (id) => {
    const bp = WEAPON_BLUEPRINTS[id];
    const { parts } = builder.buildModel(bp.specs, bp.scale);
    let count = 0;
    for (const part of Object.values(parts)) {
      const trim = part.children.filter((o) => o.name === 'moldedTrim');
      expect(trim.length).toBeLessThanOrEqual(1);
      if (trim.length) {
        const tiles = trim[0] as THREE.InstancedMesh;
        expect(tiles.isInstancedMesh).toBe(true);
        expect(tiles.instanceColor?.count).toBe(tiles.count);
        count += tiles.count;
      }
    }
    expect(count).toBeGreaterThan(10);
    expect(count).toBe(bp.specs.filter((s) => s.kind === 'trim').length);
  });

  it.each(ALL_WEAPON_IDS)('frames the supporting hand and returns to grip after reloading %s', (id) => {
    const hands = new FirstPersonHands(palette),
      anim = new SpringAnimator();
    const bp = WEAPON_BLUEPRINTS[id],
      st = WEAPON_STATS[id];
    const model = builder.buildModel(bp.specs, bp.scale);
    const mount = new THREE.Group();
    mount.add(model.root, hands.root);
    hands.attachToWeapon(bp, model.parts);
    const rest = hands.getLeftHandPosition().clone();
    model.parts.evo2.visible = true;
    const bumper = model.parts.evo2.getObjectByName('magazineBumper');
    expect(Boolean(bumper)).toBe(['brick8Rail', 'ak47', 'eagle50', 'arcBlaster'].includes(id));
    const camera = new THREE.PerspectiveCamera(58, 4 / 3, 0.008, 10);
    const arms = ['left', 'right'].map((side) => {
      const pivot = hands.root.getObjectByName('forearm_pivot_' + side)!;
      return { pivot, sleeve: pivot.getObjectByName('sleeve')!, elbow: pivot.getObjectByName('upper_arm')! };
    });
    let worstBend = 0,
      maxStretch = 0;
    const wrist = new THREE.Vector3(),
      elbow = new THREE.Vector3();
    for (const dry of [true, false]) {
      const ticks = Math.round((st.shellReloadSec ?? st.reloadSec * (dry ? 1 : 0.82)) * 60);
      for (let i = -40; i <= ticks; i++) {
        const reloadProgress = i > 0 && i < ticks ? i / ticks : 0;
        const reloadPhase = reloadProgress ? 'reloading' : 'idle';
        anim.update(mount, {
          dt: 1 / 60,
          time: i / 60,
          blueprint: bp,
          parts: model.parts,
          speedRatio: 0,
          strafeRatio: 0,
          velY: 0,
          isGrounded: true,
          isSprinting: false,
          isSliding: false,
          isAds: false,
          adsBlend: 0,
          yawDelta: 0,
          pitchDelta: 0,
          reloadPhase,
          reloadProgress,
          reloadMode: st.reloadMode,
          isDryReload: dry,
          cycleAction: st.cycleAction,
          cycleProgress: 0,
          inspectActive: false,
          inspectProgress: 0,
          switchDip: 0,
          evoPopScale: 1,
        });
        hands.update(
          bp,
          model.parts,
          reloadPhase,
          reloadProgress,
          st.reloadMode,
          st.cycleAction,
          0,
          0,
          false,
          1 / 60,
          dry,
          false,
        );
        for (const arm of arms) {
          arm.pivot.getWorldPosition(wrist);
          arm.elbow.getWorldPosition(elbow);
          maxStretch = Math.max(
            maxStretch,
            Math.abs(wrist.distanceTo(elbow) - 0.3),
            Math.abs(arm.sleeve.scale.z - 1),
          );
          worstBend = Math.max(worstBend, 2 * Math.acos(Math.min(1, Math.abs(arm.pivot.quaternion.w))));
        }
        // Regression: the support glove used to pass above the frame during the rack.
        if (dry && i === Math.round(ticks * 0.84)) {
          const projected = arms[0].pivot.getWorldPosition(wrist).project(camera);
          expect(projected.y).toBeLessThan(0.35);
        }
        if (bumper && (i === Math.round(ticks * 0.32) || i === Math.round(ticks * 0.58) || i === ticks)) {
          expect(bumper.position.distanceTo(model.parts.magazine.position)).toBeLessThan(0.0001);
          expect(bumper.quaternion.angleTo(model.parts.magazine.quaternion)).toBeLessThan(0.0001);
        }
        if (i === Math.round(ticks * 0.3) || i === Math.round(ticks * 0.62)) {
          const hand = mount.localToWorld(hands.getLeftHandPosition().clone()).project(camera);
          expect(
            Math.max(Math.abs(hand.x), Math.abs(hand.y), Math.abs(hand.z)),
            id + ' ' + i + ' ' + hand.toArray(),
          ).toBeLessThan(1);
          expect(hands.spareMagMesh.visible).toBe(st.reloadMode === 'shellByShell');
        }
      }
      expect(maxStretch).toBeLessThan(1e-5);
      expect(worstBend).toBeLessThan(Math.PI / 4);
      expect(hands.getLeftHandPosition().distanceTo(rest)).toBeLessThan(0.0001);
      expect(model.parts.magazine.position.length()).toBe(0);
      expect(model.parts.magazine.visible).toBe(true);
      expect(hands.spareMagMesh.visible).toBe(false);
    }
  });
});
