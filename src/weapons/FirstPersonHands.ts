import * as THREE from 'three/webgpu';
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
 * Ergonomic matte-black tactical gloved hands with armored segmented knuckles,
 * thin glowing cyan trim lines, and articulated 2-phalanx fingers + thumb.
 * Carries a weapon-matched spare brick mag / drum / shell during reload.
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
    const gunmetalMat = palette.get('gunmetal');
    const slateMat = palette.get('slate');
    const neonCyanMat = palette.get('neonCyan');

    this.rightRig = this.buildHandRig(false, carbonMat, gunmetalMat, slateMat, neonCyanMat);
    this.leftRig = this.buildHandRig(true, carbonMat, gunmetalMat, slateMat, neonCyanMat);

    this.spareMagMesh = new THREE.Group();
    this.spareMagMesh.name = 'spareMag';
    this.spareMagBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.056, 0.026),
      palette.get('cyan'),
    );
    this.spareMagStud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0085, 0.0095, 0.011, 12),
      palette.get('cyan'),
    );
    this.spareMagStud.position.set(0, 0.033, 0);
    this.spareMagMesh.add(this.spareMagBody, this.spareMagStud);
    this.spareMagMesh.position.set(0.026, 0.018, -0.028);
    this.spareMagMesh.rotation.set(0.25, 0.15, -0.45);
    this.spareMagMesh.visible = false;
    this.leftRig.root.add(this.spareMagMesh);

    this.root.add(this.rightRig.root, this.leftRig.root);
  }

  private buildHandRig(
    isLeft: boolean,
    carbon: THREE.MeshPhysicalMaterial,
    gunmetal: THREE.MeshPhysicalMaterial,
    slate: THREE.MeshPhysicalMaterial,
    neonCyan: THREE.MeshPhysicalMaterial,
  ): ArticulatedHandRig {
    const side = isLeft ? -1 : 1;
    const handRoot = new THREE.Group();

    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.052, 0.21), carbon);
    sleeve.position.set(side * 0.024, -0.024, 0.125);
    sleeve.rotation.y = side * 0.22;
    sleeve.rotation.x = 0.15;
    handRoot.add(sleeve);

    const sleeveLine = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.15), neonCyan);
    sleeveLine.position.set(side * 0.054, -0.002, 0.11);
    sleeveLine.rotation.y = side * 0.22;
    sleeveLine.rotation.x = 0.15;
    handRoot.add(sleeveLine);

    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.024, 0.052), gunmetal);
    cuff.position.set(side * 0.016, 0.006, 0.048);
    cuff.rotation.y = side * 0.16;
    handRoot.add(cuff);

    const cuffTrim = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.004, 0.006), neonCyan);
    cuffTrim.position.set(side * 0.016, 0.019, 0.036);
    cuffTrim.rotation.y = side * 0.16;
    handRoot.add(cuffTrim);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.052, 0.058), carbon);
    handRoot.add(palm);

    const dorsal = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.042, 0.048), gunmetal);
    dorsal.position.set(side * 0.02, 0.004, 0.002);
    handRoot.add(dorsal);

    const ridgeLine = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.005, 0.038), neonCyan);
    ridgeLine.position.set(side * 0.028, 0.01, 0.002);
    handRoot.add(ridgeLine);

    const knuckleGeom = new THREE.BoxGeometry(0.014, 0.012, 0.013);
    for (let i = 0; i < 4; i++) {
      const k = new THREE.Mesh(knuckleGeom, slate);
      k.position.set(side * 0.019, 0.02 - i * 0.013, -0.024);
      handRoot.add(k);
    }

    const proxGeom = new THREE.BoxGeometry(0.012, 0.012, 0.026);
    const distGeom = new THREE.BoxGeometry(0.011, 0.011, 0.022);
    const fingers: { proximal: THREE.Group; distal: THREE.Group }[] = [];

    for (let i = 0; i < 4; i++) {
      const proximal = new THREE.Group();
      proximal.position.set(side * 0.006, 0.019 - i * 0.013, -0.026);

      const pMesh = new THREE.Mesh(proxGeom, carbon);
      pMesh.position.set(0, 0, -0.012);
      const pGuard = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.006, 0.016), gunmetal);
      pGuard.position.set(side * 0.002, 0.004, -0.011);
      proximal.add(pMesh, pGuard);

      const distal = new THREE.Group();
      distal.position.set(0, 0, -0.023);
      const dMesh = new THREE.Mesh(distGeom, slate);
      dMesh.position.set(0, 0, -0.01);
      distal.add(dMesh);
      proximal.add(distal);

      handRoot.add(proximal);
      fingers.push({ proximal, distal });
    }

    const thumbBase = new THREE.Group();
    thumbBase.position.set(-side * 0.01, 0.026, -0.002);
    const tProx = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.026), carbon);
    tProx.position.set(0, 0, -0.012);
    thumbBase.add(tProx);

    const thumbTip = new THREE.Group();
    thumbTip.position.set(0, 0, -0.024);
    const tDist = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.013, 0.02), gunmetal);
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

    // Pump-action ride on left hand.
    if (cycleAction === 'pump' && cycleProgress > 0) {
      lz += parts.pump.position.z * s * 0.024;
      ly += parts.pump.position.y * s * 0.02;
    }

    // Bolt-action ride on right hand.
    if (cycleAction === 'bolt' && cycleProgress > 0) {
      const wave = Math.sin(cycleProgress * Math.PI);
      rx += wave * 0.032;
      ry += wave * 0.056;
      rz += wave * 0.048;
      rrx += wave * 0.28;
      rry -= wave * 0.25;
      rrz -= wave * 0.3;
    }

    if (reloadPhase === 'reloading') {
      const p = reloadProgress;
      if (reloadMode === 'topMag') {
        // BRICK-P90: reach over top amber mag, lift off, drop fresh 6x1 block and palm-slap down.
        if (p < 0.32) {
          const k = p / 0.32;
          lx += k * 0.01;
          ly += k * 0.075;
          lz -= k * 0.02;
          lrx -= k * 0.32;
        } else if (p < 0.78) {
          const u = (p - 0.32) / 0.46;
          this.spareMagMesh.visible = u < 0.88;
          lx += 0.01 - Math.sin(u * Math.PI) * 0.028;
          ly += 0.095 - u * 0.03;
          lz -= 0.025;
          lrx -= 0.38 * (1 - u * 0.5);
        } else {
          const slap = Math.sin(((p - 0.78) / 0.22) * Math.PI);
          ly += 0.052 - slap * 0.034;
          lz -= 0.02;
          lrx -= 0.2 * (1 - slap);
        }
      } else if (reloadMode === 'drum') {
        // AUTO-12 BLOCK: drop heavy 4x4 drum and heave fresh drum up.
        if (p < 0.34) {
          const k = p / 0.34;
          lx -= k * 0.06;
          ly -= k * 0.095;
          lz += k * 0.045;
          lrx += k * 0.38;
        } else if (p < 0.84) {
          const u = (p - 0.34) / 0.5;
          this.spareMagMesh.visible = u < 0.92;
          lx += -0.06 + u * 0.065;
          ly += -0.095 + u * 0.1;
          lz += 0.045 - u * 0.03;
          lrx += 0.35 * (1 - u);
        } else {
          const bump = Math.sin(((p - 0.84) / 0.16) * Math.PI);
          ly += bump * 0.032;
        }
      } else if (reloadMode === 'shellByShell') {
        // BRICK-PUMP 12: bring fresh orange shell up into loading port each cycle.
        const arc = Math.sin(p * Math.PI);
        this.spareMagMesh.visible = p < 0.82;
        lx += arc * 0.028;
        ly += -0.055 + arc * 0.072;
        lz += 0.035 - arc * 0.03;
        lrx += (1 - arc) * 0.25;
      } else {
        // Classic magazine reload (pistols, SMGs, rifles, snipers).
        if (p < 0.28) {
          const k = p / 0.28;
          lx -= k * 0.05;
          ly -= k * 0.07;
          lz += k * 0.03;
          lrx += k * 0.35;
          this.setFingerCurl(this.leftRig, true, 0.45, 0.25);
        } else if (p < 0.76) {
          const u = (p - 0.28) / 0.48;
          const arc = Math.sin(u * Math.PI);
          this.spareMagMesh.visible = u < 0.92;
          lx += -0.05 + u * 0.068;
          ly += -0.07 + u * 0.088 + arc * 0.015;
          lz += 0.03 - u * 0.025;
          lrx += 0.32 * (1 - u);
          lry += -0.2 * arc;
          this.setFingerCurl(this.leftRig, true, 0.72, 0.65);
        } else {
          const rackAmt = Math.sin(((p - 0.76) / 0.24) * Math.PI);
          lx += rackAmt * 0.028;
          ly += rackAmt * 0.082;
          lz += rackAmt * 0.015;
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
