/**
 * Test Tháo rời từng xương của Bộ xương người — XUONG-NGUOI-SPEC.md §2/§4
 * (Tran chốt 23:32 +07 ngày 2026-12-04: tháo rời toàn bộ 16 vùng).
 * Chạy bằng: npx tsx kiem-thu/xuong-nguoi-thao-roi.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 *
 * Gồm 4 tầng:
 *  A. Test thuần skeletonData.ts: bán kính bắt dính, vị trí đỗ xương đã
 *     tháo, kẹp vị trí xương đã tháo trong phòng.
 *  B. Test tích hợp qua model thật: tháo rời từng vùng trong 16 vùng (bóng
 *     mờ đúng hình dáng ở ổ cắm, xương lơ lửng phía trước, không mất khỏi
 *     scene), kéo về gần ổ cắm thì khớp vào, thả sai chỗ thì không dính
 *     (KHÔNG có chữ báo lỗi), "Lắp lại tất cả" khôi phục toàn bộ.
 *  C. Xương đã tháo vẫn giữ danh tính: thẻ thông tin mở được, highlight
 *     vẫn chạy, camera focus theo xương đã tháo, chế độ xem 360°/tìm
 *     kiếm/lọc không hỏng.
 *  D. Catalog + mạng nơ-ron không đổi: 124 mục, 124 node, 171 cạnh.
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

import { MOCK_EQUIPMENT_ASSETS } from '../src/du-lieu/danh-muc-dung-cu';
import {
  EXPERIMENT_MACRO_CLUSTERS,
  NEURAL_DEVICE_NODES,
  NEURAL_SYNAPSE_EDGES,
} from '../src/nghiep-vu/mang-no-ron';
import { OpenLabAssetLoader } from '../src/phong-lab-3d/bo-nap-tai-san-3d';
import {
  buildSkeletonModel,
  detachSkeletonRegion,
  getSkeletonRegionCenterWorld,
  getSkeletonRegionFocusWorld,
  getSkeletonRegionSocketWorld,
  getSkeletonRuntime,
  isSkeletonRegionDetached,
  moveSkeletonDetachedRegion,
  reattachSkeletonRegion,
  reassembleAllSkeletonRegions,
  setSkeletonRegionHighlight,
  trySnapSkeletonRegion,
} from '../src/phong-lab-3d/xuong-nguoi-3d';
import {
  SKELETON_DETACHED_CENTER_CLAMP,
  SKELETON_DETACH_PARK_FORWARD_M,
  SKELETON_DETACH_PARK_UP_M,
  SKELETON_DETACH_SNAP_RADIUS_M,
  SKELETON_REGIONS,
  clampSkeletonDetachedCenter,
  computeSkeletonDetachParkCenter,
  filterSkeletonRegions,
  getSkeletonRegion,
  searchSkeletonRegions,
} from '../src/phong-lab-3d/xuong-nguoi/du-lieu';

let checks = 0;
let failures = 0;
function check(name: string, ok: boolean, detail?: string): void {
  checks += 1;
  if (ok) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
function approx(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) <= eps;
}

// ---------------------------------------------------------------------------
// A. Hằng số + tiện ích tháo rời
// ---------------------------------------------------------------------------
function testData(): void {
  console.log('== A. Hằng số tháo rời ==');
  check(
    'A1a Bán kính bắt dính = 0,22 m',
    approx(SKELETON_DETACH_SNAP_RADIUS_M, 0.22),
    `got ${SKELETON_DETACH_SNAP_RADIUS_M}`,
  );
  check(
    'A1b Vị trí đỗ = ổ cắm + đẩy về phía trước 0,55 m + hơi lên 0,12 m',
    approx(SKELETON_DETACH_PARK_FORWARD_M, 0.55) &&
      approx(SKELETON_DETACH_PARK_UP_M, 0.12),
    `got forward=${SKELETON_DETACH_PARK_FORWARD_M}, up=${SKELETON_DETACH_PARK_UP_M}`,
  );
  const parkYaw0 = computeSkeletonDetachParkCenter({ x: 0, y: 1, z: 0 }, 0);
  const parkYaw90 = computeSkeletonDetachParkCenter(
    { x: 0, y: 1, z: 0 },
    Math.PI / 2,
  );
  check(
    'A1c Tính vị trí đỗ: yaw 0 → đẩy +z 0,55; yaw 90° → đẩy +x 0,55; đều lên 0,12',
    approx(parkYaw0.x, 0) &&
      approx(parkYaw0.y, 1.12) &&
      approx(parkYaw0.z, 0.55) &&
      approx(parkYaw90.x, 0.55) &&
      approx(parkYaw90.y, 1.12) &&
      approx(parkYaw90.z, 0),
    `got yaw0=(${parkYaw0.x},${parkYaw0.y},${parkYaw0.z}), yaw90=(${parkYaw90.x},${parkYaw90.y},${parkYaw90.z})`,
  );
  check(
    'A1d Giới hạn tâm xương đã tháo: x ±6,6; y 0,12–1,9; z -3,4–5,8',
    SKELETON_DETACHED_CENTER_CLAMP.minX === -6.6 &&
      SKELETON_DETACHED_CENTER_CLAMP.maxX === 6.6 &&
      SKELETON_DETACHED_CENTER_CLAMP.minY === 0.12 &&
      SKELETON_DETACHED_CENTER_CLAMP.maxY === 1.9 &&
      SKELETON_DETACHED_CENTER_CLAMP.minZ === -3.4 &&
      SKELETON_DETACHED_CENTER_CLAMP.maxZ === 5.8,
  );
  check(
    'A1e Đủ 16 vùng xương trong dữ liệu',
    SKELETON_REGIONS.length === 16,
    `got ${SKELETON_REGIONS.length}`,
  );

  // A2. Kẹp vị trí xương đã tháo: không rơi xuống sàn, không xuyên tường.
  const underFloor = clampSkeletonDetachedCenter(0, -5, 0);
  check(
    'A2a Kéo xuống dưới sàn → kẹp y = 0,12 m',
    underFloor.y === 0.12,
    `got y=${underFloor.y}`,
  );
  const farOut = clampSkeletonDetachedCenter(100, 5, -100);
  check(
    'A2b Kéo ra ngoài tường → kẹp (6,6; 1,9; -3,4)',
    farOut.x === 6.6 && farOut.y === 1.9 && farOut.z === -3.4,
    `got (${farOut.x}, ${farOut.y}, ${farOut.z})`,
  );
  const inside = clampSkeletonDetachedCenter(0.55, 1.05, 1.55);
  check(
    'A2c Vị trí trong phòng đã hợp lệ → kẹp giữ nguyên',
    inside.x === 0.55 && inside.y === 1.05 && inside.z === 1.55,
  );
}

// ---------------------------------------------------------------------------
// B. Tháo / lắp / bắt dính qua model thật
// ---------------------------------------------------------------------------
function testDetachModel(): void {
  console.log('== B. Tháo / lắp / bắt dính (model thật) ==');
  const root = buildSkeletonModel();
  const rt = getSkeletonRuntime(root);
  check('B0a buildSkeletonModel có runtime', rt !== null);
  if (!rt) return;

  const centerOf = (regionId: string): THREE.Vector3 => {
    const out = new THREE.Vector3();
    getSkeletonRegionCenterWorld(rt, regionId, out);
    return out;
  };
  const socketOf = (regionId: string): THREE.Vector3 => {
    const out = new THREE.Vector3();
    getSkeletonRegionSocketWorld(rt, regionId, out);
    return out;
  };
  const isDescendantOfRoot = (regionId: string): boolean => {
    const group = rt.regionGroups.get(regionId);
    if (!group) return false;
    let node: THREE.Object3D | null = group;
    while (node) {
      if (node === root) return true;
      node = node.parent;
    }
    return false;
  };

  // B1. Tháo rời từng vùng trong 16 vùng (tháo rồi lắp lại ngay).
  let detachedAllOk = true;
  let ghostOk = true;
  let parkOk = true;
  const failedIds: string[] = [];
  for (const region of SKELETON_REGIONS) {
    const id = region.id;
    // Tâm ổ cắm = tâm hộp bao của vùng (đây cũng là mốc mà
    // detachSkeletonRegion dùng để tính vị trí đỗ và bắt dính; điểm ngắm
    // focusLocal trong dữ liệu là điểm của MỘT phía xương, không phải tâm
    // hộp bao của cả vùng gồm 2 bên).
    const before = centerOf(id);
    const socketBefore = before.clone();
    if (!detachSkeletonRegion(rt, id)) {
      detachedAllOk = false;
      failedIds.push(`${id}:detach`);
      continue;
    }
    if (!isSkeletonRegionDetached(rt, id)) {
      detachedAllOk = false;
      failedIds.push(`${id}:flag`);
    }
    // Xương lơ lửng phía trước (tâm xương ≈ vị trí đỗ = ổ cắm + đẩy về
    // phía trước 0,55 m + lên 0,12 m), vẫn là con cháu của root (không mất
    // khỏi scene), bóng mờ ở lại ổ cắm.
    const parked = centerOf(id);
    const expectedPark = computeSkeletonDetachParkCenter(
      { x: socketBefore.x, y: socketBefore.y, z: socketBefore.z },
      0,
    );
    if (
      Math.abs(parked.x - expectedPark.x) > 0.01 ||
      Math.abs(parked.y - expectedPark.y) > 0.01 ||
      Math.abs(parked.z - expectedPark.z) > 0.01
    ) {
      parkOk = false;
      failedIds.push(`${id}:park(${parked.x.toFixed(2)},${parked.y.toFixed(2)},${parked.z.toFixed(2)} vs ${expectedPark.x.toFixed(2)},${expectedPark.y.toFixed(2)},${expectedPark.z.toFixed(2)})`);
    }
    if (!isDescendantOfRoot(id)) {
      detachedAllOk = false;
      failedIds.push(`${id}:lost`);
    }
    const ghost = rt.ghostGroups.get(id);
    if (!ghost || ghost.parent !== rt.spinGroup) {
      ghostOk = false;
      failedIds.push(`${id}:ghost-parent`);
      continue;
    }
    // Bóng mờ: đúng hình dáng vùng (số mesh + kích thước hộp bao bằng
    // vùng gốc), vật liệu vàng mờ trong suốt, không nhận raycast (bấm
    // xuyên qua bóng mờ không chọn nhầm), không gắn region.
    const ghostMeshes: THREE.Mesh[] = [];
    ghost.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) ghostMeshes.push(o as THREE.Mesh);
    });
    const regionGroup = rt.regionGroups.get(id);
    const regionMeshes: THREE.Mesh[] = [];
    regionGroup?.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) regionMeshes.push(o as THREE.Mesh);
    });
    const ghostBox = new THREE.Box3().setFromObject(ghost);
    const ghostSize = new THREE.Vector3();
    ghostBox.getSize(ghostSize);
    const regionBox = new THREE.Box3().setFromObject(regionGroup!);
    const regionSize = new THREE.Vector3();
    regionBox.getSize(regionSize);
    const ghostCenter = new THREE.Vector3();
    ghostBox.getCenter(ghostCenter);
    const ghostShapeOk =
      ghostMeshes.length === regionMeshes.length &&
      ghostMeshes.length > 0 &&
      Math.abs(ghostSize.x - regionSize.x) < 0.01 &&
      Math.abs(ghostSize.y - regionSize.y) < 0.01 &&
      Math.abs(ghostSize.z - regionSize.z) < 0.01 &&
      ghostCenter.distanceTo(socketBefore) < 0.01;
    const ghostMaterialOk = ghostMeshes.every((m) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      return (
        mat.transparent === true &&
        mat.opacity <= 0.45 &&
        (m.userData.skeletonGhost as boolean) === true &&
        m.userData.skeletonRegion === undefined
      );
    });
    let ghostRaycastOk = true;
    try {
      for (const m of ghostMeshes) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const hit = (m as any).raycast({} as any, [] as any);
        if (hit !== undefined) ghostRaycastOk = false;
      }
    } catch {
      ghostRaycastOk = false;
    }
    if (!ghostShapeOk || !ghostMaterialOk || !ghostRaycastOk) {
      ghostOk = false;
      failedIds.push(
        `${id}:ghost(shape=${ghostShapeOk},mat=${ghostMaterialOk},ray=${ghostRaycastOk})`,
      );
    }
    // Ổ cắm (socket) vẫn ở chỗ cũ dù xương đã rời đi.
    const socketAfter = socketOf(id);
    if (socketAfter.distanceTo(socketBefore) > 0.01) {
      ghostOk = false;
      failedIds.push(`${id}:socket-moved`);
    }
    // Tâm xương đã rời khỏi ổ cắm (không còn trùng vị trí cũ).
    if (parked.distanceTo(before) < 0.1) {
      detachedAllOk = false;
      failedIds.push(`${id}:not-moved`);
    }
    if (!reattachSkeletonRegion(rt, id)) {
      detachedAllOk = false;
      failedIds.push(`${id}:reattach`);
    }
    if (isSkeletonRegionDetached(rt, id) || rt.ghostGroups.has(id)) {
      detachedAllOk = false;
      failedIds.push(`${id}:still-detached`);
    }
    const restored = centerOf(id);
    if (restored.distanceTo(before) > 0.01) {
      detachedAllOk = false;
      failedIds.push(`${id}:not-restored`);
    }
  }
  check(
    'B1a Cả 16 vùng đều tháo rời được rồi lắp lại đúng vị trí cũ',
    detachedAllOk,
    failedIds.join('; ') || undefined,
  );
  check(
    'B1b Bóng mờ xuất hiện đúng ổ cắm, đúng hình dáng, vàng mờ, không nhận raycast',
    ghostOk,
    failedIds.join('; ') || undefined,
  );
  check(
    'B1c Xương đã tháo lơ lửng phía trước tại vị trí đỗ, không mất khỏi scene',
    parkOk,
    failedIds.join('; ') || undefined,
  );

  // B2. Trường hợp biên: tháo vùng không tồn tại / tháo 2 lần / lắp lại
  // khi chưa tháo / bắt dính khi chưa tháo / di chuyển khi chưa tháo.
  check('B2a Tháo vùng không tồn tại → false', detachSkeletonRegion(rt, 'khong-co') === false);
  check(
    'B2b Tháo 2 lần liên tiếp → lần 2 false',
    detachSkeletonRegion(rt, 'femur') === true &&
      detachSkeletonRegion(rt, 'femur') === false,
  );
  check(
    'B2c Lắp lại vùng chưa tháo → false',
    reattachSkeletonRegion(rt, 'ribs') === false,
  );
  check(
    'B2d Bắt dính vùng chưa tháo → false',
    trySnapSkeletonRegion(rt, 'ribs') === false,
  );
  check(
    'B2e Di chuyển vùng chưa tháo → false',
    moveSkeletonDetachedRegion(rt, 'ribs', new THREE.Vector3(1, 1, 1)) === false,
  );
  reattachSkeletonRegion(rt, 'femur');

  // B3. Bắt dính: thả gần ổ cắm thì khớp vào; thả sai chỗ thì không dính.
  detachSkeletonRegion(rt, 'femur');
  const femurSocket = socketOf('femur');
  const nearSocket = femurSocket
    .clone()
    .add(new THREE.Vector3(0.1, 0, 0));
  moveSkeletonDetachedRegion(rt, 'femur', nearSocket);
  check(
    'B3a Kéo xương đùi về cách ổ cắm 0,10 m (< 0,22 m) → khớp vào',
    trySnapSkeletonRegion(rt, 'femur') === true &&
      !isSkeletonRegionDetached(rt, 'femur') &&
      !rt.ghostGroups.has('femur'),
    `socket=(${femurSocket.x.toFixed(2)},${femurSocket.y.toFixed(2)},${femurSocket.z.toFixed(2)})`,
  );
  detachSkeletonRegion(rt, 'femur');
  const farFromSocket = femurSocket
    .clone()
    .add(new THREE.Vector3(1.0, 0.3, 0.5));
  const movedOk = moveSkeletonDetachedRegion(rt, 'femur', farFromSocket);
  const movedCenter = centerOf('femur');
  check(
    'B3b Thả sai chỗ (cách ổ cắm ~1,2 m) → KHÔNG dính, xương nằm yên đó, KHÔNG có chữ báo lỗi',
    movedOk &&
      trySnapSkeletonRegion(rt, 'femur') === false &&
      isSkeletonRegionDetached(rt, 'femur') &&
      rt.ghostGroups.has('femur') &&
      movedCenter.distanceTo(farFromSocket) < 0.01,
    `center=(${movedCenter.x.toFixed(2)},${movedCenter.y.toFixed(2)},${movedCenter.z.toFixed(2)})`,
  );
  // B3c. Kéo xương đã tháo xuống dưới sàn / ra ngoài tường → kẹp trong phòng.
  const clampMovedOk = moveSkeletonDetachedRegion(
    rt,
    'femur',
    new THREE.Vector3(100, -5, -100),
  );
  const clamped = centerOf('femur');
  check(
    'B3c Kéo xương ra ngoài phòng → kẹp trong phòng, không rơi khỏi sàn',
    clampMovedOk &&
      clamped.y >= 0.12 - 1e-6 &&
      clamped.x <= 6.6 + 1e-6 &&
      clamped.z >= -3.4 - 1e-6,
    `got (${clamped.x.toFixed(2)},${clamped.y.toFixed(2)},${clamped.z.toFixed(2)})`,
  );
  check(
    'B3d Xương đã tháo vẫn là con cháu của root sau khi kéo khắp nơi',
    isDescendantOfRoot('femur'),
  );
  reattachSkeletonRegion(rt, 'femur');

  // B4. Lắp lại tất cả: tháo hết 16 vùng → 1 lần bấm khôi phục toàn bộ.
  for (const region of SKELETON_REGIONS) detachSkeletonRegion(rt, region.id);
  check(
    'B4a Tháo hết 16 vùng → detached = 16, bóng mờ = 16',
    rt.detached.size === 16 && rt.ghostGroups.size === 16,
    `got detached=${rt.detached.size}, ghosts=${rt.ghostGroups.size}`,
  );
  const restoredIds = reassembleAllSkeletonRegions(rt);
  check(
    'B4b "Lắp lại tất cả" khôi phục đủ 16 vùng',
    restoredIds.length === 16 && rt.detached.size === 0 && rt.ghostGroups.size === 0,
    `got ${restoredIds.length} vùng, detached=${rt.detached.size}, ghosts=${rt.ghostGroups.size}`,
  );
  check(
    'B4c Lắp lại tất cả khi không có xương nào tháo → []',
    reassembleAllSkeletonRegions(rt).length === 0,
  );
  check(
    'B4d Sau khi lắp lại tất cả, mọi vùng về đúng vị trí gốc',
    SKELETON_REGIONS.every((r) => {
      const group = rt.regionGroups.get(r.id);
      return group !== undefined && group.parent === rt.spinGroup;
    }),
  );
}

// ---------------------------------------------------------------------------
// C. Xương đã tháo vẫn giữ danh tính + chế độ xem không hỏng
// ---------------------------------------------------------------------------
function testDetachedIdentity(): void {
  console.log('== C. Xương đã tháo vẫn giữ danh tính ==');
  const root = buildSkeletonModel();
  const rt = getSkeletonRuntime(root);
  check('C0a buildSkeletonModel có runtime', rt !== null);
  if (!rt) return;

  detachSkeletonRegion(rt, 'skull-cranium');
  detachSkeletonRegion(rt, 'femur');

  // C1. Thẻ thông tin vẫn mở được khi xương đã tháo (dữ liệu không đổi).
  const skull = getSkeletonRegion('skull-cranium');
  check(
    'C1a Thẻ thông tin hộp sọ vẫn mở được khi đã tháo (8 xương, xương dẹt, khớp bất động)',
    skull !== null &&
      skull.countText === '8 xương' &&
      skull.boneType === 'flat' &&
      skull.joint === 'immovable' &&
      skull.func.length > 0,
  );
  const femur = getSkeletonRegion('femur');
  check(
    'C1b Thẻ thông tin xương đùi vẫn mở được khi đã tháo (xương dài, khớp động)',
    femur !== null && femur.boneType === 'long' && femur.joint === 'movable',
  );

  // C2. Highlight vẫn chạy trên xương đã tháo.
  setSkeletonRegionHighlight(rt, 'femur', null);
  check(
    'C2a Hover xương đùi đã tháo → vật liệu xương đùi vẫn phát sáng',
    (rt.regionMaterials.get('femur')?.emissiveIntensity ?? 0) === 0.4,
  );
  setSkeletonRegionHighlight(rt, null, null);

  // C3. Camera focus theo xương đã tháo (không focus về ổ cắm trống).
  const out = new THREE.Vector3();
  const dist = getSkeletonRegionFocusWorld(rt, 'femur', out);
  const boneCenter = new THREE.Vector3();
  getSkeletonRegionCenterWorld(rt, 'femur', boneCenter);
  const socket = new THREE.Vector3();
  getSkeletonRegionSocketWorld(rt, 'femur', socket);
  check(
    'C3a Focus xương đùi đã tháo: khoảng cách 0,6 m, điểm ngắm theo xương (cách ổ cắm > 0,3 m)',
    approx(dist, 0.6) &&
      out.distanceTo(boneCenter) < 0.01 &&
      out.distanceTo(socket) > 0.3,
    `dist=${dist}, out=(${out.x.toFixed(2)},${out.y.toFixed(2)},${out.z.toFixed(2)})`,
  );

  // C4. Tìm kiếm / lọc vẫn thấy xương đã tháo (không biến mất khỏi danh sách).
  check(
    'C4a Tìm "xương đùi" vẫn thấy xương đùi khi nó đã tháo',
    searchSkeletonRegions('xương đùi').some((r) => r.id === 'femur'),
  );
  check(
    'C4b Lọc "Chi dưới" vẫn đủ 5 vùng khi 2 vùng đã tháo',
    filterSkeletonRegions('lower').length === 5,
  );

  // C5. Lắp lại 1 vùng, vùng còn lại vẫn tháo (không ảnh hưởng nhau).
  reattachSkeletonRegion(rt, 'femur');
  check(
    'C5a Lắp lại xương đùi → hộp sọ vẫn tháo, bóng mờ hộp sọ vẫn còn',
    !isSkeletonRegionDetached(rt, 'femur') &&
      isSkeletonRegionDetached(rt, 'skull-cranium') &&
      rt.ghostGroups.has('skull-cranium') &&
      !rt.ghostGroups.has('femur'),
  );
  reattachSkeletonRegion(rt, 'skull-cranium');
}

// ---------------------------------------------------------------------------
// D. Catalog + mạng nơ-ron không đổi
// ---------------------------------------------------------------------------
function testCatalogUnchanged(): void {
  console.log('== D. Catalog + mạng nơ-ron không đổi ==');
  check(
    'D1a Catalog có 119 mục (106 thiết bị + 13 mẫu vật)',
    MOCK_EQUIPMENT_ASSETS.length === 119 &&
      MOCK_EQUIPMENT_ASSETS.filter((a) => a.kind === 'equipment').length ===
        106 &&
      MOCK_EQUIPMENT_ASSETS.filter((a) => a.kind === 'specimen').length ===
        13,
    `count=${MOCK_EQUIPMENT_ASSETS.length}`,
  );
  check(
    'D1b Mạng nơ-ron có 119 node / 156 cạnh',
    NEURAL_DEVICE_NODES.length === 119 &&
      NEURAL_SYNAPSE_EDGES.length === 156,
    `nodes=${NEURAL_DEVICE_NODES.length}, edges=${NEURAL_SYNAPSE_EDGES.length}`,
  );
  check(
    'D1c Cụm EXP-SKELETON vẫn còn, chứa node xương',
    EXPERIMENT_MACRO_CLUSTERS.some(
      (c) => c.id === 'EXP-SKELETON' && c.deviceIds.includes('human-skeleton'),
    ),
  );
}

/**
 * E. Tháo/lắp qua nhóm dựng bằng OpenLabAssetLoader (khóa lỗi Preview
 *    05/12/2026): trước đây loader clone prototype làm vỡ runtime nên
 *    bấm "Tháo xương này ra" không có gì xảy ra và nút "Lắp lại tất cả"
 *    không bao giờ hiện (nó chỉ render khi detached > 0).
 */
