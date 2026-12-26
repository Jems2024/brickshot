import * as THREE from 'three/webgpu';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { BrickPartGroup, SnapReloadPhase } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';

/**
 * Voxel-cyberpunk tactical gloved hands & forearm cuffs mounted inside `weaponMount`,
 * so they naturally inherit walk bob, sprint cant, slide tilt, mouse sway, recoil kick,
 * and ADS transitions while animating independently during Snap Reload.
 */
export class FirstPersonHands {
  readonly root = new THREE.Group();
  private rightHand = new THREE.Group();
  private leftHand = new THREE.Group();
  private rightRest = new THREE.Vector3();
  private leftRest = new THREE.Vector3();

  constructor(palette: PlasticPalette) {
    const carbonMat = palette.get('carbon');
    const gunmetalMat = palette.get('gunmetal');
    const neonCyanMat = palette.get('neonCyan');
    const slateMat = palette.get('slate');

    // Right tactical gloved hand gripping handle.
    this.buildGlove(this.rightHand, false, carbonMat, gunmetalMat, neonCyanMat, slateMat);
    // Left tactical support hand cradling foregrip / pump / magazine.
    this.buildGlove(this.leftHand, true, carbonMat, gunmetalMat, neonCyanMat, slateMat);

    this.root.add(this.rightHand, this.leftHand);
  }

  private buildGlove(
    target: THREE.Group,
    isLeft: boolean,
    carbon: THREE.MeshPhysicalMaterial,
    gunmetal: THREE.MeshPhysicalMaterial,
    neonCyan: THREE.MeshPhysicalMaterial,
    slate: THREE.MeshPhysicalMaterial,
  ): void {
    const side = isLeft ? -1 : 1;

    // Forearm sleeve angling back toward player torso.
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.052, 0.16), carbon);
    sleeve.position.set(side * 0.018, -0.02, 0.095);
    sleeve.rotation.y = side * 0.22;
    sleeve.rotation.x = 0.16;
    target.add(sleeve);

    // Armored dorsal wrist cuff + glowing cyan telemetry strip.
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.018, 0.052), gunmetal);
    cuff.position.set(side * 0.014, 0.008, 0.048);
    cuff.rotation.y = side * 0.18;
    target.add(cuff);

    const led = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.006, 0.008), neonCyan);
    led.position.set(side * 0.014, 0.019, 0.036);
    led.rotation.y = side * 0.18;
    target.add(led);

    // Palm block.
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.046, 0.058), carbon);
    palm.position.set(side * 0.004, 0.0, 0.0);
    target.add(palm);

    // Armored knuckle guard plate.
    const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.040, 0.048), slate);
    knuckle.position.set(side * 0.022, 0.003, -0.004);
    target.add(knuckle);

    // Wrapped voxel fingers curving onto weapon grip.
    const fingerGeom = new THREE.BoxGeometry(0.036, 0.012, 0.014);
    for (let i = 0; i < 3; i++) {
      const finger = new THREE.Mesh(fingerGeom, gunmetal);
      finger.position.set(-side * 0.012, 0.014 - i * 0.015, -0.024);
      target.add(finger);
    }

    // Thumb wrap along upper grip.
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.038), carbon);
    thumb.position.set(-side * 0.014, 0.024, 0.006);
    thumb.rotation.x = -0.25;
    target.add(thumb);
  }

  attachToWeapon(bp: WeaponBlueprint): void {
    const s = bp.scale;
    this.rightRest.set(
      bp.handRightLocal.x * s,
      bp.handRightLocal.y * s,
      bp.handRightLocal.z * s,
    );
    this.leftRest.set(
      bp.handLeftLocal.x * s,
      bp.handLeftLocal.y * s,
      bp.handLeftLocal.z * s,
    );
    this.rightHand.position.copy(this.rightRest);
    this.leftHand.position.copy(this.leftRest);
    this.leftHand.visible = true;
    this.rightHand.rotation.set(0, 0, 0);
    this.leftHand.rotation.set(0, 0, 0);
  }

  update(
    bp: WeaponBlueprint,
    parts: Record<BrickPartGroup, THREE.Group>,
    reloadPhase: SnapReloadPhase,
    reloadProgress: number,
    adsBlend: number,
    inspectActive: boolean,
  ): void {
    // Keep right hand firmly planted on grip, gently dipping clear of optic when ADSing.
    this.rightHand.position.copy(this.rightRest);
    this.rightHand.position.y -= adsBlend * 0.004;

    // Default left support hand position.
    let lx = this.leftRest.x;
    let ly = this.leftRest.y;
    let lz = this.leftRest.z;
    let lrx = 0;

    // Drop left hand slightly during ADS so it never clips near the holo optic sightline.
    if (adsBlend > 0.25 && bp.id !== 'sword') {
      ly -= adsBlend * 0.016;
      lx -= adsBlend * 0.012;
    }

    // Track movable Snap Reload pieces with the support hand!
    if (reloadPhase !== 'idle') {
      const p = reloadProgress;
      const s = bp.scale;
      if (bp.id === 'pistol') {
        if (p < 0.72) {
          // Track falling/inserted cyan magazine.
          ly += parts.magazine.position.y * s * 0.55;
        } else {
          // Reach up to rack the orange/red top slide!
          const rackAmt = Math.sin(((p - 0.72) / 0.28) * Math.PI);
          lx += rackAmt * 0.014;
          ly += rackAmt * 0.055;
          lz += rackAmt * 0.095 + parts.slide.position.z * s;
          lrx = -rackAmt * 0.45;
        }
      } else if (bp.id === 'blaster') {
        const reach = p < 0.25 ? p / 0.25 : p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
        ly += reach * 0.058;
        lz += reach * 0.02;
        lrx = -reach * 0.35;
      } else if (bp.id === 'rifle') {
        lz += parts.pump.position.z * s;
        ly += parts.pump.position.y * s;
      }
    } else if (inspectActive) {
      ly -= 0.025;
      lx -= 0.03;
    }

    this.leftHand.position.set(lx, ly, lz);
    this.leftHand.rotation.x = lrx;
  }
}
