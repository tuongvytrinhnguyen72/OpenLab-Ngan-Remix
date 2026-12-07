import * as THREE from 'three';
import type { SceneInstance } from '../nghiep-vu/kieu-du-lieu';
import {
  SKELETON_AUTO_ROTATE_SPEED_RAD_S,
  SKELETON_DETACH_SNAP_RADIUS_M,
  SKELETON_FOCUS_WHOLE,
  SKELETON_WHEEL_RADIUS_M,
  clampSkeletonDetachedCenter,
  computeSkeletonDetachParkCenter,
  getSkeletonRegion,
} from './xuong-nguoi/du-lieu';

/**
 * Mô hình 3D Bộ xương người — Erler-Zimmer "Oscar" 178 cm (procedural).
 *
 * - 16 vùng xương bấm chọn riêng (mỗi vùng một vật liệu xương màu ngà
 *   riêng để highlight theo vùng), cột sống có đĩa đệm xanh nhạt/vàng nhạt
 *   xen kẽ như mô hình thật, xương hàm dưới là vòng cung riêng.
 * - Chân đế kim loại: trục đứng gắn sau xương chậu, đế 5 chân + 5 bánh xe
 *   đen chạm sàn chuẩn xác (tâm bánh xe y = bán kính bánh xe).
 * - Xương quay quanh trục đứng (spinGroup), chân đế đứng yên; bánh xe lăn
 *   theo quãng đường kéo (góc lăn = quãng đường / bán kính bánh xe).
 * - Gốc mô hình ở mặt sàn (y = 0), mặt hướng +Z, cao 1,78 m.
 *
 * Runtime gắn trên root qua userData.skeletonRuntime (xem getSkeletonRuntime).
 */

const BONE_COLOR = 0xede3cc;
const BONE_ROUGHNESS = 0.65;

/** Băm chuỗi nhỏ (ổn định) để biến đổi màu xương theo vùng. */
function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Vật liệu xương màu ngà — mỗi vùng lệch sáng/tối nhẹ (±2,5%) để xương
 * không trắng toát phẳng một màu như nhựa, vẫn giữ roughness 0.65
 * (chuẩn đặc tả) và cùng tông ngà với mẫu Oscar thật.
 */
function boneMaterial(regionId = 'bone'): THREE.MeshStandardMaterial {
  const c = new THREE.Color(BONE_COLOR);
  c.offsetHSL(0, 0, (hashString(regionId) - 0.5) * 0.05);
  return new THREE.MeshStandardMaterial({
    color: c,
    roughness: BONE_ROUGHNESS,
    metalness: 0.02,
  });
}

const DISC_BLUE = 0xa9d6e5;
const DISC_YELLOW = 0xf2e3a1;
const METAL_COLOR = 0x9aa3ad;
const WHEEL_COLOR = 0x111827;
const HUB_COLOR = 0x6b7280;
const ORBIT_COLOR = 0x3f2d20;

export interface SkeletonRuntime {
  root: THREE.Group;
  /** Nhóm xương — xoay quanh trục đứng khi kéo vòng / xoay tự động. */
  spinGroup: THREE.Group;
  /** Nhóm chân đế (trục + đế 5 chân + bánh xe) — đứng yên khi xương xoay. */
  standGroup: THREE.Group;
  /** Trục quay của từng bánh xe (quay quanh trục ngang tiếp tuyến). */
  wheelSpinners: THREE.Group[];
  regionGroups: Map<string, THREE.Group>;
  regionMaterials: Map<string, THREE.MeshStandardMaterial>;
  /** Góc xoay hiện tại của xương quanh trục đứng (rad). */
  yawRad: number;
  /** Góc xoay đã commit vào instanceState (tránh áp lại state cũ). */
  committedYaw: number;
  /** Id các vùng xương đang tháo rời khỏi bộ xương. */
  detached: Set<string>;
  /** Bóng mờ (ghost) tại ổ cắm của từng vùng đang tháo rời. */
  ghostGroups: Map<string, THREE.Group>;
}

export interface SkeletonWorldEntry {
  instanceId: string;
  group: THREE.Object3D;
  instance: SceneInstance;
}

// ---------------------------------------------------------------------------
// Helpers dựng hình
// ---------------------------------------------------------------------------

function stdMaterial(color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  regionId?: string,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true;
  if (regionId) m.userData.skeletonRegion = regionId;
  return m;
}

function cyl(
  rTop: number,
  rBottom: number,
  h: number,
  mat: THREE.Material,
  regionId?: string,
  segments = 12,
): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBottom, h, segments),
    mat,
  );
  m.castShadow = true;
  if (regionId) m.userData.skeletonRegion = regionId;
  return m;
}

function sph(
  r: number,
  mat: THREE.Material,
  regionId?: string,
  sx = 1,
  sy = 1,
  sz = 1,
  wSeg = 20,
  hSeg = 14,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, wSeg, hSeg), mat);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  if (regionId) m.userData.skeletonRegion = regionId;
  return m;
}

/** Xương dài giữa 2 điểm: thân trụ + 2 đầu khớp PHÌNH (đầu xương to hơn
 *  thân ~1,8 lần, dẹt theo trục xương như lồi cầu thật) thay vì đầu tròn
 *  nhỏ như trước — đọc được ngay là xương dài thật. */
function limb(
  from: THREE.Vector3,
  to: THREE.Vector3,
  r: number,
  mat: THREE.Material,
  regionId: string,
): THREE.Group {
  const g = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  // Nhóm con căn theo trục xương: y = dọc thân, x/z = ngang thân.
  const align = new THREE.Group();
  align.position.copy(mid);
  align.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize(),
  );
  const shaft = cyl(r, r, len, mat, regionId, 10);
  align.add(shaft);
  for (const y of [-len / 2, len / 2]) {
    const cap = sph(r, mat, regionId, 1.8, 0.7, 1.8, 14, 10);
    cap.position.y = y;
    align.add(cap);
  }
  g.add(align);
  return g;
}