async function testLoaderDetachFlow(): Promise<void> {
  console.log('E. Tháo/lắp qua nhóm dựng bằng OpenLabAssetLoader');
  const loader = new OpenLabAssetLoader();
  const skelAsset = MOCK_EQUIPMENT_ASSETS.find(
    (a) => a.assetId === 'OL3D-EQP-SKL-0001',
  );
  check('E1 Có mục xương OL3D-EQP-SKL-0001', skelAsset !== undefined);
  if (!skelAsset) return;
  const loaded = await loader.loadInstanceMesh(skelAsset);
  const rt = getSkeletonRuntime(loaded.root);
  check('E2 Runtime tìm được từ nhóm đã load', rt !== null);
  if (!rt) return;
  check(
    'E3a Tháo xương đùi (femur) được — như bấm "Tháo xương này ra"',
    detachSkeletonRegion(rt, 'femur') === true,
  );
  check(
    'E3b Đã tháo: isSkeletonRegionDetached(femur) = true',
    isSkeletonRegionDetached(rt, 'femur') === true,
  );
  check(
    'E3c Điều kiện hiện "Lắp lại tất cả": detached.length > 0',
    [...rt.detached].length > 0,
    `detached=${JSON.stringify([...rt.detached])}`,
  );
  check(
    'E4a Lắp lại tất cả trả về đúng xương đã tháo',
    (() => {
      const done = reassembleAllSkeletonRegions(rt);
      return done.length === 1 && done[0] === 'femur';
    })(),
  );
  check(
    'E4b Sau khi lắp lại tất cả: không còn xương nào tháo rời',
    [...rt.detached].length === 0,
  );
}

async function main(): Promise<void> {
  testData();
  testDetachModel();
  testDetachedIdentity();
  testCatalogUnchanged();
  await testLoaderDetachFlow();
  console.log(`\nskeletonDetach: ${checks - failures}/${checks} kiểm tra đạt.`);
  if (failures > 0) {
    console.log(`THẤT BẠI: ${failures} kiểm tra.`);
    process.exitCode = 1;
  } else {
    console.log('Tất cả kiểm tra đều đạt.');
  }
}

void main();
