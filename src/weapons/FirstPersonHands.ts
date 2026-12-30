import * as THREE from 'three/webgpu';
import { createRoundedBoxGeometry } from '../bricks/BrickGeometryFactory.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { BrickPartGroup, PlasticColorName, ReloadPhase, TeamId, WeaponId } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';
import { type CycleAction, type ReloadMode, WEAPON_STATS } from './WeaponStats.ts';

interface ArticulatedHandRig {
  root: THREE.Group;
  forearmPivot: THREE.Group;
  fingers: { proximal: THREE.Group; distal: THREE.Group }[];
  thumbBase: THREE.Group;
  thumbTip: THREE.Group;
}

interface WeaponPartAnchors {
  /** Unscaled stud-space resting grip point of parts.magazine. */
  magRestStud: THREE.Vector3;
  hasMag: boolean;
  /** Unscaled stud-space resting grip point of parts.bolt or parts.slide. */
  boltRestStud: THREE.Vector3;
  hasBolt: boolean;
  /** Unscaled stud-space resting grip point of parts.pump. */
  pumpRestStud: THREE.Vector3;
  hasPump: boolean;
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
  private spareMagDrum: THREE.Mesh;
  private spareMagCurved: THREE.Mesh;
  private spareMagShell: THREE.Mesh;
  private palette: PlasticPalette;
  private teamArmorMeshes: THREE.Mesh[] = [];
  private teamAccentMeshes: THREE.Mesh[] = [];
  private currentTeam: TeamId = 'red';
  private baseRightIndexCurl = 0.8;
  private baseRightThumbCurl = 0.55;
  private triggerPull = 0;
  private rightRig: ArticulatedHandRig;
  private leftRig: ArticulatedHandRig;
  private rightRest = new THREE.Vector3();
  private leftRest = new THREE.Vector3();
  private rightRestRot = new THREE.Euler();
  private leftRestRot = new THREE.Euler();
  private anchorsCache = new Map<WeaponId, WeaponPartAnchors>();
  private currentAnchors: WeaponPartAnchors | null = null;
  private readonly leftShoulder = new THREE.Vector3(-0.22, -0.22, 0.36);
  private readonly rightShoulder = new THREE.Vector3(0.22, -0.22, 0.36);
  private readonly plusZ = new THREE.Vector3(0, 0, 1);
  private tmpWristLocal = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpInvHandQ = new THREE.Quaternion();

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

    // Weapon-matched spare mag silhouette variants (curved AK/M4, drum Auto-12, shell Pump-12).
    this.spareMagCurved = new THREE.Mesh(
      createRoundedBoxGeometry(0.024, 0.036, 0.025, 0.004, 2),
      palette.get('orange'),
    );
    this.spareMagCurved.position.set(0, -0.026, -0.009);
    this.spareMagCurved.rotation.x = 0.34;
    this.spareMagCurved.visible = false;