/**
 * Ống cong theo đường Catmull-Rom (dùng cho xương sườn): một đoạn ống
 * tròn uốn cong qua các điểm cho trước, thay cho vòng torus nằm ngang.
 */
function tubeAlong(
  points: THREE.Vector3[],
  radius: number,
  mat: THREE.Material,
  regionId: string,
  tubularSegments = 20,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const m = new THREE.Mesh(
    new THREE.TubeGeometry(curve, tubularSegments, radius, 8, false),
    mat,
  );
  m.castShadow = true;
  m.userData.skeletonRegion = regionId;
  return m;
}

function tagGroup(group: THREE.Group, regionId: string): void {
  group.userData.skeletonRegion = regionId;
  group.traverse((o) => {
    o.userData.skeletonRegion = regionId;
  });
}

// ---------------------------------------------------------------------------
// Dựng mô hình
// ---------------------------------------------------------------------------

/** Vị trí các đốt sống (y) theo vùng — dùng chung cho thân + đĩa đệm. */
function spineLevels(
  count: number,
  topY: number,
  spacing: number,
): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(topY - i * spacing);
  return out;
}

export function buildSkeletonModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'skeleton_root';

  const regionMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const regionGroups = new Map<string, THREE.Group>();
  const boneMat = (regionId: string): THREE.MeshStandardMaterial => {
    let m = regionMaterials.get(regionId);
    if (!m) {
      m = boneMaterial(regionId);
      regionMaterials.set(regionId, m);
    }
    return m;
  };
  const regionGroup = (regionId: string): THREE.Group => {
    let g = regionGroups.get(regionId);
    if (!g) {
      g = new THREE.Group();
      g.name = `skeleton_region_${regionId}`;
      g.userData.skeletonRegion = regionId;
      regionGroups.set(regionId, g);
    }
    return g;
  };

  const discBlue = stdMaterial(DISC_BLUE, 0.5);
  const discYellow = stdMaterial(DISC_YELLOW, 0.5);
  const metalMat = stdMaterial(METAL_COLOR, 0.35, 0.85);
  const wheelMat = stdMaterial(WHEEL_COLOR, 0.6);
  const hubMat = stdMaterial(HUB_COLOR, 0.4, 0.6);
  const orbitMat = stdMaterial(ORBIT_COLOR, 0.8);

  const spinGroup = new THREE.Group();
  spinGroup.name = 'skeleton_spin_group';
  const standGroup = new THREE.Group();
  standGroup.name = 'skeleton_stand_group';
  root.add(standGroup);
  root.add(spinGroup);

  // ============================ ĐẦU ============================
  // Hộp sọ (sọ não).
  const cranium = regionGroup('skull-cranium');
  const skull = sph(0.095, boneMat('skull-cranium'), 'skull-cranium', 1, 1.08, 1.02);
  skull.position.set(0, 1.665, 0.005);
  cranium.add(skull);
  const occipital = sph(0.03, boneMat('skull-cranium'), 'skull-cranium', 1, 1, 0.7);
  occipital.position.set(0, 1.64, -0.085);
  cranium.add(occipital);
  spinGroup.add(cranium);

  // Xương mặt + hàm dưới.
  const face = regionGroup('skull-face');
  const faceBox = box(0.105, 0.085, 0.075, boneMat('skull-face'), 'skull-face');
  faceBox.position.set(0, 1.585, 0.045);
  face.add(faceBox);
  for (const s of [-1, 1]) {
    // Hốc mắt: hình bầu dục TỐI, dẹt theo chiều sâu và chìm ngang mặt
    // trước của hộp sọ (không phải khối cầu lồi ra ngoài như trước) —
    // nhìn chính diện đọc được ngay 2 hốc mắt như sọ thật.
    const orbit = sph(0.019, orbitMat, 'skull-face', 1, 1.15, 0.35);
    orbit.position.set(s * 0.032, 1.6, 0.075);
    face.add(orbit);
    const cheek = box(0.03, 0.02, 0.02, boneMat('skull-face'), 'skull-face');
    cheek.position.set(s * 0.055, 1.585, 0.06);
    face.add(cheek);
  }
  // Lỗ mũi: hốc tối hình giọt nước chìm ngang mặt (thay cho chóp nón
  // nhô ra ngoài như trước); sống mũi là gờ xương mỏng phía trên.
  const nasalAperture = sph(0.011, orbitMat, 'skull-face', 0.7, 1.25, 0.35);
  nasalAperture.position.set(0, 1.575, 0.078);
  face.add(nasalAperture);
  const nasalBridge = box(0.012, 0.022, 0.01, boneMat('skull-face'), 'skull-face');
  nasalBridge.position.set(0, 1.593, 0.08);
  face.add(nasalBridge);
  // Răng hàm trên: dải mỏng màu sáng hơn xương, ngang miệng.
  const teethMat = stdMaterial(0xf7f1dd, 0.4);
  const teeth = box(0.05, 0.013, 0.005, teethMat, 'skull-face');
  teeth.position.set(0, 1.556, 0.0835);
  face.add(teeth);
  // Hàm dưới: vòng cung chữ U (xương duy nhất của sọ cử động được).
  const mandible = new THREE.Mesh(
    new THREE.TorusGeometry(0.048, 0.008, 8, 20, Math.PI),
    boneMat('skull-face'),
  );
  mandible.castShadow = true;
  mandible.userData.skeletonRegion = 'skull-face';
  // Vòng cung nằm ngang, hở về phía sau (mở miệng về phía gáy).
  mandible.rotation.x = Math.PI / 2;
  mandible.position.set(0, 1.545, 0.045);
  face.add(mandible);
  const chin = box(0.03, 0.014, 0.02, boneMat('skull-face'), 'skull-face');
  chin.position.set(0, 1.543, 0.078);
  face.add(chin);
  spinGroup.add(face);

  // ============================ CỘT SỐNG ============================
  // Mỗi đốt: thân đốt (trụ ngắn) + gai sau + đĩa đệm xen kẽ xanh/vàng.
  const addVertebra = (
    regionId: string,
    y: number,
    r: number,
    discIndex: number,
    bodyH = 0.016,
  ) => {
    const g = regionGroup(regionId);
    const body = cyl(r, r, bodyH, boneMat(regionId), regionId);
    body.position.set(0, y, -0.005);
    g.add(body);
    const spine = box(0.012, 0.01, 0.028, boneMat(regionId), regionId);
    spine.position.set(0, y - 0.004, -0.028);
    spine.rotation.x = 0.35;
    g.add(spine);
    const disc = cyl(r * 0.92, r * 0.92, 0.005, discIndex % 2 === 0 ? discBlue : discYellow, regionId);
    disc.position.set(0, y - bodyH / 2 - 0.0025, -0.005);
    g.add(disc);
  };
  let discIdx = 0;
  for (const y of spineLevels(7, 1.545, 0.0133)) addVertebra('spine-cervical', y, 0.016, discIdx++, 0.011);
  for (const y of spineLevels(12, 1.445, 0.018)) addVertebra('spine-thoracic', y, 0.02, discIdx++, 0.015);
  for (const y of spineLevels(5, 1.225, 0.03)) addVertebra('spine-lumbar', y, 0.024, discIdx++, 0.022);
  // Xương cùng + xương cụt.
  const sacrum = regionGroup('spine-sacrum');
  const sacrumBox = box(0.09, 0.12, 0.03, boneMat('spine-sacrum'), 'spine-sacrum');
  sacrumBox.position.set(0, 1.01, -0.01);
  sacrum.add(sacrumBox);
  const coccyx = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.04, 8), boneMat('spine-sacrum'));
  coccyx.castShadow = true;
  coccyx.userData.skeletonRegion = 'spine-sacrum';
  coccyx.position.set(0, 0.925, -0.01);
  coccyx.rotation.x = Math.PI;
  sacrum.add(coccyx);
  spinGroup.add(sacrum);
  spinGroup.add(regionGroup('spine-cervical'));
  spinGroup.add(regionGroup('spine-thoracic'));
  spinGroup.add(regionGroup('spine-lumbar'));

  // ============================ LỒNG NGỰC ============================
  // 12 đôi xương sườn: mỗi sườn là một ống CONG từ cột sống (sau) vòng
  // ra hông rồi chếch xuống-trước tới xương ức — nhìn chính diện thấy
  // các đường cong chéo xuống như lồng ngực thật (trước đây là vòng
  // torus nằm ngang như vành thùng, đọc sai hình lồng ngực). Sườn dưới
  // dốc xuống nhiều hơn; 2 đôi cuối ngắn, đầu tự do (sườn cụt).
  const ribs = regionGroup('ribs');
  for (let i = 0; i < 12; i++) {
    const yBack = 1.455 - i * 0.0195;
    const drop = 0.012 + i * 0.0035;
    const yFront = yBack - drop;
    const halfWidth = i < 6 ? 0.085 + i * 0.007 : 0.127 - (i - 6) * 0.004;
    const floating = i >= 10;
    for (const s of [-1, 1]) {
      const pts = floating
        ? [
            new THREE.Vector3(s * 0.014, yBack, -0.03),
            new THREE.Vector3(s * halfWidth * 0.72, yBack - drop * 0.3, -0.005),
            new THREE.Vector3(s * halfWidth, yBack - drop * 0.6, 0.04),
            new THREE.Vector3(s * halfWidth * 0.82, yFront, 0.03),
          ]
        : [
            new THREE.Vector3(s * 0.014, yBack, -0.03),
            new THREE.Vector3(s * halfWidth * 0.72, yBack - drop * 0.25, -0.005),
            new THREE.Vector3(s * halfWidth, yBack - drop * 0.55, 0.045),
            new THREE.Vector3(s * halfWidth * 0.6, yFront + 0.002, 0.085),
            new THREE.Vector3(s * 0.022, yFront, 0.098),
          ];
      const rib = tubeAlong(pts, 0.005, boneMat('ribs'), 'ribs');
      rib.name = `skeleton_rib_${i + 1}_${s < 0 ? 'l' : 'r'}`;
      ribs.add(rib);
    }
  }
  spinGroup.add(ribs);

  // Xương ức.
  const sternum = regionGroup('sternum');
  const sternumBox = box(0.028, 0.17, 0.012, boneMat('sternum'), 'sternum');
  sternumBox.position.set(0, 1.36, 0.105);
  sternum.add(sternumBox);
  const manubrium = box(0.045, 0.04, 0.014, boneMat('sternum'), 'sternum');
  manubrium.position.set(0, 1.46, 0.1);
  sternum.add(manubrium);
  spinGroup.add(sternum);

  // ============================ VAI + TAY ============================
  const shoulder = regionGroup('shoulder');
  for (const s of [-1, 1]) {
    shoulder.add(
      limb(
        new THREE.Vector3(s * 0.015, 1.475, 0.095),
        new THREE.Vector3(s * 0.185, 1.465, 0.015),
        0.006,
        boneMat('shoulder'),
        'shoulder',
      ),
    );
    // Xương bả vai: phiến chêm thuôn dần xuống dưới (rộng trên, hẹp
    // dưới) thay cho hộp chữ nhật — đọc được hình tam giác của vai thật.
    const scapula = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.016, 0.115, 4, 1),
      boneMat('shoulder'),
    );
    scapula.castShadow = true;
    scapula.userData.skeletonRegion = 'shoulder';
    scapula.position.set(s * 0.105, 1.415, -0.095);
    scapula.rotation.x = -0.15;
    scapula.rotation.y = -s * 0.2 + Math.PI / 4;
    shoulder.add(scapula);
    // Gờ vai (spine of scapula): gờ mỏng ngang mặt sau bả vai.
    const scapulaSpine = box(0.085, 0.008, 0.012, boneMat('shoulder'), 'shoulder');
    scapulaSpine.position.set(s * 0.105, 1.445, -0.1);
    scapulaSpine.rotation.y = -s * 0.2;
    shoulder.add(scapulaSpine);
  }
  spinGroup.add(shoulder);

  const arm = regionGroup('arm');
  const hand = regionGroup('hand');
  for (const s of [-1, 1]) {
    arm.add(
      limb(
        new THREE.Vector3(s * 0.21, 1.45, 0.01),
        new THREE.Vector3(s * 0.235, 1.17, 0.02),
        0.011,
        boneMat('arm'),
        'arm',
      ),
    );
    arm.add(
      limb(
        new THREE.Vector3(s * 0.235, 1.15, 0.025),
        new THREE.Vector3(s * 0.245, 0.95, 0.03),
        0.008,
        boneMat('arm'),
        'arm',
      ),
    );
    arm.add(
      limb(
        new THREE.Vector3(s * 0.235, 1.15, -0.005),
        new THREE.Vector3(s * 0.245, 0.95, 0.0),
        0.008,
        boneMat('arm'),
        'arm',
      ),
    );
    const palm = box(0.055, 0.075, 0.016, boneMat('hand'), 'hand');
    palm.position.set(s * 0.25, 0.9, 0.015);
    hand.add(palm);
    for (let f = 0; f < 4; f++) {
      const finger = cyl(0.0045, 0.004, 0.055, boneMat('hand'), 'hand', 8);
      finger.position.set(s * (0.229 + f * 0.014), 0.83, 0.015);
      finger.rotation.z = s * (f - 1.5) * 0.06;
      hand.add(finger);
    }
    const thumb = cyl(0.005, 0.0045, 0.04, boneMat('hand'), 'hand', 8);
    thumb.position.set(s * 0.278, 0.885, 0.03);
    thumb.rotation.z = s * 0.7;
    hand.add(thumb);
  }
  spinGroup.add(arm);
  spinGroup.add(hand);

  // ============================ CHẬU + CHÂN ============================
  // Xương chậu: 2 cánh chậu là phiến cong xòe ra ngoài (rộng trên, ôm
  // thành hình chậu) + vòm mu phía trước + củ ngồi 2 bên — thay cho 2
  // khối cầu to + hộp chữ nhật như trước.
  const pelvis = regionGroup('pelvis');
  for (const s of [-1, 1]) {
    const ilium = sph(0.068, boneMat('pelvis'), 'pelvis', 1, 1.3, 0.5);
    ilium.position.set(s * 0.092, 1.0, -0.005);
    ilium.rotation.z = -s * 0.38;
    pelvis.add(ilium);
    const ischium = sph(0.02, boneMat('pelvis'), 'pelvis', 1, 1.2, 0.6);
    ischium.position.set(s * 0.055, 0.905, 0.0);
    pelvis.add(ischium);
  }
  const pubicArch = new THREE.Mesh(
    new THREE.TorusGeometry(0.042, 0.008, 8, 18, Math.PI),
    boneMat('pelvis'),
  );
  pubicArch.castShadow = true;
  pubicArch.userData.skeletonRegion = 'pelvis';
  pubicArch.position.set(0, 0.925, 0.06);
  pelvis.add(pubicArch);
  spinGroup.add(pelvis);

  const femur = regionGroup('femur');
  const patella = regionGroup('patella');
  const lowerLeg = regionGroup('lower-leg');
  const foot = regionGroup('foot');
  for (const s of [-1, 1]) {
    // Xương đùi: đầu xương hình cầu trên cổ xương chếch vào trong
    // (khớp với ổ cối của chậu) + mấu chuyển lớn ở ngoài — như đùi thật.
    const femurHead = sph(0.021, boneMat('femur'), 'femur');
    femurHead.position.set(s * 0.062, 0.945, 0);
    femur.add(femurHead);
    femur.add(
      limb(
        new THREE.Vector3(s * 0.088, 0.925, 0),
        new THREE.Vector3(s * 0.064, 0.943, 0),
        0.009,
        boneMat('femur'),
        'femur',
      ),
    );
    const trochanter = sph(0.016, boneMat('femur'), 'femur', 1, 1.2, 0.8);
    trochanter.position.set(s * 0.106, 0.925, -0.005);
    femur.add(trochanter);
    femur.add(
      limb(
        new THREE.Vector3(s * 0.09, 0.93, 0),
        new THREE.Vector3(s * 0.085, 0.53, 0.01),
        0.013,
        boneMat('femur'),
        'femur',
      ),
    );
    const kneeCap = sph(0.02, boneMat('patella'), 'patella', 1, 1.2, 0.6);
    kneeCap.position.set(s * 0.085, 0.505, 0.045);
    patella.add(kneeCap);
    lowerLeg.add(
      limb(
        new THREE.Vector3(s * 0.085, 0.5, 0.005),
        new THREE.Vector3(s * 0.08, 0.05, 0.01),
        0.011,
        boneMat('lower-leg'),
        'lower-leg',
      ),
    );
    lowerLeg.add(
      limb(
        new THREE.Vector3(s * 0.105, 0.48, -0.005),
        new THREE.Vector3(s * 0.1, 0.06, 0),
        0.006,
        boneMat('lower-leg'),
        'lower-leg',
      ),
    );
    // Mắt cá trong + mắt cá ngoài (2 gờ tròn ở cổ chân).
    const medialMalleolus = sph(0.011, boneMat('lower-leg'), 'lower-leg');
    medialMalleolus.position.set(s * 0.066, 0.055, 0.012);
    lowerLeg.add(medialMalleolus);
    const lateralMalleolus = sph(0.01, boneMat('lower-leg'), 'lower-leg');
    lateralMalleolus.position.set(s * 0.096, 0.06, 0);
    lowerLeg.add(lateralMalleolus);
    const footBox = box(0.065, 0.03, 0.16, boneMat('foot'), 'foot');
    footBox.position.set(s * 0.082, 0.022, 0.05);
    foot.add(footBox);
    const heel = sph(0.025, boneMat('foot'), 'foot');
    heel.position.set(s * 0.082, 0.025, -0.01);
    foot.add(heel);
    // 5 ngón chân: ống nhỏ xòe ra phía trước bàn chân.
    for (let f = 0; f < 5; f++) {
      const toe = cyl(0.0042, 0.0038, 0.032, boneMat('foot'), 'foot', 8);
      toe.position.set(s * (0.058 + f * 0.012), 0.018, 0.132);
      toe.rotation.x = Math.PI / 2;
      toe.rotation.z = s * (f - 2) * 0.05;
      foot.add(toe);
    }
    for (let t = 0; t < 5; t++) {
      const toe = box(0.011, 0.012, 0.03, boneMat('foot'), 'foot');
      toe.position.set(s * (0.058 + t * 0.012), 0.012, 0.15);
      foot.add(toe);
    }
  }
  spinGroup.add(femur);
  spinGroup.add(patella);
  spinGroup.add(lowerLeg);
  spinGroup.add(foot);

  // ============================ CHÂN ĐẾ (đứng yên khi xương xoay) ============================
  // Trục đứng gắn sau xương chậu (z = -0,085), cao tới ngang xương chậu.
  const pole = cyl(0.012, 0.012, 0.98, metalMat, undefined, 12);
  pole.position.set(0, 0.53, -0.085);
  standGroup.add(pole);
  const collar = cyl(0.018, 0.018, 0.02, metalMat, undefined, 12);
  collar.position.set(0, 1.0, -0.085);
  standGroup.add(collar);
  const clampArm = box(0.012, 0.012, 0.09, metalMat);
  clampArm.position.set(0, 1.0, -0.042);
  standGroup.add(clampArm);
  const hub = cyl(0.03, 0.035, 0.03, metalMat, undefined, 16);
  hub.position.set(0, 0.035, 0);
  standGroup.add(hub);

  // 5 chân đế + 5 bánh xe đen (tâm bánh xe y = bán kính → chạm sàn chuẩn).
  const wheelSpinners: THREE.Group[] = [];
  for (let k = 0; k < 5; k++) {
    const theta = Math.PI / 2 + (k * 2 * Math.PI) / 5;
    const dirX = Math.cos(theta);
    const dirZ = Math.sin(theta);
    const leg = box(0.3, 0.015, 0.035, metalMat);
    leg.position.set(dirX * 0.15, 0.032, dirZ * 0.15);
    leg.rotation.y = -theta;
    standGroup.add(leg);

    const pivot = new THREE.Group();
    pivot.name = `skeleton_wheel_${k}`;
    pivot.position.set(dirX * 0.3, SKELETON_WHEEL_RADIUS_M, dirZ * 0.3);
    pivot.rotation.y = -theta;
    const spinner = new THREE.Group();
    spinner.name = `skeleton_wheel_spinner_${k}`;
    const disc = cyl(SKELETON_WHEEL_RADIUS_M, SKELETON_WHEEL_RADIUS_M, 0.012, wheelMat, undefined, 20);
    disc.rotation.x = Math.PI / 2;
    spinner.add(disc);
    const hubCap = cyl(0.009, 0.009, 0.014, hubMat, undefined, 12);
    hubCap.rotation.x = Math.PI / 2;
    spinner.add(hubCap);
    // Chấm đánh dấu trên mặt bánh xe để thấy bánh đang lăn.
    const spoke = sph(0.004, hubMat, undefined);
    spoke.position.set(0.014, 0, 0);
    spinner.add(spoke);
    pivot.add(spinner);
    standGroup.add(pivot);
    wheelSpinners.push(spinner);
  }

  // Đánh dấu region lên mọi mesh (raycast hit → đi lên tìm region).
  spinGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.skeletonRegion) {
      let p: THREE.Object3D | null = o.parent;
      while (p && !p.userData.skeletonRegion) p = p.parent;
      if (p) o.userData.skeletonRegion = p.userData.skeletonRegion;
    }
  });
  for (const [, g] of regionGroups) tagGroup(g, g.userData.skeletonRegion as string);

  const rt: SkeletonRuntime = {
    root,
    spinGroup,
    standGroup,
    wheelSpinners,
    regionGroups,
    regionMaterials,
    yawRad: 0,
    committedYaw: 0,
    detached: new Set<string>(),
    ghostGroups: new Map<string, THREE.Group>(),
  };
  root.userData.skeletonRuntime = rt;
  return root;
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------

