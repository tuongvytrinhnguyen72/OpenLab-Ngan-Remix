/**
 * Test Lưu 3D Tương tác (.HTML) & Xuất Mô hình 3D (.GLB).
 * Chạy bằng: npx tsx kiem-thu/xuat-html.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 */

import * as THREE from 'three';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  arrayBufferToBase64,
  base64ToBytes,
  buildBenchObjectsGroup,
  buildInteractiveBenchPayload,
  buildInteractiveLabHtml,
  escapeHtml,
  exportBenchObjectsGroupGlbBase64,
  exportBenchObjectsGroupGlbBuffer,
  exportSceneToGlbBase64,
  filterBenchInstances,
  rewriteViewerModuleSource,
  slugifyProjectTitle,
  utf8ToBase64,
  type HtmlViewerSources,
} from '../src/dich-vu/xuat-bao-cao-html';
import type {
  AssetDefinition,
  ExperimentDefinition,
  SceneInstance,
} from '../src/nghiep-vu/kieu-du-lieu';
import type { PersonalLabProject } from '../src/giao-dien/hoc-sinh/khung-nhin-trang-chu-hoc-sinh';

/* --- FileReader polyfill — CHỈ dùng trong test Node (trình duyệt đã có sẵn). --- */
if (typeof (globalThis as unknown as { FileReader: unknown }).FileReader === 'undefined') {
  (globalThis as unknown as { FileReader: unknown }).FileReader = class {
    result: ArrayBuffer | null = null;
    onload: (() => void) | null = null;
    onloadend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      blob.arrayBuffer().then(
        (buf) => {
          this.result = buf;
          this.onload?.();
          this.onloadend?.();
        },
        () => {
          this.onerror?.();
          this.onloadend?.();
        },
      );
    }
  };
}

let checks = 0;
let failures = 0;
function check(name: string, ok: boolean): void {
  checks += 1;
  if (!ok) {
    failures += 1;
    console.log(`  ✗ ${name}`);
  }
}

function fakeAsset(overrides: Record<string, unknown> = {}): AssetDefinition {
  return {
    assetId: 'OL3D-EQP-BKR-0001',
    assetVersion: '1.0.0',
    name: { vi: 'Cốc thủy tinh 250 ml', en: 'Beaker 250 ml' },
    category: 'laboratory-glassware',
    materialCategory: 'Thủy tinh borosilicate',
    summary: 'Cốc thủy tinh dùng để chứa và trộn dung dịch.',
    scientificProperties: {
      capacity: { value: 250, unit: 'ml' },
      referenceMass: { value: 95, unit: 'g' },
      referenceVolume: { value: 30, unit: 'cm3' },
    },
    geometry: {
      proceduralArchetype: 'beaker-250',
      dimensions: {
        height: { value: 12, unit: 'cm' },
        widthOrDiameter: { value: 8, unit: 'cm' },
      },
      boundingBoxM: { width: 0.08, height: 0.12, depth: 0.08 },
      namedNodes: [],
    },
    ...overrides,
  } as unknown as AssetDefinition;
}

function fakeInstance(overrides: Record<string, unknown> = {}): SceneInstance {
  return {
    instanceId: 'inst-01',
    assetId: 'OL3D-EQP-BKR-0001',
    assetVersion: '1.0.0',
    parentZone: 'bench-main',
    transform: {
      positionM: [0.1, 0, 0.05],
      rotationRad: [0, 0, 0],
      displayScale: [1, 1, 1],
    },
    visible: true,
    locked: false,
    labelVisible: true,
    instanceState: {},
    ...overrides,
  } as unknown as SceneInstance;
}

function fakeProject(): PersonalLabProject {
  return {
    projectId: 'proj-test-01',
    title: 'Thí nghiệm Đo khối lượng riêng & Fe + AgNO₃',
    imageUrl: '',
    experimentId: 'exp-zn-hcl',
    createdAt: '10:15:30 · 06/12/2026',
    savedInstancesJson: '[]',
  };
}

