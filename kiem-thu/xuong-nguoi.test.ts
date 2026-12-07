/**
 * Test Bộ xương người (Erler-Zimmer "Oscar" 178 cm) — XUONG-NGUOI-SPEC.md.
 * Chạy bằng: npx tsx kiem-thu/xuong-nguoi.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 *
 * Gồm 5 tầng:
 *  A. Test thuần skeletonData.ts: vị trí mặc định (bên phải, sát góc
 *     tường, cách vách phải ~35 cm, mặt hướng về phía trước), kẹp vị trí
 *     trên sàn (không xuyên tường, không lên bàn/kệ, không đè ổ điện),
 *     tìm kiếm/lọc vùng xương bằng tiếng Việt, dữ liệu thẻ thông tin.
 *  B. Test tích hợp qua model thật: dựng mô hình (16 vùng xương, chân đế
 *     5 bánh xe chạm sàn), xoay xương quanh trục đứng, lăn bánh xe theo
 *     quãng đường, highlight hover/chọn, focus camera, xoay tự động 360°.
 *  C. Catalog + mạng nơ-ron: mục OL3D-EQP-SKL-0001, catalog 124 mục
 *     (111 thiết bị + 13 mẫu vật), demo scene có bộ xương mặc định,
 *     node mạng nơ-ron có 4 cạnh, cụm EXP-SKELETON.
 *  E. Đợt 3 (Preview vòng 2): điểm ngắm focus dùng vị trí THẾ GIỚI
 *     (không còn ngắm nhầm tâm bàn), hướng nhìn toàn thân vào trong
 *     phòng, camera goal nằm trong phòng, khung 360° bao trọn mô hình
 *     cả màn hình ngang lẫn màn hình dọc (chiếu hộp bao qua camera thật).
 *  F. Hình dáng giống xương thật (theo mẫu Oscar): tỉ lệ các vùng, hốc
 *     mắt lõm, sườn cong bằng ống uốn, đầu xương dài phình to hơn thân,
 *     đầu/cổ/mấu chuyển xương đùi, mắt cá, ngón chân, màu xương lệch
 *     nhẹ theo vùng.
 */

import * as THREE from 'three';
import * as fs from 'node:fs';

// --- Shim DOM tối thiểu cho builder (texture canvas) — chỉ dùng trong test Node. ---
function installDomShim(): void {
  const ctxProxy = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'canvas') return undefined;
        return (..._args: unknown[]) => ctxProxy;
      },
      set() {
        return true;
      },
    },
  );
  const fakeCanvas = () => {
    const canvas: Record<string, unknown> = {
      width: 256,
      height: 256,
      getContext: () => ctxProxy,
      toDataURL: () => '',
    };
    return canvas;
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') return fakeCanvas();
      return {};
    },
  };
}
installDomShim();

import { INITIAL_DEMO_SCENE, MOCK_EQUIPMENT_ASSETS } from '../src/du-lieu/danh-muc-dung-cu';
import type { SceneInstance } from '../src/nghiep-vu/kieu-du-lieu';
import {
  EXPERIMENT_MACRO_CLUSTERS,
  NEURAL_DEVICE_NODES,
  NEURAL_SYNAPSE_EDGES,
} from '../src/nghiep-vu/mang-no-ron';
import { BENCH_SURFACE_Y } from '../src/phong-lab-3d/dong-co-moi-truong-phong-lab';
import { OpenLabAssetLoader } from '../src/phong-lab-3d/bo-nap-tai-san-3d';
import { buildProceduralEquipmentGroup } from '../src/phong-lab-3d/mo-hinh-dung-cu-3d';
import {
  buildSkeletonModel,
  countSkeletonModelStats,
  detachSkeletonRegion,
  findSkeletonRegionId,
  getSkeletonRegionFocusWorld,
  getSkeletonRuntime,
  getSkeletonWholeBodyViewDir,
  reassembleAllSkeletonRegions,
  rollSkeletonWheels,
  setSkeletonRegionHighlight,
  setSkeletonYaw,
  stepSkeletonWorld,
  type SkeletonWorldEntry,
} from '../src/phong-lab-3d/xuong-nguoi-3d';
import {
  SKELETON_FOCUS_WHOLE,
  SKELETON_OVERVIEW,
  SKELETON_ROOM,
  clampSkeletonFloorPosition,
  computeSkeletonDefaultPosition,
  filterSkeletonRegions,
  getSkeletonRegion,
  isSkeletonFloorPositionClearOfBench,
  normalizeYawRad,
  searchSkeletonRegions,
  wheelAngleForRoll,
} from '../src/phong-lab-3d/xuong-nguoi/du-lieu';

let failures = 0;
let checks = 0;

function check(name: string, cond: boolean, detail?: string): void {
  checks += 1;
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function approx(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) <= eps;
}

function fakeInstance(id: string, yaw?: number): SceneInstance {
  return {
    instanceId: id,
    instanceState: yaw === undefined ? {} : { skeletonYawRad: yaw },
  } as SceneInstance;
}