export function getSkeletonRuntime(
  obj: THREE.Object3D | null | undefined,
): SkeletonRuntime | null {
  let cur: THREE.Object3D | null | undefined = obj;
  while (cur) {
    const rt = cur.userData?.skeletonRuntime as SkeletonRuntime | undefined;
    if (rt) return rt;
    cur = cur.parent;
  }
  return null;
}

/** Tìm id vùng xương từ object raycast trúng (đi lên cây cha). */
export function findSkeletonRegionId(
  obj: THREE.Object3D | null | undefined,
): string | null {
  let cur: THREE.Object3D | null | undefined = obj;
  while (cur) {
    const id = cur.userData?.skeletonRegion as string | undefined;
    if (typeof id === 'string' && getSkeletonRegion(id)) return id;
    cur = cur.parent;
  }
  return null;
}

/**
 * Vùng xương GẦN NHẤT với một điểm trong không gian (theo khoảng cách tới
 * hộp bao của từng vùng; 0 nếu điểm nằm trong hộp của vùng đó).
 *
 * SỬA (phản hồi của Tran 15:57 +07 ngày 2026-12-05: "bộ xương không tác
 * động và xem thông tin được"): bấm vào chân đế / bánh xe / trục đứng —
 * những phần KHÔNG mang userData.skeletonRegion — thì findSkeletonRegionId
 * trả null nên panel chỉ hiện tổng quan, không có thẻ tên + chức năng của
 * khúc xương nào. Giờ những cú bấm đó vẫn mở thẻ của vùng xương gần nhất
 * (bấm chân đế → xương bàn chân/cẳng chân; bấm trục đứng → cột sống...).
 */
