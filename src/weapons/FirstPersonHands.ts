import * as THREE from 'three/webgpu';
import { createRoundedBoxGeometry } from '../bricks/BrickGeometryFactory.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { BrickPartGroup, PlasticColorName, ReloadPhase, WeaponId } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';
import { type CycleAction, type ReloadMode, WEAPON_STATS } from './WeaponStats.ts';

interface ArticulatedHandRig {
  root: THREE.Group;
  fingers: { proximal: THREE.Group; distal: THREE.Group }[];
  thumbBase: THREE.Group;
  thumbTip: THREE.Group;
}

const SPARE_MAG_VISUAL: Record<
  WeaponId,
  { color: PlasticColorName; sx: number; sy: number; sz: number }
> = {
  snap9: { color: 'cyan', sx: 1.0, sy: 1.0, sz: 1.0 },
  eagle50: { color: 'darkGray', sx: 0.95, sy: 1.12, sz: 0.95 },
  arcBlaster: { color: 'royalBlue', sx: 0.95, sy: 1.25, sz: 1.05 },
  brickP90: { color: 'amberTranslucent', sx: 1.35, sy: 0.34, sz: 2.55 },
  brick8Rail: { color: 'royalBlue', sx: 1.0, sy: 1.35, sz: 1.15 },
  ak47: { color: 'orange', sx: 1.02, sy: 1.48, sz: 1.25 },
  brickPump12: { color: 'orange', sx: 0.65, sy: 0.42, sz: 1.05 },
  auto12: { color: 'darkGray', sx: 2.25, sy: 1.15, sz: 1.65 },
  boltAwp: { color: 'darkGray', sx: 1.05, sy: 0.9, sz: 1.35 },
  block50Cal: { color: 'darkGray', sx: 1.18, sy: 1.35, sz: 1.65 },
};

/**
 * Ergonomic sculpted matte-black tactical gloved hands built with smooth rounded
 * geometry, tapered forearm sleeve, dual-layer wrist cuff, armored knuckle carapace,
 * glowing cyan energy seams, and articulated 2-phalanx fingers + thumb.
 */
export class FirstPersonHands {
  readonly root = new THREE.Group();
  readonly spareMagMesh: THREE.Group;
  private spareMagBody: THREE.Mesh;
  private spareMagStud: THREE.Mesh;
  private palette: PlasticPalette;
  private rightRig: ArticulatedHandRig;
  private leftRig: ArticulatedHandRig;
  private rightRest = new THREE.Vector3();
  private leftRest = new THREE.Vector3();
  private rightRestRot = new THREE.Euler();
  private leftRestRot = new THREE.Euler();

