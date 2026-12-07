import * as THREE from 'three';

/**
 * Đợt bỏ panel mạch điện 2026-12-04 — Bộ lọc bấm/kéo chính xác (tách từ
 * LabViewport3D để test được): chỉ chấp nhận giao điểm trúng trực tiếp
 * lên phần thân vật lý ĐANG HIỂN THỊ của thiết bị.
 *
 * Loại bỏ: bóng đổ nền (`contact_shadow`), mesh ẩn (`visible === false`),
 * chùm tia sáng / quầng lửa (`AdditiveBlending`), Sprite / Line / Points
 * và hitbox vô hình — TRỪ các hit-proxy thiết kế (vùng bấm rộng hơn thân
 * thật, vì thân thật quá mỏng/nhỏ nên học sinh khó bấm trúng, nhất là
 * trên cảm ứng):
 * - `isTerminal`: cọc cắm điện 4 mm.
 * - `laserOpticsHitProxy`: hitbox quang học laser.
 * - `supportToolHitProxy`: hitbox dụng cụ hỗ trợ.
 * - `dynamometerHitProxy`: hitbox thân lực kế STB (vỏ Acrylic mỏng).
 * - `robervalWeightHitProxy`: hitbox quả cân Hộp quả nặng (đợt 2026-12-04).
 * - `momentWeightHitProxy`: hitbox quả nặng có móc treo (Hộp quả nặng mômen/lực kế).
 * - `tongsHitProxy`: hitbox kẹp gắp kim loại dài 22 cm (đợt 2026-12-04,
 *   việc 2 — 2 càng thép chỉ dày 6 mm, không có hit-proxy thì gần như
 *   không bấm/kéo được kẹp, nhất là trên cảm ứng).
 */
export function isPreciselyPickableHit(hit: THREE.Intersection): boolean {
  const obj = hit.object;
  if (!(obj instanceof THREE.Mesh)) return false;

  let ancestor: THREE.Object3D | null = obj;
  while (ancestor) {
    if (!ancestor.visible) return false;
    if (
      ancestor.name === 'contact_shadow' ||
      ancestor.userData?.nonPickable === true ||
      ancestor.userData?.isVisualEffect === true
    ) {
      return false;
    }
    ancestor = ancestor.parent;
  }

  if (
    obj.userData?.isTerminal === true ||
    obj.userData?.laserOpticsHitProxy === true ||
    obj.userData?.supportToolHitProxy === true ||
    obj.userData?.dynamometerHitProxy === true ||
    obj.userData?.robervalWeightHitProxy === true ||
    obj.userData?.momentWeightHitProxy === true ||
    obj.userData?.tongsHitProxy === true ||
    obj.userData?.isNaClFlaskStopperHitProxy === true ||
    obj.userData?.isO2FlaskHitProxy === true ||
    obj.userData?.batteryHitProxy === true ||
    obj.userData?.beamKitHitProxy === true
  ) {
    return true;
  }

  const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
  const hasSolidOrVisibleGlassMat = mats.some((mat) => {
    if (!mat || mat.visible === false) return false;
    if (mat.blending === THREE.AdditiveBlending) return false;
    if (mat.transparent && mat.opacity <= 0.04) return false;
    return true;
  });
  return hasSolidOrVisibleGlassMat;
}
