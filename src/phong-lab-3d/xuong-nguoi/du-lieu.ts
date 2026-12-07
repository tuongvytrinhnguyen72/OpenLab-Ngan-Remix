/**
 * Dữ liệu thuần cho module Bộ xương người (Erler-Zimmer "Oscar" 178 cm).
 *
 * File này KHÔNG phụ thuộc three.js để test được bằng `npx tsx` mà không
 * cần WebGL: vị trí mặc định, kẹp vị trí trên sàn, tìm kiếm/lọc vùng xương
 * và toàn bộ nội dung thẻ thông tin (tiếng Việt, chuẩn SGK Sinh học 8).
 *
 * Nguồn nội dung: ~/workspace/openlab-3d/hinh-tham-khao-xuong-nguoi/
 * CHUC-NANG-TUNG-LOAI-XUONG.md (Tran chốt 22:35 +07 ngày 2026-12-04) và
 * XUONG-NGUOI-SPEC.md.
 */

// ===========================================================================
// Kiểu dữ liệu
// ===========================================================================

export type SkeletonRegionGroup = 'head' | 'trunk' | 'upper' | 'lower';

export type SkeletonBoneType =
  | 'long'
  | 'short'
  | 'flat'
  | 'irregular'
  | 'sesamoid';

export type SkeletonJointType = 'movable' | 'semi' | 'immovable';

export type SkeletonFilter = 'all' | SkeletonRegionGroup;

export interface SkeletonRegion {
  /** id dùng làm userData.skeletonRegion trên từng mesh của vùng. */
  id: string;
  /** Tên tiếng Việt hiển thị trên thẻ thông tin + nhãn hover. */
  nameVi: string;
  /** Tên khoa học / tiếng Anh. */
  nameEn: string;
  group: SkeletonRegionGroup;
  boneType: SkeletonBoneType;
  /** Số lượng xương trong vùng (chuỗi hiển thị, VD: "24 xương (12 đôi)"). */
  countText: string;
  /** Chức năng chính, diễn đạt dễ hiểu cho học sinh. */
  func: string;
  /** Loại khớp liên quan. */
  joint: SkeletonJointType;
  /** Từ khóa tìm kiếm (đã chuẩn hóa, không dấu). */
  keywords: string[];
  /** Điểm ngắm của vùng, tọa độ cục bộ của mô hình (mặt hướng +Z). */
  focusLocal: { x: number; y: number; z: number };
  /** Khoảng cách camera tới điểm ngắm khi focus vào vùng (m). */
  focusDistanceM: number;
}

export const SKELETON_GROUP_LABELS: Record<SkeletonRegionGroup, string> = {
  head: 'Xương đầu',
  trunk: 'Xương thân',
  upper: 'Chi trên',
  lower: 'Chi dưới',
};

export const SKELETON_BONE_TYPE_LABELS: Record<SkeletonBoneType, string> = {
  long: 'Xương dài',
  short: 'Xương ngắn',
  flat: 'Xương dẹt',
  irregular: 'Xương không đều',
  sesamoid: 'Xương vừng',
};

export const SKELETON_JOINT_LABELS: Record<SkeletonJointType, string> = {
  movable: 'Khớp động',
  semi: 'Khớp bán động',
  immovable: 'Khớp bất động',
};

export const SKELETON_FILTER_LABELS: Record<SkeletonFilter, string> = {
  all: 'Toàn thân',
  head: 'Xương đầu',
  trunk: 'Xương thân',
  upper: 'Chi trên',
  lower: 'Chi dưới',
};

/** Điểm ngắm + khoảng cách camera cho toàn thân. */
export const SKELETON_FOCUS_WHOLE = {
  focusLocal: { x: 0, y: 0.95, z: 0 },
  // 3,2 m: toàn thân cao 1,77 m lọt khung cả màn hình ngang (FOV 54°) lẫn
  // màn hình dọc điện thoại (FOV 50°, khung hẹp) với biên an toàn — kể cả
  // khi vào chế độ 360° lúc xương đang xoay nghiêng (yaw ≠ 0): hướng nhìn
  // khi đó có thể bị kẹp giới hạn phòng bóp ngắn lại còn ~2,2 m, vẫn đủ
  // biên cho đầu (0,83 m trên điểm ngắm) và chân đế (0,95 m dưới điểm
  // ngắm). Trước đây 2,9 m chỉ vừa đủ màn hình ngang, chân đế đã bị cắt
  // mất; và ở yaw = π (xương quay lưng lại) kẹp phòng bóp còn ~2,0 m thì
  // chân đế chạm đúng mép khung màn dọc.
  focusDistanceM: 3.2,
} as const;

