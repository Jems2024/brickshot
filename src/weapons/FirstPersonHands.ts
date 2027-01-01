import { sculptGlove } from './GloveModel.ts';
import { DRY_SEAT, PICKUP, RELEASE, SHELL_SEAT, pulse, smoothPhase, TACTICAL_SEAT } from './ReloadMotion.ts';
import * as THREE from 'three/webgpu';
import { createRoundedBoxGeometry } from '../bricks/BrickGeometryFactory.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { BrickPartGroup, PlasticColorName, ReloadPhase, TeamId, WeaponId } from '../core/Types.ts';
import type { WeaponBlueprint } from './WeaponBlueprints.ts';
import { type CycleAction, type ReloadMode, WEAPON_STATS } from './WeaponStats.ts';

type ArticulatedHandRig = ReturnType<typeof sculptGlove>;

interface WeaponPartAnchors {
  /** Unscaled stud-space resting grip point of parts.magazine. */
  magRestStud: THREE.Vector3;
  hasMag: boolean;
  /** Unscaled stud-space resting grip point of parts.bolt or parts.slide. */
  boltRestStud: THREE.Vector3;
  hasBolt: boolean;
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
 * team-colored armor, and articulated 2-phalanx fingers + thumb.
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
  private triggerPull = 0;
  private rightRig: ArticulatedHandRig;
  private leftRig: ArticulatedHandRig;
  private rightRest = new THREE.Vector3();
  private leftRest = new THREE.Vector3();
  private rightRestRot = new THREE.Euler();
  private leftRestRot = new THREE.Euler();
  private anchorsCache = new Map<WeaponId, WeaponPartAnchors>();
  private currentAnchors: WeaponPartAnchors | null = null;
  private readonly leftShoulder = new THREE.Vector3(-0.22, -0.205, 0.08);
  private readonly rightShoulder = new THREE.Vector3(0.22, -0.205, 0.08);
  private tacSprintArmBlend = 0;
  private readonly plusZ = new THREE.Vector3(0, 0, 1);
  private tmpPart = new THREE.Vector3();
  private tmpWristLocal = new THREE.Vector3();
  private tmpPole = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpWristRotation = new THREE.Quaternion();
  private tmpInvHandQ = new THREE.Quaternion();