function fakeExperiment(): ExperimentDefinition {
  return {
    experimentId: 'exp-zn-hcl',
    experimentVersion: '1.0.0',
    title: 'Thực hành KHTN 8',
    subject: 'chemistry',
    gradeLevel: 'Lớp 8',
    objective: 'Tương tác 3D trực tiếp.',
    recommendedKitId: '',
    recommendedEnvironmentId: '',
    simulationFidelity: 'interactive-demo',
    safetyNotes: [],
    formulas: [],
  } as unknown as ExperimentDefinition;
}

/* ---------------- A. Hàm thuần ---------------- */
function testPureHelpers(): void {
  console.log('\nA. Hàm thuần (thoát HTML, tên file, base64)');
  check(
    'A1 escapeHtml thoát < > & " \'',
    escapeHtml('<b>"a" & \'b\'</b>') ===
      '&lt;b&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/b&gt;',
  );
  check(
    'A2 slug bỏ dấu tiếng Việt, giữ gạch dưới',
    slugifyProjectTitle('Thí nghiệm Zn + HCl — Đo khí H₂') ===
      'Thi_nghiem_Zn_HCl_Do_khi_H',
  );
  check(
    'A3 slug rỗng về tên mặc định',
    slugifyProjectTitle('') === 'Du_An_Thi_Nghiem_3D' &&
      slugifyProjectTitle('!!!') === 'Du_An_OpenLab3D',
  );
  const vi = 'Lưu 3D Tương tác — Bàn thí nghiệm OpenLab 3D';
  check(
    'A4 base64 UTF-8 đi-về đúng với tiếng Việt có dấu',
    new TextDecoder().decode(base64ToBytes(utf8ToBase64(vi))) === vi,
  );
  check(
    'A5 arrayBufferToBase64 đúng với mảng byte mẫu',
    arrayBufferToBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47])) === 'iVBORw==',
  );
}