/** Tốc độ xoay tự động 360° (rad/s) — một vòng mất ~21 s. */
export const SKELETON_AUTO_ROTATE_SPEED_RAD_S = 0.3;

/** Chiều cao mô hình Oscar (m). */
export const SKELETON_HEIGHT_M = 1.78;

/** Bán kính chân đế 5 chân (m) — dùng kẹp vị trí, tránh lấn bàn/tường. */
export const SKELETON_BASE_RADIUS_M = 0.33;

/** Bán kính bánh xe (m) — dùng tính góc lăn: góc = quãng đường / r. */
export const SKELETON_WHEEL_RADIUS_M = 0.025;

/**
 * positionM[1] của món đặt sàn: mặt bàn y = 0,82 m nên món đặt sàn dùng
 * -0,82 (giống mọi món đặt sàn khác trong hệ instance).
 */
export const SKELETON_POSITION_Y_M = -0.82;

// ===========================================================================
// 16 vùng xương (khớp với các group trong Skeleton3D.ts)
// ===========================================================================

export const SKELETON_REGIONS: SkeletonRegion[] = [
  {
    id: 'skull-cranium',
    nameVi: 'Hộp sọ (sọ não)',
    nameEn: 'Cranium',
    group: 'head',
    boneType: 'flat',
    countText: '8 xương',
    func: 'Bảo vệ não — tạo thành hộp sọ cứng che chở bộ não bên trong.',
    joint: 'immovable',
    keywords: [
      'hop so',
      'so nao',
      'tran',
      'dinh',
      'cham',
      'thai duong',
      'cranium',
      'frontal',
      'parietal',
      'occipital',
    ],
    focusLocal: { x: 0, y: 1.66, z: 0.02 },
    focusDistanceM: 0.55,
  },
  {
    id: 'skull-face',
    nameVi: 'Xương mặt & xương hàm dưới',
    nameEn: 'Facial bones & Mandible',
    group: 'head',
    boneType: 'irregular',
    countText: '14 xương',
    func: 'Tạo khuôn mặt, chỗ bám cơ nhai; xương hàm dưới là xương duy nhất của sọ cử động được để nhai và nói.',
    joint: 'movable',
    keywords: [
      'xuong mat',
      'ham duoi',
      'ham tren',
      'go ma',
      'mui',
      'mandible',
      'maxilla',
      'face',
      'zygomatic',
    ],
    focusLocal: { x: 0, y: 1.58, z: 0.05 },
    focusDistanceM: 0.55,
  },
  {
    id: 'spine-cervical',
    nameVi: 'Đốt sống cổ',
    nameEn: 'Cervical vertebrae',
    group: 'trunk',
    boneType: 'irregular',
    countText: '7 đốt',
    func: 'Nâng đỡ đầu, cho đầu quay, cúi và ngửa; đốt C1 (Atlas) đội đầu, đốt C2 (Axis) cho đầu quay.',
    joint: 'semi',
    keywords: ['cot song', 'dot song co', 'co', 'cervical', 'atlas', 'axis'],
    focusLocal: { x: 0, y: 1.5, z: -0.03 },
    focusDistanceM: 0.6,
  },
  {
    id: 'spine-thoracic',
    nameVi: 'Đốt sống ngực',
    nameEn: 'Thoracic vertebrae',
    group: 'trunk',
    boneType: 'irregular',
    countText: '12 đốt',
    func: 'Gắn với xương sườn tạo thành lồng ngực; bảo vệ tim và phổi.',
    joint: 'semi',
    keywords: ['cot song', 'dot song nguc', 'nguc', 'thoracic'],
    focusLocal: { x: 0, y: 1.36, z: 0 },
    focusDistanceM: 0.7,
  },
  {
    id: 'spine-lumbar',
    nameVi: 'Đốt sống thắt lưng',
    nameEn: 'Lumbar vertebrae',
    group: 'trunk',
    boneType: 'irregular',
    countText: '5 đốt',
    func: 'To và chắc nhất trong các đốt sống; chịu toàn bộ trọng lượng thân trên.',
    joint: 'semi',
    keywords: ['cot song', 'dot song that lung', 'that lung', 'lumbar'],
    focusLocal: { x: 0, y: 1.16, z: 0 },
    focusDistanceM: 0.7,
  },
  {
    id: 'spine-sacrum',
    nameVi: 'Xương cùng & xương cụt',
    nameEn: 'Sacrum & Coccyx',
    group: 'trunk',
    boneType: 'irregular',
    countText: '2 xương',
    func: 'Nối cột sống với xương chậu, truyền trọng lượng cơ thể xuống hai chân.',
    joint: 'immovable',
    keywords: ['xuong cung', 'xuong cut', 'sacrum', 'coccyx'],
    focusLocal: { x: 0, y: 0.99, z: -0.02 },
    focusDistanceM: 0.7,
  },
  {
    id: 'ribs',
    nameVi: 'Xương sườn',
    nameEn: 'Ribs',
    group: 'trunk',
    boneType: 'flat',
    countText: '24 xương (12 đôi)',
    func: 'Bảo vệ tim và phổi; nâng lên, hạ xuống theo nhịp thở.',
    joint: 'semi',
    keywords: ['xuong suon', 'suon', 'ribs', 'long nguc'],
    focusLocal: { x: 0, y: 1.36, z: 0.08 },
    focusDistanceM: 0.85,
  },
  {
    id: 'sternum',
    nameVi: 'Xương ức',
    nameEn: 'Sternum',
    group: 'trunk',
    boneType: 'flat',
    countText: '1 xương',
    func: 'Tấm xương dẹt giữa ngực, gắn xương sườn với xương đòn, che chở tim.',
    joint: 'semi',
    keywords: ['xuong uc', 'uc', 'sternum'],
    focusLocal: { x: 0, y: 1.36, z: 0.12 },
    focusDistanceM: 0.7,
  },
  {
    id: 'shoulder',
    nameVi: 'Xương đòn & xương vai',
    nameEn: 'Clavicle & Scapula',
    group: 'upper',
    boneType: 'flat',
    countText: '4 xương',
    func: 'Nối tay với thân; xương đòn giữ vai dang ra, xương vai là chỗ bám của nhiều cơ.',
    joint: 'movable',
    keywords: [
      'xuong don',
      'xuong vai',
      'ba vai',
      'clavicle',
      'scapula',
      'dai vai',
    ],
    focusLocal: { x: 0.18, y: 1.46, z: 0 },
    focusDistanceM: 0.8,
  },
  {
    id: 'arm',
    nameVi: 'Xương cánh tay, xương quay & xương trụ',
    nameEn: 'Humerus, Radius & Ulna',
    group: 'upper',
    boneType: 'long',
    countText: '6 xương',
    func: 'Đòn bẩy cho cánh tay và cẳng tay vận động; xương quay xoay quanh xương trụ để sấp, ngửa bàn tay.',
    joint: 'movable',
    keywords: [
      'xuong canh tay',
      'canh tay',
      'xuong quay',
      'xuong tru',
      'khuyu',
      'humerus',
      'radius',
      'ulna',
    ],
    focusLocal: { x: 0.24, y: 1.3, z: 0 },
    focusDistanceM: 0.9,
  },
  {
    id: 'hand',
    nameVi: 'Xương cổ tay, đốt bàn tay & ngón tay',
    nameEn: 'Carpals, Metacarpals & Phalanges',
    group: 'upper',
    boneType: 'short',
    countText: '54 xương',
    func: 'Cho bàn tay linh hoạt để cầm, nắm và làm việc khéo léo.',
    joint: 'movable',
    keywords: [
      'xuong co tay',
      'dot ban tay',
      'ngon tay',
      'ban tay',
      'carpals',
      'metacarpals',
      'phalanges',
    ],
    focusLocal: { x: 0.27, y: 1.02, z: 0 },
    focusDistanceM: 0.7,
  },
  {
    id: 'pelvis',
    nameVi: 'Xương chậu',
    nameEn: 'Hip bone',
    group: 'lower',
    boneType: 'flat',
    countText: '2 xương',
    func: 'Tạo khung chậu bảo vệ bàng quang, nâng đỡ thân trên và gắn chân với thân.',
    joint: 'semi',
    keywords: ['xuong chau', 'chau', 'hong', 'hip', 'pelvis', 'ilium'],
    focusLocal: { x: 0, y: 0.95, z: 0.02 },
    focusDistanceM: 0.8,
  },
  {
    id: 'femur',
    nameVi: 'Xương đùi',
    nameEn: 'Femur',
    group: 'lower',
    boneType: 'long',
    countText: '2 xương',
    func: 'Xương dài và chắc nhất cơ thể (khoảng 1/4 chiều cao); chịu toàn bộ trọng lượng khi đứng, đi, chạy.',
    joint: 'movable',
    keywords: ['xuong dui', 'dui', 'femur'],
    focusLocal: { x: 0.09, y: 0.72, z: 0 },
    focusDistanceM: 0.9,
  },
  {
    id: 'patella',
    nameVi: 'Xương bánh chè',
    nameEn: 'Patella',
    group: 'lower',
    boneType: 'sesamoid',
    countText: '2 xương',
    func: 'Bảo vệ khớp gối, tăng lực duỗi của cơ đùi khi đá chân.',
    joint: 'movable',
    keywords: ['xuong banh che', 'banh che', 'dau goi', 'patella'],
    focusLocal: { x: 0.09, y: 0.5, z: 0.06 },
    focusDistanceM: 0.7,
  },
  {
    id: 'lower-leg',
    nameVi: 'Xương chày & xương mác',
    nameEn: 'Tibia & Fibula',
    group: 'lower',
    boneType: 'long',
    countText: '4 xương',
    func: 'Xương chày chịu lực chính khi đứng; xương mác tạo mắt cá ngoài và làm chỗ bám cơ.',
    joint: 'movable',
    keywords: [
      'xuong chay',
      'xuong mac',
      'cang chan',
      'mat ca',
      'tibia',
      'fibula',
    ],
    focusLocal: { x: 0.09, y: 0.3, z: 0 },
    focusDistanceM: 0.9,
  },
  {
    id: 'foot',
    nameVi: 'Xương cổ chân, đốt bàn chân & ngón chân',
    nameEn: 'Tarsals, Metatarsals & Phalanges',
    group: 'lower',
    boneType: 'short',
    countText: '52 xương',
    func: 'Tạo vòm bàn chân giúp đi lại êm và chịu lực tốt.',
    joint: 'movable',
    keywords: [
      'xuong co chan',
      'dot ban chan',
      'ngon chan',
      'ban chan',
      'got',
      'tarsals',
      'metatarsals',
    ],
    focusLocal: { x: 0.09, y: 0.05, z: 0.08 },
    focusDistanceM: 0.7,
  },
];