    this.spareMagDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.022, 16),
      palette.get('darkGray'),
    );
    this.spareMagDrum.rotation.z = Math.PI * 0.5;
    this.spareMagDrum.visible = false;

    this.spareMagShell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0085, 0.0085, 0.044, 12),
      palette.get('orange'),
    );
    this.spareMagShell.rotation.x = Math.PI * 0.5;
    this.spareMagShell.visible = false;

    this.spareMagMesh.add(
      this.spareMagBody,
      this.spareMagStud,
      this.spareMagCurved,
      this.spareMagDrum,
      this.spareMagShell,
    );
    this.spareMagMesh.position.set(0.026, 0.018, -0.028);
    this.spareMagMesh.rotation.set(0.25, 0.15, -0.45);
    this.spareMagMesh.visible = false;
    this.leftRig.root.add(this.spareMagMesh);

    this.root.add(this.rightRig.root, this.leftRig.root);
    this.setTeam('red');
  }

  /** Applies team-colored studded brick armor & accent trim to both first-person hands. */
  setTeam(team: TeamId): void {
    this.currentTeam = team;
    const armorMat = this.palette.get(team === 'red' ? 'red' : 'royalBlue');
    const accentMat = this.palette.get(team === 'red' ? 'adAmber' : 'adCyanMuted');
    for (const m of this.teamArmorMeshes) m.material = armorMat;
    for (const m of this.teamAccentMeshes) m.material = accentMat;
  }

  getTeam(): TeamId {
    return this.currentTeam;
  }

  triggerShot(): void {
    this.triggerPull = 1.0;
  }

  getTriggerPull(): number {
    return this.triggerPull;
  }

  getRightIndexCurl(): number {
    return this.rightRig.fingers[0].proximal.rotation.y;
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

    // Articulated forearm pivot at wrist so sleeves always aim cleanly back to the virtual shoulder.
    const forearmPivot = new THREE.Group();
    forearmPivot.name = isLeft ? 'forearm_pivot_left' : 'forearm_pivot_right';
    forearmPivot.position.set(side * 0.015, 0.002, 0.044);
    handRoot.add(forearmPivot);

    // Extended tapered forearm sleeve aligned straight along +Z from wrist pivot.
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.25, 6, 14), carbon);
    sleeve.scale.set(1.08, 1.0, 0.96);
    sleeve.rotation.x = Math.PI * 0.5;
    sleeve.position.set(0, 0, 0.13);
    sleeve.castShadow = true;
    sleeve.receiveShadow = true;
    forearmPivot.add(sleeve);

    // Team-colored studded brick forearm armor plate.
    const sleevePlate = new THREE.Mesh(
      createRoundedBoxGeometry(0.024, 0.038, 0.148, 0.006, 2),
      gunmetal,
    );
    sleevePlate.position.set(side * 0.026, 0.006, 0.088);
    forearmPivot.add(sleevePlate);
    this.teamArmorMeshes.push(sleevePlate);

    const sleeveStudGeom = new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 10);
    sleeveStudGeom.rotateZ(Math.PI * 0.5);
    for (let i = 0; i < 3; i++) {
      const stud = new THREE.Mesh(sleeveStudGeom, gunmetal);
      const sz = -0.04 + i * 0.04;
      stud.position.set(side * 0.0135, 0, sz);
      sleevePlate.add(stud);
      this.teamArmorMeshes.push(stud);
    }

    const sleeveLine = new THREE.Mesh(
      createRoundedBoxGeometry(0.0045, 0.0045, 0.132, 0.0015, 1),
      neonCyan,
    );
    sleeveLine.position.set(side * 0.039, 0.012, 0.088);
    forearmPivot.add(sleeveLine);
    this.teamAccentMeshes.push(sleeveLine);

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
    this.teamAccentMeshes.push(cuffTrim);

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

    // Team-colored studded dorsal hand armor carapace + glowing accent ridge.
    const dorsal = new THREE.Mesh(
      createRoundedBoxGeometry(0.016, 0.044, 0.05, 0.005, 2),
      gunmetal,
    );
    dorsal.position.set(side * 0.019, 0.004, 0.001);
    handRoot.add(dorsal);
    this.teamArmorMeshes.push(dorsal);

    for (let i = 0; i < 2; i++) {
      const mStud = new THREE.Mesh(sleeveStudGeom, gunmetal);
      mStud.scale.setScalar(0.8);
      mStud.position.set(side * 0.009, -0.008 + i * 0.016, 0.0);
      dorsal.add(mStud);
      this.teamArmorMeshes.push(mStud);
    }

    const ridgeLine = new THREE.Mesh(
      createRoundedBoxGeometry(0.0042, 0.0055, 0.038, 0.0015, 1),
      neonCyan,
    );
    ridgeLine.position.set(side * 0.0285, 0.01, 0.001);
    handRoot.add(ridgeLine);
    this.teamAccentMeshes.push(ridgeLine);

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

    return { root: handRoot, forearmPivot, fingers, thumbBase, thumbTip };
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

  private computePartCenterStud(grp: THREE.Group | undefined): { center: THREE.Vector3; valid: boolean } {
    if (!grp || grp.children.length === 0) {
      return { center: new THREE.Vector3(), valid: false };
    }
    const box = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    const childMat = new THREE.Matrix4();
    let any = false;
    grp.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      mesh.geometry.computeBoundingBox();
      if (!mesh.geometry.boundingBox) return;
      tmpBox.copy(mesh.geometry.boundingBox);
      if (obj !== grp) {
        obj.updateMatrix();
        childMat.copy(obj.matrix);
        tmpBox.applyMatrix4(childMat);
      }
      if (!any) {
        box.copy(tmpBox);
        any = true;
      } else {
        box.union(tmpBox);
      }
    });
    if (!any) return { center: new THREE.Vector3(), valid: false };
    const center = new THREE.Vector3();
    box.getCenter(center);
    return { center, valid: true };
  }

  private aimForearmTowardShoulder(rig: ArticulatedHandRig, shoulder: THREE.Vector3): void {
    // Convert virtual shoulder into handRoot local space so sleeve +Z points straight back to shoulder.
    this.tmpInvHandQ.copy(rig.root.quaternion).invert();
    this.tmpWristLocal.copy(rig.forearmPivot.position).applyQuaternion(rig.root.quaternion).add(rig.root.position);
    this.tmpDir.copy(shoulder).sub(this.tmpWristLocal);
    if (this.tmpDir.lengthSq() < 1e-6) return;
    this.tmpDir.normalize().applyQuaternion(this.tmpInvHandQ);
    rig.forearmPivot.quaternion.setFromUnitVectors(this.plusZ, this.tmpDir);
  }

  getLeftHandPosition(): THREE.Vector3 {
    return this.leftRig.root.position;
  }

  getRightHandPosition(): THREE.Vector3 {
    return this.rightRig.root.position;
  }

  getLeftForearmQuaternion(): THREE.Quaternion {
    return this.leftRig.forearmPivot.quaternion;
  }

  attachToWeapon(bp: WeaponBlueprint, parts?: Record<BrickPartGroup, THREE.Group>): void {
    const s = bp.scale;
    if (parts) {
      let cached = this.anchorsCache.get(bp.id);
      if (!cached) {
        const magRes = this.computePartCenterStud(parts.magazine);
        const boltRes = this.computePartCenterStud(parts.bolt);
        const slideRes = boltRes.valid ? boltRes : this.computePartCenterStud(parts.slide);
        const pumpRes = this.computePartCenterStud(parts.pump);
        cached = {
          magRestStud: magRes.center,
          hasMag: magRes.valid,
          boltRestStud: slideRes.center,
          hasBolt: slideRes.valid,
          pumpRestStud: pumpRes.center,
          hasPump: pumpRes.valid,
        };
        this.anchorsCache.set(bp.id, cached);
      }
      this.currentAnchors = cached;
    } else {
      this.currentAnchors = this.anchorsCache.get(bp.id) ?? null;
    }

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
    this.spareMagCurved.material = mat;
    this.spareMagDrum.material = mat;
    this.spareMagShell.material = mat;
    this.spareMagMesh.scale.set(vis.sx, vis.sy, vis.sz);

    // Select weapon-accurate spare magazine silhouette (hide default box when drum/shell active).
    const useGlb = Boolean(this.spareMagMesh.getObjectByName('spareMagGlb'));
    const isDrum = bp.id === 'auto12';
    const isShell = bp.id === 'brickPump12';
    const isCurved = bp.id === 'ak47' || bp.id === 'brick8Rail';
    this.spareMagBody.visible = !useGlb && !isDrum && !isShell;
    this.spareMagStud.visible = !useGlb && !isDrum && !isShell;
    this.spareMagCurved.visible = !useGlb && isCurved;
    this.spareMagDrum.visible = !useGlb && isDrum;
    this.spareMagShell.visible = !useGlb && isShell;

    const cat = WEAPON_STATS[bp.id].category;
    if (cat === 'pistol') {
      this.baseRightIndexCurl = 0.78;
      this.baseRightThumbCurl = 0.6;
      this.setFingerCurl(this.rightRig, false, 0.78, 0.6);
      this.setFingerCurl(this.leftRig, true, 0.62, 0.45);
    } else if (cat === 'smg') {
      this.baseRightIndexCurl = 0.82;
      this.baseRightThumbCurl = 0.62;
      this.setFingerCurl(this.rightRig, false, 0.82, 0.62);
      this.setFingerCurl(this.leftRig, true, 0.62, 0.4);
    } else {
      this.baseRightIndexCurl = 0.8;
      this.baseRightThumbCurl = 0.55;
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
    dt = 0.016,
    isDryReload = true,
    isSprinting = false,
  ): void {
    // Decay live trigger pull smoothly.
    this.triggerPull *= Math.exp(-Math.max(0, dt) * 18);
    if (this.triggerPull < 1e-3) this.triggerPull = 0;

    // Live right index finger: trigger discipline during reload/sprint/inspect, squeeze on fire!
    const indexFinger = this.rightRig.fingers[0];
    if (reloadPhase === 'reloading' || isSprinting || inspectActive) {
      const relaxed = 0.22;
      indexFinger.proximal.rotation.y = 0.28 + relaxed * 0.85 + 0.015;
      indexFinger.proximal.rotation.x = -0.02;
      indexFinger.distal.rotation.y = 0.35 + relaxed * 0.9;
    } else {
      const curl = Math.min(1.25, this.baseRightIndexCurl + this.triggerPull * 0.42);
      indexFinger.proximal.rotation.y = 0.28 + curl * 0.85 + 0.015;
      indexFinger.proximal.rotation.x = -0.08 * curl;
      indexFinger.distal.rotation.y = 0.35 + curl * 0.9;
    }
    this.rightRig.thumbBase.rotation.set(-0.22 * this.baseRightThumbCurl, -(0.18 + this.baseRightThumbCurl * 0.35), 0);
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
      if (this.currentAnchors?.hasPump) {
        lx = (this.currentAnchors.pumpRestStud.x + parts.pump.position.x) * s - 0.014;
        ly = (this.currentAnchors.pumpRestStud.y + parts.pump.position.y) * s - 0.01;
        lz = (this.currentAnchors.pumpRestStud.z + parts.pump.position.z) * s;
      } else {
        lz += parts.pump.position.z * s;
        ly += parts.pump.position.y * s;
      }
    }

    if (cycleAction === 'bolt' && cycleProgress > 0) {
      const wave = Math.sin(cycleProgress * Math.PI);
      if (this.currentAnchors?.hasBolt) {
        const bx = (this.currentAnchors.boltRestStud.x + parts.bolt.position.x) * s + 0.012;
        const by = (this.currentAnchors.boltRestStud.y + parts.bolt.position.y) * s;
        const bz = (this.currentAnchors.boltRestStud.z + parts.bolt.position.z) * s;
        const grab = Math.sin(Math.min(1, cycleProgress) * Math.PI);
        rx = THREE.MathUtils.lerp(rx, bx, grab);
        ry = THREE.MathUtils.lerp(ry, by, grab);
        rz = THREE.MathUtils.lerp(rz, bz, grab);
      } else {
        rx += wave * 0.032;
        ry += wave * 0.056;
        rz += wave * 0.048;
      }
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
      const anc = this.currentAnchors;
      const hasRealMag = Boolean(anc?.hasMag);

      // Exact live anchor positions of the REAL moving magazine & bolt/slide inside weaponMount space!
      const magX = anc?.hasMag ? (anc.magRestStud.x + parts.magazine.position.x) * s : lx;
      const magY = anc?.hasMag ? (anc.magRestStud.y + parts.magazine.position.y) * s : ly - 0.06;
      const magZ = anc?.hasMag ? (anc.magRestStud.z + parts.magazine.position.z) * s : lz;
      const boltX = anc?.hasBolt ? (anc.boltRestStud.x + parts.bolt.position.x + parts.slide.position.x) * s : lx;
      const boltY = anc?.hasBolt ? (anc.boltRestStud.y + parts.bolt.position.y + parts.slide.position.y) * s : ly + 0.06;
      const boltZ = anc?.hasBolt ? (anc.boltRestStud.z + parts.bolt.position.z + parts.slide.position.z) * s : lz;
      const pouchX = -0.095;
      const pouchY = -0.175;
      const pouchZ = 0.055;

      if (reloadMode === 'topMag') {
        if (p < 0.10) {
          const k = easeInOut(p / 0.10);
          lx = THREE.MathUtils.lerp(lx, magX - 0.012, k);
          ly = THREE.MathUtils.lerp(ly, magY + 0.014, k);
          lz = THREE.MathUtils.lerp(lz, magZ, k);
          lrx -= k * 0.34;
        } else if (p < 0.38) {
          // Hand rigidly locked onto the REAL top-mounted P90 magazine lifting off!
          lx = magX - 0.012;
          ly = magY + 0.014;
          lz = magZ;
          lrx -= 0.34;
          this.setFingerCurl(this.leftRig, true, 0.78, 0.65);
        } else if (p < 0.52) {
          const u = easeInOut((p - 0.38) / 0.14);
          lx = THREE.MathUtils.lerp(magX - 0.012, pouchX, u);
          ly = THREE.MathUtils.lerp(magY + 0.014, pouchY, u);
          lz = THREE.MathUtils.lerp(magZ, pouchZ, u);
          this.spareMagMesh.visible = !hasRealMag;
        } else if (p < 0.80) {
          // Hand locks onto the REAL fresh magazine lowering straight into the top rail!
          lx = magX - 0.012;
          ly = magY + 0.016;
          lz = magZ;
          lrx -= 0.28;
          this.spareMagMesh.visible = !hasRealMag;
          this.setFingerCurl(this.leftRig, true, 0.8, 0.68);
        } else {
          const slap = easeOut((p - 0.80) / 0.20);
          lx = THREE.MathUtils.lerp(isDryReload ? boltX - 0.018 : magX - 0.01, this.leftRest.x, slap);
          ly = THREE.MathUtils.lerp(isDryReload ? boltY : magY + 0.022, this.leftRest.y, slap);
          lz = THREE.MathUtils.lerp(isDryReload ? boltZ : magZ, this.leftRest.z, slap);
          lrx -= (1 - slap) * 0.25;
        }
      } else if (reloadMode === 'drum') {
        if (p < 0.10) {
          const k = easeInOut(p / 0.10);
          lx = THREE.MathUtils.lerp(lx, magX - 0.02, k);
          ly = THREE.MathUtils.lerp(ly, magY - 0.008, k);
          lz = THREE.MathUtils.lerp(lz, magZ, k);
          lrx += k * 0.36;
        } else if (p < 0.38) {
          lx = magX - 0.02;
          ly = magY - 0.008;
          lz = magZ;
          lrx += 0.36;
          this.setFingerCurl(this.leftRig, true, 0.78, 0.62);
        } else if (p < 0.52) {
          const u = easeInOut((p - 0.38) / 0.14);
          lx = THREE.MathUtils.lerp(magX - 0.02, pouchX, u);
          ly = THREE.MathUtils.lerp(magY - 0.008, pouchY, u);
          lz = THREE.MathUtils.lerp(magZ, pouchZ, u);
          this.spareMagMesh.visible = !hasRealMag;
        } else if (p < 0.82) {
          lx = magX - 0.02;
          ly = magY - 0.006;
          lz = magZ;
          lrx += 0.28;
          this.spareMagMesh.visible = !hasRealMag;
          this.setFingerCurl(this.leftRig, true, 0.82, 0.7);
        } else if (isDryReload) {
          const rack = Math.sin(easeOut((p - 0.82) / 0.18) * Math.PI);
          lx = THREE.MathUtils.lerp(this.leftRest.x, boltX - 0.018, rack);
          ly = THREE.MathUtils.lerp(this.leftRest.y, boltY, rack);
          lz = THREE.MathUtils.lerp(this.leftRest.z, boltZ, rack);
          lrx -= rack * 0.36;
        } else {
          const u = easeOut((p - 0.82) / 0.18);
          lx = THREE.MathUtils.lerp(magX - 0.018, this.leftRest.x, u);
          ly = THREE.MathUtils.lerp(magY, this.leftRest.y, u);
          lz = THREE.MathUtils.lerp(magZ, this.leftRest.z, u);
        }
      } else if (reloadMode === 'shellByShell') {
        const arc = Math.sin(easeInOut(p) * Math.PI);
        this.spareMagMesh.visible = p < 0.82;
        const portX = anc?.hasPump ? anc.pumpRestStud.x * s - 0.012 : this.leftRest.x;
        const portY = (anc?.hasPump ? anc.pumpRestStud.y * s : this.leftRest.y) - 0.025;
        const portZ = (anc?.hasPump ? anc.pumpRestStud.z * s : this.leftRest.z) + 0.045;
        lx = THREE.MathUtils.lerp(pouchX * 0.65, portX, arc);
        ly = THREE.MathUtils.lerp(pouchY * 0.65, portY, arc);
        lz = THREE.MathUtils.lerp(pouchZ, portZ, arc);
        lrx += (1 - arc) * 0.28;
      } else {
        // Classic & AK rock-and-lock: left hand locks directly onto the REAL moving magazine & bolt/slide!
        const outEnd = 0.36;
        const grabEnd = isDryReload ? 0.48 : 0.52;
        const inEnd = isDryReload ? 0.74 : 0.84;

        if (p < 0.10) {
          const k = easeInOut(p / 0.10);
          lx = THREE.MathUtils.lerp(lx, magX - 0.016, k);
          ly = THREE.MathUtils.lerp(ly, magY, k);
          lz = THREE.MathUtils.lerp(lz, magZ, k);
          lrx += k * 0.32;
          this.setFingerCurl(this.leftRig, true, 0.46, 0.28);
        } else if (p < outEnd) {
          // Rigid hand-to-mag lock while extracting real magazine!
          lx = magX - 0.016;
          ly = magY;
          lz = magZ;
          lrx += 0.36;
          this.setFingerCurl(this.leftRig, true, 0.78, 0.68);
        } else if (p < grabEnd) {
          const u = easeInOut((p - outEnd) / (grabEnd - outEnd));
          lx = THREE.MathUtils.lerp(magX - 0.016, pouchX, u);
          ly = THREE.MathUtils.lerp(magY, pouchY, u);
          lz = THREE.MathUtils.lerp(magZ, pouchZ, u);
          this.spareMagMesh.visible = !hasRealMag;
          this.setFingerCurl(this.leftRig, true, 0.62, 0.45);
        } else if (p < inEnd) {
          // Rigid hand-to-mag lock guiding the REAL fresh magazine home!
          lx = magX - 0.016;
          ly = magY;
          lz = magZ;
          lrx += 0.32 * (1 - (p - grabEnd) / (inEnd - grabEnd));
          this.spareMagMesh.visible = !hasRealMag;
          this.setFingerCurl(this.leftRig, true, 0.8, 0.7);
        } else if (isDryReload) {
          // Hand snaps onto REAL bolt/slide handle, racks it back, and settles onto handguard!
          const u = (p - inEnd) / (1 - inEnd);
          const blend = Math.sin(easeOut(u) * Math.PI);
          lx = THREE.MathUtils.lerp(this.leftRest.x, boltX - 0.018, blend);
          ly = THREE.MathUtils.lerp(this.leftRest.y, boltY, blend);
          lz = THREE.MathUtils.lerp(this.leftRest.z, boltZ, blend);
          lrx -= blend * 0.42;
          this.setFingerCurl(this.leftRig, true, 0.72, 0.52);
        } else {
          // Tactical reload: quick return straight from magwell seat to handguard.
          const u = easeOut((p - inEnd) / (1 - inEnd));
          lx = THREE.MathUtils.lerp(magX - 0.016, this.leftRest.x, u);
          ly = THREE.MathUtils.lerp(magY + 0.012, this.leftRest.y, u);
          lz = THREE.MathUtils.lerp(magZ, this.leftRest.z, u);
          this.setFingerCurl(this.leftRig, true, 0.58, 0.34);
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

    // Keep both forearms continuously anchored toward off-screen virtual shoulders.
    this.aimForearmTowardShoulder(this.rightRig, this.rightShoulder);
    this.aimForearmTowardShoulder(this.leftRig, this.leftShoulder);
  }
}