  constructor(palette: PlasticPalette) {
    this.palette = palette;
    const carbonMat = palette.get('carbon');
    const graphiteMat = palette.get('adGraphite');
    const slateMat = palette.get('adConcreteDark');
    const mutedCyanMat = palette.get('adCyanMuted');

    this.rightRig = this.buildHandRig(false, carbonMat, graphiteMat, slateMat, mutedCyanMat);
    this.leftRig = this.buildHandRig(true, carbonMat, graphiteMat, slateMat, mutedCyanMat);

    this.spareMagMesh = new THREE.Group();
    this.spareMagMesh.name = 'spareMag';
    this.spareMagBody = new THREE.Mesh(
      createRoundedBoxGeometry(0.026, 0.056, 0.026, 0.004, 2),
      palette.get('cyan'),
    );
    const studProfile: THREE.Vector2[] = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.0082, 0),
      new THREE.Vector2(0.0094, 0.0018),
      new THREE.Vector2(0.0094, 0.0086),
      new THREE.Vector2(0.0074, 0.011),
      new THREE.Vector2(0, 0.011),
    ];
    this.spareMagStud = new THREE.Mesh(
      new THREE.LatheGeometry(studProfile, 16),
      palette.get('cyan'),
    );
    this.spareMagStud.position.set(0, 0.0275, 0);
    this.spareMagMesh.add(this.spareMagBody, this.spareMagStud);
    this.spareMagMesh.position.set(0.026, 0.018, -0.028);
    this.spareMagMesh.rotation.set(0.25, 0.15, -0.45);
    this.spareMagMesh.visible = false;
    this.leftRig.root.add(this.spareMagMesh);

    this.root.add(this.rightRig.root, this.leftRig.root);
  }

  /** Replaces the procedural spare magazine block with a real Kenney GLB magazine prop. */
  setSpareMagModel(model: THREE.Group): void {
    this.spareMagBody.visible = false;
    this.spareMagStud.visible = false;
    const prev = this.spareMagMesh.getObjectByName('spareMagGlb');
    if (prev) this.spareMagMesh.remove(prev);
    model.name = 'spareMagGlb';
    this.spareMagMesh.add(model);
  }

  private buildHandRig(
    isLeft: boolean,
    carbon: THREE.MeshPhysicalNodeMaterial,
    gunmetal: THREE.MeshPhysicalNodeMaterial,
    slate: THREE.MeshPhysicalNodeMaterial,
    neonCyan: THREE.MeshPhysicalNodeMaterial,
  ): ArticulatedHandRig {
    const side = isLeft ? -1 : 1;
    const handRoot = new THREE.Group();

    // Tapered ergonomic forearm sleeve (Capsule + beveled outer armor plate).
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.165, 6, 14), carbon);
    sleeve.scale.set(1.06, 1.0, 0.96);
    sleeve.rotation.x = Math.PI * 0.5 + 0.14;
    sleeve.rotation.z = -side * 0.22;
    sleeve.position.set(side * 0.024, -0.022, 0.128);
    sleeve.castShadow = true;
    sleeve.receiveShadow = true;
    handRoot.add(sleeve);

    const sleevePlate = new THREE.Mesh(
      createRoundedBoxGeometry(0.022, 0.036, 0.145, 0.006, 2),
      gunmetal,
    );
    sleevePlate.position.set(side * 0.044, -0.008, 0.118);
    sleevePlate.rotation.y = side * 0.22;
    sleevePlate.rotation.x = 0.14;
    handRoot.add(sleevePlate);

    const sleeveLine = new THREE.Mesh(
      createRoundedBoxGeometry(0.0045, 0.0045, 0.132, 0.0015, 1),
      neonCyan,
    );
    sleeveLine.position.set(side * 0.056, -0.001, 0.112);
    sleeveLine.rotation.y = side * 0.22;
    sleeveLine.rotation.x = 0.14;
    handRoot.add(sleeveLine);

    // Contoured dual-layer gunmetal wrist cuff + clasp + glowing telemetry pip.
    const cuff = new THREE.Mesh(
      createRoundedBoxGeometry(0.068, 0.03, 0.052, 0.008, 2),
      gunmetal,
    );
    cuff.position.set(side * 0.015, 0.003, 0.048);
    cuff.rotation.y = side * 0.16;
    handRoot.add(cuff);

    const cuffBuckle = new THREE.Mesh(
      createRoundedBoxGeometry(0.034, 0.012, 0.022, 0.003, 2),
      slate,
    );
    cuffBuckle.position.set(side * 0.02, 0.019, 0.046);
    cuffBuckle.rotation.y = side * 0.16;
    handRoot.add(cuffBuckle);

    const cuffTrim = new THREE.Mesh(
      createRoundedBoxGeometry(0.044, 0.0045, 0.0065, 0.0015, 1),
      neonCyan,
    );
    cuffTrim.position.set(side * 0.016, 0.02, 0.033);
    cuffTrim.rotation.y = side * 0.16;
    handRoot.add(cuffTrim);

    // Sculpted rounded palm + thenar thumb muscle pad.
    const palm = new THREE.Mesh(
      createRoundedBoxGeometry(0.038, 0.054, 0.06, 0.011, 2),
      carbon,
    );
    palm.castShadow = true;
    palm.receiveShadow = true;
    handRoot.add(palm);

    const thenar = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.022, 4, 10), carbon);
    thenar.position.set(-side * 0.009, 0.017, 0.006);
    thenar.rotation.set(0.42, -side * 0.25, side * 0.3);
    handRoot.add(thenar);

    // Beveled dorsal armored carapace + recessed glowing cyan ridge.
    const dorsal = new THREE.Mesh(
      createRoundedBoxGeometry(0.016, 0.044, 0.05, 0.005, 2),
      gunmetal,
    );
    dorsal.position.set(side * 0.019, 0.004, 0.001);
    handRoot.add(dorsal);

    const ridgeLine = new THREE.Mesh(
      createRoundedBoxGeometry(0.0042, 0.0055, 0.038, 0.0015, 1),
      neonCyan,
    );
    ridgeLine.position.set(side * 0.0285, 0.01, 0.001);
    handRoot.add(ridgeLine);

    // 4 rounded metacarpal knuckle guards.
    const knuckleGeom = createRoundedBoxGeometry(0.016, 0.012, 0.015, 0.004, 2);
    for (let i = 0; i < 4; i++) {
      const k = new THREE.Mesh(knuckleGeom, slate);
      k.position.set(side * 0.019, 0.019 - i * 0.0128, -0.024);
      handRoot.add(k);
    }

    // 4 articulated rounded fingers (2 phalanges + joint cylinder + armored pad).
    const proxGeom = createRoundedBoxGeometry(0.0125, 0.012, 0.026, 0.004, 2);
    const distGeom = createRoundedBoxGeometry(0.0112, 0.0112, 0.022, 0.0038, 2);
    const jointGeom = new THREE.CylinderGeometry(0.0052, 0.0052, 0.013, 10);
    jointGeom.rotateZ(Math.PI * 0.5);
    const guardGeom = createRoundedBoxGeometry(0.0135, 0.0055, 0.015, 0.002, 1);
    const fingers: { proximal: THREE.Group; distal: THREE.Group }[] = [];

    for (let i = 0; i < 4; i++) {
      const proximal = new THREE.Group();
      proximal.position.set(side * 0.006, 0.019 - i * 0.0128, -0.026);

      const pMesh = new THREE.Mesh(proxGeom, carbon);
      pMesh.position.set(0, 0, -0.012);
      const pGuard = new THREE.Mesh(guardGeom, gunmetal);
      pGuard.position.set(side * 0.002, 0.0042, -0.011);
      const knuckleJoint = new THREE.Mesh(jointGeom, gunmetal);
      knuckleJoint.position.set(0, 0, -0.023);
      proximal.add(pMesh, pGuard, knuckleJoint);

      const distal = new THREE.Group();
      distal.position.set(0, 0, -0.023);
      const dMesh = new THREE.Mesh(distGeom, slate);
      dMesh.position.set(0, 0, -0.01);
      distal.add(dMesh);
      proximal.add(distal);

      handRoot.add(proximal);
      fingers.push({ proximal, distal });
    }

    // Sculpted 2-phalanx thumb.
    const thumbBase = new THREE.Group();
    thumbBase.position.set(-side * 0.01, 0.025, -0.002);
    const tProx = new THREE.Mesh(createRoundedBoxGeometry(0.0145, 0.014, 0.027, 0.0045, 2), carbon);
    tProx.position.set(0, 0, -0.012);
    const tJoint = new THREE.Mesh(jointGeom, gunmetal);
    tJoint.position.set(0, 0, -0.024);
    thumbBase.add(tProx, tJoint);

    const thumbTip = new THREE.Group();
    thumbTip.position.set(0, 0, -0.024);
    const tDist = new THREE.Mesh(createRoundedBoxGeometry(0.013, 0.013, 0.021, 0.0042, 2), gunmetal);
    tDist.position.set(0, 0, -0.009);
    thumbTip.add(tDist);
    thumbBase.add(thumbTip);
    handRoot.add(thumbBase);

    return { root: handRoot, fingers, thumbBase, thumbTip };
  }

  private setFingerCurl(rig: ArticulatedHandRig, isLeft: boolean, curlAmt: number, thumbCurl = 0.35): void {
    const side = isLeft ? -1 : 1;
    for (let i = 0; i < rig.fingers.length; i++) {
      const f = rig.fingers[i];
      const spread = 0.05 * (1.5 - i);
      f.proximal.rotation.y = side * (0.28 + curlAmt * 0.85) + spread * 0.2;
      f.proximal.rotation.x = -0.08 * curlAmt;
      f.distal.rotation.y = side * (0.35 + curlAmt * 0.9);
    }
    rig.thumbBase.rotation.set(-0.22 * thumbCurl, -side * (0.18 + thumbCurl * 0.35), 0);
    rig.thumbTip.rotation.y = side * 0.3 * thumbCurl;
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
    this.rightRestRot.set(
      bp.handRightRot?.x ?? 0,
      bp.handRightRot?.y ?? 0,
      bp.handRightRot?.z ?? 0,
    );
    this.leftRestRot.set(
      bp.handLeftRot?.x ?? 0,
      bp.handLeftRot?.y ?? 0,
      bp.handLeftRot?.z ?? 0,
    );

    this.rightRig.root.position.copy(this.rightRest);
    this.leftRig.root.position.copy(this.leftRest);
    this.rightRig.root.rotation.copy(this.rightRestRot);
    this.leftRig.root.rotation.copy(this.leftRestRot);
    this.leftRig.root.visible = true;
    this.spareMagMesh.visible = false;

    const vis = SPARE_MAG_VISUAL[bp.id];
    const mat = this.palette.get(vis.color);
    this.spareMagBody.material = mat;
    this.spareMagStud.material = mat;
    this.spareMagMesh.scale.set(vis.sx, vis.sy, vis.sz);

    const cat = WEAPON_STATS[bp.id].category;
    if (cat === 'pistol') {
      this.setFingerCurl(this.rightRig, false, 0.78, 0.6);
      this.setFingerCurl(this.leftRig, true, 0.62, 0.45);
    } else if (cat === 'smg') {
      this.setFingerCurl(this.rightRig, false, 0.82, 0.62);
      this.setFingerCurl(this.leftRig, true, 0.62, 0.4);
    } else {
      this.setFingerCurl(this.rightRig, false, 0.8, 0.55);
      this.setFingerCurl(this.leftRig, true, 0.54, 0.28);
    }
  }

  update(
    bp: WeaponBlueprint,
    parts: Record<BrickPartGroup, THREE.Group>,
    reloadPhase: ReloadPhase,
    reloadProgress: number,
    reloadMode: ReloadMode,
    cycleAction: CycleAction,
    cycleProgress: number,
    adsBlend: number,
    inspectActive: boolean,
  ): void {
    const s = bp.scale;
    let rx = this.rightRest.x;
    let ry = this.rightRest.y - adsBlend * 0.004;
    let rz = this.rightRest.z;
    let rrx = this.rightRestRot.x;
    let rry = this.rightRestRot.y;
    let rrz = this.rightRestRot.z;

    let lx = this.leftRest.x;
    let ly = this.leftRest.y;
    let lz = this.leftRest.z;
    let lrx = this.leftRestRot.x;
    let lry = this.leftRestRot.y;
    let lrz = this.leftRestRot.z;
    this.spareMagMesh.visible = false;

    const cat = WEAPON_STATS[bp.id].category;
    if (adsBlend > 0.2 && (cat === 'rifle' || cat === 'shotgun')) {
      ly += adsBlend * 0.004;
      lx += adsBlend * 0.003;
    } else if (adsBlend > 0.25) {
      ly -= adsBlend * 0.016;
      lx -= adsBlend * 0.012;
    }

    if (cycleAction === 'pump' && cycleProgress > 0) {
      lz += parts.pump.position.z * s * 0.024;
      ly += parts.pump.position.y * s * 0.02;
    }

    if (cycleAction === 'bolt' && cycleProgress > 0) {
      const wave = Math.sin(cycleProgress * Math.PI);
      rx += wave * 0.032;
      ry += wave * 0.056;
      rz += wave * 0.048;
      rrx += wave * 0.28;
      rry -= wave * 0.25;
      rrz -= wave * 0.3;
    }

    const easeOut = (t: number): number => {
      const k = 1 - Math.max(0, Math.min(1, t));
      return 1 - k * k * k;
    };
    const easeInOut = (t: number): number => {
      const x = Math.max(0, Math.min(1, t));
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    };

    if (reloadPhase === 'reloading') {
      const p = reloadProgress;
      if (reloadMode === 'topMag') {
        if (p < 0.32) {
          const k = easeInOut(p / 0.32);
          lx += k * 0.01;
          ly += k * 0.075;
          lz -= k * 0.02;
          lrx -= k * 0.32;
        } else if (p < 0.78) {
          const u = easeInOut((p - 0.32) / 0.46);
          this.spareMagMesh.visible = u < 0.88;
          lx += 0.01 - Math.sin(u * Math.PI) * 0.028;
          ly += 0.095 - u * 0.03;
          lz -= 0.025;
          lrx -= 0.38 * (1 - u * 0.5);
        } else {
          const slap = Math.sin(easeOut((p - 0.78) / 0.22) * Math.PI);
          ly += 0.052 - slap * 0.036;
          lz -= 0.02;
          lrx -= 0.2 * (1 - slap);
        }
      } else if (reloadMode === 'drum') {
        if (p < 0.34) {
          const k = easeInOut(p / 0.34);
          lx -= k * 0.06;
          ly -= k * 0.095;
          lz += k * 0.045;
          lrx += k * 0.38;
        } else if (p < 0.84) {
          const u = easeInOut((p - 0.34) / 0.5);
          this.spareMagMesh.visible = u < 0.92;
          lx += -0.06 + u * 0.065;
          ly += -0.095 + u * 0.1;
          lz += 0.045 - u * 0.03;
          lrx += 0.35 * (1 - u);
        } else {
          const bump = Math.sin(easeOut((p - 0.84) / 0.16) * Math.PI);
          ly += bump * 0.034;
        }
      } else if (reloadMode === 'shellByShell') {
        const arc = Math.sin(easeInOut(p) * Math.PI);
        this.spareMagMesh.visible = p < 0.82;
        lx += arc * 0.028;
        ly += -0.055 + arc * 0.072;
        lz += 0.035 - arc * 0.03;
        lrx += (1 - arc) * 0.25;
      } else {
        if (p < 0.28) {
          const k = easeInOut(p / 0.28);
          lx -= k * 0.05;
          ly -= k * 0.072;
          lz += k * 0.032;
          lrx += k * 0.36;
          this.setFingerCurl(this.leftRig, true, 0.45, 0.25);
        } else if (p < 0.76) {
          const u = easeInOut((p - 0.28) / 0.48);
          const arc = Math.sin(u * Math.PI);
          this.spareMagMesh.visible = u < 0.92;
          lx += -0.05 + u * 0.068;
          ly += -0.072 + u * 0.09 + arc * 0.016;
          lz += 0.032 - u * 0.027;
          lrx += 0.32 * (1 - u);
          lry += -0.2 * arc;
          this.setFingerCurl(this.leftRig, true, 0.74, 0.66);
        } else {
          const rackAmt = Math.sin(easeOut((p - 0.76) / 0.24) * Math.PI);
          lx += rackAmt * 0.028;
          ly += rackAmt * 0.084;
          lz += rackAmt * 0.016;
          lrx -= rackAmt * 0.42;
          this.setFingerCurl(this.leftRig, true, 0.65, 0.45);
        }
      }
    } else if (inspectActive) {
      ly -= 0.025;
      lx -= 0.03;
    }

    this.rightRig.root.position.set(rx, ry, rz);
    this.rightRig.root.rotation.set(rrx, rry, rrz);
    this.leftRig.root.position.set(lx, ly, lz);
    this.leftRig.root.rotation.set(lrx, lry, lrz);
  }
}