export const SKELETON_REGION_BY_ID: ReadonlyMap<string, SkeletonRegion> =
  new Map(SKELETON_REGIONS.map((r) => [r.id, r]));

export function getSkeletonRegion(id: string | null | undefined): SkeletonRegion | null {
  if (!id) return null;
  return SKELETON_REGION_BY_ID.get(id) ?? null;
}

export function filterSkeletonRegions(filter: SkeletonFilter): SkeletonRegion[] {
  if (filter === 'all') return [...SKELETON_REGIONS];
  return SKELETON_REGIONS.filter((r) => r.group === filter);
}

// ===========================================================================
// Tổng quan hệ xương (thẻ thông tin khi chưa chọn vùng nào)
// ===========================================================================

export const SKELETON_OVERVIEW = {
  totalBones: 206,
  axialBones: 80,
  limbBones: 126,
  jointsApprox: 360,
  parts: [
    { group: 'head' as SkeletonRegionGroup, label: 'Xương đầu', count: 29 },
    { group: 'trunk' as SkeletonRegionGroup, label: 'Xương thân', count: 51 },
    { group: 'upper' as SkeletonRegionGroup, label: 'Chi trên', count: 64 },
    { group: 'lower' as SkeletonRegionGroup, label: 'Chi dưới', count: 62 },
  ],
  functions: [
    { title: 'Nâng đỡ', text: 'Làm khung cứng cho cơ thể, giữ tư thế đứng thẳng.' },
    { title: 'Bảo vệ', text: 'Hộp sọ bảo vệ não, lồng ngực bảo vệ tim + phổi, cột sống bảo vệ tủy sống.' },
    { title: 'Vận động', text: 'Xương làm đòn bẩy, cơ bám vào xương co lại thì xương chuyển động quanh khớp.' },
    { title: 'Tạo máu', text: 'Tủy đỏ trong xương xốp sản xuất hồng cầu, bạch cầu, tiểu cầu.' },
    { title: 'Dự trữ khoáng', text: 'Dự trữ canxi + phospho; khi cơ thể thiếu canxi thì xương giải phóng canxi vào máu.' },
  ],
} as const;