export function findNearestSkeletonRegionId(
  rt: SkeletonRuntime,
  point: THREE.Vector3,
): string | null {
  rt.root.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  let bestId: string | null = null;
  let bestDist = Infinity;
  for (const [id, group] of rt.regionGroups) {
    box.setFromObject(group);
    if (box.isEmpty()) continue;
    const d = box.distanceToPoint(point);
    if (d < bestDist) {
      bestDist = d;
      bestId = id;
    }
  }
  return bestId;
}

/**
 * Vùng xương mà một tia (ray) đi GẦN NHẤT — dùng làm dung sai chạm trên
 * cảm ứng: ngón tay bấm lệch khỏi xương mỏng (ngón tay, xương sườn, đốt
 * sống) vài cm vẫn tính là bấm trúng vùng đó.
 *
 * Trả về null khi tia đi xa mọi vùng hơn maxDistM. Khoảng cách ước lượng
 * = khoảng cách từ điểm trên tia gần tâm hộp nhất tới hộp bao (ước lượng
 * trên — không bao giờ nhỏ hơn khoảng cách thật nên không nhận nhầm tia
 * xa thành gần; chỉ có thể bỏ sót tia đi sát góc hộp, chấp nhận được).
 */
export function findSkeletonRegionNearRay(
  rt: SkeletonRuntime,
  ray: THREE.Ray,
  maxDistM: number,
): { regionId: string; point: THREE.Vector3 } | null {
  rt.root.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  const closestOnRay = new THREE.Vector3();
  const clamped = new THREE.Vector3();
  const hitPoint = new THREE.Vector3();
  // Ưu tiên hộp tia CHẠM ĐẦU TIÊN dọc theo tia (điểm vào hộp gần gốc
  // tia nhất) — tia xuyên ngực chạm ức trước, sườn sau, cột sống cuối
  // nên vùng chạm phải là ức, không phải vùng có khoảng cách tới tia
  // nhỏ nhất (cả ba đều có khoảng cách 0). Chỉ khi tia không chạm hộp
  // nào mới xét vùng gần nhất trong dung sai (bấm lệch).
  let bestIntersectId: string | null = null;
  let bestIntersectDist = Infinity;
  let bestNearId: string | null = null;
  let bestNearDist = Infinity;
  let bestPoint = new THREE.Vector3();
  for (const [id, group] of rt.regionGroups) {
    box.setFromObject(group);
    if (box.isEmpty()) continue;
    const entry = ray.intersectBox(box, hitPoint);
    if (entry) {
      const d = ray.origin.distanceTo(entry);
      if (d < bestIntersectDist) {
        bestIntersectDist = d;
        bestIntersectId = id;
        bestPoint.copy(entry);
      }
      continue;
    }
    box.getCenter(center);
    const t = Math.max(0, ray.direction.dot(center.clone().sub(ray.origin)));
    closestOnRay.copy(ray.origin).addScaledVector(ray.direction, t);
    const d = box.distanceToPoint(closestOnRay);
    if (d < bestNearDist) {
      bestNearDist = d;
      bestNearId = id;
      box.clampPoint(closestOnRay, clamped);
      bestPoint.copy(clamped);
    }
  }
  if (bestIntersectId !== null) {
    return { regionId: bestIntersectId, point: bestPoint };
  }
  if (bestNearId === null || bestNearDist > maxDistM) return null;
  return { regionId: bestNearId, point: bestPoint };
}