/* ---------------- B. Lọc chỉ thiết bị trên bàn & Payload ---------------- */
function testBenchFilteringAndPayload(): void {
  console.log('\nB. Lọc thiết bị trên bàn (sceneInstances) & bảo toàn trạng thái');
  const assetsMap = new Map<string, AssetDefinition>();
  assetsMap.set('OL3D-EQP-BAL-0001', fakeAsset({
    assetId: 'OL3D-EQP-BAL-0001',
    name: { vi: 'Cân điện tử 0.01 g', en: 'Electronic Balance' },
    category: 'mass-measurement',
    geometry: {
      proceduralArchetype: 'electronic-balance',
      dimensions: { height: { value: 6, unit: 'cm' }, widthOrDiameter: { value: 18, unit: 'cm' } },
      boundingBoxM: { width: 0.18, height: 0.06, depth: 0.22 },
      namedNodes: [],
    },
  }));
  assetsMap.set('OL3D-EQP-BKR-0001', fakeAsset());
  assetsMap.set('OL3D-EQP-IRON-001', fakeAsset({
    assetId: 'OL3D-EQP-IRON-001',
    name: { vi: 'Thanh sắt uốn cong (Fe)', en: 'Bent Iron Rod' },
    category: 'solid-specimens',
    scientificProperties: {
      referenceMass: { value: 14.5, unit: 'g' },
      referenceVolume: { value: 1.8, unit: 'cm3' },
    },
    geometry: {
      proceduralArchetype: 'bent-iron-rod',
      dimensions: { height: { value: 12, unit: 'cm' }, widthOrDiameter: { value: 2, unit: 'cm' } },
      boundingBoxM: { width: 0.02, height: 0.12, depth: 0.02 },
      namedNodes: [],
    },
  }));
  assetsMap.set('OL3D-EQP-SKEL-001', fakeAsset({
    assetId: 'OL3D-EQP-SKEL-001',
    name: { vi: 'Bộ xương người', en: 'Skeleton' },
    category: 'biology-microscopy',
    geometry: {
      proceduralArchetype: 'skeleton',
      dimensions: { height: { value: 170, unit: 'cm' }, widthOrDiameter: { value: 45, unit: 'cm' } },
      boundingBoxM: { width: 0.45, height: 1.7, depth: 0.35 },
      namedNodes: [],
    },
  }));

  const instances: SceneInstance[] = [
    fakeInstance({
      instanceId: 'bal-1',
      assetId: 'OL3D-EQP-BAL-0001',
      transform: { positionM: [-0.35, 0, 0.12], rotationRad: [0, 0.25, 0], displayScale: [1, 1, 1] },
      instanceState: { measuredMassG: 145.5, tareOffsetG: 12.0 },
    }),
    fakeInstance({
      instanceId: 'bkr-1',
      assetId: 'OL3D-EQP-BKR-0001',
      transform: { positionM: [0.15, 0.088, 0.05], rotationRad: [0, 0, 0], displayScale: [1, 1, 1] },
      instanceState: {
        liquidLevelMl: 125.0,
        baseLiquidLevelMl: 100.0,
        liquidSubstance: 'fe-no3-2',
        vesselGasReaction: 'fe-agno3',
        solutionReactionProgress: 0.65,
        attachmentSlot: 'balance-pan',
        attachedToInstanceId: 'bal-1',
      },
    }),
    fakeInstance({
      instanceId: 'iron-1',
      assetId: 'OL3D-EQP-IRON-001',
      transform: { positionM: [0.15, 0.024, 0.05], rotationRad: [0, 0, 0], displayScale: [1, 1, 1] },
      instanceState: {
        attachmentSlot: 'inside-vessel',
        attachedToInstanceId: 'bkr-1',
      },
    }),
    // Đối tượng đặt sàn (bộ xương) + đối tượng ẩn PHẢI bị loại bỏ
    fakeInstance({
      instanceId: 'skel-floor',
      assetId: 'OL3D-EQP-SKEL-001',
      parentZone: 'room-floor',
      transform: { positionM: [-2.4, 0, -1.3], rotationRad: [0, 0, 0], displayScale: [1, 1, 1] },
    }),
    fakeInstance({
      instanceId: 'hidden-item',
      assetId: 'OL3D-EQP-BKR-0001',
      visible: false,
    }),
  ];

  const benchOnly = filterBenchInstances(instances);
  check(
    'B1 filterBenchInstances chỉ giữ 3 thiết bị trên bàn (loại sàn phòng & thiết bị ẩn)',
    benchOnly.length === 3 &&
      !benchOnly.some((i) => i.instanceId === 'skel-floor') &&
      !benchOnly.some((i) => i.instanceId === 'hidden-item'),
  );

  const payload = buildInteractiveBenchPayload({
    project: fakeProject(),
    instances,
    assetsMap,
    experiment: fakeExperiment(),
  });
  check('B2 payload giữ đúng 3 thiết bị trên bàn', payload.instances.length === 3);

  const bal = payload.instances.find((d) => d.instanceId === 'bal-1');
  const bkr = payload.instances.find((d) => d.instanceId === 'bkr-1');
  const iron = payload.instances.find((d) => d.instanceId === 'iron-1');

  check(
    'B3 bảo toàn chính xác positionM, rotationRad, measuredMassG, tareOffsetG của cân',
    Boolean(
      bal &&
        bal.positionM[0] === -0.35 &&
        bal.rotationRad[1] === 0.25 &&
        bal.instanceState.measuredMassG === 145.5 &&
        bal.instanceState.tareOffsetG === 12.0 &&
        bal.specs.isBalance,
    ),
  );
  check(
    'B4 bảo toàn liquidLevelMl, baseLiquidLevelMl, attachmentSlot và phản ứng Fe + AgNO₃',
    Boolean(
      bkr &&
        bkr.instanceState.liquidLevelMl === 125 &&
        bkr.instanceState.baseLiquidLevelMl === 100 &&
        bkr.instanceState.attachmentSlot === 'balance-pan' &&
        bkr.instanceState.attachedToInstanceId === 'bal-1' &&
        bkr.instanceState.vesselGasReaction === 'fe-agno3' &&
        bkr.instanceState.solutionReactionProgress === 0.65 &&
        bkr.specs.isLiquidVessel,
    ),
  );
  check(
    'B5 bảo toàn gắn kết nhúng thanh sắt (inside-vessel) & nhận diện isIronDipper',
    Boolean(
      iron &&
        iron.instanceState.attachmentSlot === 'inside-vessel' &&
        iron.instanceState.attachedToInstanceId === 'bkr-1' &&
        iron.specs.isIronDipper,
    ),
  );
}

