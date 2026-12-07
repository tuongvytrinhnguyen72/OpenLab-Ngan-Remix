/**
 * Dữ liệu Giải phẫu Hệ vận động người (SGK KHTN 8) cho mô hình 3D Modern Skeleton Anatomy.
 *
 * File thuần TypeScript (không import three.js) để có thể kiểm thử nhanh bằng `npx tsx`
 * và dùng chung giữa lớp raycast 3D (`mo-hinh-modern-3d.ts`) và giao diện (`lop-phu-xuong-modern.tsx`).
 */

export type ModernBoneGroupId = 'head' | 'trunk' | 'upper' | 'lower';

export type ModernFilterId = 'all' | ModernBoneGroupId;

export interface ModernBoneBoxDef {
  /** Tọa độ góc nhỏ nhất [x, y, z] trong không gian cục bộ spinGroup (đơn vị m). */
  min: [number, number, number];
  /** Tọa độ góc lớn nhất [x, y, z] trong không gian cục bộ spinGroup (đơn vị m). */
  max: [number, number, number];
}

export interface ModernBoneInfo {
  id: string;
  /** Tên xương đầy đủ bằng Tiếng Việt chuẩn SGK KHTN 8. */
  nameVi: string;
  /** Tên ngắn gọn hiển thị trên nhãn hover hoặc nút chọn nhanh. */
  shortNameVi: string;
  /** Tên tiếng Anh đối chiếu. */
  nameEn: string;
  group: ModernBoneGroupId;
  /** Tên phần xương bằng tiếng Việt (VD: "Xương chi dưới"). */
  groupLabelVi: string;
  /** Phân loại xương (VD: "Xương dài", "Xương dẹt", "Xương không đều"...). */
  boneTypeVi: string;
  /** Mục 3: Chức năng chính (ngắn gọn, dễ hiểu chuẩn SGK KHTN 8). */
  mainFunctionVi: string;
  /** Mục 4: Đặc điểm nổi bật (1 câu ngắn thú vị về cấu tạo hoặc số lượng). */
  highlightFeatureVi: string;
  /** Độ ưu tiên khi tia ray đi qua nhiều hitbox sát nhau (xương nhỏ/mặt trước ưu tiên hơn). */
  hitPriority: number;
  /** True nếu xương nằm chủ yếu ở mặt sau cơ thể (để tự xoay 180° khi chọn từ thanh dưới). */
  preferBackView?: boolean;
  /** Điểm ngắm cục bộ trong spinGroup (m) khi zoom cận cảnh. */
  focusLocal: { x: number; y: number; z: number };
  /** Khoảng cách camera khuyến nghị (m). */
  focusDistanceM: number;
  /** Một hoặc hai hộp bao (đối xứng trái/phải) dùng làm hitbox raycast và tô sáng shader. */
  boxes: ModernBoneBoxDef[];
}

export interface ModernFilterTab {
  id: ModernFilterId;
  label: string;
  shortLabel: string;
  groupIndex: number;
  focusLocal: { x: number; y: number; z: number };
  focusDistanceM: number;
}

export const MODERN_FILTER_TABS: ModernFilterTab[] = [
  {
    id: 'all',
    label: 'Tất cả (206 xương)',
    shortLabel: 'Tất cả',
    groupIndex: 0,
    focusLocal: { x: 0, y: 0.96, z: 0 },
    focusDistanceM: 2.25,
  },
  {
    id: 'head',
    label: 'Xương đầu',
    shortLabel: 'Đầu',
    groupIndex: 1,
    focusLocal: { x: 0, y: 1.69, z: 0.02 },
    focusDistanceM: 0.62,
  },
  {
    id: 'trunk',
    label: 'Xương thân',
    shortLabel: 'Thân',
    groupIndex: 2,
    focusLocal: { x: 0, y: 1.35, z: 0 },
    focusDistanceM: 0.96,
  },
  {
    id: 'upper',
    label: 'Xương chi trên',
    shortLabel: 'Chi trên',
    groupIndex: 3,
    focusLocal: { x: 0, y: 1.24, z: 0 },
    focusDistanceM: 1.18,
  },
  {
    id: 'lower',
    label: 'Xương chi dưới',
    shortLabel: 'Chi dưới',
    groupIndex: 4,
    focusLocal: { x: 0, y: 0.66, z: 0.01 },
    focusDistanceM: 1.25,
  },
];