// ---------------------------------------------------------------------------
// A. skeletonData thuần
// ---------------------------------------------------------------------------
function testData(): void {
  console.log('== A. skeletonData: vị trí mặc định + kẹp sàn + tìm kiếm ==');

  // A1. Vị trí mặc định: bên phải, sát góc tường, cách vách phải ~35 cm,
  // mặt hướng về phía trước (yaw = 0 → +Z).
  const def = computeSkeletonDefaultPosition();
  check(
    'A1a Vị trí mặc định x = 5,60 (cách vách phải 1,35 m)',
    approx(def.x, 5.6, 0.005) &&
      approx(SKELETON_ROOM.rightWallInnerXM - def.x, 1.35, 0.005),
    `got x=${def.x}`,
  );
  check(
    'A1b Vị trí mặc định z = -3,00 (cách vách sau 0,75 m)',
    approx(def.z, -3.0, 0.005) &&
      approx(def.z - SKELETON_ROOM.backWallInnerZM, 0.75, 0.005),
    `got z=${def.z}`,
  );
  check('A1c Mặt hướng về phía trước (yaw = 0)', def.yawRad === 0);

  // A2. Vị trí mặc định không đè ổ điện âm sàn (0,30; 0,28) và không lấn bàn.
  check(
    'A2a Vị trí mặc định cách ổ điện âm sàn > 0,55 m',
    Math.hypot(def.x - 0.3, def.z - 0.28) > 0.55,
    `dist=${Math.hypot(def.x - 0.3, def.z - 0.28).toFixed(2)}`,
  );
  check(
    'A2b Vị trí mặc định không lấn khối bàn/kệ',
    isSkeletonFloorPositionClearOfBench(def.x, def.z),
  );

  // A3. Kẹp vị trí: xuyên tường / lên bàn / đè ổ điện đều bị đẩy ra.
  const clampedBench = clampSkeletonFloorPosition(0, 1.2);
  check(
    'A3a Kéo vào giữa bàn → bị đẩy ra khỏi khối bàn/kệ',
    isSkeletonFloorPositionClearOfBench(clampedBench.x, clampedBench.z),
    `got (${clampedBench.x}, ${clampedBench.z})`,
  );
  const clampedWall = clampSkeletonFloorPosition(10, 10);
  check(
    'A3b Kéo ra ngoài tường → kẹp trong phòng (x ≤ 6,62; z ≤ 5,82)',
    clampedWall.x <= 6.62 && clampedWall.z <= 5.82,
    `got (${clampedWall.x}, ${clampedWall.z})`,
  );
  const clampedBack = clampSkeletonFloorPosition(-10, -10);
  check(
    'A3c Kéo ra ngoài vách sau/trái → kẹp (x ≥ -6,62; z ≥ -3,42)',
    clampedBack.x >= -6.62 && clampedBack.z >= -3.42,
    `got (${clampedBack.x}, ${clampedBack.z})`,
  );
  const clampedOutlet = clampSkeletonFloorPosition(0.3, 0.28);
  check(
    'A3d Kéo đè ổ điện âm sàn → bị đẩy ra ≥ 0,55 m',
    Math.hypot(clampedOutlet.x - 0.3, clampedOutlet.z - 0.28) >= 0.55 - 1e-6,
    `got (${clampedOutlet.x}, ${clampedOutlet.z})`,
  );
  const clampedSame = clampSkeletonFloorPosition(6.6, -3.3);
  check(
    'A3e Vị trí mặc định đã hợp lệ → kẹp giữ nguyên',
    clampedSame.x === 6.6 && clampedSame.z === -3.3,
    `got (${clampedSame.x}, ${clampedSame.z})`,
  );

  // A4. Tìm kiếm tiếng Việt (có dấu / không dấu).
  check(
    'A4a Tìm "xương đùi" → xương đùi',
    searchSkeletonRegions('xương đùi').some((r) => r.id === 'femur'),
    `got ${searchSkeletonRegions('xương đùi').map((r) => r.id).join(',')}`,
  );
  check(
    'A4b Tìm không dấu "xuong dui" → xương đùi',
    searchSkeletonRegions('xuong dui').some((r) => r.id === 'femur'),
  );
  check(
    'A4c Tìm "cột sống" → 3 vùng đốt sống (cổ/ngực/thắt lưng)',
    searchSkeletonRegions('cột sống').length === 3 &&
      searchSkeletonRegions('cột sống').every((r) =>
        r.id.startsWith('spine-'),
      ),
    `got ${searchSkeletonRegions('cột sống').map((r) => r.id).join(',')}`,
  );
  check(
    'A4d Tìm "hộp sọ" → hộp sọ (sọ não)',
    searchSkeletonRegions('hộp sọ').some((r) => r.id === 'skull-cranium'),
  );
  check(
    'A4e Tìm "bánh chè" → xương bánh chè',
    searchSkeletonRegions('bánh chè').some((r) => r.id === 'patella'),
  );
  check(
    'A4f Tìm linh tinh → không có kết quả',
    searchSkeletonRegions('xyzabc').length === 0,
  );

  // A5. Lọc nhanh theo nhóm xương.
  check('A5a Lọc "Xương đầu" → 2 vùng', filterSkeletonRegions('head').length === 2);
  check('A5b Lọc "Xương thân" → 6 vùng', filterSkeletonRegions('trunk').length === 6);
  check('A5c Lọc "Chi trên" → 3 vùng', filterSkeletonRegions('upper').length === 3);
  check('A5d Lọc "Chi dưới" → 5 vùng', filterSkeletonRegions('lower').length === 5);
  check('A5e Lọc "Toàn thân" → 16 vùng', filterSkeletonRegions('all').length === 16);

  // A6. Dữ liệu thẻ thông tin (SGK Sinh học 8).
  const femur = getSkeletonRegion('femur');
  check(
    'A6a Xương đùi = xương dài, khớp động, 2 xương',
    femur !== null &&
      femur.boneType === 'long' &&
      femur.joint === 'movable' &&
      femur.countText === '2 xương',
  );
  const patella = getSkeletonRegion('patella');
  check(
    'A6b Xương bánh chè = xương vừng (loại đặc biệt)',
    patella !== null && patella.boneType === 'sesamoid',
  );
  const cranium = getSkeletonRegion('skull-cranium');
  check(
    'A6c Hộp sọ = 8 xương, xương dẹt, khớp bất động',
    cranium !== null &&
      cranium.countText === '8 xương' &&
      cranium.boneType === 'flat' &&
      cranium.joint === 'immovable',
  );
  check(
    'A6d Tổng quan: 206 = 80 trục + 126 chi; 29+51+64+62 = 206',
    SKELETON_OVERVIEW.totalBones === 206 &&
      SKELETON_OVERVIEW.axialBones + SKELETON_OVERVIEW.limbBones === 206 &&
      SKELETON_OVERVIEW.parts.reduce((s, p) => s + p.count, 0) === 206,
  );
  check(
    'A6e Tổng quan: 5 chức năng chung (nâng đỡ/bảo vệ/vận động/tạo máu/dự trữ khoáng)',
    SKELETON_OVERVIEW.functions.length === 5,
  );

  // A7. Tiện ích: góc lăn bánh xe + chuẩn hóa yaw.
  check(
    'A7a Lăn 1,0 m → bánh xe quay 40 rad (r = 0,025 m)',
    approx(wheelAngleForRoll(1.0), 40),
    `got ${wheelAngleForRoll(1.0)}`,
  );
  check(
    'A7b normalizeYawRad(3π) = π; normalizeYawRad(2π) = 0',
    approx(normalizeYawRad(3 * Math.PI), Math.PI) &&
      approx(normalizeYawRad(2 * Math.PI), 0),
  );
}

