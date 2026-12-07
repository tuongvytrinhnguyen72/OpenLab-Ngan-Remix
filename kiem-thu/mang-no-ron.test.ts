/**
 * Test mạng nơ-ron thiết bị KHTN (sơ đồ liên kết thiết bị).
 * Chạy bằng: npx tsx kiem-thu/mang-no-ron.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 *
 * Gồm 5 tầng:
 *  A. Kiểm toán phủ catalog: mọi mục trong MOCK_EQUIPMENT_ASSETS đều có
 *     đúng 1 node (khớp theo assetId); không có node thừa (assetId không
 *     còn trong catalog); không trùng id node / assetId; mọi node đủ field
 *     bắt buộc và shortKeyword 6–14 ký tự.
 *  B. Cạnh synapse: mọi cạnh source/target đều là node id thật; không trùng
 *     id cạnh; loại cạnh thuộc 16 SynapseKind hiện có; không có cạnh tự nối.
 *  C. Liên thông (yêu cầu của Tran 19:54 +07 — không nút nào trơ trọi):
 *     mọi node mới thêm đều có ít nhất 1 cạnh tới/lui tới node khác
 *     (trừ danh sách miễn trừ có lý do rõ ràng); dụng cụ trong mỗi cụm
 *     bài mới đều thuộc cùng một thành phần liên thông qua các cạnh.
 *  D. Cụm bài: 3 cụm mới tồn tại đúng số bước (Na+Cl₂ 8, Fe+Cl₂ 8,
 *     Na+H₂O 8); mọi deviceIds / activeDeviceIds / activeSynapseIds
 *     trong mọi cụm đều trỏ tới id thật; số bước đánh số liên tục từ 1.
 *  E. Phương trình theo ngữ cảnh bài đang chọn (sửa lỗi Preview 03/12):
 *     lọ natri hiện đúng phương trình của bài đang chọn, không chọn bài
 *     thì liệt kê cả hai; nút một cụm / không cụm giữ công thức riêng.
 */

import { MOCK_EQUIPMENT_ASSETS } from '../src/du-lieu/danh-muc-dung-cu';
import permanentlyDeletedAssets from '../src/du-lieu/permanentlyDeletedAssets.json';
import {
  EXPERIMENT_MACRO_CLUSTERS,
  NEURAL_DEVICE_NODES,
  NEURAL_SYNAPSE_EDGES,
  resolveNodeContextFormulas,
} from '../src/nghiep-vu/mang-no-ron';
import type { SynapseKind } from '../src/nghiep-vu/mang-no-ron';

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

// --- Dữ liệu cố định của đợt bổ sung mạng nơ-ron (67 node mới; đã bỏ
// 'fume-hood' khi xóa tủ hút khỏi catalog + mạng đợt 04/12) ---
const NEW_NODE_IDS: string[] = [
  // Hóa chất đợt gần đây (16 — đã gỡ chlorine-flask-erlenmeyer, cork-stopper, wash-bottle, gas-syringe)
  'chemical-bottle-h2so4',
  'chemical-bottle-naoh-solid',
  'ph-paper-booklet',
  'ph-paper-strip',
  'litmus-paper-booklet-blue',
  'litmus-paper-booklet-red',
  'chemical-bottle-na-metal',
  'combustion-spoon',
  'sodium-knife',
  'metal-tongs',
  'iron-wire-coil',
  'glass-basin',
  'petri-dish',
  'phenolphthalein-bottle',
  'dc-fuse-1a',
  'dc-resistor',
  // Hóa chất gốc đợt 1 (8)
  'chemical-bottle-zn',
  'chemical-bottle-s',
  'chemical-bottle-caco3',
  'chemical-bottle-cuso4',
  'chemical-bottle-br2',
  'chemical-bottle-hcl',
  'glass-dropper-pipette',
  'chemical-lab-spoon',
  // Từ phổ / nam châm + âm học / dao động kí (9)
  'magnetic-spectrum-bar',
  'bar-magnet-3d',
  'acoustic-fork-rack',
  'acoustic-resonance-box',
  'acoustic-rubber-mallet',
  'acoustic-microphone',
  'acoustic-mic-stand',
  'acoustic-oscilloscope',
  'acoustic-bnc-cable',
  // Cơ học / mẫu vật / cân Roberval / mômen lực (10)
  'friction-wood-block',
  'rolls-royce-phantom',
  'roberval-balance',
  'roberval-weight-box',
  'roberval-eraser',
  'roberval-chalk-box',
  'roberval-wood-block',
  'roberval-mystery-weight',
  'moment-torque-stand',
  'moment-hooked-weight-box',
  // Cổng quang điện / đồng hồ / nguồn / quang học / dụng cụ cơ bản (11 — đã gỡ color-filter-dispersion)
  'digital-timer-mc964',
  'photogate',
  'photogate-flag-card',
  'pendulum',
  'optical-beam-lamp',
  'test-tube-rack-6',
  'wooden-test-tube-clamp',
  'watch-glass-dish',
  'glass-stirring-rod',
  'evaporating-porcelain-dish',
  'bohr-atomic-model',
  // Đốt bột nhôm (3 — đã gỡ o2-flask)
  'al-powder-bottle',
  'crystallizing-dish',
  'white-paper',
  // Đốt phosphor đỏ (1)
  'red-phosphorus-bottle',
];

