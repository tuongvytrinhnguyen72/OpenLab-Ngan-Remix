/**
 * Test khung hình 360° của bộ xương (Tran yêu cầu — lỗi Preview vòng cuối
 * 05/12/2026): bấm vào xương mở "Quan sát 360°" thì camera zoom sát,
 * đầu/hộp sọ bị cắt ở mép trên khung hình (chỉ thấy từ lồng ngực trở
 * xuống tới chân đế).
 *
 * Nguyên nhân: enterSkeletonObserve focus thẳng vào VÙNG vừa bấm
 * (focusDistanceM 0,55–0,9 m). Sửa: vào chế độ 360° phải khung TOÀN
 * THÂN trước (focusDistanceM 3,2 m, điểm ngắm y = 0,95 m); vùng vừa
 * bấm vẫn được chọn + mở thẻ thông tin, muốn xem gần vùng thì bấm tên
 * vùng trong bảng điều khiển.
 *
 * Test này dựng model xương thật, tính đúng đường camera của
 * focusSkeletonCamera (điểm ngắm + hướng nhìn cố định toàn thân +
 * khoảng cách 3,2 m + kẹp giới hạn phòng y [0,3; 3,0], x [−6,6; 6,6],
 * z [−3,5; 5,8]), rồi chiếu qua camera phối cảnh thật:
 *  A. Vào 360° ở mọi góc xoay của xương (yaw 0 / 90° / 180° / 270°):
 *     đầu (y = 1,78) + chân đế (y = 0, mép đế ±0,33 m) đều trong khung.
 *  B. Cả màn hình ngang (FOV 54°, 16:9 + 4:3) lẫn màn hình dọc điện
 *     thoại (FOV 50°, tỉ lệ 0,50 + 0,43).
 *  C. Khoảng cách camera sau kẹp phòng vẫn ≥ 2,2 m (đủ biên cho đầu và
 *     chân đế ở FOV 50°).
 *
 * Chạy bằng: npx tsx kiem-thu/khung-360-xuong-nguoi.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 */