// ===========================================================================
// Vị trí trong phòng lab (m — đo từ vách trong của phòng 14 × 10 m)
// ===========================================================================

/** Phòng lab: vách phải / trái / sau / trước (mặt trong), tâm bàn z = 1,2. */
export const SKELETON_ROOM = {
  rightWallInnerXM: 6.95,
  leftWallInnerXM: -6.95,
  backWallInnerZM: -3.75,
  frontWallInnerZM: 6.15,
  benchCenterZM: 1.2,
} as const;

/** Khoảng cách mặc định từ vách phải (lệch trái 1 m so với vị trí 35 cm cũ → 1,35 m). */
export const SKELETON_DEFAULT_WALL_GAP_M = 1.35;
/** Khoảng cách mặc định từ vách sau (tiến lên cách tường thêm 30 cm so với 0,45 m cũ → 0,75 m). */
export const SKELETON_DEFAULT_BACK_GAP_M = 0.75;

/** Giới hạn kẹp đối xứng cho tia thả chuột (m) — kẹp chi tiết do clampSkeletonFloorPosition lo. */
export const SKELETON_FLOOR_LIMIT_X_M = 6.62;
export const SKELETON_FLOOR_LIMIT_Z_M = 5.82;

/** Vị trí ổ điện âm sàn mặc định (m) — bộ xương không được đè lên. */
const FLOOR_OUTLET_POS = { x: 0.3, z: 0.28 } as const;
/** Khoảng cách tối thiểu từ tâm chân đế tới ổ điện âm sàn (m). */
const FLOOR_OUTLET_CLEAR_M = 0.55;