// ---------------------------------------------------------------------------
// B. Model thật
// ---------------------------------------------------------------------------
function testModel(): void {
  console.log('== B. Model 3D: 16 vùng xương + chân đế 5 bánh xe ==');
  const root = buildSkeletonModel();
  const rt = getSkeletonRuntime(root);
  check('B1a buildSkeletonModel có runtime', rt !== null);
  if (!rt) return;

  // B1. 16 vùng xương, mọi mesh XƯƠNG đều gắn region (chân đế kim loại +
  // bánh xe không phải xương nên không gắn region — bấm vào đó vẫn vào
  // chế độ xem nhưng không chọn vùng nào).
  const regionIds = new Set<string>();
  let meshesWithoutRegion = 0;
  let meshCount = 0;
  rt.spinGroup.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;
    const id = findSkeletonRegionId(mesh);
    if (id) regionIds.add(id);
    else meshesWithoutRegion += 1;
  });
  check(
    'B1b Đủ 16 vùng xương bấm chọn riêng',
    regionIds.size === 16,
    `got ${regionIds.size}: ${[...regionIds].sort().join(',')}`,
  );
  check(
    'B1c Mọi mesh xương đều gắn region (raycast tìm được vùng)',
    meshesWithoutRegion === 0,
    `got ${meshesWithoutRegion}/${meshCount} mesh không có region`,
  );
  let standMeshesWithoutRegion = 0;
  rt.standGroup.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && findSkeletonRegionId(mesh) === null) {
      standMeshesWithoutRegion += 1;
    }
  });
  check(
    'B1d Chân đế/bánh xe KHÔNG gắn region xương (bấm vào đó không chọn nhầm xương)',
    standMeshesWithoutRegion > 0,
    `got ${standMeshesWithoutRegion} mesh chân đế không có region`,
  );

  // B2. Kích thước + bánh xe chạm sàn.
  const bbox = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  bbox.getSize(size);
  check(
    'B2a Cao ≈ 1,77 m (mô hình Oscar 178 cm)',
    size.y > 1.7 && size.y < 1.8,
    `got ${size.y.toFixed(3)} m`,
  );
  check(
    'B2b Rộng ≈ 0,62 m, sâu ≈ 0,59 m (chân đế 5 chân)',
    size.x > 0.55 && size.x < 0.7 && size.z > 0.5 && size.z < 0.7,
    `got ${size.x.toFixed(3)} × ${size.z.toFixed(3)} m`,
  );
  check(
    'B2c Đáy mô hình ở y = 0 (không lơ lửng, không chìm xuống sàn)',
    Math.abs(bbox.min.y) < 0.001,
    `got min.y=${bbox.min.y.toFixed(4)}`,
  );
  const wheelBottoms: number[] = [];
  root.traverse((o) => {
    if (o.name.startsWith('skeleton_wheel_') && !o.name.includes('spinner')) {
      wheelBottoms.push(new THREE.Box3().setFromObject(o).min.y);
    }
  });
  check(
    'B2d Đủ 5 bánh xe, tất cả chạm sàn (đáy bánh y = 0)',
    wheelBottoms.length === 5 &&
      wheelBottoms.every((y) => Math.abs(y) < 0.001),
    `got ${wheelBottoms.map((y) => y.toFixed(4)).join(',')}`,
  );
  check(
    'B2e Chân đế có 5 trục quay bánh xe',
    rt.wheelSpinners.length === 5,
    `got ${rt.wheelSpinners.length}`,
  );

  // B3. Xoay xương quanh trục đứng: spinGroup quay, chân đế đứng yên.
  const poleBefore = rt.standGroup.children
    .map((c) => c.position.clone())
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`)
    .join('|');
  setSkeletonYaw(rt, Math.PI / 2);
  check(
    'B3a setSkeletonYaw(π/2) → spinGroup.rotation.y = π/2',
    approx(rt.spinGroup.rotation.y, Math.PI / 2) &&
      approx(rt.yawRad, Math.PI / 2),
  );
  const poleAfter = rt.standGroup.children
    .map((c) => c.position.clone())
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`)
    .join('|');
  check(
    'B3b Xoay xương không làm chân đế/trục đứng nhúc nhích',
    poleBefore === poleAfter,
  );
  setSkeletonYaw(rt, 0);

  // B4. Lăn bánh xe theo quãng đường.
  const spinBefore = rt.wheelSpinners.map((s) => s.rotation.z);
  rollSkeletonWheels(rt, 0.5);
  check(
    'B4a Lăn 0,5 m → mỗi bánh xe quay 20 rad (= 0,5 / 0,025)',
    rt.wheelSpinners.every(
      (s, i) => approx(s.rotation.z - spinBefore[i], 20),
    ),
    `got ${rt.wheelSpinners.map((s, i) => (s.rotation.z - spinBefore[i]).toFixed(2)).join(',')}`,
  );

  // B5. Highlight hover/chọn theo vùng.
  setSkeletonRegionHighlight(rt, 'femur', null);
  const femurMat = rt.regionMaterials.get('femur');
  const otherMat = rt.regionMaterials.get('ribs');
  check(
    'B5a Hover xương đùi → chỉ vật liệu xương đùi phát sáng',
    femurMat !== undefined &&
      femurMat.emissiveIntensity === 0.4 &&
      otherMat !== undefined &&
      otherMat.emissiveIntensity === 0,
  );
  setSkeletonRegionHighlight(rt, 'femur', 'ribs');
  check(
    'B5b Vùng đang chọn (sườn) sáng đậm hơn vùng hover (đùi)',
    (rt.regionMaterials.get('ribs')?.emissiveIntensity ?? 0) === 0.55 &&
      (rt.regionMaterials.get('femur')?.emissiveIntensity ?? 0) === 0.4,
  );
  setSkeletonRegionHighlight(rt, null, null);
  check(
    'B5c Tắt highlight → mọi vật liệu hết phát sáng',
    [...rt.regionMaterials.values()].every(
      (m) => m.emissiveIntensity === 0,
    ),
  );

  // B6. Focus camera: điểm ngắm + khoảng cách theo vùng, xoay theo yaw.
  const out = new THREE.Vector3();
  const distFemur = getSkeletonRegionFocusWorld(rt, 'femur', out);
  check(
    'B6a Focus xương đùi: khoảng cách 0,9 m, điểm ngắm đúng vị trí đùi',
    approx(distFemur, 0.9) &&
      approx(out.x, 0.09, 0.01) &&
      approx(out.y, 0.72, 0.01),
    `got dist=${distFemur}, out=(${out.x.toFixed(2)}, ${out.y.toFixed(2)}, ${out.z.toFixed(2)})`,
  );
  const distWhole = getSkeletonRegionFocusWorld(rt, null, out);
  check(
    'B6b Focus toàn thân: khoảng cách 2,9 m, điểm ngắm giữa thân',
    approx(distWhole, SKELETON_FOCUS_WHOLE.focusDistanceM) &&
      approx(out.y, 0.95, 0.01),
    `got dist=${distWhole}, y=${out.y.toFixed(2)}`,
  );
  setSkeletonYaw(rt, Math.PI / 2);
  getSkeletonRegionFocusWorld(rt, 'femur', out);
  check(
    'B6c Xoay xương 90° → điểm ngắm xương đùi xoay theo (x ≈ 0, z ≈ -0,09)',
    approx(out.x, 0, 0.01) && approx(out.z, -0.09, 0.01),
    `got (${out.x.toFixed(2)}, ${out.y.toFixed(2)}, ${out.z.toFixed(2)})`,
  );
  setSkeletonYaw(rt, 0);

  // B7. stepSkeletonWorld: nhận góc đã commit + xoay tự động.
  const inst = fakeInstance('inst-skeleton-01', 1.2);
  const entries: SkeletonWorldEntry[] = [
    { instanceId: 'inst-skeleton-01', group: root, instance: inst },
  ];
  check(
    'B7a step nhận skeletonYawRad từ instanceState (1,2 rad)',
    stepSkeletonWorld(entries, 1 / 60, new Set()) &&
      approx(rt.yawRad, 1.2),
    `got yaw=${rt.yawRad.toFixed(3)}`,
  );
  const yawBeforeAuto = rt.yawRad;
  check(
    'B7b Xoay tự động 360°: 1 s → yaw tăng 0,3 rad',
    stepSkeletonWorld(entries, 1, new Set(['inst-skeleton-01'])) &&
      approx(rt.yawRad - yawBeforeAuto, 0.3),
    `got Δ=${(rt.yawRad - yawBeforeAuto).toFixed(3)}`,
  );
  const yawBeforeIdle = rt.yawRad;
  const changedIdle = stepSkeletonWorld(entries, 1, new Set());
  check(
    'B7c Không xoay tự động → step không đổi yaw',
    !changedIdle && approx(rt.yawRad, yawBeforeIdle),
    `got changed=${changedIdle}, yaw=${rt.yawRad.toFixed(3)}`,
  );
}

