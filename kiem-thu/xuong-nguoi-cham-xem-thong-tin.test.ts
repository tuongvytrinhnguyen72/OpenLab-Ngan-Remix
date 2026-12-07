/**
 * Test chạm/bấm vào từng khúc xương → thẻ thông tin tên + chức năng, và
 * kéo xương mượt, đi theo tay (phản hồi của Tran 15:57 +07 ngày
 * 2026-12-05: "bộ xương không tác động và xem thông tin được, và đụng
 * vào thì nó hơi giật, thao tác di chuyển không theo mong muốn"; Tran
 * nói rõ 15:58: "tôi muốn chạm vào vị trí mỗi khúc xương nó sẽ có thông
 * tin cơ bản về tên chức năng").
 *
 * Nguyên nhân đã tìm ra (xem comment trong code sửa):
 *  (1) Bấm đơn không tự mở sheet "Điều khiển" (chỉ mở khi nhấp đúp /
 *      bấm nút "Điều khiển") nên trên điện thoại bấm xương xong không
 *      thấy thẻ thông tin đâu; bấm xương lần nữa thì handler thu gọn
 *      sheet khi bấm ra ngoài lại đóng sheet. Sửa: chạm vào xương thì
 *      tự mở sheet compact ngay + giữ chọn khi tia tại điểm thả lệch
 *      vài cm trên cảm ứng.
 *  (2) Bấm vào chân đế/bánh xe/trục đứng (không mang mã vùng) thì
 *      regionId = null → panel chỉ hiện tổng quan. Sửa: lấy vùng xương
 *      gần nhất với điểm bấm.
 *  (3) Ngón tay bấm lệch khỏi xương mỏng vài cm thì tia trượt hẳn.
 *      Sửa: dung sai chạm 0,12 m trên cảm ứng (tia đi gần vùng nào thì
 *      tính là bấm vùng đó).
 *  (4) Camera bay tới toàn thân NGAY ở pointerdown, đánh nhau với tay
 *      đang kéo (tia giao mặt sàn đổi liên tục theo camera bay nên
 *      xương nhảy). Sửa: hoãn bay camera tới lúc nhả tay mà xác nhận
 *      là chạm nhẹ; đang kéo thì camera đứng yên + hủy đích bay.
 *  (5) Kéo xương bị nâng lên 1,8 cm lúc bắt đầu kéo (như nhảy lên).
 *      Sửa: xương lăn trên sàn, không nâng.
 *  (6) Kẹp vị trí đẩy ra theo cạnh gần nhất với vị trí kéo: kéo sâu
 *      vào giữa bàn thì cạnh gần nhất đổi từ mép trước sang mép sau,
 *      xương nhảy ~2,7 m xuyên bàn. Sửa: kẹp theo vị trí đang đứng
 *      (mép đi vào) để trượt dọc mép bàn.
 *
 * Test này khóa các hành vi ở mức thuần (không cần trình duyệt):
 *  A. Dữ liệu 16 vùng: vùng nào cũng có tên tiếng Việt + chức năng.
 *  B. Bấm vào phần không mang mã vùng (chân đế) → vùng gần nhất.
 *  C. Dung sai tia cảm ứng: tia đi gần vùng → vùng đó; tia xa → null.
 *  D. Kẹp vị trí theo mép đi vào + kéo liên tục không nhảy.
 *
 * Chạy bằng: npx tsx kiem-thu/xuong-nguoi-cham-xem-thong-tin.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 */

import * as THREE from 'three';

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