import * as THREE from 'three';
import {
  buildSkeletonModel,
  getSkeletonRegionFocusWorld,
  getSkeletonRuntime,
  getSkeletonWholeBodyViewDir,
} from '../src/phong-lab-3d/xuong-nguoi-3d';
import {
  SKELETON_FOCUS_WHOLE,
  SKELETON_HEIGHT_M,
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

function approx(a: number, b: number, eps = 0.01): boolean {
  return Math.abs(a - b) <= eps;
}

/** Chiếu 1 điểm qua camera thật, trả về true nếu nằm trong khung (biên 2%). */
function inFrame(
  cam: THREE.PerspectiveCamera,
  p: [number, number, number],
): boolean {
  const v = new THREE.Vector3(p[0], p[1], p[2]).project(cam);
  return Math.abs(v.x) <= 0.98 && Math.abs(v.y) <= 0.98 && v.z > -1 && v.z < 1;
}

/**
 * Tính đúng camera goal của focusSkeletonCamera khi vào chế độ 360° toàn
 * thân: điểm ngắm + hướng nhìn cố định + khoảng cách toàn thân, rồi kẹp
 * giới hạn phòng y hệt code thật (y [0,3; 3,0], x [−6,6; 6,6],
 * z [−3,5; 5,8]).
 */
function wholeBodyCameraGoal(
  rt: NonNullable<ReturnType<typeof getSkeletonRuntime>>,
  yawRad: number,
): { focus: THREE.Vector3; goal: THREE.Vector3; dist: number } {
  rt.yawRad = yawRad;
  const focus = new THREE.Vector3();
  const dist = getSkeletonRegionFocusWorld(rt, null, focus);
  const viewDir = new THREE.Vector3();
  getSkeletonWholeBodyViewDir(rt, focus, viewDir);
  const goal = focus
    .clone()
    .addScaledVector(viewDir, SKELETON_FOCUS_WHOLE.focusDistanceM);
  goal.y = THREE.MathUtils.clamp(goal.y, 0.3, 3.0);
  goal.x = THREE.MathUtils.clamp(goal.x, -6.6, 6.6);
  goal.z = THREE.MathUtils.clamp(goal.z, -3.5, 5.8);
  return { focus, goal, dist: goal.distanceTo(focus) };
}

function main(): void {
  console.log('A. Khung 360° toàn thân bao trọn đầu → chân đế ở mọi góc xoay:');
  const scene = new THREE.Scene();
  const outer = new THREE.Group();
  outer.position.set(6.6, 0, -3.3);
  const root = buildSkeletonModel();
  outer.add(root);
  scene.add(outer);
  scene.updateMatrixWorld(true);
  const rt = getSkeletonRuntime(root);
  check('A0. Runtime tìm được từ model đặt trong scene', rt !== null);
  if (!rt) {
    console.log(`\n${checks - failures}/${checks} kiểm tra đạt.`);
    process.exit(1);
  }

  const headTop: [number, number, number] = [
    6.6,
    SKELETON_HEIGHT_M,
    -3.3,
  ];
  const baseCenter: [number, number, number] = [6.6, 0, -3.3];
  const baseLeft: [number, number, number] = [6.6 - 0.33, 0, -3.3];
  const baseRight: [number, number, number] = [6.6 + 0.33, 0, -3.3];
  const points = [
    { name: 'đầu', p: headTop },
    { name: 'chân đế', p: baseCenter },
    { name: 'mép đế trái', p: baseLeft },
    { name: 'mép đế phải', p: baseRight },
  ];
  const views: Array<{ fov: number; aspect: number; label: string }> = [
    { fov: 54, aspect: 16 / 9, label: 'ngang 16:9 (FOV 54°)' },
    { fov: 54, aspect: 4 / 3, label: 'ngang 4:3 (FOV 54°)' },
    { fov: 50, aspect: 0.5, label: 'dọc 0,50 (FOV 50°)' },
    { fov: 50, aspect: 0.43, label: 'dọc 0,43 (FOV 50°)' },
  ];

  for (const yawDeg of [0, 90, 180, 270]) {
    const yawRad = (yawDeg * Math.PI) / 180;
    const { focus, goal, dist } = wholeBodyCameraGoal(rt, yawRad);
    check(
      `A1. Yaw ${yawDeg}°: khoảng cách camera sau kẹp phòng ≥ 2,2 m (đủ biên đầu + chân đế)`,
      dist >= 2.2,
      `dist=${dist.toFixed(2)} goal=(${goal.x.toFixed(2)}, ${goal.y.toFixed(2)}, ${goal.z.toFixed(2)})`,
    );
    for (const v of views) {
      const cam = new THREE.PerspectiveCamera(v.fov, v.aspect, 0.02, 40);
      cam.position.copy(goal);
      cam.lookAt(focus);
      cam.updateMatrixWorld(true);
      const missing = points
        .filter((pt) => !inFrame(cam, pt.p))
        .map((pt) => pt.name);
      check(
        `A2. Yaw ${yawDeg}° — ${v.label}: đầu + chân đế + 2 mép đế trong khung`,
        missing.length === 0,
        missing.length > 0 ? `thiếu: ${missing.join(', ')}` : undefined,
      );
    }
  }

  console.log('B. Khoảng cách focus toàn thân:');
  check(
    'B1. Focus toàn thân 3,2 m (không phải 0,55–0,9 m của focus vùng)',
    approx(SKELETON_FOCUS_WHOLE.focusDistanceM, 3.2, 0.001),
    `got ${SKELETON_FOCUS_WHOLE.focusDistanceM}`,
  );
  const { focus } = wholeBodyCameraGoal(rt, 0);
  check(
    'B2. Điểm ngắm toàn thân ở giữa thân xương (6,6; 0,95; −3,3)',
    approx(focus.x, 6.6) && approx(focus.y, 0.95) && approx(focus.z, -3.3),
    `got (${focus.x.toFixed(2)}, ${focus.y.toFixed(2)}, ${focus.z.toFixed(2)})`,
  );

  console.log(`\n${checks - failures}/${checks} kiểm tra đạt.`);
  if (failures > 0) process.exit(1);
}

main();
