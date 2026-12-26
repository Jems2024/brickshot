import * as THREE from 'three/webgpu';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { BrickPartGroup, ReloadPhase } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';

interface ArticulatedHandRig {
  root: THREE.Group;
  fingers: { proximal: THREE.Group; distal: THREE.Group }[];
  thumbBase: THREE.Group;
  thumbTip: THREE.Group;
}

/**
 * Ergonomic matte-black tactical gloved hands with armored segmented knuckles,
 * thin glowing cyan trim lines, and articulated 2-phalanx fingers + thumb.
 * Also holds a fresh cyan Mega Blok spare magazine during classic pistol reload (Ref Image 3).
 */
export class FirstPersonHands {
  readonly root = new THREE.Group();
  readonly spareMagMesh: THREE.Group;
  private rightRig: ArticulatedHandRig;
  private leftRig: ArticulatedHandRig;
  private rightRest = new THREE.Vector3();
  private leftRest = new THREE.Vector3();
  private rightRestRot = new THREE.Euler();
  private leftRestRot = new THREE.Euler();

  constructor(palette: PlasticPalette) {
    const carbonMat = palette.get('carbon');
    const gunmetalMat = palette.get('gunmetal');
    const slateMat = palette.get('slate');
    const neonCyanMat = palette.get('neonCyan');
    const cyanBrickMat = palette.get('cyan');

    this.rightRig = this.buildHandRig(false, carbonMat, gunmetalMat, slateMat, neonCyanMat);
    this.leftRig = this.buildHandRig(true, carbonMat, gunmetalMat, slateMat, neonCyanMat);

    // Fresh cyan Mega Blok magazine carried by left hand during classic pistol reload.
    this.spareMagMesh = new THREE.Group();
    this.spareMagMesh.name = 'spareMag';
    const magBody = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.056, 0.026), cyanBrickMat);
    magBody.position.set(0, 0, 0);
    const magStud = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.011, 12), cyanBrickMat);
    magStud.position.set(0, 0.033, 0);
    this.spareMagMesh.add(magBody, magStud);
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

    // Forearm tactical sleeve angling smoothly back toward shoulder.
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.052, 0.21), carbon);
    sleeve.position.set(side * 0.024, -0.024, 0.125);
    sleeve.rotation.y = side * 0.22;
    sleeve.rotation.x = 0.15;
    handRoot.add(sleeve);

    // Thin glowing cyan seam line along outer forearm.
    const sleeveLine = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.15), neonCyan);
    sleeveLine.position.set(side * 0.054, -0.002, 0.11);
    sleeveLine.rotation.y = side * 0.22;
    sleeveLine.rotation.x = 0.15;
    handRoot.add(sleeveLine);

    // Segmented armored wrist cuff + glowing cyan telemetry pip.
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.024, 0.052), gunmetal);
    cuff.position.set(side * 0.016, 0.006, 0.048);
    cuff.rotation.y = side * 0.16;
    handRoot.add(cuff);

    const cuffTrim = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.004, 0.006), neonCyan);
    cuffTrim.position.set(side * 0.016, 0.019, 0.036);
    cuffTrim.rotation.y = side * 0.16;
    handRoot.add(cuffTrim);

    // Ergonomic palm body.
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.052, 0.058), carbon);
    palm.position.set(side * 0.002, 0.0, 0.0);
    handRoot.add(palm);

    // Back-of-hand armored dorsal plate + thin cyan energy ridge.
    const dorsal = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.042, 0.048), gunmetal);
    dorsal.position.set(side * 0.02, 0.004, 0.002);
    handRoot.add(dorsal);

    const ridgeLine = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.005, 0.038), neonCyan);
    ridgeLine.position.set(side * 0.028, 0.01, 0.002);
    handRoot.add(ridgeLine);

    // Segmented armored knuckle plates (4 bumps across finger base).
    const knuckleGeom = new THREE.BoxGeometry(0.014, 0.012, 0.013);
    for (let i = 0; i < 4; i++) {
      const k = new THREE.Mesh(knuckleGeom, slate);
      k.position.set(side * 0.019, 0.02 - i * 0.013, -0.024);
      handRoot.add(k);
    }

    // 4 articulated fingers (2 phalanges each).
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

    // Articulated thumb (2 phalanges).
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

    if (bp.id === 'pistol') {
      this.setFingerCurl(this.rightRig, false, 0.78, 0.6);
      this.setFingerCurl(this.leftRig, true, 0.62, 0.45);
    } else if (bp.id === 'rifle') {
      this.setFingerCurl(this.rightRig, false, 0.8, 0.55);
      this.setFingerCurl(this.leftRig, true, 0.52, 0.25);
    } else if (bp.id === 'blaster') {
      this.setFingerCurl(this.rightRig, false, 0.82, 0.62);
      this.setFingerCurl(this.leftRig, true, 0.65, 0.4);
    } else {
      this.setFingerCurl(this.rightRig, false, 0.88, 0.7);
      this.setFingerCurl(this.leftRig, true, 0.8, 0.6);
    }
  }

  update(
    bp: WeaponBlueprint,
    parts: Record<BrickPartGroup, THREE.Group>,
    reloadPhase: ReloadPhase,
    reloadProgress: number,
    adsBlend: number,
    inspectActive: boolean,
  ): void {
    this.rightRig.root.position.copy(this.rightRest);
    this.rightRig.root.rotation.copy(this.rightRestRot);
    this.rightRig.root.position.y -= adsBlend * 0.004;

    let lx = this.leftRest.x;
    let ly = this.leftRest.y;
    let lz = this.leftRest.z;
    let lrx = this.leftRestRot.x;
    let lry = this.leftRestRot.y;
    let lrz = this.leftRestRot.z;
    this.spareMagMesh.visible = false;

    // On rifle ADS keep left gloved hand visibly cradling the side of the multicolor handguard (Ref Image 2).
    if (adsBlend > 0.2 && bp.id === 'rifle') {
      ly += adsBlend * 0.004;
      lx += adsBlend * 0.003;
    } else if (adsBlend > 0.25 && bp.id !== 'sword') {
      ly -= adsBlend * 0.018;
      lx -= adsBlend * 0.014;
    }

    // Classic reload hand choreography (matches Reference Image 3 clearly!).
    if (reloadPhase === 'reloading') {
      const p = reloadProgress;
      const s = bp.scale;

      if (bp.id === 'pistol') {
        if (p < 0.28) {
          // Pull down from grip as spent cyan magazine drops free.
          const k = p / 0.28;
          lx -= k * 0.05;
          ly -= k * 0.07;
          lz += k * 0.03;
          lrx += k * 0.35;
          this.setFingerCurl(this.leftRig, true, 0.45, 0.25);
        } else if (p < 0.76) {
          // Lift fresh cyan Mega Blok magazine up into full foreground view & seat it!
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
          // Firm slide rack on the orange/red top slide.
          const rackAmt = Math.sin(((p - 0.76) / 0.24) * Math.PI);
          lx += rackAmt * 0.028;
          ly += rackAmt * 0.088;
          lz += rackAmt * 0.015 + parts.slide.position.z * s;
          lrx -= rackAmt * 0.48;
          this.setFingerCurl(this.leftRig, true, 0.65, 0.45);
        }
      } else if (bp.id === 'blaster') {
        const reach = p < 0.25 ? p / 0.25 : p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
        ly += reach * 0.062;
        lz += reach * 0.018;
        lrx -= reach * 0.35;
      } else if (bp.id === 'rifle') {
        lz += parts.pump.position.z * s;
        ly += parts.pump.position.y * s;
      }
    } else if (inspectActive) {
      ly -= 0.025;
      lx -= 0.03;
    }

    this.leftRig.root.position.set(lx, ly, lz);
    this.leftRig.root.rotation.set(lrx, lry, lrz);
  }
}