/**
 * Highlight vùng xương: hover → phát sáng cam nhạt; vùng đang chọn → phát
 * sáng cam đậm (giữ lại). Các vùng khác tắt phát sáng.
 */
export function setSkeletonRegionHighlight(
  rt: SkeletonRuntime,
  hoveredId: string | null,
  selectedId: string | null,
): void {
  for (const [id, mat] of rt.regionMaterials) {
    if (id === selectedId) {
      mat.emissive.setHex(0xb45309);
      mat.emissiveIntensity = 0.55;
    } else if (id === hoveredId) {
      mat.emissive.setHex(0xd97706);
      mat.emissiveIntensity = 0.4;
    } else {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
    }
  }
}

/** Đặt góc xoay của xương quanh trục đứng (chân đế đứng yên). */
export function setSkeletonYaw(rt: SkeletonRuntime, yaw: number): void {
  rt.yawRad = yaw;
  rt.spinGroup.rotation.y = yaw;
}

/** Lăn bánh xe theo quãng đường chân đế vừa di chuyển (m). */
export function rollSkeletonWheels(rt: SkeletonRuntime, distanceM: number): void {
  const angle = distanceM / SKELETON_WHEEL_RADIUS_M;
  for (const spinner of rt.wheelSpinners) {
    spinner.rotation.z += angle;
  }
}