// ---------------------------------------------------------------------------
// C. Catalog + mạng nơ-ron + demo scene
// ---------------------------------------------------------------------------
function testCatalog(): void {
  console.log('== C. Catalog + mạng nơ-ron + demo scene ==');
  const asset = MOCK_EQUIPMENT_ASSETS.find(
    (a) => a.assetId === 'OL3D-EQP-SKL-0001',
  );
  check(
    'C1a Catalog có mục OL3D-EQP-SKL-0001 (Bộ xương người)',
    asset !== undefined,
  );
  check(
    'C1b Mục xương: archetype skeleton, kind equipment, subject biology',
    asset?.geometry.proceduralArchetype === 'skeleton' &&
      asset?.kind === 'equipment' &&
      asset?.subject === 'biology',
  );
  check(
    'C2. Catalog có đúng 119 mục (106 thiết bị + 13 mẫu vật) sau khi gỡ 6 thiết bị',
    MOCK_EQUIPMENT_ASSETS.length === 119 &&
      MOCK_EQUIPMENT_ASSETS.filter((a) => a.kind === 'equipment').length ===
        106 &&
      MOCK_EQUIPMENT_ASSETS.filter((a) => a.kind === 'specimen').length ===
        13,
    `count=${MOCK_EQUIPMENT_ASSETS.length}`,
  );

  if (asset) {
    const stats = countSkeletonModelStats(buildSkeletonModel());
    check(
      'C3a triangleCount/materialCount trong catalog khớp model thật',
      asset.geometry.triangleCount === stats.triangles &&
        asset.geometry.materialCount === stats.materials,
      `catalog=${asset.geometry.triangleCount}/${asset.geometry.materialCount}, model=${stats.triangles}/${stats.materials}`,
    );
    const group = buildProceduralEquipmentGroup(asset, false);
    const inner = group.getObjectByName('skeleton_root');
    check(
      'C3b Catalog → buildProceduralEquipmentGroup dựng đúng model xương',
      inner !== undefined && getSkeletonRuntime(inner) !== null,
    );
  }

  // Demo scene: bộ xương mặc định đã có sẵn trong phòng.
  const demoSkeleton = INITIAL_DEMO_SCENE.instances.find(
    (i) => i.assetId === 'OL3D-EQP-SKL-0001',
  );
  check(
    'C4a Demo scene có bộ xương người (inst-skeleton-01)',
    demoSkeleton !== undefined,
  );
  check(
    'C4b Bộ xương mặc định ở (5,6; -0,82; -3,0), parentZone room-floor, yaw 0',
    demoSkeleton !== undefined &&
      approx(demoSkeleton.transform.positionM[0], 5.6) &&
      approx(demoSkeleton.transform.positionM[1], -0.82) &&
      approx(demoSkeleton.transform.positionM[2], -3.0) &&
      demoSkeleton.parentZone === 'room-floor' &&
      demoSkeleton.instanceState.skeletonYawRad === 0,
    demoSkeleton
      ? `got pos=${demoSkeleton.transform.positionM.join(',')}, zone=${demoSkeleton.parentZone}`
      : 'không có instance',
  );

  // Mạng nơ-ron: node xương + 4 cạnh, không còn node trơ trọi.
  const node = NEURAL_DEVICE_NODES.find((n) => n.id === 'human-skeleton');
  check(
    'C5a Mạng nơ-ron có node human-skeleton (assetId OL3D-EQP-SKL-0001)',
    node !== undefined && node.assetId === 'OL3D-EQP-SKL-0001',
  );
  const edges = NEURAL_SYNAPSE_EDGES.filter(
    (e) => e.source === 'human-skeleton' || e.target === 'human-skeleton',
  );
  check(
    'C5b Node xương có 4 cạnh (kính hiển vi, thước cặp, lực kế, DNA)',
    edges.length === 4,
    `got ${edges.length}: ${edges.map((e) => e.id).join(',')}`,
  );
  check(
    'C5c Mạng nơ-ron có 119 node',
    NEURAL_DEVICE_NODES.length === 119,
    `got ${NEURAL_DEVICE_NODES.length}`,
  );
  check(
    'C5d Mạng nơ-ron có 156 cạnh',
    NEURAL_SYNAPSE_EDGES.length === 156,
    `got ${NEURAL_SYNAPSE_EDGES.length}`,
  );
  const cluster = EXPERIMENT_MACRO_CLUSTERS.find(
    (c) => c.id === 'EXP-SKELETON',
  );
  check(
    'C5e Có cụm bài EXP-SKELETON (Sinh học 8, Bài 7) chứa node xương',
    cluster !== undefined &&
      cluster.deviceIds.includes('human-skeleton'),
  );
}