  constructor(palette: PlasticPalette) {
    this.palette = palette;
    const textile = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.035 });
    const make = (left: boolean) => {
      const glove = sculptGlove(left, textile, palette.get('red'), palette.get('adAmber'));
      this.teamArmorMeshes.push(glove.plate, glove.studs, glove.metacarpal);
      this.teamAccentMeshes.push(glove.stripe);
      return glove;
    };
    this.rightRig = make(false);
    this.leftRig = make(true);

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
    const shellCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0093, 0.0093, 0.008, 12), palette.get('adAmber'),
    );
    shellCap.position.y = 0.02;
    this.spareMagShell.add(shellCap);
    this.spareMagShell.rotation.x = Math.PI * 0.5;
    this.spareMagShell.visible = false;

    this.spareMagMesh.add(
      this.spareMagBody,
      this.spareMagStud,
      this.spareMagCurved,
      this.spareMagDrum,
      this.spareMagShell,
    );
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

  private setFingerCurl(rig: ArticulatedHandRig, isLeft: boolean, curlAmt: number, thumbCurl = 0.35): void {
    const side = isLeft ? -1 : 1;
    for (let i = 0; i < rig.fingers.length; i++) {
      const f = rig.fingers[i];
      const spread = 0.05 * (1.5 - i);
      // Tighter pinky, slightly extended index. Spread only as the palm opens.
      const bend = curlAmt + (i - 1.5) * 0.055;
      f.proximal.rotation.y = side * (0.28 + bend * 0.85);
      f.proximal.rotation.x = spread * (1 - bend) - 0.08 * bend;
      f.distal.rotation.y = side * (0.35 + bend * 0.9);
    }
    rig.thumbBase.rotation.set(0.34 - 0.12 * thumbCurl, side * (0.05 + thumbCurl * 0.24), 0);
    rig.thumbTip.rotation.y = side * 0.3 * thumbCurl;
  }

  private computePartCenterStud(grp: THREE.Group | undefined): { center: THREE.Vector3; valid: boolean } {
    if (!grp || grp.children.length === 0) {
      return { center: new THREE.Vector3(), valid: false };
    }
    // Ignore the parent mount pose and include nested children and stud instances.
    const box = new THREE.Box3();
    const local = new THREE.Box3();
    const visit = (obj: THREE.Object3D, parent: THREE.Matrix4): void => {
      obj.updateMatrix();
      const matrix = new THREE.Matrix4().multiplyMatrices(parent, obj.matrix);
      if (obj instanceof THREE.InstancedMesh) {
        obj.computeBoundingBox();
        if (obj.boundingBox) box.union(local.copy(obj.boundingBox).applyMatrix4(matrix));
      } else if (obj instanceof THREE.Mesh) {
        if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
        if (obj.geometry.boundingBox) box.union(local.copy(obj.geometry.boundingBox).applyMatrix4(matrix));
      }
      for (const child of obj.children) visit(child, matrix);
    };
    const identity = new THREE.Matrix4();
    for (const child of grp.children) visit(child, identity);
    return { center: box.getCenter(new THREE.Vector3()), valid: !box.isEmpty() };
  }

  private poseArm(rig: ArticulatedHandRig, shoulder: THREE.Vector3): void {
    this.solveElbow(rig, shoulder);
    // Keep the palm anchored to the part. Rotate the glove toward the forearm
    // if the raw grip would fold the wrist, then solve again at the new cuff.
    const q = rig.forearmPivot.quaternion;
    const maxFlex = 0.68;
    // At the bottom of the exchange moving the cuff can require a second correction.
    for (let pass = 0; pass < 2 && q.w < Math.cos(maxFlex * 0.5); pass++) {
      const angle = 2 * Math.acos(q.w);
      this.tmpWristRotation.identity().slerp(q, 1 - maxFlex / angle);
      rig.root.quaternion.multiply(this.tmpWristRotation);
      this.solveElbow(rig, shoulder);
    }
  }

  // Two rigid links in view-camera space. The wrist follows the glove, the elbow
  // bends out and down. Neither the spring motion nor the reload can scale a limb.
  private solveElbow(rig: ArticulatedHandRig, shoulder: THREE.Vector3): void {
    const mount = this.root.parent;
    const wrist = this.tmpWristLocal.copy(rig.forearmPivot.position)
      .multiply(rig.root.scale).applyQuaternion(rig.root.quaternion).add(rig.root.position);
    this.tmpInvHandQ.copy(rig.root.quaternion);
    if (mount) {
      wrist.applyQuaternion(mount.quaternion).add(mount.position);
      this.tmpInvHandQ.premultiply(mount.quaternion);
    }
    this.tmpInvHandQ.invert();
    const axis = this.tmpDir.subVectors(shoulder, wrist);
    const distance = axis.length();
    if (distance < 1e-6) return;
    axis.multiplyScalar(1 / distance);
    const forearm = rig.elbow.position.z * rig.root.scale.z;
    const upper = 0.335;
    // Keep a slight bend at full reach, even during a fast switch or inspect.
    const d = THREE.MathUtils.clamp(distance, Math.abs(upper - forearm) + 0.01, upper + forearm - 0.01);
    const along = (forearm * forearm + d * d - upper * upper) / (2 * d);
    const bend = Math.sqrt(Math.max(0, forearm * forearm - along * along));
    const elbow = this.tmpPole.set(Math.sign(shoulder.x) * 0.62, -1, -0.32);
    elbow.addScaledVector(axis, -elbow.dot(axis)).normalize().multiplyScalar(bend).addScaledVector(axis, along);
    axis.multiplyScalar(distance).sub(elbow).applyQuaternion(this.tmpInvHandQ).normalize();
    elbow.applyQuaternion(this.tmpInvHandQ).normalize();
    rig.forearmPivot.quaternion.setFromUnitVectors(this.plusZ, elbow);
    axis.applyQuaternion(this.tmpInvHandQ.copy(rig.forearmPivot.quaternion).invert());
    rig.elbow.quaternion.setFromUnitVectors(this.plusZ, axis);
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
        cached = {
          magRestStud: magRes.center,
          hasMag: magRes.valid,
          boltRestStud: slideRes.center,
          hasBolt: slideRes.valid,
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

    const pistol = WEAPON_STATS[bp.id].category === 'pistol';
    this.rightRest.x += pistol ? 0.017 : 0.011;
    this.leftRest.x -= pistol ? 0.012 : 0.016;
    this.leftRest.y -= pistol ? 0.004 : 0.009;
    this.leftRestRot.y -= pistol ? 0.14 : 0.38;
    this.leftRestRot.x += pistol ? 0.16 : 0.35;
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
    if (bp.id === 'brickPump12') {
      this.spareMagMesh.position.set(0.032, 0.018, -0.035);
      this.spareMagMesh.rotation.set(-0.2, 1.32, 0);
      this.spareMagMesh.scale.set(1, 1, 1.15);
    } else {
      this.spareMagMesh.position.set(0.026, 0.018, -0.028);
      this.spareMagMesh.rotation.set(0.25, 0.15, -0.45);
    }

    // Select weapon-accurate spare magazine silhouette (hide default box when drum/shell active).
    const prop = this.spareMagMesh.getObjectByName('spareMagGlb');
    if (prop) prop.visible = bp.id !== 'brickPump12';
    const useGlb = Boolean(prop?.visible);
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
      this.setFingerCurl(this.rightRig, false, 0.78, 0.6);
      this.setFingerCurl(this.leftRig, true, 0.62, 0.45);
    } else if (cat === 'smg') {
      this.baseRightIndexCurl = 0.82;
      this.setFingerCurl(this.rightRig, false, 0.82, 0.62);
      this.setFingerCurl(this.leftRig, true, 0.62, 0.4);
    } else {
      this.baseRightIndexCurl = 0.8;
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
    isTacticalSprinting = false,
    bobPhase = 0,
    isMeleeing = false,
  ): void {
    // Decay live trigger pull smoothly.
    this.triggerPull *= Math.exp(-Math.max(0, dt) * 18);
    if (this.triggerPull < 1e-3) this.triggerPull = 0;

    // Live right index finger: trigger discipline during reload/sprint/inspect, tight bash grip in melee!
    const indexFinger = this.rightRig.fingers[0];
    if (reloadPhase === 'reloading' || isSprinting || isTacticalSprinting || inspectActive) {
      const relaxed = 0.22;
      indexFinger.proximal.rotation.y = 0.28 + relaxed * 0.85 + 0.015;
      indexFinger.proximal.rotation.x = -0.02;
      indexFinger.distal.rotation.y = 0.35 + relaxed * 0.9;
    } else if (isMeleeing) {
      const gripCurl = 1.05;
      indexFinger.proximal.rotation.y = 0.28 + gripCurl * 0.85 + 0.015;
      indexFinger.proximal.rotation.x = -0.08 * gripCurl;
      indexFinger.distal.rotation.y = 0.35 + gripCurl * 0.9;
    } else {
      const curl = Math.min(1.25, this.baseRightIndexCurl + this.triggerPull * 0.42);
      indexFinger.proximal.rotation.y = 0.28 + curl * 0.85 + 0.015;
      indexFinger.proximal.rotation.x = -0.08 * curl;
      indexFinger.distal.rotation.y = 0.35 + curl * 0.9;
    }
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
    if (cycleAction === 'pump' && cycleProgress > 0) {
      lx += parts.pump.position.x * s;
      ly += parts.pump.position.y * s;
      lz += parts.pump.position.z * s;
    }

    const boltOnRight = (this.currentAnchors?.boltRestStud.x ?? 0) > 0 && parts.bolt.children.length > 0;
    const finishBolt = reloadPhase === 'reloading' && isDryReload && boltOnRight
      ? smoothPhase(reloadProgress, DRY_SEAT, 0.81) * (1 - smoothPhase(reloadProgress, 0.91, 1)) : 0;
    const wave = cycleAction === 'bolt' && cycleProgress > 0 ? Math.sin(cycleProgress * Math.PI) : finishBolt;
    if (wave > 0) {
      if (this.currentAnchors?.hasBolt) {
        const handle = this.tmpPart.copy(this.currentAnchors.boltRestStud)
          .applyQuaternion(parts.bolt.quaternion).add(parts.bolt.position).multiplyScalar(s);
        rx = THREE.MathUtils.lerp(rx, handle.x + 0.021, wave);
        ry = THREE.MathUtils.lerp(ry, handle.y - 0.014, wave);
        rz = THREE.MathUtils.lerp(rz, handle.z + 0.014, wave);
        indexFinger.proximal.rotation.y += 0.38 * wave;
        indexFinger.distal.rotation.y += 0.46 * wave;
      } else {
        rx += wave * 0.032;
        ry += wave * 0.056;
        rz += wave * 0.048;
      }
      rrx += wave * 0.28;
      rry -= wave * 0.25;
      rrz -= wave * 0.3;
    }

    // The magazine, slide and bolt move in stud space. Rotate each grip point
    // around its part's actual pivot before converting into view coordinates.
    const anc = this.currentAnchors;
    const supportCurl = cat === 'pistol' || cat === 'smg' ? 0.62 : 0.54;
    let curl = supportCurl;
    let thumb = cat === 'pistol' ? 0.45 : cat === 'smg' ? 0.4 : 0.28;
    if (reloadPhase === 'reloading') {
      const p = reloadProgress;
      if (reloadMode === 'shellByShell') {
        // A single shell comes up to the loading port under the receiver.
        const reach = smoothPhase(p, 0, 0.23) * (1 - smoothPhase(p, 0.75, 1));
        const insert = smoothPhase(p, 0.14, 0.65) * (1 - smoothPhase(p, SHELL_SEAT, 0.94));
        this.spareMagMesh.visible = p >= 0.10 && p < SHELL_SEAT;
        lx = THREE.MathUtils.lerp(lx, -0.105 + 0.075 * insert, reach);
        ly = THREE.MathUtils.lerp(ly, -0.125 + 0.052 * insert, reach);
        lz = THREE.MathUtils.lerp(lz, 0.043 - 0.052 * insert, reach);
        lrx = THREE.MathUtils.lerp(lrx, 0.44, reach);
        lry = THREE.MathUtils.lerp(lry, -1.35, reach);
        lrz = THREE.MathUtils.lerp(lrz, 0.33, reach);
        curl = THREE.MathUtils.lerp(curl, 0.42, reach);
      } else if (!anc?.hasMag) {
        // Standalone previews without a bound part use the spare prop.
        this.spareMagMesh.visible = p >= RELEASE && p < TACTICAL_SEAT;
      } else {
        const seat = isDryReload ? DRY_SEAT : TACTICAL_SEAT;
        const releaseSlide = isDryReload && cat === 'pistol';
        const handToAction = isDryReload && anc.hasBolt && !releaseSlide && !boltOnRight;
        const returnAt = releaseSlide ? 0.86 : isDryReload && boltOnRight ? 0.815 : handToAction ? 0.91 : 0.96;
        const hold = smoothPhase(p, 0, 0.11) * (1 - smoothPhase(p, seat, returnAt));
        const rack = handToAction
          ? smoothPhase(p, seat, 0.81) * (1 - smoothPhase(p, 0.89, 1)) : 0;
        const top = reloadMode === 'topMag';
        const drum = reloadMode === 'drum';
        const target = this.tmpPart.copy(anc.magRestStud);
        target.y += top ? 0.32 : cat === 'pistol' ? -1.32 : -0.58;
        target.applyQuaternion(parts.magazine.quaternion).add(parts.magazine.position).multiplyScalar(s);
        // Keep the glove on the near surface, including the wider drum.
        target.x -= drum ? 0.059 : top ? 0.036 : 0.031;
        if (top) target.z -= 0.047;
        const exchange = Math.sin(Math.PI * smoothPhase(p, RELEASE, PICKUP));

        // Sweep out around the magazine well instead of cutting through the receiver.
        const clear = pulse(p, 0, 0.055, 0.11) + pulse(p, seat, (seat + returnAt) / 2, returnAt);
        lx += (target.x - lx) * hold - 0.019 * clear;
        ly += (target.y - ly) * hold + (top ? 0.023 : -0.014) * clear;
        lz += (target.z - lz) * hold;
        lrx = THREE.MathUtils.lerp(lrx, (top ? 0.62 : 0.32) + parts.magazine.rotation.x, hold);
        lry = THREE.MathUtils.lerp(lry, (top ? -1.55 : -0.65) + parts.magazine.rotation.y, hold);
        lrz = THREE.MathUtils.lerp(lrz, (top ? -0.8 : 0.06) + parts.magazine.rotation.z, hold);
        if (rack > 0) {
          const action = parts.bolt.children.length ? parts.bolt : parts.slide;
          target.copy(anc.boltRestStud).applyQuaternion(action.quaternion).add(action.position).multiplyScalar(s);
          // Grip from the side with a neutral wrist instead of reaching over the sights.
          lx += (target.x - 0.044 - lx) * rack;
          ly += (target.y - 0.016 - ly) * rack;
          lz += (target.z + 0.008 - lz) * rack;
          lrx = THREE.MathUtils.lerp(lrx, 0.28, rack);
          lry = THREE.MathUtils.lerp(lry, -0.56, rack);
          lrz = THREE.MathUtils.lerp(lrz, 0.12, rack);
        }
        // Pistols close via the slide release while the support palm cups the grip.
        if (releaseSlide) {
          const press = smoothPhase(p, seat, 0.83) * (1 - smoothPhase(p, 0.86, 0.96));
          lx -= press * 0.007;
          ly -= press * 0.012;
          lrx += press * 0.12;
          thumb += press * 0.5;
        }
        const grip = hold + (1 - hold) * rack;
        curl = THREE.MathUtils.lerp(curl, 0.8, grip) - 0.18 * exchange - 0.21 * clear;
        thumb = THREE.MathUtils.lerp(thumb, 0.65, grip);
      }
    } else if (inspectActive) {
      ly -= 0.025;
      lx -= 0.03;
    }

    // CoD One-Handed Tactical Sprint: support left hand detaches from foregrip and pumps
    // athletically along the lower-left edge so the center sightline stays 100% clear.
    const wantTacArm =
      isTacticalSprinting &&
      !isMeleeing &&
      reloadPhase === 'idle' &&
      !inspectActive &&
      adsBlend < 0.2 &&
      cycleProgress === 0;
    this.tacSprintArmBlend +=
      ((wantTacArm ? 1 : 0) - this.tacSprintArmBlend) *
      (1 - Math.exp(-Math.max(0.001, dt) * (wantTacArm ? 14 : isMeleeing ? 34 : 24)));
    if (this.tacSprintArmBlend < 1e-4) this.tacSprintArmBlend = 0;
    if (this.tacSprintArmBlend > 0) {
      const tb = this.tacSprintArmBlend;
      const swing = Math.sin(bobPhase);
      const lift = Math.cos(bobPhase);
      lx = THREE.MathUtils.lerp(lx, -0.255 + swing * 0.016, tb);
      ly = THREE.MathUtils.lerp(ly, -0.215 - lift * 0.022, tb);
      lz = THREE.MathUtils.lerp(lz, -0.095 - swing * 0.042, tb);
      lrx = THREE.MathUtils.lerp(lrx, 0.36 + swing * 0.14, tb);
      lry = THREE.MathUtils.lerp(lry, -0.24, tb);
      lrz = THREE.MathUtils.lerp(lrz, 0.18, tb);
      curl = THREE.MathUtils.lerp(curl, 0.52, tb);
      thumb = THREE.MathUtils.lerp(thumb, 0.42, tb);
    }
    this.setFingerCurl(this.leftRig, true, curl, thumb);

    if (reloadPhase === 'reloading') {
      // The weapon turns in the strong hand. Keep the knuckles wrapped around the backstrap.
      const bend = reloadMode === 'shellByShell'
        ? smoothPhase(reloadProgress, 0, 0.16) * (1 - smoothPhase(reloadProgress, 0.79, 1))
        :
        smoothPhase(reloadProgress, 0, 0.18) * (1 - smoothPhase(reloadProgress, 0.85, 1));
      rrx += 0.32 * bend;
      rry -= 0.26 * bend;
      rrz += 0.16 * bend;
    }
    this.rightRig.root.position.set(rx, ry, rz);
    this.rightRig.root.rotation.set(rrx, rry, rrz);
    this.leftRig.root.position.set(lx, ly, lz);
    this.leftRig.root.rotation.set(lrx, lry, lrz);

    // Keep both forearms continuously anchored toward off-screen virtual shoulders.
    this.poseArm(this.rightRig, this.rightShoulder);
    this.poseArm(this.leftRig, this.leftShoulder);
  }
}