// ---------------------------------------------------------------------------
// Tháo rời từng vùng xương (Tran chốt 23:32 +07 ngày 2026-12-04)
// ---------------------------------------------------------------------------

/** Vật liệu bóng mờ (ghost) tại ổ cắm — vàng hổ phách, trong suốt, không bắt tia. */
const GHOST_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xf59e0b,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
});

/** Tâm hộp bao thế giới của một nhóm xương (cập nhật ma trận thế giới trước). */
function regionGroupCenterWorld(group: THREE.Group, out: THREE.Vector3): boolean {
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return false;
  box.getCenter(out);
  return true;
}

/** Tâm thế giới hiện tại của một vùng xương (đang gắn hay đã tháo đều được). */
export function getSkeletonRegionCenterWorld(
  rt: SkeletonRuntime,
  regionId: string,
  out: THREE.Vector3,
): boolean {
  const group = rt.regionGroups.get(regionId);
  if (!group) return false;
  rt.root.updateWorldMatrix(true, true);
  return regionGroupCenterWorld(group, out);
}

/** Tâm thế giới của ổ cắm của một vùng (bóng mờ nếu có, không thì điểm ngắm chuẩn). */
export function getSkeletonRegionSocketWorld(
  rt: SkeletonRuntime,
  regionId: string,
  out: THREE.Vector3,
): boolean {
  const ghost = rt.ghostGroups.get(regionId);
  if (ghost) {
    rt.root.updateWorldMatrix(true, true);
    return regionGroupCenterWorld(ghost, out);
  }
  const region = getSkeletonRegion(regionId);
  if (!region) return false;
  const totalYaw = rt.root.rotation.y + rt.yawRad;
  const local = new THREE.Vector3(
    region.focusLocal.x,
    region.focusLocal.y,
    region.focusLocal.z,
  );
  local.applyAxisAngle(new THREE.Vector3(0, 1, 0), totalYaw);
  rt.root.updateWorldMatrix(true, true);
  out.copy(rt.root.position).add(local);
  return true;
}