/**
 * D. Đường dựng thật qua OpenLabAssetLoader (khóa lỗi Preview 05/12/2026):
 *    prototype + clone() làm vỡ SkeletonRuntime (userData JSON hóa
 *    Group/Map/Set có tham chiếu vòng → clone ném "Converting circular
 *    structure to JSON") nên xương không bao giờ vào scene, tháo rời
 *    không chạy, và vòng đồng bộ đứt khiến cả kính hiển vi đặt sau xương
 *    cũng không dựng được. Xương phải đi đường dựng mới từng phiên bản
 *    (AssetLoader) + runtime phải tìm được từ root ngoài.
 */
async function testLoaderPath(): Promise<void> {
  console.log('D. Đường dựng thật qua OpenLabAssetLoader (lỗi Preview 05/12)');
  const loader = new OpenLabAssetLoader();
  const skelAsset = MOCK_EQUIPMENT_ASSETS.find(
    (a) => a.assetId === 'OL3D-EQP-SKL-0001',
  );
  check('D1 Có mục xương OL3D-EQP-SKL-0001', skelAsset !== undefined);
  if (!skelAsset) return;
  const loaded1 = await loader.loadInstanceMesh(skelAsset);
  let meshes1 = 0;
  loaded1.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes1 += 1;
  });
  const box1 = new THREE.Box3().setFromObject(loaded1.root);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);
  check(
    'D2a Loader dựng được xương (240 mesh, cao ~1,77 m, không rỗng)',
    meshes1 === 240 && size1.y > 1.7 && size1.y < 1.85,
    `meshes=${meshes1} height=${size1.y.toFixed(2)}`,
  );
  const rt1 = getSkeletonRuntime(loaded1.root);
  check(
    'D2b Runtime tìm được từ root ngoài (không chỉ root trong)',
    rt1 !== null,
  );
  check(
    'D2c Runtime còn nguyên: spinGroup là Group, regionGroups/detached còn hàm',
    rt1 !== null &&
      rt1.spinGroup instanceof THREE.Group &&
      typeof rt1.regionGroups?.get === 'function' &&
      typeof rt1.detached?.has === 'function',
  );
  if (rt1) {
    check(
      'D2d Tháo xương đùi qua runtime của nhóm đã load: tháo được',
      detachSkeletonRegion(rt1, 'femur') === true,
    );
    check(
      'D2e Xương đùi đã vào tập detached (điều kiện hiện nút "Lắp lại tất cả")',
      rt1.detached.has('femur'),
    );
    const done = reassembleAllSkeletonRegions(rt1);
    check(
      'D2f Lắp lại tất cả trả về đúng xương đã tháo',
      done.length === 1 && done[0] === 'femur',
      `got ${JSON.stringify(done)}`,
    );
  }
  const loaded2 = await loader.loadInstanceMesh(skelAsset);
  const rt2 = getSkeletonRuntime(loaded2.root);
  check(
    'D3 Lần load thứ hai vẫn dựng mới, root khác, runtime còn nguyên (không clone vỡ)',
    loaded2.root !== loaded1.root &&
      rt2 !== null &&
      rt2.spinGroup instanceof THREE.Group &&
      typeof rt2.regionGroups?.get === 'function',
  );

  const assetLoaderSrc = fs.readFileSync(
    'src/phong-lab-3d/bo-nap-tai-san-3d.ts',
    'utf8',
  );
  check(
    'D4 AssetLoader đưa xương vào đường dựng mới (không qua prototype clone)',
    assetLoaderSrc.includes("proceduralArchetype === 'skeleton'"),
  );
  const viewportSrc = fs.readFileSync(
    'src/phong-lab-3d/khung-nhin-phong-lab-3d.tsx',
    'utf8',
  );
  check(
    'D5 Khung 360° riêng cho xương (thu nhỏ 0.5×, camera lùi xa) để thấy trọn 1,77 m',
    viewportSrc.includes("arch === 'skeleton'") &&
      viewportSrc.includes('defaultScale: 0.5'),
  );
  check(
    'D6 Vòng đồng bộ không đứt khi một món dựng lỗi (try/catch quanh loadInstanceMesh)',
    viewportSrc.includes('Không dựng được mô hình 3D cho'),
  );
}

