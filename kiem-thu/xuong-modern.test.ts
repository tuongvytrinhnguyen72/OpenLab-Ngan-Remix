/**
 * Kiểm thử Giải phẫu Bộ xương người 3D Modern (chuẩn KHTN 8 — Hệ vận động ở người).
 * Chạy bằng: npx tsx kiem-thu/xuong-modern.test.ts
 */

import * as fs from 'node:fs';
import {
  MODERN_BONES,
  MODERN_FILTER_TABS,
  filterModernBones,
  findNearestModernBoneAtLocalPoint,
  getModernBoneInfo,
} from '../src/phong-lab-3d/xuong-nguoi/du-lieu-modern';

let checks = 0;
let failures = 0;

function check(name: string, cond: boolean, detail?: string): void {
  checks += 1;
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function testDatasetCompleteness(): void {
  console.log('== A. Dữ liệu 15 nhóm xương chuẩn KHTN 8 (Tiếng Việt 100%) ==');
  const requiredIds = [
    'cranium',
    'jaw',
    'spine',
    'sternum',
    'ribs',
    'clavicle',
    'scapula',
    'humerus',
    'forearm',
    'hand',
    'pelvis',
    'femur',
    'patella',
    'lower-leg',
    'foot',
  ];

  check(
    'A1 Có đủ 15 xương chuẩn SGK KHTN 8',
    MODERN_BONES.length === 15 &&
      requiredIds.every((id) => getModernBoneInfo(id) !== null),
    `got ${MODERN_BONES.length}`,
  );

  check(
    'A2 Mọi xương đều có đủ 4 mục thẻ giải phẫu & hộp bao hợp lệ',
    MODERN_BONES.every(
      (b) =>
        b.nameVi.trim().length > 0 &&
        b.shortNameVi.trim().length > 0 &&
        b.nameEn.trim().length > 0 &&
        b.groupLabelVi.trim().length > 0 &&
        b.boneTypeVi.trim().length > 0 &&
        b.mainFunctionVi.trim().length > 0 &&
        b.highlightFeatureVi.trim().length > 0 &&
        b.boxes.length >= 1 &&
        b.boxes.every(
          (box) =>
            box.min[0] < box.max[0] &&
            box.min[1] < box.max[1] &&
            box.min[2] < box.max[2],
        ),
    ),
  );

  check(
    'A3 Có đủ 5 tab lọc nhóm ở thanh dưới ("Tất cả (206 xương)" + 4 phần)',
    MODERN_FILTER_TABS.length === 5 &&
      MODERN_FILTER_TABS[0].label === 'Tất cả (206 xương)',
  );

  check('A4 Lọc nhóm head = 2 xương', filterModernBones('head').length === 2);
  check('A5 Lọc nhóm trunk = 3 xương', filterModernBones('trunk').length === 3);
  check('A6 Lọc nhóm upper = 5 xương', filterModernBones('upper').length === 5);
  check('A7 Lọc nhóm lower = 5 xương', filterModernBones('lower').length === 5);
  check('A8 Lọc nhóm all = 15 xương', filterModernBones('all').length === 15);
}

function testAnatomicalCoordinates(): void {
  console.log('== B. Ánh xạ tọa độ 3D trên mô hình GLB chuẩn hóa (1,66 m) ==');
  const samplePoints: Array<{
    name: string;
    x: number;
    y: number;
    z: number;
    expectedId: string | null;
  }> = [
    { name: 'Xương sọ (hộp sọ)', x: 0, y: 1.74, z: 0.01, expectedId: 'cranium' },
    { name: 'Xương hàm mặt trước', x: 0, y: 1.63, z: 0.055, expectedId: 'jaw' },
    { name: 'Cột sống cổ (sau gáy)', x: 0, y: 1.57, z: -0.04, expectedId: 'spine' },
    { name: 'Cột sống thắt lưng (mặt sau)', x: 0, y: 1.18, z: -0.055, expectedId: 'spine' },
    { name: 'Xương ức (giữa ngực trước)', x: 0, y: 1.43, z: 0.08, expectedId: 'sternum' },
    { name: 'Xương sườn (lồng ngực bên)', x: 0.09, y: 1.38, z: 0.03, expectedId: 'ribs' },
    { name: 'Xương đòn (trước vai)', x: 0.085, y: 1.54, z: 0.042, expectedId: 'clavicle' },
    { name: 'Xương bả vai (lưng trên)', x: 0.09, y: 1.46, z: -0.06, expectedId: 'scapula' },
    { name: 'Xương cánh tay', x: -0.175, y: 1.4, z: 0, expectedId: 'humerus' },
    { name: 'Xương quay & trụ (cẳng tay)', x: 0.175, y: 1.12, z: 0.01, expectedId: 'forearm' },
    { name: 'Xương bàn & ngón tay', x: -0.155, y: 0.89, z: 0.02, expectedId: 'hand' },
    { name: 'Xương chậu (đai hông)', x: 0.08, y: 1.06, z: 0.01, expectedId: 'pelvis' },
    { name: 'Xương đùi', x: -0.085, y: 0.81, z: 0.01, expectedId: 'femur' },
    { name: 'Xương bánh chè (mặt trước gối)', x: 0.085, y: 0.618, z: 0.045, expectedId: 'patella' },
    { name: 'Xương chày & mác (cẳng chân)', x: -0.08, y: 0.45, z: 0.0, expectedId: 'lower-leg' },
    { name: 'Xương bàn & ngón chân', x: 0.08, y: 0.26, z: 0.05, expectedId: 'foot' },
    { name: 'Bỏ qua đế chân trụ (y < 0.215)', x: 0, y: 0.17, z: 0.1, expectedId: null },
    { name: 'Bỏ qua trục thép đứng ở giữa', x: 0, y: 0.6, z: 0, expectedId: null },
  ];

  for (const s of samplePoints) {
    const hit = findNearestModernBoneAtLocalPoint(s.x, s.y, s.z);
    const actualId = hit ? hit.id : null;
    check(
      `B Điểm "${s.name}" → ${s.expectedId ?? 'null'}`,
      actualId === s.expectedId,
      `got ${actualId}`,
    );
  }
}

function testUiAndShaderWiring(): void {
  console.log('== C. Kiểm tra cấu trúc UI & Shader highlight 60 FPS ==');
  const overlaySrc = fs.readFileSync(
    'src/giao-dien/khung-nhin/lop-phu-xuong-modern.tsx',
    'utf8',
  );
  const modelSrc = fs.readFileSync(
    'src/phong-lab-3d/xuong-nguoi/mo-hinh-modern-3d.ts',
    'utf8',
  );

  check(
    'C1 UI có đủ 4 mục thông tin & nút Quay lại phòng Lab',
    overlaySrc.includes('Thuộc phần & Loại xương') &&
      overlaySrc.includes('Chức năng chính') &&
      overlaySrc.includes('Đặc điểm nổi bật') &&
      overlaySrc.includes('Quay lại phòng Lab'),
  );
  check(
    'C2 UI không dùng backdrop-blur trên WebGL canvas',
    !overlaySrc.includes('backdrop-blur'),
  );
  check(
    'C3 Model dùng shader onBeforeCompile & cacheKey ổn định cho hover/select/filter',
    modelSrc.includes('onBeforeCompile') &&
      modelSrc.includes('modern-skeleton-anatomy-v1') &&
      modelSrc.includes('raycastAnatomy'),
  );

  const glbPath = 'public/models/modern-skeleton-anatomy.glb';
  const glbStat = fs.existsSync(glbPath) ? fs.statSync(glbPath) : null;
  const dracoOk =
    fs.existsSync('public/draco/gltf/draco_decoder.wasm') &&
    fs.existsSync('public/draco/gltf/draco_wasm_wrapper.js') &&
    fs.existsSync('public/draco/gltf/draco_decoder.js');
  check(
    'C4 GLB bộ xương nằm dưới ngưỡng 32 MB cho Share/Repo & đủ file Draco',
    glbStat !== null &&
      glbStat.size > 1_000_000 &&
      glbStat.size < 25 * 1024 * 1024 &&
      dracoOk,
    glbStat ? `${(glbStat.size / (1024 * 1024)).toFixed(2)} MB` : 'missing GLB',
  );

  const serverSrc = fs.readFileSync('server.ts', 'utf8');
  check(
    'C5 Đường dẫn model dùng BASE_URL, float uniform & server Express tương thích production/Share',
    modelSrc.includes('resolvePublicAssetUrl') &&
      modelSrc.includes('uniform float uFilterGroup') &&
      !serverSrc.includes("app.get('*all'") &&
      serverSrc.includes('model/gltf-binary'),
  );
}

testDatasetCompleteness();
testAnatomicalCoordinates();
testUiAndShaderWiring();

console.log(`\nxuong-modern: ${checks - failures}/${checks} kiểm tra đạt.`);
if (failures > 0) {
  process.exitCode = 1;
}