export const MODERN_BONES: ModernBoneInfo[] = [
  // =========================================================================
  // I. XƯƠNG ĐẦU
  // =========================================================================
  {
    id: 'cranium',
    nameVi: 'Xương sọ (Hộp sọ — trán, đỉnh, chẩm, thái dương)',
    shortNameVi: 'Xương sọ (Hộp sọ)',
    nameEn: 'Cranium (Frontal, Parietal, Occipital, Temporal)',
    group: 'head',
    groupLabelVi: 'Xương đầu',
    boneTypeVi: 'Xương dẹt',
    mainFunctionVi: 'Bảo vệ não bộ và các giác quan (mắt, tai trong).',
    highlightFeatureVi:
      'Gồm 8 xương dẹt ghép khít bằng khớp bất động hình răng cưa tạo thành hộp sọ cực kỳ vững chắc.',
    hitPriority: 2,
    focusLocal: { x: 0, y: 1.72, z: 0.01 },
    focusDistanceM: 0.56,
    boxes: [{ min: [-0.08, 1.662, -0.098], max: [0.085, 1.808, 0.082] }],
  },
  {
    id: 'jaw',
    nameVi: 'Xương hàm trên & Xương hàm dưới',
    shortNameVi: 'Xương hàm trên & dưới',
    nameEn: 'Maxilla & Mandible',
    group: 'head',
    groupLabelVi: 'Xương đầu',
    boneTypeVi: 'Xương không đều',
    mainFunctionVi:
      'Tạo hình khuôn mặt, gắn răng; xương hàm dưới cử động được giúp nhai thức ăn và phát âm.',
    highlightFeatureVi:
      'Xương hàm dưới là xương duy nhất ở khối xương đầu có khớp động giúp mở khép miệng linh hoạt.',
    hitPriority: 3,
    focusLocal: { x: 0, y: 1.63, z: 0.04 },
    focusDistanceM: 0.52,
    boxes: [{ min: [-0.062, 1.595, -0.005], max: [0.07, 1.662, 0.088] }],
  },

  // =========================================================================
  // II. XƯƠNG THÂN
  // =========================================================================
  {
    id: 'spine',
    nameVi: 'Cột sống (Đốt sống cổ, ngực, thắt lưng, xương cùng)',
    shortNameVi: 'Cột sống',
    nameEn: 'Vertebral Column',
    group: 'trunk',
    groupLabelVi: 'Xương thân',
    boneTypeVi: 'Xương không đều',
    mainFunctionVi:
      'Trụ nâng đỡ toàn bộ cơ thể, bảo vệ tủy sống, giúp cơ thể đứng thẳng và cúi/xoay linh hoạt.',
    highlightFeatureVi:
      'Gồm 33–34 đốt sống uốn cong hình chữ S (4 đoạn cong) giúp giảm chấn động khi đi, chạy, nhảy.',
    hitPriority: 3,
    preferBackView: true,
    focusLocal: { x: 0, y: 1.36, z: -0.04 },
    focusDistanceM: 0.92,
    boxes: [
      // Đốt sống cổ (phía sau gáy)
      { min: [-0.038, 1.535, -0.068], max: [0.042, 1.625, 0.008] },
      // Đốt sống ngực, thắt lưng & xương cùng (trục dọc mặt lưng)
      { min: [-0.04, 1.04, -0.098], max: [0.042, 1.535, -0.022] },
    ],
  },
  {
    id: 'sternum',
    nameVi: 'Xương ức',
    shortNameVi: 'Xương ức',
    nameEn: 'Sternum',
    group: 'trunk',
    groupLabelVi: 'Xương thân',
    boneTypeVi: 'Xương dẹt',
    mainFunctionVi:
      'Nằm giữa phía trước ngực, nối các xương sườn tạo khung bảo vệ tim và phổi.',
    highlightFeatureVi:
      'Có hình lưỡi gươm phẳng gồm cán ức, thân ức và mũi ức, nơi gắn trực tiếp các sụn sườn phía trước.',
    hitPriority: 4,
    focusLocal: { x: 0, y: 1.42, z: 0.075 },
    focusDistanceM: 0.65,
    boxes: [{ min: [-0.03, 1.335, 0.048], max: [0.032, 1.515, 0.112] }],
  },
  {
    id: 'ribs',
    nameVi: 'Xương sườn (12 đôi)',
    shortNameVi: 'Xương sườn (12 đôi)',
    nameEn: 'Ribs (12 Pairs)',
    group: 'trunk',
    groupLabelVi: 'Xương thân',
    boneTypeVi: 'Xương dẹt cong',
    mainFunctionVi:
      'Cùng cột sống và xương ức tạo thành lồng ngực bảo vệ tim, phổi và hỗ trợ cử động hô hấp.',
    highlightFeatureVi:
      'Gồm 24 xương (12 đôi), trong đó 7 đôi gắn trực tiếp vào xương ức và 2 đôi cuối là xương sườn cụt.',
    hitPriority: 1,
    focusLocal: { x: 0, y: 1.39, z: 0.02 },
    focusDistanceM: 0.78,
    boxes: [{ min: [-0.136, 1.255, -0.068], max: [0.136, 1.505, 0.098] }],
  },

  // =========================================================================
  // III. XƯƠNG CHI TRÊN (TAY)
  // =========================================================================
  {
    id: 'clavicle',
    nameVi: 'Xương đòn',
    shortNameVi: 'Xương đòn',
    nameEn: 'Clavicle',
    group: 'upper',
    groupLabelVi: 'Xương chi trên',
    boneTypeVi: 'Xương dài',
    mainFunctionVi:
      'Nối xương ức với xương bả vai, giữ vai rộng và ổn định khớp vai.',
    highlightFeatureVi:
      'Uốn cong hình chữ S nằm ngang ngay dưới cổ, truyền lực nâng đỡ từ cánh tay vào bộ xương trục.',
    hitPriority: 4,
    focusLocal: { x: 0, y: 1.535, z: 0.04 },
    focusDistanceM: 0.64,
    boxes: [
      { min: [-0.155, 1.505, 0.012], max: [-0.026, 1.572, 0.072] },
      { min: [0.026, 1.505, 0.012], max: [0.155, 1.572, 0.072] },
    ],
  },
  {
    id: 'scapula',
    nameVi: 'Xương bả vai',
    shortNameVi: 'Xương bả vai',
    nameEn: 'Scapula',
    group: 'upper',
    groupLabelVi: 'Xương chi trên',
    boneTypeVi: 'Xương dẹt',
    mainFunctionVi:
      'Nơi bám của nhiều cơ vai và khớp với xương cánh tay giúp tay cử động linh hoạt.',
    highlightFeatureVi:
      'Hình tam giác dẹt nằm ở lưng trên, có ổ chảo tạo thành khớp cầu xoay rộng nhất cơ thể với xương cánh tay.',
    hitPriority: 4,
    preferBackView: true,
    focusLocal: { x: 0, y: 1.46, z: -0.055 },
    focusDistanceM: 0.74,
    boxes: [
      { min: [-0.146, 1.355, -0.096], max: [-0.04, 1.555, -0.028] },
      { min: [0.04, 1.355, -0.096], max: [0.146, 1.555, -0.028] },
    ],
  },
  {
    id: 'humerus',
    nameVi: 'Xương cánh tay',
    shortNameVi: 'Xương cánh tay',
    nameEn: 'Humerus',
    group: 'upper',
    groupLabelVi: 'Xương chi trên',
    boneTypeVi: 'Xương dài',
    mainFunctionVi:
      'Nối khớp vai với khuỷu tay, thực hiện các động tác nâng, gập, xoay cánh tay.',
    highlightFeatureVi:
      'Là xương dài và lớn nhất của chi trên, đầu trên có chỏm cầu khớp vào ổ chảo xương bả vai.',
    hitPriority: 2,
    focusLocal: { x: -0.17, y: 1.39, z: 0 },
    focusDistanceM: 0.85,
    boxes: [
      { min: [-0.214, 1.258, -0.078], max: [-0.136, 1.545, 0.068] },
      { min: [0.136, 1.258, -0.078], max: [0.214, 1.545, 0.068] },
    ],
  },
  {
    id: 'forearm',
    nameVi: 'Xương quay & Xương trụ (Cẳng tay)',
    shortNameVi: 'Xương quay & trụ',
    nameEn: 'Radius & Ulna',
    group: 'upper',
    groupLabelVi: 'Xương chi trên',
    boneTypeVi: 'Xương dài',
    mainFunctionVi:
      'Giúp cẳng tay gập duỗi và xoay sấp/ngửa bàn tay linh hoạt.',
    highlightFeatureVi:
      'Gồm hai xương dài song song: xương trụ tạo mỏm khuỷu, còn xương quay bắt chéo qua xương trụ khi sấp tay.',
    hitPriority: 2,
    focusLocal: { x: -0.175, y: 1.13, z: 0 },
    focusDistanceM: 0.82,
    boxes: [
      { min: [-0.212, 0.995, -0.096], max: [-0.138, 1.258, 0.068] },
      { min: [0.138, 0.995, -0.096], max: [0.212, 1.258, 0.068] },
    ],
  },
  {
    id: 'hand',
    nameVi: 'Xương cổ tay, bàn tay & ngón tay',
    shortNameVi: 'Xương bàn & ngón tay',
    nameEn: 'Carpals, Metacarpals & Phalanges',
    group: 'upper',
    groupLabelVi: 'Xương chi trên',
    boneTypeVi: 'Xương ngắn & dài nhỏ',
    mainFunctionVi:
      'Thực hiện các thao tác cầm nắm, viết, lao động tinh xảo.',
    highlightFeatureVi:
      'Mỗi bàn tay có tới 27 xương (8 xương cổ tay, 5 xương bàn tay, 14 đốt ngón) với ngón cái đối diện bốn ngón kia.',
    hitPriority: 2,
    focusLocal: { x: -0.155, y: 0.89, z: 0.02 },
    focusDistanceM: 0.72,
    boxes: [
      { min: [-0.194, 0.78, -0.055], max: [-0.122, 0.995, 0.09] },
      { min: [0.122, 0.78, -0.055], max: [0.194, 0.995, 0.09] },
    ],
  },

  // =========================================================================
  // IV. XƯƠNG CHI DƯỚI (CHÂN)
  // =========================================================================
  {
    id: 'pelvis',
    nameVi: 'Xương chậu (Đai hông)',
    shortNameVi: 'Xương chậu',
    nameEn: 'Pelvic Girdle (Hip Bones)',
    group: 'lower',
    groupLabelVi: 'Xương chi dưới',
    boneTypeVi: 'Xương dẹt',
    mainFunctionVi:
      'Nâng đỡ các cơ quan vùng bụng dưới, truyền trọng lượng từ cột sống xuống hai chân.',
    highlightFeatureVi:
      'Gồm hai xương cánh chậu lớn ghép với xương cùng tạo thành khung chậu vững chắc cho dáng đứng thẳng.',
    hitPriority: 2,
    focusLocal: { x: 0, y: 1.06, z: 0.01 },
    focusDistanceM: 0.78,
    boxes: [{ min: [-0.138, 0.985, -0.075], max: [0.138, 1.14, 0.072] }],
  },
  {
    id: 'femur',
    nameVi: 'Xương đùi',
    shortNameVi: 'Xương đùi',
    nameEn: 'Femur',
    group: 'lower',
    groupLabelVi: 'Xương chi dưới',
    boneTypeVi: 'Xương dài',
    mainFunctionVi:
      'Xương dài và chắc khỏe nhất cơ thể, chịu lực nâng đỡ khi đi, chạy, nhảy.',
    highlightFeatureVi:
      'Chiếm khoảng 1/4 chiều cao cơ thể, cấu trúc mô xương xốp ở đầu xương xếp theo hướng chịu lực nén cực tốt.',
    hitPriority: 2,
    focusLocal: { x: 0, y: 0.81, z: 0.01 },
    focusDistanceM: 0.88,
    boxes: [
      { min: [-0.14, 0.642, -0.048], max: [-0.032, 0.985, 0.06] },
      { min: [0.032, 0.642, -0.048], max: [0.14, 0.985, 0.06] },
    ],
  },
  {
    id: 'patella',
    nameVi: 'Xương bánh chè',
    shortNameVi: 'Xương bánh chè',
    nameEn: 'Patella',
    group: 'lower',
    groupLabelVi: 'Xương chi dưới',
    boneTypeVi: 'Xương ngắn (xương vừng)',
    mainFunctionVi:
      'Bảo vệ mặt trước khớp gối và tăng lực đòn bẩy khi duỗi chân.',
    highlightFeatureVi:
      'Là xương vừng lớn nhất cơ thể nằm gọn trong gân cơ tứ đầu đùi, giúp giảm ma sát cho khớp gối.',
    hitPriority: 4,
    focusLocal: { x: 0, y: 0.618, z: 0.045 },
    focusDistanceM: 0.62,
    boxes: [
      { min: [-0.132, 0.585, 0.02], max: [-0.045, 0.65, 0.074] },
      { min: [0.045, 0.585, 0.02], max: [0.132, 0.65, 0.074] },
    ],
  },
  {
    id: 'lower-leg',
    nameVi: 'Xương chày & Xương mác (Cẳng chân)',
    shortNameVi: 'Xương chày & mác',
    nameEn: 'Tibia & Fibula',
    group: 'lower',
    groupLabelVi: 'Xương chi dưới',
    boneTypeVi: 'Xương dài',
    mainFunctionVi:
      'Xương chày chịu trọng lực chính; xương mác hỗ trợ bám cơ và giữ vững cổ chân.',
    highlightFeatureVi:
      'Xương chày to nằm phía trong gánh phần lớn tải trọng, còn xương mác mảnh nằm phía ngoài tạo mắt cá ngoài.',
    hitPriority: 2,
    focusLocal: { x: 0, y: 0.45, z: 0 },
    focusDistanceM: 0.86,
    boxes: [
      { min: [-0.135, 0.305, -0.062], max: [-0.032, 0.595, 0.045] },
      { min: [0.032, 0.305, -0.062], max: [0.135, 0.595, 0.045] },
    ],
  },
  {
    id: 'foot',
    nameVi: 'Xương cổ chân, bàn chân & ngón chân',
    shortNameVi: 'Xương bàn & ngón chân',
    nameEn: 'Tarsals, Metatarsals & Phalanges',
    group: 'lower',
    groupLabelVi: 'Xương chi dưới',
    boneTypeVi: 'Xương ngắn & dài nhỏ',
    mainFunctionVi:
      'Tạo vòm bàn chân đàn hồi, giữ thăng bằng và di chuyển vững vàng.',
    highlightFeatureVi:
      'Mỗi bàn chân có 26 xương xếp thành vòm cong đặc trưng chỉ có ở người giúp phân tán lực và bật nhảy êm ái.',
    hitPriority: 2,
    focusLocal: { x: 0, y: 0.265, z: 0.04 },
    focusDistanceM: 0.68,
    boxes: [
      { min: [-0.148, 0.22, -0.078], max: [-0.028, 0.305, 0.13] },
      { min: [0.028, 0.22, -0.078], max: [0.148, 0.305, 0.13] },
    ],
  },
];