/* ---------------- C. Viết lại import trình xem 3D ---------------- */
function testViewerRewrite(): void {
  console.log('\nC. Viết lại import trong mã nguồn trình xem 3D');
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
  const orbitSrc = read('node_modules/three/examples/jsm/controls/OrbitControls.js');
  const gltfSrc = read('node_modules/three/examples/jsm/loaders/GLTFLoader.js');
  const bguSrc = read('node_modules/three/examples/jsm/utils/BufferGeometryUtils.js');
  const skelSrc = read('node_modules/three/examples/jsm/utils/SkeletonUtils.js');

  const rewrittenOrbit = rewriteViewerModuleSource(orbitSrc, 'blob:three', 'blob:bgu', 'blob:skel');
  check(
    'C1 OrbitControls trỏ đúng sang blob:three',
    !/from\s+['"]three['"]/.test(rewrittenOrbit) && rewrittenOrbit.includes("from 'blob:three'"),
  );
  const rewrittenGltf = rewriteViewerModuleSource(gltfSrc, 'blob:three', 'blob:bgu', 'blob:skel');
  check(
    'C2 GLTFLoader trỏ đúng sang blob URL',
    !/from\s+['"]three['"]/.test(rewrittenGltf) &&
      !/from\s+['"]\.\.\//.test(rewrittenGltf) &&
      rewrittenGltf.includes("from 'blob:bgu'") &&
      rewrittenGltf.includes("from 'blob:skel'"),
  );
  const rewrittenBgu = rewriteViewerModuleSource(bguSrc, 'blob:three', 'blob:bgu', 'blob:skel');
  const rewrittenSkel = rewriteViewerModuleSource(skelSrc, 'blob:three', 'blob:bgu', 'blob:skel');
  check(
    'C3 BufferGeometryUtils & SkeletonUtils sạch import trần',
    !/from\s+['"]three['"]/.test(rewrittenBgu) && !/from\s+['"]three['"]/.test(rewrittenSkel),
  );
}

/* ---------------- D. Gom benchObjectsGroup & Xuất .GLB thật ---------------- */
async function testBenchObjectsGlbExport(): Promise<string> {
  console.log('\nD. Gom nhóm benchObjectsGroup & Xuất file .GLB bằng GLTFExporter');
  const assetsMap = new Map<string, AssetDefinition>();
  assetsMap.set('OL3D-EQP-BKR-0001', fakeAsset());
  const instances: SceneInstance[] = [
    fakeInstance({ instanceId: 'bkr-1', transform: { positionM: [0.3, 0, 0.2], rotationRad: [0, 0, 0], displayScale: [1, 1, 1] } }),
    fakeInstance({ instanceId: 'bkr-2', transform: { positionM: [-0.3, 0, -0.2], rotationRad: [0, 0, 0], displayScale: [1, 1, 1] } }),
    fakeInstance({ instanceId: 'floor-only', parentZone: 'room-floor' }),
    fakeInstance({ instanceId: 'hidden-only', visible: false }),
  ];

  const { benchObjectsGroup, builtCount, totalCount } = buildBenchObjectsGroup(
    instances,
    assetsMap,
    { centerForStandaloneGlb: true },
  );
  check(
    'D1 benchObjectsGroup chỉ chứa 2 thiết bị đang đặt trên bàn',
    benchObjectsGroup.name === 'benchObjectsGroup' &&
      totalCount === 2 &&
      builtCount === 2 &&
      benchObjectsGroup.children.length === 2,
  );

  const { buffer } = await exportBenchObjectsGroupGlbBuffer(instances, assetsMap, {
    centerForStandaloneGlb: true,
  });
  const glbBytes = new Uint8Array(buffer);
  check('D2 file .glb nhị phân không rỗng', glbBytes.byteLength > 200);
  check(
    'D3 file .glb có magic "glTF" hợp lệ (chuẩn PowerPoint / Windows 3D Viewer)',
    String.fromCharCode(glbBytes[0], glbBytes[1], glbBytes[2], glbBytes[3]) === 'glTF',
  );

  const interactiveGlbB64 = await exportBenchObjectsGroupGlbBase64(instances, assetsMap, {
    forInteractiveHtml: true,
  });
  const sceneCheck = new THREE.Scene();
  sceneCheck.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial()));
  const sampleB64 = await exportSceneToGlbBase64(sceneCheck);
  check(
    'D4 exportBenchObjectsGroupGlbBase64 & exportSceneToGlbBase64 tạo GLB base64 chuẩn',
    String.fromCharCode(...base64ToBytes(interactiveGlbB64).slice(0, 4)) === 'glTF' &&
      String.fromCharCode(...base64ToBytes(sampleB64).slice(0, 4)) === 'glTF',
  );

  return interactiveGlbB64;
}

/* ---------------- E. Dựng HTML 3D Tương tác độc lập ---------------- */
function testInteractiveHtmlBuild(glbB64: string): void {
  console.log('\nE. Dựng file HTML 3D Tương tác độc lập (toàn màn hình, chỉ giữ thanh Reset)');
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
  const viewerSources: HtmlViewerSources = {
    threeB64: utf8ToBase64(read('node_modules/three/build/three.module.js')),
    orbitB64: utf8ToBase64(read('node_modules/three/examples/jsm/controls/OrbitControls.js')),
    gltfB64: utf8ToBase64(read('node_modules/three/examples/jsm/loaders/GLTFLoader.js')),
    bufferGeometryUtilsB64: utf8ToBase64(read('node_modules/three/examples/jsm/utils/BufferGeometryUtils.js')),
    skeletonUtilsB64: utf8ToBase64(read('node_modules/three/examples/jsm/utils/SkeletonUtils.js')),
  };

  const assetsMap = new Map<string, AssetDefinition>();
  assetsMap.set('OL3D-EQP-BKR-0001', fakeAsset());
  const payload = buildInteractiveBenchPayload({
    project: fakeProject(),
    instances: [
      fakeInstance({
        instanceId: 'bkr-interactive',
        instanceState: { liquidLevelMl: 120, baseLiquidLevelMl: 100 },
      }),
    ],
    assetsMap,
  });

  const html = buildInteractiveLabHtml(payload, glbB64, viewerSources);

  check('E1 file bắt đầu bằng doctype + html lang="vi"', html.startsWith('<!DOCTYPE html>\n<html lang="vi">'));
  check('E2 có khung canvas toàn màn hình 100vw × 100vh (#lab-canvas-root)', html.includes('width: 100vw') && html.includes('height: 100vh') && html.includes('id="lab-canvas-root"'));
  check(
    'E3 chỉ giữ thanh nổi góc trên với tên dự án & nút Đặt lại (Reset)',
    html.includes('id="floating-top-bar"') &&
      html.includes('id="btn-reset-scene"') &&
      html.includes('Đặt lại') &&
      html.includes('Thí nghiệm Đo khối lượng riêng'),
  );
  check(
    'E4 KHÔNG chứa bảng báo cáo, sơ đồ 2D, mạng nơ-ron, hay slide',
    !html.includes('Danh sách thiết bị') &&
      !html.includes('Sơ đồ bàn thí nghiệm 2D') &&
      !html.includes('Sơ đồ mạng nơ-ron') &&
      !html.includes('Công thức SGK'),
  );
  check(
    'E5 nhúng offline Three.js + OrbitControls + GLTFLoader + GLB_B64 + SAVED_SNAPSHOT',
    html.includes('THREE_B64') &&
      html.includes('ORBIT_B64') &&
      html.includes('GLTF_B64') &&
      html.includes('GLB_B64') &&
      html.includes('SAVED_SNAPSHOT') &&
      !html.includes('unpkg.com') &&
      !html.includes('cdn.jsdelivr'),
  );
  check(
    'E6 hỗ trợ tương tác kéo thả chuột + TARE + nước dâng ΔV + bật/tắt đèn + phản ứng Fe/AgNO₃',
    html.includes('pointerdown') &&
      html.includes('handleDropDocking') &&
      html.includes('tareOffsetG') &&
      html.includes('TARE') &&
      html.includes('inside-vessel') &&
      html.includes('fe-agno3') &&
      html.includes('isHeating'),
  );
  check(
    'E7 tuân thủ Three.js skill: không dùng backdrop-blur lên WebGL, có SRGBColorSpace',
    !html.includes('backdrop-blur') &&
      !html.includes('backdrop-filter') &&
      html.includes('SRGBColorSpace'),
  );

  // Trường hợp thiếu viewerSources -> hiện thông báo dự phòng an toàn, không script lỗi
  const htmlFallback = buildInteractiveLabHtml(payload, null, null);
  check(
    'E8 fallback an toàn khi thiếu WebGL/viewerSources',
    !htmlFallback.includes('URL.createObjectURL') &&
      htmlFallback.includes('Không thể nhúng trình xem 3D'),
  );
}

/* ---------------- F. Kiểm tra nối nút UI & tải file ---------------- */
function testUiButtonWiring(): void {
  console.log('\nF. Kiểm tra nút "Lưu 3D Tương tác" & "Xuất file 3D (.GLB)"');
  const homeSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/giao-dien/hoc-sinh/khung-nhin-trang-chu-hoc-sinh.tsx'),
    'utf8',
  );
  const appSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/App.tsx'),
    'utf8',
  );
  const serviceSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/dich-vu/xuat-bao-cao-html.ts'),
    'utf8',
  );

  check(
    'F1 App.tsx đổi tên thành "Lưu 3D Tương tác" và thêm nút "Xuất file 3D (.GLB)" bên cạnh',
    appSrc.includes('Lưu 3D Tương tác') &&
      appSrc.includes('Xuất file 3D (.GLB)') &&
      appSrc.includes('handleExportBenchGlb') &&
      appSrc.includes('exportBenchObjectsToGlb') &&
      !appSrc.includes('> Xuất HTML<') &&
      !appSrc.includes('<span>Xuất bản file HTML</span>'),
  );
  check(
    'F2 Thẻ dự án (StudentPersonalProjectsView) có cả "Lưu 3D Tương tác" & "Xuất file 3D (.GLB)"',
    homeSrc.includes('Lưu 3D Tương tác') &&
      homeSrc.includes('Xuất file 3D (.GLB)') &&
      homeSrc.includes('handleExportCardToGlb') &&
      homeSrc.includes('exportBenchObjectsToGlb') &&
      !homeSrc.includes('<span>Xuất bản file HTML</span>'),
  );
  check(
    'F3 Exporter tải thẳng về Downloads qua Blob + <a download> đuôi -3d.html và -3d.glb',
    serviceSrc.includes('-3d.html') &&
      serviceSrc.includes('-3d.glb') &&
      serviceSrc.includes('link.download = fileName') &&
      serviceSrc.includes('GLTFExporter'),
  );
}

async function main(): Promise<void> {
  testPureHelpers();
  testBenchFilteringAndPayload();
  testViewerRewrite();
  const glbB64 = await testBenchObjectsGlbExport();
  testInteractiveHtmlBuild(glbB64);
  testUiButtonWiring();
  console.log(`\nhtmlExport: ${checks - failures}/${checks} kiểm tra đạt.`);
  if (failures > 0) {
    console.log(`THẤT BẠI: ${failures} kiểm tra.`);
    process.exitCode = 1;
  } else {
    console.log('Tất cả kiểm tra đều đạt.');
  }
}

void main();