/** Khối bàn + kệ 2 bên + tủ dưới kệ (m) — chân đế không được lăn vào. */
const BENCH_BLOCK = {
  minX: -2.28,
  maxX: 2.28,
  minZ: -1.0,
  maxZ: 2.1,
} as const;

/**
 * Vị trí mặc định của bộ xương: bên phải phòng, cách vách phải 1,35 m (x = 5,60),
 * cách vách sau 0,75 m (z = -3,00), mặt hướng về phía trước (+Z, về phía người
 * xem / giữa phòng). Tính từ vách thật trong code, không ghi số tuyệt đối mù.
 */
export function computeSkeletonDefaultPosition(): {
  x: number;
  z: number;
  yawRad: number;
} {
  return {
    x: Number(
      (SKELETON_ROOM.rightWallInnerXM - SKELETON_DEFAULT_WALL_GAP_M).toFixed(2),
    ),
    z: Number(
      (SKELETON_ROOM.backWallInnerZM + SKELETON_DEFAULT_BACK_GAP_M).toFixed(2),
    ),
    yawRad: 0,
  };
}

/**
 * Vị trí (x, z) có nằm ngoài khối bàn/kệ không — tính cả bán kính chân đế
 * (tâm chân đế phải cách khối bàn ít nhất 0,33 m, nếu không đế sẽ đè
 * lên mép bàn).
 *
 * SỬA (phản hồi của Tran 15:57 +07 ngày 2026-12-05: kéo xương "hơi
 * giật"): trước đây chỉ kiểm tra tâm có trong khối bàn THÔ không — tâm
 * ở z = 2,15 (ngoài khối bàn) được coi là "sạch" nên giữ nguyên, nhưng
 * vừa chạm z = 2,10 thì bị đẩy vọt tới z = 2,43 (mép bàn + bán kính đế)
 * — nhảy lùi 0,33 m trong 1 bước kéo. Giờ khối cấm đã nở sẵn 0,33 m
 * nên vị trí kẹp dịch liên tục theo tay, tới mép là dừng, không nhảy.
 */