/**
 * E. Đợt 3 — sửa lỗi "chả thấy bộ xương đâu" (Preview vòng 2, 05/12/2026):
 *    (1) getSkeletonRegionFocusWorld dùng rt.root.position — vị trí LOCAL
 *        luôn (0,0,0) — nên điểm ngắm rơi về tâm bàn, camera bay về ngắm
 *        bàn, xương nằm ngoài khung phải. Phải dùng vị trí thế giới.
 *    (2) Focus toàn thân dùng hướng camera hiện tại (có thể chỉ về vách
 *        sau) nên kẹp phòng bóp camera sát xương. Giờ dùng hướng cố định
 *        vào trong phòng.
 *    (3) Khung 360° cũ lùi camera chưa đủ (6/8 góc desktop, 3/8 portrait).
 */
function testFocusFraming(): void {
  console.log('== E. Đợt 3: focus thế giới + khung 360° bao trọn xương ==');
  const scene = new THREE.Scene();
  const outer = new THREE.Group();
  outer.position.set(6.6, 0, -3.3);
  const root = buildSkeletonModel();
  outer.add(root);
  scene.add(outer);
  scene.updateMatrixWorld(true);
  const rt = getSkeletonRuntime(root);
  check('E0a Runtime tìm được từ model đặt trong scene', rt !== null);
  if (!rt) return;
  const focus = new THREE.Vector3();
  const distWhole = getSkeletonRegionFocusWorld(rt, null, focus);
  check(
    'E1a Focus toàn thân ngắm đúng vị trí thế giới của xương (6,6; 0,95; −3,3), không ngắm tâm bàn',
    approx(focus.x, 6.6, 0.01) &&
      approx(focus.y, 0.95, 0.01) &&
      approx(focus.z, -3.3, 0.01),
    `got (${focus.x.toFixed(2)}, ${focus.y.toFixed(2)}, ${focus.z.toFixed(2)})`,
  );
  check(
    'E1b Khoảng cách focus toàn thân 3,2 m (đủ biên cho màn hình dọc, kể cả khi vào 360° lúc xương đang xoay nghiêng)',
    approx(distWhole, 3.2),
    `got ${distWhole}`,
  );
  getSkeletonRegionFocusWorld(rt, 'femur', focus);
  check(
    'E1c Focus xương đùi ngắm đúng vị trí thế giới (≈ 6,69; 0,72; −3,3)',
    approx(focus.x, 6.69, 0.02) && approx(focus.y, 0.72, 0.02),
    `got (${focus.x.toFixed(2)}, ${focus.y.toFixed(2)}, ${focus.z.toFixed(2)})`,
  );
  getSkeletonRegionFocusWorld(rt, null, focus);
  const viewDir = new THREE.Vector3();
  getSkeletonWholeBodyViewDir(rt, focus, viewDir);
  check(
    'E2a Hướng nhìn toàn thân chếch về phía trước + về giữa phòng (x < 0, z > 0, hơi nhìn xuống)',
    viewDir.x < -0.2 && viewDir.z > 0.7 && viewDir.y > 0.15 && viewDir.y < 0.4,
    `got (${viewDir.x.toFixed(2)}, ${viewDir.y.toFixed(2)}, ${viewDir.z.toFixed(2)})`,
  );
  const camGoal = focus
    .clone()
    .addScaledVector(viewDir, SKELETON_FOCUS_WHOLE.focusDistanceM);
  check(
    'E2b Camera goal toàn thân nằm trong phòng, không chạm bàn/vách',
    camGoal.x > -6.6 &&
      camGoal.x < 6.6 &&
      camGoal.y > 0.3 &&
      camGoal.y < 3.0 &&
      camGoal.z > -3.5 &&
      camGoal.z < 5.8,
    `got (${camGoal.x.toFixed(2)}, ${camGoal.y.toFixed(2)}, ${camGoal.z.toFixed(2)})`,
  );

  // Khung 360°: dựng model như chế độ xem 1 món (scale 0,5, đặt trên mặt
  // bàn y = 0,82), camera theo framing mới, chiếu 8 góc hộp bao qua
  // camera thật — cả 8 góc phải nằm trong khung hình.
  const countInFrame = (fovDeg: number, aspect: number): number => {
    const model = buildSkeletonModel();
    model.scale.setScalar(0.5);
    model.position.set(0, BENCH_SURFACE_Y, 0);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const cam = new THREE.PerspectiveCamera(fovDeg, aspect, 0.05, 50);
    cam.position.set(0.7, BENCH_SURFACE_Y + 0.6, 1.35);
    cam.lookAt(0, BENCH_SURFACE_Y + 0.44, 0);
    cam.updateMatrixWorld(true);
    const corners = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.min.x, box.min.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.min.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.max.z),
      new THREE.Vector3(box.max.x, box.max.y, box.min.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z),
    ];
    let inside = 0;
    for (const c of corners) {
      const p = c.clone().project(cam);
      if (Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z >= -1 && p.z <= 1) {
        inside += 1;
      }
    }
    return inside;
  };
  check(
    'E3a Khung 360° mới bao trọn xương trên màn hình ngang (FOV 54°, 8/8 góc)',
    countInFrame(54, 16 / 9) === 8,
    `got ${countInFrame(54, 16 / 9)}/8`,
  );
  check(
    'E3b Khung 360° mới bao trọn xương trên điện thoại dọc (FOV 50°, 8/8 góc)',
    countInFrame(50, 0.5) === 8,
    `got ${countInFrame(50, 0.5)}/8`,
  );

  // Room-overview mới phải thấy được xương: chiếu hộp bao qua camera
  // (0; 3,2; 5,2) ngắm (0,8; 0,7; −0,5) — tâm xương trong khung.
  const roomCam = new THREE.PerspectiveCamera(54, 16 / 9, 0.05, 50);
  roomCam.position.set(0, 3.2, 5.2);
  roomCam.lookAt(0.8, 0.7, -0.5);
  roomCam.updateMatrixWorld(true);
  const skelCenter = new THREE.Vector3(6.6, 0.95, -3.3).project(roomCam);
  check(
    'E4a Góc nhìn toàn phòng mới thấy tâm bộ xương trong khung hình',
    Math.abs(skelCenter.x) <= 1 && Math.abs(skelCenter.y) <= 1,
    `NDC=(${skelCenter.x.toFixed(2)}, ${skelCenter.y.toFixed(2)})`,
  );
  const viewportSrc = fs.readFileSync(
    'src/phong-lab-3d/khung-nhin-phong-lab-3d.tsx',
    'utf8',
  );
  check(
    'E4b Preset room-overview trong code dùng camera (0; 3,2; 5,2) ngắm (0,8; 0,7; −0,5)',
    viewportSrc.includes('isPortraitMobile ? 2.35 : 3.2') &&
      viewportSrc.includes('isPortraitMobile ? 3.35 : 5.2'),
  );
  check(
    'E4c Khung 360° xương trong code dùng camera [0,70; +0,60; 1,35]',
    viewportSrc.includes('cameraPos: [0.7, BENCH_SURFACE_Y + 0.6, 1.35]'),
  );
}