// Node được miễn trừ khỏi yêu cầu "phải có ít nhất 1 cạnh" — kèm lý do.
// bohr-atomic-model: mô hình trực quan 3D độc lập về cấu tạo nguyên tử,
// không có tương tác vật lý / hóa học / thao tác nào với bất kỳ dụng cụ
// nào khác (không rót, không cắm, không kẹp, không đun, không đo cùng).
// Nối ép một cạnh "giải thích" sẽ là cạnh bịa, trái quy tắc của Tran.
const EXEMPT_NODE_IDS: string[] = ['bohr-atomic-model'];

const NEW_CLUSTERS: { id: string; steps: number }[] = [
  { id: 'EXP-NA-CL2', steps: 4 },
  { id: 'EXP-FE-CL2', steps: 3 },
  { id: 'EXP-NA-H2O', steps: 8 },
  { id: 'EXP-AL-O2', steps: 6 },
  { id: 'EXP-P-O2', steps: 4 },
];

const VALID_SYNAPSE_KINDS: SynapseKind[] = [
  'mechanical_support',
  'mechanical_clamp',
  'mechanical_hook',
  'mechanical_rail',
  'optical_carrier',
  'optical_alignment',
  'optical_refraction',
  'electrical_terminal',
  'electrical_interlock',
  'fluid_spout',
  'fluid_receptacle',
  'submersion',
  'buoyancy_force',
  'electromagnetic_induction',
  'thermal_exchange',
  'microscopy_dock',
];

const nodeIds = new Set(NEURAL_DEVICE_NODES.map((n) => n.id));
const edgeIds = new Set(NEURAL_SYNAPSE_EDGES.map((e) => e.id));

// Đồ thị vô hướng từ các cạnh, dùng cho kiểm tra liên thông.
const adjacency = new Map<string, Set<string>>();
for (const node of NEURAL_DEVICE_NODES) adjacency.set(node.id, new Set());
for (const edge of NEURAL_SYNAPSE_EDGES) {
  adjacency.get(edge.source)?.add(edge.target);
  adjacency.get(edge.target)?.add(edge.source);
}