export function isSkeletonFloorPositionClearOfBench(x: number, z: number): boolean {
  return (
    x <= BENCH_BLOCK.minX - SKELETON_BASE_RADIUS_M ||
    x >= BENCH_BLOCK.maxX + SKELETON_BASE_RADIUS_M ||
    z <= BENCH_BLOCK.minZ - SKELETON_BASE_RADIUS_M ||
    z >= BENCH_BLOCK.maxZ + SKELETON_BASE_RADIUS_M
  );
}

/**
 * Kẹp vị trí chân đế trên sàn: không xuyên tường, không lên bàn/kệ, không
 * đè ổ điện âm sàn. Trả về vị trí đã kẹp (làm tròn 3 chữ số thập phân).
 *
 * SỬA (phản hồi của Tran 15:57 +07 ngày 2026-12-05: kéo xương "hơi giật"):
 * trước đây khi vị trí kéo lọt vào khối bàn thì đẩy ra theo cạnh GẦN
 * NHẤT với vị trí kéo — kéo sâu vào giữa bàn thì cạnh gần nhất đổi từ
 * mép trước sang mép sau, xương nhảy một phát ~2,7 m xuyên qua bàn.
 * Giờ chọn cạnh đẩy theo vị trí TRƯỚC ĐÓ (prevX/prevZ — vị trí xương
 * đang đứng, luôn ngoài khối bàn khi kéo từ ngoài vào): kéo vào từ mép
 * nào thì trượt dọc mép đó, không nhảy. Không truyền prev thì giữ hành
 * vi cũ (đặt mới bằng nút / thả chuột).
 */
export function clampSkeletonFloorPosition(
  x: number,
  z: number,
  prevX?: number,
  prevZ?: number,
): { x: number; z: number } {
  // Giới hạn theo vách thật trừ bán kính chân đế (không lấn tường).
  let cx = THREE_CLAMP(x, -SKELETON_FLOOR_LIMIT_X_M, SKELETON_FLOOR_LIMIT_X_M);
  let cz = THREE_CLAMP(z, -3.42, SKELETON_FLOOR_LIMIT_Z_M);
  // Đẩy ra khỏi khối bàn/kệ theo trục xuyên ít nhất.
  if (!isSkeletonFloorPositionClearOfBench(cx, cz)) {
    // Khoảng cách có dấu từ điểm tham chiếu tới từng mép: điểm tham chiếu
    // là vị trí trước đó khi kéo (xương đang ở ngoài khối bàn) nên mép
    // gần nó nhất chính là mép xương vừa đi vào — đẩy về mép đó.
    const refX = prevX ?? cx;
    const refZ = prevZ ?? cz;
    const toLeft = refX - BENCH_BLOCK.minX;
    const toRight = BENCH_BLOCK.maxX - refX;
    const toBack = refZ - BENCH_BLOCK.minZ;
    const toFront = BENCH_BLOCK.maxZ - refZ;
    const minPen = Math.min(toLeft, toRight, toBack, toFront);
    if (minPen === toLeft) cx = BENCH_BLOCK.minX - SKELETON_BASE_RADIUS_M;
    else if (minPen === toRight) cx = BENCH_BLOCK.maxX + SKELETON_BASE_RADIUS_M;
    else if (minPen === toBack) cz = BENCH_BLOCK.minZ - SKELETON_BASE_RADIUS_M;
    else cz = BENCH_BLOCK.maxZ + SKELETON_BASE_RADIUS_M;
    cx = THREE_CLAMP(cx, -SKELETON_FLOOR_LIMIT_X_M, SKELETON_FLOOR_LIMIT_X_M);
    cz = THREE_CLAMP(cz, -3.42, SKELETON_FLOOR_LIMIT_Z_M);
  }
  // Đẩy ra khỏi ổ điện âm sàn.
  const dx = cx - FLOOR_OUTLET_POS.x;
  const dz = cz - FLOOR_OUTLET_POS.z;
  const dist = Math.hypot(dx, dz);
  if (dist < FLOOR_OUTLET_CLEAR_M) {
    const push = FLOOR_OUTLET_CLEAR_M - dist;
    const ux = dist > 1e-6 ? dx / dist : 1;
    const uz = dist > 1e-6 ? dz / dist : 0;
    cx += ux * push;
    cz += uz * push;
  }
  return {
    x: Number(cx.toFixed(3)),
    z: Number(cz.toFixed(3)),
  };
}