/**
 * F. Hình dáng giống xương thật (mẫu Erler-Zimmer "Oscar" 178 cm) —
 *    kiểm tra bằng hình học của model đã dựng, không chỉ bằng mắt.
 */
function testRealism(): void {
  console.log('== F. Hình dáng giống xương thật (mẫu Oscar) ==');
  const root = buildSkeletonModel();
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  const byRegion = (regionId: string): THREE.Mesh[] =>
    meshes.filter((m) => m.userData.skeletonRegion === regionId);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  check(
    'F1a Chiều cao tổng ~1,77 m (mẫu Oscar 178 cm)',
    size.y > 1.7 && size.y < 1.85,
    `height=${size.y.toFixed(2)}`,
  );
  check(
    'F1b Bề rộng tổng ~0,62 m, sâu ~0,59 m (đúng boundingBox catalog)',
    size.x > 0.55 && size.x < 0.7 && size.z > 0.5 && size.z < 0.7,
    `w=${size.x.toFixed(2)} d=${size.z.toFixed(2)}`,
  );
  // Vị trí tương đối các vùng: đầu trên cùng, sườn giữa ngực, chậu ~0,95 m.
  const regionBox = (regionId: string): THREE.Box3 => {
    const b = new THREE.Box3();
    for (const m of byRegion(regionId)) b.expandByObject(m);
    return b;
  };
  const skullTop = regionBox('skull-cranium').max.y;
  const ribsBox = regionBox('ribs');
  const pelvisBox = regionBox('pelvis');
  const footBox = regionBox('foot');
  check(
    'F1c Đầu ở trên cùng (~1,66–1,77 m), sườn 1,19–1,46 m, chậu ~0,88–1,11 m, bàn chân sát sàn',
    skullTop > 1.7 &&
      ribsBox.min.y > 1.1 &&
      ribsBox.max.y < 1.5 &&
      pelvisBox.min.y > 0.85 &&
      pelvisBox.max.y < 1.15 &&
      footBox.min.y < 0.01,
    `skullTop=${skullTop.toFixed(2)} ribs=[${ribsBox.min.y.toFixed(2)}, ${ribsBox.max.y.toFixed(2)}] pelvis=[${pelvisBox.min.y.toFixed(2)}, ${pelvisBox.max.y.toFixed(2)}] footMin=${footBox.min.y.toFixed(3)}`,
  );
  // Hốc mắt: vật liệu tối, dẹt theo chiều sâu (scale.z < 0,5), chìm
  // ngang mặt trước hộp sọ — không phải khối cầu lồi ra ngoài.
  const orbitColor = 0x3f2d20;
  const orbits = meshes.filter(
    (m) =>
      m.userData.skeletonRegion === 'skull-face' &&
      (m.material as THREE.MeshStandardMaterial).color?.getHex() ===
        orbitColor,
  );
  check(
    'F2a Hộp sọ có ít nhất 2 hốc mắt tối (hốc mắt + lỗ mũi) dẹt, chìm ngang mặt',
    orbits.length >= 2 &&
      orbits.every((m) => m.scale.z < 0.5 && m.position.z < 0.082),
    `orbits=${orbits.length}, scales=${orbits.map((m) => m.scale.z.toFixed(2)).join(',')}`,
  );
  const teeth = meshes.filter(
    (m) =>
      (m.material as THREE.MeshStandardMaterial).color?.getHex() ===
      0xf7f1dd,
  );
  check('F2b Có dải răng hàm trên màu sáng hơn xương', teeth.length >= 1);
  // Sườn: 24 ống cong (TubeGeometry), không còn vòng torus nằm ngang.
  const ribMeshes = byRegion('ribs');
  const ribTubes = ribMeshes.filter(
    (m) => m.geometry.type === 'TubeGeometry',
  );
  check(
    'F3a 12 đôi sườn = 24 ống cong (TubeGeometry), không còn torus ngang',
    ribMeshes.length === 24 && ribTubes.length === 24,
    `ribs=${ribMeshes.length}, tubes=${ribTubes.length}`,
  );
  const firstRibBox = new THREE.Box3().setFromObject(ribMeshes[0]);
  const ribSize = new THREE.Vector3();
  firstRibBox.getSize(ribSize);
  check(
    'F3b Sườn cong thật: ống sườn có chiều sâu (vòng ra hông → ức) > 0,1 m, không phải thanh thẳng',
    ribSize.z > 0.1 && ribSize.x > 0.05,
    `ribSize=(${ribSize.x.toFixed(2)}, ${ribSize.y.toFixed(2)}, ${ribSize.z.toFixed(2)})`,
  );
  // Đầu xương dài phình: các nắp khớp có scale ngang 1,8× thân.
  const flaredCaps = meshes.filter(
    (m) => m.scale.x > 1.5 && m.scale.x < 2.1 && m.scale.y < 1,
  );
  check(
    'F4a Xương dài có đầu khớp phình (≥ 20 nắp khớp dẹt rộng 1,8× thân)',
    flaredCaps.length >= 20,
    `caps=${flaredCaps.length}`,
  );
  // Xương đùi: đầu cầu + cổ + mấu chuyển ở trên thân đùi.
  const femurMeshes = byRegion('femur');
  const femurHead = femurMeshes.filter((m) => m.position.y > 0.94);
  check(
    'F4b Xương đùi có đầu xương hình cầu ở trên (y > 0,94 m, khớp ổ cối chậu)',
    femurHead.length >= 2,
    `headMeshes=${femurHead.length}`,
  );
  const malleoli = byRegion('lower-leg').filter(
    (m) => m.position.y > 0.04 && m.position.y < 0.07,
  );
  check('F4c Cẳng chân có mắt cá trong + ngoài ở cổ chân', malleoli.length >= 4);
  const footMeshes = byRegion('foot');
  check(
    'F4d Bàn chân có 5 ngón chân mỗi bên (≥ 14 mesh/bàn chân: hộp + gót + 5 ngón, 2 bên)',
    footMeshes.length >= 14,
    `footMeshes=${footMeshes.length}`,
  );
  // Xương chậu: có vòm mu (torus) thay hộp chữ nhật.
  const pelvisTorus = byRegion('pelvis').filter(
    (m) => m.geometry.type === 'TorusGeometry',
  );
  check('F5a Xương chậu có vòm mu cong (TorusGeometry)', pelvisTorus.length >= 1);
  // Màu xương: lệch nhẹ theo vùng, không một màu phẳng.
  const rt = getSkeletonRuntime(root);
  const boneColors = new Set<string>();
  if (rt) {
    for (const mat of rt.regionMaterials.values()) {
      boneColors.add(mat.color.getHexString());
    }
  }
  check(
    'F5b Màu xương ngà biến đổi nhẹ theo vùng (≥ 2 sắc độ, roughness 0,65)',
    boneColors.size >= 2 &&
      [...(rt?.regionMaterials.values() ?? [])].every(
        (m) => Math.abs(m.roughness - 0.65) < 0.01,
      ),
    `colors=${boneColors.size}`,
  );
  const stats = countSkeletonModelStats(root);
  check(
    'F5c Tổng tam giác 34.964 (tăng nhẹ so với 32.720 cũ, vẫn dưới ~35k cho 60 FPS)',
    stats.triangles === 34964,
    `triangles=${stats.triangles}`,
  );
}

async function main(): Promise<void> {
  testData();
  testModel();
  testCatalog();
  await testLoaderPath();
  testFocusFraming();
  testRealism();
  console.log(`\nskeleton: ${checks - failures}/${checks} kiểm tra đạt.`);
  if (failures > 0) {
    console.log(`THẤT BẠI: ${failures} kiểm tra.`);
    process.exitCode = 1;
  } else {
    console.log('Tất cả kiểm tra đều đạt.');
  }
}

void main();