function connectedComponent(start: string): Set<string> {
  const seen = new Set<string>([start]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.pop() as string;
    for (const next of adjacency.get(cur) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

function testAudit(): void {
  console.log('A. Kiểm toán phủ catalog');
  check(
    `A1. Tổng số node = 119 (sau khi gỡ 6 thiết bị)`,
    NEURAL_DEVICE_NODES.length === 119,
    `got ${NEURAL_DEVICE_NODES.length}`,
  );
  check(
    `A2. Catalog có ${MOCK_EQUIPMENT_ASSETS.length} mục (119)`,
    MOCK_EQUIPMENT_ASSETS.length === 119,
    `got ${MOCK_EQUIPMENT_ASSETS.length}`,
  );
  const nodeByAsset = new Map(NEURAL_DEVICE_NODES.map((n) => [n.assetId, n]));
  const missing = MOCK_EQUIPMENT_ASSETS.filter((a) => !nodeByAsset.has(a.assetId));
  check(
    'A3. Mọi mục catalog đều có node (khớp theo assetId)',
    missing.length === 0,
    missing.map((a) => a.assetId).join(', '),
  );
  const catalogAssetIds = new Set(MOCK_EQUIPMENT_ASSETS.map((a) => a.assetId));
  const orphan = NEURAL_DEVICE_NODES.filter((n) => !catalogAssetIds.has(n.assetId));
  check(
    'A4. Không có node thừa (mọi assetId của node đều còn trong catalog)',
    orphan.length === 0,
    orphan.map((n) => `${n.id} (${n.assetId})`).join(', '),
  );
  check(
    'A5. Không trùng id node',
    nodeIds.size === NEURAL_DEVICE_NODES.length,
    `unique=${nodeIds.size} total=${NEURAL_DEVICE_NODES.length}`,
  );
  const assetIds = NEURAL_DEVICE_NODES.map((n) => n.assetId);
  check(
    'A6. Không trùng assetId giữa các node',
    new Set(assetIds).size === assetIds.length,
  );
  const incomplete = NEURAL_DEVICE_NODES.filter(
    (n) =>
      !n.nameVi ||
      !n.nameStudent ||
      !n.shortKeyword ||
      !n.nameEn ||
      !n.category ||
      !n.subject ||
      n.grades.length === 0 ||
      !n.description ||
      !n.studentTip ||
      !n.sgkFormula ||
      !n.glyphIcon,
  );
  check(
    'A7. Mọi node đủ field bắt buộc (nameVi, category, subject, grades, description, studentTip, sgkFormula, glyphIcon...)',
    incomplete.length === 0,
    incomplete.map((n) => n.id).join(', '),
  );
  const badKeyword = NEURAL_DEVICE_NODES.filter(
    (n) => n.shortKeyword.length < 6 || n.shortKeyword.length > 14,
  );
  check(
    'A8. Mọi shortKeyword dài 6–14 ký tự',
    badKeyword.length === 0,
    badKeyword.map((n) => `${n.id}="${n.shortKeyword}"`).join(', '),
  );
  const missingNew = NEW_NODE_IDS.filter((id) => !nodeIds.has(id));
  check(
    `A9. Đủ 58 node mới còn lại trong danh sách bổ sung`,
    missingNew.length === 0 && NEW_NODE_IDS.length === 58,
    missingNew.join(', '),
  );
}

function testEdges(): void {
  console.log('B. Cạnh synapse');
  check(
    `B1. Tổng số cạnh = 156`,
    NEURAL_SYNAPSE_EDGES.length === 156,
    `got ${NEURAL_SYNAPSE_EDGES.length}`,
  );
  const badSource = NEURAL_SYNAPSE_EDGES.filter((e) => !nodeIds.has(e.source));
  check(
    'B2. Mọi cạnh có source là node id thật',
    badSource.length === 0,
    badSource.map((e) => `${e.id}→${e.source}`).join(', '),
  );
  const badTarget = NEURAL_SYNAPSE_EDGES.filter((e) => !nodeIds.has(e.target));
  check(
    'B3. Mọi cạnh có target là node id thật',
    badTarget.length === 0,
    badTarget.map((e) => `${e.id}→${e.target}`).join(', '),
  );
  check(
    'B4. Không trùng id cạnh',
    edgeIds.size === NEURAL_SYNAPSE_EDGES.length,
    `unique=${edgeIds.size} total=${NEURAL_SYNAPSE_EDGES.length}`,
  );
  const badKind = NEURAL_SYNAPSE_EDGES.filter(
    (e) => !VALID_SYNAPSE_KINDS.includes(e.type),
  );
  check(
    'B5. Mọi cạnh dùng đúng 1 trong 16 SynapseKind hiện có (không bịa loại mới)',
    badKind.length === 0,
    badKind.map((e) => `${e.id}:${e.type}`).join(', '),
  );
  const selfLoop = NEURAL_SYNAPSE_EDGES.filter((e) => e.source === e.target);
  check('B6. Không có cạnh tự nối (source = target)', selfLoop.length === 0);
  const noRule = NEURAL_SYNAPSE_EDGES.filter(
    (e) => !e.causalRule || !e.studentCausal || !e.experimentContext,
  );
  check(
    'B7. Mọi cạnh có đủ causalRule / studentCausal / experimentContext',
    noRule.length === 0,
    noRule.map((e) => e.id).join(', '),
  );
  // B8–B11. Đợt xóa 04/12: tủ hút + bản bán trụ khỏi catalog và mạng
  // (quyết của Tran: xóa tủ hút; bản bán trụ xóa theo). Khóa để 2 món
  // này không âm thầm quay lại, và laser-source không trơ trọi.
  check(
    "B8. Node 'fume-hood' KHÔNG còn tồn tại (tủ hút đã xóa)",
    !nodeIds.has('fume-hood'),
  );
  check(
    "B9. Node 'semicircular-slab' KHÔNG còn tồn tại (bản bán trụ đã xóa)",
    !nodeIds.has('semicircular-slab'),
  );
  check(
    "B10. Cạnh 'SYN-CLF-HOOD' và 'SYN-LSR-SLB' KHÔNG còn tồn tại",
    !edgeIds.has('SYN-CLF-HOOD') && !edgeIds.has('SYN-LSR-SLB'),
  );
  const laserPrism = NEURAL_SYNAPSE_EDGES.find((e) => e.id === 'SYN-LSR-PRM');
  check(
    "B11. Cạnh mới 'SYN-LSR-PRM' tồn tại: laser-source → prism, loại optical_refraction",
    laserPrism !== undefined &&
      laserPrism.source === 'laser-source' &&
      laserPrism.target === 'prism' &&
      laserPrism.type === 'optical_refraction',
    laserPrism
      ? `${laserPrism.source} → ${laserPrism.target} (${laserPrism.type})`
      : 'không tìm thấy',
  );
  const laserEdges = NEURAL_SYNAPSE_EDGES.filter(
    (e) => e.source === 'laser-source' || e.target === 'laser-source',
  );
  check(
    "B12. Node 'laser-source' còn ít nhất 1 cạnh (SYN-LSR-PRM)",
    laserEdges.length >= 1 && laserEdges.some((e) => e.id === 'SYN-LSR-PRM'),
    `edges=${laserEdges.map((e) => e.id).join(', ') || 'không có'}`,
  );
  const removedIds: Array<{ nodeId: string; assetId: string }> = [
    { nodeId: 'ac-power-strip-220v', assetId: 'OL3D-EQP-PWR-220V' },
    { nodeId: 'dc-wire-banana', assetId: 'OL3D-EQP-DC-WIRE-0001' },
    { nodeId: 'litmus-paper-strip-blue', assetId: 'OL3D-EQP-LTM-0003' },
    { nodeId: 'litmus-paper-strip-red', assetId: 'OL3D-EQP-LTM-0004' },
    { nodeId: 'rubber-stopper-spoon', assetId: 'OL3D-EQP-RSS-0001' },
    { nodeId: 'o2-flask', assetId: 'OL3D-EQP-O2F-0001' },
    { nodeId: 'gas-syringe', assetId: 'OL3D-EQP-GSY-0001' },
    { nodeId: 'color-filter-dispersion', assetId: 'OL3D-EQP-CFD-0001' },
    { nodeId: 'wash-bottle', assetId: 'OL3D-EQP-WSB-0001' },
    { nodeId: 'cork-stopper', assetId: 'OL3D-EQP-CRK-0001' },
    { nodeId: 'chlorine-flask-erlenmeyer', assetId: 'OL3D-EQP-CHM-CL2' },
  ];
  const deletedSet = new Set(permanentlyDeletedAssets);
  const catalogIds = new Set(MOCK_EQUIPMENT_ASSETS.map((a) => a.assetId));
  check(
    'B13. 11 món đã xóa vĩnh viễn KHÔNG còn trong catalog/mạng và đã có trong permanentlyDeletedAssets.json',
    removedIds.every(
      ({ nodeId, assetId }) =>
        !nodeIds.has(nodeId) &&
        !catalogIds.has(assetId) &&
        deletedSet.has(assetId),
    ),
  );
}

function testConnectivity(): void {
  console.log('C. Liên thông — không nút nào trơ trọi (yêu cầu Tran 19:54 +07)');
  check(
    'C1. Danh sách miễn trừ chỉ gồm đúng 1 node (bohr-atomic-model)',
    EXEMPT_NODE_IDS.length === 1 && EXEMPT_NODE_IDS[0] === 'bohr-atomic-model',
    EXEMPT_NODE_IDS.join(', '),
  );
  const exemptSet = new Set(EXEMPT_NODE_IDS);
  const isolated = NEW_NODE_IDS.filter(
    (id) => !exemptSet.has(id) && (adjacency.get(id)?.size ?? 0) === 0,
  );
  check(
    'C2. Mọi node mới (trừ miễn trừ) có ít nhất 1 cạnh tới/lui tới node khác',
    isolated.length === 0,
    `trơ trọi: ${isolated.join(', ')}`,
  );
  const isolatedOld = NEURAL_DEVICE_NODES.filter(
    (n) => !NEW_NODE_IDS.includes(n.id) && (adjacency.get(n.id)?.size ?? 0) === 0,
  );
  check(
    'C3. Không có node cũ nào trơ trọi (mạng cũ cũng không có nút lẻ)',
    isolatedOld.length === 0,
    isolatedOld.map((n) => n.id).join(', '),
  );
  for (const cluster of NEW_CLUSTERS) {
    const found = EXPERIMENT_MACRO_CLUSTERS.find((c) => c.id === cluster.id);
    if (!found) {
      check(`C4. Cụm ${cluster.id} tồn tại`, false);
      continue;
    }
    const component = connectedComponent(found.deviceIds[0]);
    const outside = found.deviceIds.filter((id) => !component.has(id));
    check(
      `C4. Cụm ${cluster.id}: mọi dụng cụ thuộc cùng 1 thành phần liên thông`,
      outside.length === 0,
      `ngoài thành phần: ${outside.join(', ')}`,
    );
  }
  const bohrEdges = (adjacency.get('bohr-atomic-model')?.size ?? 0);
  check(
    'C5. bohr-atomic-model được ghi nhận là ngoại lệ (0 cạnh) — không âm thầm trơ trọi',
    bohrEdges === 0,
    `edges=${bohrEdges}`,
  );
}

function testClusters(): void {
  console.log('D. Cụm bài');
  check(
    `D1. Tổng số cụm = 13`,
    EXPERIMENT_MACRO_CLUSTERS.length === 13,
    `got ${EXPERIMENT_MACRO_CLUSTERS.length}`,
  );
  const clusterIds = EXPERIMENT_MACRO_CLUSTERS.map((c) => c.id);
  check(
    'D2. Không trùng id cụm',
    new Set(clusterIds).size === clusterIds.length,
  );
  for (const expected of NEW_CLUSTERS) {
    const found = EXPERIMENT_MACRO_CLUSTERS.find((c) => c.id === expected.id);
    check(
      `D3. Cụm mới ${expected.id} tồn tại với đúng ${expected.steps} bước`,
      found !== undefined && found.steps.length === expected.steps,
      found ? `steps=${found.steps.length}` : 'không tìm thấy',
    );
    if (found) {
      check(
        `D4. Cụm ${expected.id} có subject Hóa học, grade KHTN 9`,
        found.subject === 'Hóa học' && found.grade === 'KHTN 9' && found.gradeCode === 'grade9',
        `${found.subject}/${found.grade}/${found.gradeCode}`,
      );
      const sequential = found.steps.every(
        (s, i) => s.stepNumber === i + 1,
      );
      check(
        `D5. Cụm ${expected.id} đánh số bước liên tục từ 1`,
        sequential,
      );
    }
  }
  const badDevice = EXPERIMENT_MACRO_CLUSTERS.flatMap((c) =>
    c.deviceIds.filter((id) => !nodeIds.has(id)).map((id) => `${c.id}:${id}`),
  );
  check(
    'D6. Mọi deviceIds trong mọi cụm đều là node id thật',
    badDevice.length === 0,
    badDevice.join(', '),
  );
  const badStepDevice = EXPERIMENT_MACRO_CLUSTERS.flatMap((c) =>
    c.steps.flatMap((s) =>
      s.activeDeviceIds.filter((id) => !nodeIds.has(id)).map((id) => `${c.id} b${s.stepNumber}:${id}`),
    ),
  );
  check(
    'D7. Mọi activeDeviceIds trong mọi bước đều là node id thật',
    badStepDevice.length === 0,
    badStepDevice.join(', '),
  );
  const badStepEdge = EXPERIMENT_MACRO_CLUSTERS.flatMap((c) =>
    c.steps.flatMap((s) =>
      s.activeSynapseIds.filter((id) => !edgeIds.has(id)).map((id) => `${c.id} b${s.stepNumber}:${id}`),
    ),
  );
  check(
    'D8. Mọi activeSynapseIds trong mọi bước đều là id cạnh thật',
    badStepEdge.length === 0,
    badStepEdge.join(', '),
  );
  const emptyCluster = EXPERIMENT_MACRO_CLUSTERS.filter(
    (c) => c.deviceIds.length === 0 || c.steps.length === 0 || !c.title || !c.coreEquation,
  );
  check(
    'D9. Mọi cụm có title, coreEquation, ít nhất 1 dụng cụ và 1 bước',
    emptyCluster.length === 0,
    emptyCluster.map((c) => c.id).join(', '),
  );
  // D10. Nhãn bài SGK đã được Tran duyệt 22:37 +07 ngày 2026-12-03
  // (bảng chốt 8 tên + 2 điểm, theo SGK-KHTN-AUDIT.md; cụm mạch điện
  // giữ 1 nhãn ghi cả 2 bài theo quyết định của Tran "cứ để bài thoi").
  const EXPECTED_SGK_TITLES: Record<string, string> = {
    'EXP-ARCHIMEDES': 'Lực đẩy Archimedes (Bài 17 — KHTN 8)',
    'EXP-CHEM-POUR-CU-AGNO3': 'Phản ứng Cu + AgNO₃ — KHTN 9, Bài 19',
    'EXP-THERMAL-ICE-BOILING': 'Các thể của chất và sự chuyển thể — KHTN 6, Bài 10',
    'EXP-PASCAL-HYDRAULIC': 'Áp suất chất lỏng. Áp suất khí quyển (Bài 16 — KHTN 8)',
    'EXP-DC-CIRCUIT-OHM':
      'Mạch điện một chiều, Ampe kế, Vôn kế & Biến trở — Bài 25 (KHTN 8) & Bài 11 (KHTN 9)',
    'EXP-FARADAY-INDUCTION':
      'Cảm ứng điện từ. Nguyên tắc tạo ra dòng điện xoay chiều (Bài 14 — KHTN 9)',
    'EXP-CELL-MICROSCOPY': 'Quan sát Tế bào Kính hiển vi 3D — Bài 21 (KHTN 6)',
    'EXP-NA-CL2': 'Natri cháy trong khí clo tạo natri clorua — KHTN 9, Bài 18 (Hình 18.3)',
    'EXP-FE-CL2': 'Sắt cháy trong khí clo tạo sắt(III) clorua — KHTN 9, Bài 18 (Hình 18.4)',
    'EXP-NA-H2O': 'Natri tác dụng với nước — KHTN 9, Bài 18 (thí nghiệm 4)',
    'EXP-AL-O2': 'Đốt bột nhôm trong không khí — KHTN 9, Bài 18',
    'EXP-P-O2': 'Đốt phosphor đỏ trong khí oxi — Bài 21 (KHTN 9)',
    'EXP-SKELETON': 'Hệ xương người — Sinh học 8, Bài 7 (Bộ xương)',
  };
  const badTitle = Object.entries(EXPECTED_SGK_TITLES)
    .map(([id, title]) => {
      const found = EXPERIMENT_MACRO_CLUSTERS.find((c) => c.id === id);
      return found && found.title === title ? null : `${id} (got: ${found?.title ?? 'không có'})`;
    })
    .filter((x): x is string => x !== null);
  check(
    'D10. Mọi cụm mang đúng nhãn bài SGK đã duyệt (13/13)',
    badTitle.length === 0,
    badTitle.join('; '),
  );
}

// E. Phương trình theo ngữ cảnh bài đang chọn (sửa lỗi Preview 03/12:
//    lọ natri hiện sai phương trình trong bài Na+H₂O vì nút chỉ ghi một
//    công thức riêng của bài Na+Cl₂).
// ---------------------------------------------------------------------------
function testContextFormulas(): void {
  console.log('E. Phương trình theo ngữ cảnh bài đang chọn:');
  const naH2O = resolveNodeContextFormulas('chemical-bottle-na-metal', 'EXP-NA-H2O');
  check(
    'E1. Lọ natri trong bài Na+H₂O → chỉ phương trình 2Na + 2H₂O → 2NaOH + H₂↑',
    naH2O.length === 1 && naH2O[0].formula.includes('H}_2\\text{O}') && naH2O[0].formula.includes('NaOH'),
    naH2O.map((e) => e.formula).join(' | '),
  );
  const naCl = resolveNodeContextFormulas('chemical-bottle-na-metal', 'EXP-NA-CL2');
  check(
    'E2. Lọ natri trong bài Na+Cl₂ → chỉ phương trình 2Na + Cl₂ → 2NaCl',
    naCl.length === 1 && naCl[0].formula.includes('Cl}_2') && naCl[0].formula.includes('NaCl'),
    naCl.map((e) => e.formula).join(' | '),
  );
  const both = resolveNodeContextFormulas('chemical-bottle-na-metal', null);
  check(
    'E3. Không chọn bài nào: lọ natri liệt kê cả hai phương trình (Na+Cl₂ và Na+H₂O)',
    both.length === 2 &&
      both.some((e) => e.formula.includes('NaCl')) &&
      both.some((e) => e.formula.includes('NaOH')),
    both.map((e) => e.formula).join(' | '),
  );
  const wrongCluster = resolveNodeContextFormulas('chemical-bottle-na-metal', 'EXP-FE-CL2');
  check(
    'E4. Lọ natri không thuộc bài Fe+Cl₂ → [] (modal dùng công thức riêng của nút như cũ)',
    wrongCluster.length === 0,
  );
  const standalone = resolveNodeContextFormulas('bohr-atomic-model', null);
  check(
    'E5. Nút không thuộc cụm bài nào → [] (giữ nguyên công thức riêng của nút)',
    standalone.length === 0,
  );
  const single = resolveNodeContextFormulas('thermometer', null);
  check(
    'E6. Nút chỉ thuộc một cụm bài → [] (giữ nguyên công thức riêng của nút)',
    single.length === 0,
    `entries=${single.length}`,
  );
}

testAudit();
testEdges();
testConnectivity();
testClusters();
testContextFormulas();

console.log(`\n${checks - failures}/${checks} checks passed, ${failures} failed.`);
if (failures > 0) {
  process.exit(1);
}