function THREE_CLAMP(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

// ===========================================================================
// Tìm kiếm / tiện ích
// ===========================================================================

/** Chuẩn hóa tiếng Việt: thường + bỏ dấu + gom khoảng trắng. */
export function normalizeViText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tìm vùng xương theo từ khóa tiếng Việt (gõ "xương đùi", "cột sống",
 * "hộp sọ"...). Mọi token đều phải xuất hiện trong tên/k từ khóa.
 */
export function searchSkeletonRegions(query: string): SkeletonRegion[] {
  const tokens = normalizeViText(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return [];
  return SKELETON_REGIONS.filter((r) => {
    const haystack = normalizeViText(
      `${r.nameVi} ${r.nameEn} ${r.keywords.join(' ')}`,
    );
    return tokens.every((t) => haystack.includes(t));
  });
}

/** Góc lăn của bánh xe (rad) khi chân đế lăn được quãng đường cho trước. */
export function wheelAngleForRoll(distanceM: number): number {
  return distanceM / SKELETON_WHEEL_RADIUS_M;
}

// ===========================================================================
// Tháo rời từng vùng xương (Tran chốt 23:32 +07 ngày 2026-12-04)
// ===========================================================================

/** Bán kính bắt dính khi thả xương đã tháo gần ổ cắm của nó (m). */
export const SKELETON_DETACH_SNAP_RADIUS_M = 0.22;

/** Khoảng đẩy xương đã tháo ra khỏi ổ cắm khi tháo (m): về phía trước + hơi lên. */
export const SKELETON_DETACH_PARK_FORWARD_M = 0.55;
export const SKELETON_DETACH_PARK_UP_M = 0.12;

/** Giới hạn tâm xương đã tháo trong phòng (m) — không ra khỏi phòng, không chạm sàn. */
export const SKELETON_DETACHED_CENTER_CLAMP = {
  minX: -6.6,
  maxX: 6.6,
  minY: 0.12,
  maxY: 1.9,
  minZ: -3.4,
  maxZ: 5.8,
} as const;

/** Kẹp tâm xương đã tháo trong phòng (không ra khỏi phòng, không chạm sàn). */
export function clampSkeletonDetachedCenter(
  x: number,
  y: number,
  z: number,
): { x: number; y: number; z: number } {
  const c = SKELETON_DETACHED_CENTER_CLAMP;
  return {
    x: THREE_CLAMP(x, c.minX, c.maxX),
    y: THREE_CLAMP(y, c.minY, c.maxY),
    z: THREE_CLAMP(z, c.minZ, c.maxZ),
  };
}

/**
 * Vị trí "đỗ" của xương vừa tháo: ổ cắm + đẩy về phía trước (hướng mặt
 * bộ xương) + hơi lên, rồi kẹp trong phòng. totalYaw = góc xoay tổng của
 * bộ xương quanh trục đứng (root.rotation.y + yawRad).
 */
export function computeSkeletonDetachParkCenter(
  socket: { x: number; y: number; z: number },
  totalYawRad: number,
): { x: number; y: number; z: number } {
  return clampSkeletonDetachedCenter(
    socket.x + Math.sin(totalYawRad) * SKELETON_DETACH_PARK_FORWARD_M,
    socket.y + SKELETON_DETACH_PARK_UP_M,
    socket.z + Math.cos(totalYawRad) * SKELETON_DETACH_PARK_FORWARD_M,
  );
}

/** Đưa góc yaw về khoảng [-π, π]. */
export function normalizeYawRad(yaw: number): number {
  let y = yaw % (2 * Math.PI);
  if (y > Math.PI) y -= 2 * Math.PI;
  if (y < -Math.PI) y += 2 * Math.PI;
  return y;
}