import {
  buildSkeletonModel,
  findNearestSkeletonRegionId,
  findSkeletonRegionNearRay,
  getSkeletonRuntime,
  type SkeletonRuntime,
} from '../src/phong-lab-3d/xuong-nguoi-3d';
import {
  SKELETON_REGIONS,
  clampSkeletonFloorPosition,
  getSkeletonRegion,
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

function approx(a: number, b: number, eps = 0.001): boolean {
  return Math.abs(a - b) <= eps;
}

function testRegionData(): void {
  console.log('A. Dữ liệu 16 vùng xương: tên + chức năng cơ bản:');
  check(
    'A1. Đủ 16 vùng xương',
    SKELETON_REGIONS.length === 16,
    `got=${SKELETON_REGIONS.length}`,
  );
  const missing = SKELETON_REGIONS.filter(
    (r) => !r.nameVi || r.nameVi.trim().length < 2 || !r.func || r.func.trim().length < 10,
  );
  check(
    'A2. Vùng nào cũng có tên tiếng Việt + chức năng (≥ 10 ký tự)',
    missing.length === 0,
    missing.length > 0 ? `thiếu: ${missing.map((r) => r.id).join(', ')}` : undefined,
  );
  const main: Array<[string, string]> = [
    ['skull-cranium', 'Hộp sọ'],
    ['spine-thoracic', 'Đốt sống ngực'],
    ['ribs', 'Xương sườn'],
    ['femur', 'Xương đùi'],
    ['pelvis', 'Xương chậu'],
    ['arm', 'cánh tay'],
    ['lower-leg', 'chày'],
  ];
  for (const [id, needle] of main) {
    const r = getSkeletonRegion(id);
    check(
      `A3. Vùng ${id} có tên chứa "${needle}" + có chức năng`,
      r !== null && r.nameVi.includes(needle) && r.func.length >= 10,
      r ? `tên="${r.nameVi}"` : 'không có vùng',
    );
  }
}

function testNearestRegion(): void {
  console.log('B. Bấm vào phần không mang mã vùng → vùng xương gần nhất:');
  const root = buildSkeletonModel();
  const rt = getSkeletonRuntime(root);
  check('B0. Model xương có runtime', rt !== null);
  if (!rt) return;
  const boxOf = (id: string): THREE.Box3 | null => {
    const g = rt.regionGroups.get(id);
    if (!g) return null;
    const box = new THREE.Box3().setFromObject(g);
    return box.isEmpty() ? null : box;
  };
  const skullBox = boxOf('skull-cranium');
  check('B1. Nhóm hộp sọ có hộp bao', skullBox !== null);
  if (skullBox) {
    const center = new THREE.Vector3();
    skullBox.getCenter(center);
    check(
      'B2. Điểm giữa hộp sọ → vùng hộp sọ',
      findNearestSkeletonRegionId(rt, center) === 'skull-cranium',
      `got=${findNearestSkeletonRegionId(rt, center)}`,
    );
  }
  // Bấm vào chân đế (y ≈ 0,02, giữa đế): không mang mã vùng nhưng phải
  // mở thẻ của vùng chân gần nhất (bàn chân / cẳng chân), không phải null.
  const basePoint = new THREE.Vector3(0, 0.02, 0);
  const baseNearest = findNearestSkeletonRegionId(rt, basePoint);
  check(
    'B3. Điểm ở chân đế → vùng chân gần nhất (bàn chân/cẳng chân), không null',
    baseNearest === 'foot' || baseNearest === 'lower-leg',
    `got=${baseNearest}`,
  );
  // Điểm xa hẳn vẫn trả về vùng gần nhất (hàm chỉ dùng khi tia đã trúng
  // nhóm xương nên luôn có vùng để mở thẻ).
  const far = findNearestSkeletonRegionId(rt, new THREE.Vector3(10, 10, 10));
  check(
    'B4. Điểm xa vẫn trả về 1 vùng hợp lệ (không null)',
    far !== null && getSkeletonRegion(far) !== null,
    `got=${far}`,
  );
}

function testNearRay(): void {
  console.log('C. Dung sai tia chạm trên cảm ứng (0,12 m):');
  const root = buildSkeletonModel();
  const rt = getSkeletonRuntime(root);
  check('C0. Model xương có runtime', rt !== null);
  if (!rt) return;
  const boxOf = (id: string): THREE.Box3 | null => {
    const g = rt.regionGroups.get(id);
    if (!g) return null;
    const box = new THREE.Box3().setFromObject(g);
    return box.isEmpty() ? null : box;
  };
  const ribsBox = boxOf('ribs');
  check('C1. Nhóm xương sườn có hộp bao', ribsBox !== null);
  if (!ribsBox) return;
  const center = new THREE.Vector3();
  ribsBox.getCenter(center);
  // Tia đi vào HÔNG lồng ngực (x sát mép trái hộp sườn, ngoài tầm xương
  // ức ở giữa) — hộp tia chạm đầu tiên là xương sườn (ức ở giữa ngực,
  // cột sống ở sau lưng nên tia này không chạm chúng trước).
  const rayHit = new THREE.Ray(
    new THREE.Vector3(ribsBox.min.x + 0.02, center.y, center.z + 3),
    new THREE.Vector3(0, 0, -1),
  );
  const hit = findSkeletonRegionNearRay(rt, rayHit, 0.12);
  check(
    'C2. Tia vào hông lồng ngực → vùng xương sườn',
    hit !== null && hit.regionId === 'ribs',
    hit ? `got=${hit.regionId}` : 'null',
  );
  // Tia đi lệch 5 cm khỏi mép hộp bàn chân (không trúng hộp nào nhưng
  // vẫn trong dung sai 0,12 m) → vẫn tính là bấm bàn chân.
  const footBox = boxOf('foot');
  check('C2b. Nhóm bàn chân có hộp bao', footBox !== null);
  if (footBox) {
    const footCenter = new THREE.Vector3();
    footBox.getCenter(footCenter);
    const nearRay = new THREE.Ray(
      new THREE.Vector3(footBox.max.x + 0.05, footCenter.y, footCenter.z + 3),
      new THREE.Vector3(0, 0, -1),
    );
    const near = findSkeletonRegionNearRay(rt, nearRay, 0.12);
    check(
      'C3. Tia lệch 5 cm khỏi mép bàn chân → vẫn vùng bàn chân (dung sai)',
      near !== null && near.regionId === 'foot',
      near ? `got=${near.regionId}` : 'null',
    );
  }
  // Tia đi cách xa xương 0,5 m → không tính là bấm xương.
  const farRay = new THREE.Ray(
    new THREE.Vector3(ribsBox.max.x + 0.5, center.y, center.z + 3),
    new THREE.Vector3(0, 0, -1),
  );
  check(
    'C4. Tia cách xương 0,5 m → null (không nhận nhầm)',
    findSkeletonRegionNearRay(rt, farRay, 0.12) === null,
  );
  // Tia đi xa hẳn khỏi bộ xương → null.
  const awayRay = new THREE.Ray(
    new THREE.Vector3(5, 1, 5),
    new THREE.Vector3(0, 0, -1),
  );
  check(
    'C5. Tia xa bộ xương → null',
    findSkeletonRegionNearRay(rt, awayRay, 0.12) === null,
  );
}

function testFloorClamp(): void {
  console.log('D. Kẹp vị trí sàn theo mép đi vào (không nhảy xuyên bàn):');
  // Kéo vào giữa bàn từ phía TRƯỚC (đang đứng ở z = 2,5, kéo tới z = 1,0):
  // phải dừng ở mép trước (z = 2,1 + 0,33 = 2,43), không nhảy sang mép
  // sau (z = -0,33) như hành vi cũ (cạnh gần nhất với vị trí kéo).
  const fromFront = clampSkeletonFloorPosition(0, 1.0, 0, 2.5);
  check(
    'D1. Kéo vào bàn từ phía trước → dừng ở mép trước (z ≈ 2,43)',
    approx(fromFront.z, 2.43, 0.001) && approx(fromFront.x, 0, 0.001),
    `got=(${fromFront.x}, ${fromFront.z})`,
  );
  // Kéo vào từ phía TRÁI (đang đứng x = -2,8): dừng ở mép trái (-2,28 - 0,33 = -2,61).
  const fromLeft = clampSkeletonFloorPosition(0, 1.0, -2.8, 1.0);
  check(
    'D2. Kéo vào bàn từ phía trái → dừng ở mép trái (x ≈ -2,61)',
    approx(fromLeft.x, -2.61, 0.001) && approx(fromLeft.z, 1.0, 0.001),
    `got=(${fromLeft.x}, ${fromLeft.z})`,
  );
  // Kéo vào từ phía SAU (đang đứng z = -1,5): dừng ở mép sau (-1,0 - 0,33 = -1,33).
  const fromBack = clampSkeletonFloorPosition(0, 1.0, 0, -1.5);
  check(
    'D3. Kéo vào bàn từ phía sau → dừng ở mép sau (z ≈ -1,33)',
    approx(fromBack.z, -1.33, 0.001),
    `got=(${fromBack.x}, ${fromBack.z})`,
  );
  // Không truyền vị trí trước (đặt mới): giữ hành vi cũ (cạnh gần nhất
  // với vị trí kéo — tại z = 1,0 mép trước z = 2,43 gần hơn -1,33).
  const noPrev = clampSkeletonFloorPosition(0, 1.0);
  check(
    'D4. Không có vị trí trước → giữ hành vi cũ (mép gần nhất, z ≈ 2,43)',
    approx(noPrev.z, 2.43, 0.001),
    `got=(${noPrev.x}, ${noPrev.z})`,
  );
  // Kéo liên tục từ trước bàn vào giữa bàn: mỗi bước kẹp chỉ dịch tối
  // đa ~1 bước (0,05 m), không có bước nhảy lớn (hành vi cũ nhảy
  // 2,43 → -0,33 trong 1 bước khi qua giữa bàn).
  let prevX = 0;
  let prevZ = 3.0;
  let maxStep = 0;
  for (let z = 3.0; z >= 0.5; z -= 0.05) {
    const c = clampSkeletonFloorPosition(0, z, prevX, prevZ);
    const step = Math.hypot(c.x - prevX, c.z - prevZ);
    if (step > maxStep) maxStep = step;
    prevX = c.x;
    prevZ = c.z;
  }
  check(
    'D5. Kéo liên tục vào bàn: bước kẹp lớn nhất ≤ 0,06 m (không nhảy)',
    maxStep <= 0.06,
    `maxStep=${maxStep.toFixed(3)}`,
  );
}

function main(): void {
  testRegionData();
  testNearestRegion();
  testNearRay();
  testFloorClamp();
  console.log(`\n${checks - failures}/${checks} kiểm tra đạt.`);
  if (failures > 0) process.exit(1);
}

main();