/** Vùng xương có đang tháo rời khỏi bộ xương không. */
export function isSkeletonRegionDetached(
  rt: SkeletonRuntime,
  regionId: string,
): boolean {
  return rt.detached.has(regionId);
}

/** Dựng bóng mờ (ghost) của một vùng: bản sao hình dáng tại ổ cắm, không bắt tia. */
function buildSkeletonGhost(group: THREE.Group, regionId: string): THREE.Group {
  const ghost = group.clone(true);
  ghost.name = `skeleton_ghost_${regionId}`;
  ghost.userData.skeletonRegion = undefined;
  ghost.userData.skeletonGhost = true;
  ghost.traverse((o) => {
    o.userData.skeletonRegion = undefined;
    o.userData.skeletonGhost = true;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.material = GHOST_MATERIAL;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      // Bóng mờ không chặn tia chuột — bấm xuyên qua nó tới xương thật.
      mesh.raycast = () => {};
    }
  });
  return ghost;
}

/**
 * Tháo rời một vùng xương: bóng mờ ở lại ổ cắm, xương tách ra lơ lửng
 * phía trước bộ xương (vị trí "đỗ"). Trả về false khi vùng không tồn tại
 * hoặc đã tháo rồi.
 */
export function detachSkeletonRegion(
  rt: SkeletonRuntime,
  regionId: string,
): boolean {
  const group = rt.regionGroups.get(regionId);
  if (!group || rt.detached.has(regionId)) return false;
  rt.root.updateWorldMatrix(true, true);

  // Tâm ổ cắm (trước khi tháo) = tâm hộp bao hiện tại của vùng.
  const socketCenter = new THREE.Vector3();
  if (!regionGroupCenterWorld(group, socketCenter)) return false;

  // Bóng mờ tại ổ cắm (con của spinGroup → xoay theo bộ xương).
  const ghost = buildSkeletonGhost(group, regionId);
  ghost.position.copy(group.position);
  ghost.quaternion.copy(group.quaternion);
  ghost.scale.copy(group.scale);
  rt.spinGroup.add(ghost);
  rt.ghostGroups.set(regionId, ghost);

  // Tách xương khỏi spinGroup → gắn vào root (không xoay theo xương nữa).
  rt.root.add(group);
  const totalYaw = rt.root.rotation.y + rt.yawRad;
  const park = computeSkeletonDetachParkCenter(socketCenter, totalYaw);
  const centerOffset = socketCenter
    .clone()
    .sub(rt.root.getWorldPosition(new THREE.Vector3()));
  const parkLocal = new THREE.Vector3(park.x, park.y, park.z)
    .sub(centerOffset);
  rt.root.worldToLocal(parkLocal);
  group.position.copy(parkLocal);
  group.quaternion.identity();
  group.scale.set(1, 1, 1);

  rt.detached.add(regionId);
  rt.root.updateWorldMatrix(true, true);
  return true;
}

/**
 * Lắp lại một vùng xương đã tháo: xương về đúng ổ cắm, bóng mờ biến mất.
 * Trả về false khi vùng không tồn tại hoặc đang gắn rồi.
 */
export function reattachSkeletonRegion(
  rt: SkeletonRuntime,
  regionId: string,
): boolean {
  const group = rt.regionGroups.get(regionId);
  if (!group || !rt.detached.has(regionId)) return false;
  const ghost = rt.ghostGroups.get(regionId);
  if (ghost) {
    ghost.removeFromParent();
    rt.ghostGroups.delete(regionId);
  }
  rt.spinGroup.add(group);
  group.position.set(0, 0, 0);
  group.quaternion.identity();
  group.scale.set(1, 1, 1);
  rt.detached.delete(regionId);
  rt.root.updateWorldMatrix(true, true);
  return true;
}

/**
 * Thả xương đã tháo gần ổ cắm → khớp vào (bắt dính trong bán kính
 * SKELETON_DETACH_SNAP_RADIUS_M). Thả sai chỗ → KHÔNG dính, KHÔNG có
 * chữ báo lỗi (hiện tượng tự dạy — nguyên tắc môi trường tự do).
 */
export function trySnapSkeletonRegion(
  rt: SkeletonRuntime,
  regionId: string,
): boolean {
  if (!rt.detached.has(regionId)) return false;
  const center = new THREE.Vector3();
  const socket = new THREE.Vector3();
  if (!getSkeletonRegionCenterWorld(rt, regionId, center)) return false;
  if (!getSkeletonRegionSocketWorld(rt, regionId, socket)) return false;
  if (center.distanceTo(socket) > SKELETON_DETACH_SNAP_RADIUS_M) return false;
  return reattachSkeletonRegion(rt, regionId);
}

/** Lắp lại tất cả xương đã tháo trong một lần. Trả về id các vùng đã lắp lại. */
export function reassembleAllSkeletonRegions(rt: SkeletonRuntime): string[] {
  const done: string[] = [];
  for (const regionId of [...rt.detached]) {
    if (reattachSkeletonRegion(rt, regionId)) done.push(regionId);
  }
  return done;
}

/**
 * Di chuyển xương đã tháo tới tâm thế giới cho trước (khi kéo bằng chuột /
 * cảm ứng) — kẹp trong phòng, không rơi khỏi sàn. Trả về false khi vùng
 * không tồn tại hoặc đang gắn.
 */