export const MODERN_BONE_MAP: Record<string, ModernBoneInfo> =
  Object.fromEntries(MODERN_BONES.map((bone) => [bone.id, bone]));

export function getModernBoneInfo(
  boneId: string | null | undefined,
): ModernBoneInfo | null {
  if (!boneId) return null;
  return MODERN_BONE_MAP[boneId] ?? null;
}

export function filterModernBones(filter: ModernFilterId): ModernBoneInfo[] {
  if (filter === 'all') return MODERN_BONES;
  return MODERN_BONES.filter((bone) => bone.group === filter);
}

/**
 * Tìm xương gần nhất với một điểm tọa độ (x, y, z) trong không gian cục bộ `spinGroup`.
 * Dùng làm fallback nếu tia ray trúng bề mặt mesh nhưng hơi lệch hitbox nhỏ.
 */
export function findNearestModernBoneAtLocalPoint(
  x: number,
  y: number,
  z: number,
): ModernBoneInfo | null {
  // Bỏ qua vùng chân đế (y < 0.22) và trụ thép giữa (|x| < 0.024 && y < 0.985)
  if (y < 0.215) return null;
  if (Math.abs(x) < 0.024 && Math.abs(z) < 0.028 && y < 0.985) return null;

  let best: ModernBoneInfo | null = null;
  let bestScore = Infinity;

  for (const bone of MODERN_BONES) {
    for (const box of bone.boxes) {
      const dx = x < box.min[0] ? box.min[0] - x : x > box.max[0] ? x - box.max[0] : 0;
      const dy = y < box.min[1] ? box.min[1] - y : y > box.max[1] ? y - box.max[1] : 0;
      const dz = z < box.min[2] ? box.min[2] - z : z > box.max[2] ? z - box.max[2] : 0;
      const distSq = dx * dx + dy * dy + dz * dz;
      // Ưu tiên xương nhỏ (hitPriority cao hơn) khi điểm nằm đồng thời bên trong box
      const score = distSq - bone.hitPriority * 1e-6;
      if (score < bestScore) {
        bestScore = score;
        best = bone;
      }
    }
  }
  return best;
}
