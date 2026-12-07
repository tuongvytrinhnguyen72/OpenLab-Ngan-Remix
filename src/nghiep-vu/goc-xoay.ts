/**
 * Góc xoay Y -> số độ hiển thị trong panel (module thuần, không phụ thuộc
 * React/three — test được trực tiếp bằng tsx).
 *
 * Quy ước dấu: góc quay Y trong Three.js tăng ngược chiều kim đồng hồ khi
 * nhìn từ trên xuống; số độ hiển thị dùng dấu trừ để 0° = hướng mặc định
 * và tăng theo chiều xoay phải của người dùng.
 */

/** Góc xoay Y (rad) -> số độ 0–359 để hiển thị trong panel. */
export function rotYToDeg360(rotY: number): number {
  let d = Math.round((-rotY * 180) / Math.PI) % 360;
  if (d < 0) d += 360;
  return d;
}

/**
 * Tổng góc xoay nhìn thấy của bộ xương (độ 0–359).
 * SỬA (lỗi Preview vòng 2, 05/12/2026): góc nhìn thấy = rotationRad[1]
 * (nút "Xoay 90°" cộng vào đây) + skeletonYawRad (kéo vòng xanh xoay
 * quanh trục đứng qua spinGroup). Trước đây chip "Góc xoay" chỉ hiện
 * rotationRad còn badge chỉ hiện skeletonYawRad nên bấm "90°" hai lần
 * nhãn nhảy 180° → 270° → 180° trong khi hình vẫn đổi góc đúng. Với
 * dụng cụ không phải xương, skeletonYawRad = 0 nên tổng = góc thường.
 */
export function skeletonTotalYawDeg360(
  transformRotY: number,
  skeletonYawRad: number,
): number {
  return rotYToDeg360(transformRotY + skeletonYawRad);
}