export function moveSkeletonDetachedRegion(
  rt: SkeletonRuntime,
  regionId: string,
  targetCenterWorld: THREE.Vector3,
): boolean {
  const group = rt.regionGroups.get(regionId);
  if (!group || !rt.detached.has(regionId)) return false;
  rt.root.updateWorldMatrix(true, true);
  const center = new THREE.Vector3();
  if (!regionGroupCenterWorld(group, center)) return false;
  const groupWorldPos = group.getWorldPosition(new THREE.Vector3());
  const centerOffset = center.clone().sub(groupWorldPos);
  const clamped = clampSkeletonDetachedCenter(
    targetCenterWorld.x,
    targetCenterWorld.y,
    targetCenterWorld.z,
  );
  const nextWorldPos = new THREE.Vector3(
    clamped.x,
    clamped.y,
    clamped.z,
  ).sub(centerOffset);
  rt.root.worldToLocal(nextWorldPos);
  group.position.copy(nextWorldPos);
  rt.root.updateWorldMatrix(true, true);
  return true;
}

/**
 * Tính điểm ngắm thế giới của một vùng (hoặc toàn thân khi regionId null)
 * để camera focus tới. Trả về khoảng cách camera nên đứng.
 */
export function getSkeletonRegionFocusWorld(
  rt: SkeletonRuntime,
  regionId: string | null,
  out: THREE.Vector3,
): number {
  // Vùng đã tháo: ngắm thẳng vào xương đang lơ lửng, không ngắm ổ cắm trống.
  if (regionId && rt.detached.has(regionId)) {
    const center = new THREE.Vector3();
    if (getSkeletonRegionCenterWorld(rt, regionId, center)) {
      out.copy(center);
      return 0.6;
    }
  }
  const region = regionId ? getSkeletonRegion(regionId) : null;
  const focusLocal = region
    ? region.focusLocal
    : SKELETON_FOCUS_WHOLE.focusLocal;
  const distance = region
    ? region.focusDistanceM
    : SKELETON_FOCUS_WHOLE.focusDistanceM;
  const totalYaw = rt.root.rotation.y + rt.yawRad;
  const local = new THREE.Vector3(focusLocal.x, focusLocal.y, focusLocal.z);
  local.applyAxisAngle(new THREE.Vector3(0, 1, 0), totalYaw);
  // LỖI đã sửa (Preview vòng 2, 05/12/2026): trước đây dùng
  // rt.root.position — đó là vị trí LOCAL của nhóm xương trong (luôn
  // (0,0,0)), nên điểm ngắm rơi về tâm bàn (0, 0,95, 0) thay vì vị trí
  // thật của bộ xương (6,6, 0,95, −3,3); camera bay về ngắm bàn, xương
  // nằm ngoài khung hình bên phải nên "chả thấy bộ xương đâu". Phải lấy
  // vị trí THẾ GIỚI của root (đã gồm vị trí đặt của instance ngoài scene).
  rt.root.updateWorldMatrix(true, false);
  const world = new THREE.Vector3();
  rt.root.getWorldPosition(world);
  out.copy(world).add(local);
  return distance;
}

/**
 * Hướng nhìn cho toàn thân khi vào chế độ quan sát 360°: camera đứng ở
 * phía TRƯỚC-chếch của bộ xương (mặt xương hướng +Z xoay theo yaw), hơi
 * chếch về phía giữa phòng — không dùng hướng nhìn hiện tại của camera
 * (hướng đó có thể chỉ về phía vách sau, lúc đó kẹp giới hạn phòng sẽ
 * bóp camera lại sát xương khiến toàn thân không lọt khung hình).
 * Trả về vector đơn vị (từ điểm ngắm ra camera).
 */
export function getSkeletonWholeBodyViewDir(
  rt: SkeletonRuntime,
  focus: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  const totalYaw = rt.root.rotation.y + rt.yawRad;
  const front = new THREE.Vector3(Math.sin(totalYaw), 0, Math.cos(totalYaw));
  const toCenter = new THREE.Vector3(-focus.x, 0, 0.6 - focus.z);
  if (toCenter.lengthSq() < 1e-6) toCenter.set(0, 0, 1);
  toCenter.normalize();
  out.copy(front).multiplyScalar(0.75).addScaledVector(toCenter, 0.45);
  out.y = 0.3;
  return out.normalize();
}

/** Đếm số tam giác + số vật liệu riêng của mô hình (để đối chiếu catalog). */
export function countSkeletonModelStats(root: THREE.Group): {
  triangles: number;
  materials: number;
} {
  let triangles = 0;
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry as THREE.BufferGeometry | undefined;
    if (geo) {
      const pos = geo.getAttribute('position');
      const idx = geo.getIndex();
      triangles += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
    }
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach((mm) => mats.add(mm));
    else if (m) mats.add(m);
  });
  return { triangles: Math.round(triangles), materials: mats.size };
}

/**
 * Bước mô phỏng mỗi khung hình: nhận góc xoay đã commit từ instanceState
 * (kéo vòng xong) và xoay tự động 360° khi đang ở chế độ quan sát.
 * Trả về true khi có thay đổi cần render thêm khung hình.
 */
export function stepSkeletonWorld(
  entries: SkeletonWorldEntry[],
  dt: number,
  autoRotateIds: ReadonlySet<string>,
): boolean {
  let changed = false;
  for (const e of entries) {
    const rt = getSkeletonRuntime(e.group);
    if (!rt) continue;
    const stateYaw = e.instance.instanceState.skeletonYawRad;
    if (typeof stateYaw === 'number' && rt.committedYaw !== stateYaw) {
      rt.yawRad = stateYaw;
      rt.committedYaw = stateYaw;
      rt.spinGroup.rotation.y = rt.yawRad;
      changed = true;
    }
    if (autoRotateIds.has(e.instanceId)) {
      rt.yawRad += SKELETON_AUTO_ROTATE_SPEED_RAD_S * dt;
      rt.spinGroup.rotation.y = rt.yawRad;
      changed = true;
    }
  }
  return changed;
}
