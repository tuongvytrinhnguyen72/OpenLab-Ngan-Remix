/**
 * Logic thuần cho "Tự thiết kế Dụng cụ AI" (OpenLab 3D) — FIX 1–5 (2026-12-04).
 *
 * Không dùng React hay DOM, chỉ tính toán thuần túy để test được bằng tsx.
 * Mọi số đo hiển thị làm tròn tối đa 1 chữ số thập phân (Tran chốt).
 *
 * Mở rộng kiểu AssetDefinition bằng module augmentation (không sửa
 * src/nghiep-vu/kieu-du-lieu.ts vì file đó đang có thay đổi của agent khác):
 * dụng cụ AI lưu thêm nguyên lý hoạt động đã chọn.
 */
import type { AiEquipmentShapeFamily, AiGeneratedPartSpec } from '../dich-vu/tao-dung-cu-ai';
import type { AssetDefinition } from './kieu-du-lieu';

export type AiOperatingPrincipleId =
  | 'container'
  | 'meter'
  | 'circuit-connectable'
  | 'reaction-vessel'
  | 'static-model';

declare module './kieu-du-lieu' {
  interface AssetDefinition {
    /** Nguyên lý hoạt động người dùng đã chọn cho dụng cụ AI (FIX 5). */
    operatingPrinciple?: AiOperatingPrincipleId;
  }
}

// Dùng lại để tránh cảnh báo biến không dùng (augmentation ở trên cần kiểu này).
export type { AssetDefinition };

/* ------------------------------------------------------------------ */
/* FIX 1 — Làm tròn số đo (tối đa 1 chữ số thập phân)                 */
/* ------------------------------------------------------------------ */

/** Làm tròn tối đa 1 chữ số thập phân: 1.2000000476837158 → 1.2. */
export function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(value.toFixed(1));
}

/** Định dạng số đo cm với tối đa 1 chữ số thập phân ("15.0"). */
export function formatCm1(value: number): string {
  return round1(value).toFixed(1);
}

/* ------------------------------------------------------------------ */
/* FIX 1 — Chuẩn hóa phác thảo 2D: tổng chiều cao = chiều cao nhập,   */
/* Ø khối chính = Ø đã nhập (chỉ cho hình trụ).                        */
/* ------------------------------------------------------------------ */

const ROUND_SCALE = 1000;

function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * ROUND_SCALE) / ROUND_SCALE;
}

/** Khối chính = khối cao nhất (thân chính của dụng cụ). */
export function mainBodyPartIndex(parts: readonly AiGeneratedPartSpec[]): number {
  let best = 0;
  let bestH = -1;
  parts.forEach((part, idx) => {
    const h = part.relativeScale?.[1] ?? 0;
    if (h > bestH) {
      bestH = h;
      best = idx;
    }
  });
  return best;
}

/**
 * Chuẩn hóa các khối phác thảo:
 * - tổng relativeScale[1] = 1.000 → tổng chiều cao các khối = chiều cao đã nhập.
 * - với hình trụ: relativeScale[0] của khối chính = 1 → Ø khối chính = Ø đã nhập.
 * Phần dư do làm tròn 3 chữ số được cộng/trừ vào khối cao nhất.
 */
export function normalizeSketchParts<T extends AiGeneratedPartSpec>(
  parts: readonly T[],
  isCylinder: boolean,
): T[] {
  if (parts.length === 0) return [];
  const cloned = parts.map((part) => ({
    ...part,
    relativeScale: [...part.relativeScale] as [number, number, number],
    relativePos: [...part.relativePos] as [number, number, number],
  })) as T[];
  const minShare = 0.05;
  let sum = 0;
  cloned.forEach((part) => {
    part.relativeScale[1] = Math.max(minShare, part.relativeScale[1] || minShare);
    sum += part.relativeScale[1];
  });
  if (sum <= 0) {
    const equal = round3(1 / cloned.length);
    cloned.forEach((part) => {
      part.relativeScale[1] = equal;
    });
  } else {
    cloned.forEach((part) => {
      part.relativeScale[1] = round3(part.relativeScale[1] / sum);
    });
  }
  // Sửa phần dư do làm tròn để tổng đúng 1.000
  const roundedSum = cloned.reduce((acc, part) => acc + part.relativeScale[1], 0);
  const residual = round3(1 - roundedSum);
  if (residual !== 0) {
    const mainIdx = mainBodyPartIndex(cloned);
    cloned[mainIdx].relativeScale[1] = round3(
      Math.max(minShare, cloned[mainIdx].relativeScale[1] + residual),
    );
  }
  if (isCylinder) {
    const mainIdx = mainBodyPartIndex(cloned);
    cloned.forEach((part, idx) => {
      part.relativeScale[0] = round3(
        Math.min(1, Math.max(0.08, part.relativeScale[0] || 0.5)),
      );
    });
    cloned[mainIdx].relativeScale[0] = 1;
  }
  return cloned;
}

/** Chiều cao thực (cm) của từng khối = tỉ lệ × chiều cao đã nhập, làm tròn 1 dp. */
export function sketchBlockHeightsCm(
  parts: readonly AiGeneratedPartSpec[],
  totalHeightCm: number,
): number[] {
  return parts.map((part) => round1((part.relativeScale?.[1] ?? 0) * totalHeightCm));
}

/** Tổng chiều cao các khối (cm), làm tròn 1 dp. */
export function sketchTotalHeightCm(
  parts: readonly AiGeneratedPartSpec[],
  totalHeightCm: number,
): number {
  return round1(
    parts.reduce((acc, part) => acc + (part.relativeScale?.[1] ?? 0) * totalHeightCm, 0),
  );
}

/** Chênh lệch tổng chiều cao so với chiều cao đã nhập (cm, 1 dp). = 0 là đúng. */
export function sketchHeightMismatchCm(
  parts: readonly AiGeneratedPartSpec[],
  totalHeightCm: number,
): number {
  return round1(totalHeightCm - sketchTotalHeightCm(parts, totalHeightCm));
}

/**
 * Đổi chiều cao 1 khối bằng ô nhập, giữ nguyên tổng: các khối khác tự co/giãn
 * theo tỉ lệ để vừa tổng. Chiều cao mới bị chặn để mỗi khối còn lại ≥ 0.4 cm.
 */
export function redistributeBlockHeight<T extends AiGeneratedPartSpec>(
  parts: readonly T[],
  partIndex: number,
  newHeightCm: number,
  totalHeightCm: number,
): T[] {
  if (parts.length === 0) return [];
  const minOtherCm = 0.4;
  const maxNew = Math.max(0.4, totalHeightCm - minOtherCm * (parts.length - 1));
  const clampedNew = round1(Math.min(Math.max(0.4, newHeightCm), maxNew));
  const cloned = parts.map((part) => ({
    ...part,
    relativeScale: [...part.relativeScale] as [number, number, number],
    relativePos: [...part.relativePos] as [number, number, number],
  })) as T[];
  const targetShare = clampedNew / totalHeightCm;
  const remainingShare = 1 - targetShare;
  const otherTotal = cloned.reduce(
    (acc, part, idx) => (idx === partIndex ? acc : acc + (part.relativeScale[1] || 0)),
    0,
  );
  cloned.forEach((part, idx) => {
    if (idx === partIndex) {
      part.relativeScale[1] = round3(targetShare);
    } else if (otherTotal > 0) {
      part.relativeScale[1] = round3(
        ((part.relativeScale[1] || 0) / otherTotal) * remainingShare,
      );
    } else {
      part.relativeScale[1] = round3(remainingShare / (cloned.length - 1));
    }
  });
  // Sửa phần dư do làm tròn vào khối cao nhất trong các khối còn lại.
  const roundedSum = cloned.reduce((acc, part) => acc + part.relativeScale[1], 0);
  const residual = round3(1 - roundedSum);
  if (residual !== 0) {
    let adjustIdx = partIndex === 0 ? 1 : 0;
    let bestH = -1;
    cloned.forEach((part, idx) => {
      if (idx !== partIndex && part.relativeScale[1] > bestH) {
        bestH = part.relativeScale[1];
        adjustIdx = idx;
      }
    });
    cloned[adjustIdx].relativeScale[1] = round3(
      Math.max(0.05, cloned[adjustIdx].relativeScale[1] + residual),
    );
  }
  return cloned;
}

/** Đổi chiều rộng/Ø 1 khối (cm) theo tổng chiều rộng đã nhập. */
export function setBlockWidthCm<T extends AiGeneratedPartSpec>(
  parts: readonly T[],
  partIndex: number,
  newWidthCm: number,
  totalWidthCm: number,
): T[] {
  const cloned = parts.map((part) => ({
    ...part,
    relativeScale: [...part.relativeScale] as [number, number, number],
    relativePos: [...part.relativePos] as [number, number, number],
  })) as T[];
  const target = cloned[partIndex];
  if (!target) return cloned;
  target.relativeScale[0] = round3(
    Math.min(1.35, Math.max(0.08, newWidthCm / Math.max(0.1, totalWidthCm))),
  );
  return cloned;
}

/** Thêm khối mới rồi chia lại tổng chiều cao cho khớp chiều cao đã nhập. */
export function addSketchPart<T extends AiGeneratedPartSpec>(
  parts: readonly T[],
  newPart: T,
  isCylinder: boolean,
): T[] {
  return normalizeSketchParts([...parts, newPart], isCylinder);
}

/** Xóa khối rồi chia lại tổng chiều cao cho khớp chiều cao đã nhập. */
export function removeSketchPart<T extends AiGeneratedPartSpec>(
  parts: readonly T[],
  partIndex: number,
  isCylinder: boolean,
): T[] {
  return normalizeSketchParts(
    parts.filter((_, idx) => idx !== partIndex),
    isCylinder,
  );
}

/* ------------------------------------------------------------------ */
/* FIX 2 — Mẫu (Template): kích thước chuẩn tự điền + hình trụ         */
/* ------------------------------------------------------------------ */

export interface TemplateDefaultDimensions {
  heightCm: number;
  widthCm: number;
  depthCm: number;
  massG: number;
  /** Dung tích ml; null = dụng cụ không đựng chất lỏng. */
  capacityMl: number | null;
}

/**
 * Kích thước chuẩn thường gặp theo từng mẫu (SGK / dụng cụ thật).
 * Ống đong 100 ml chuẩn: cao 15 cm, Ø 4 cm — đúng ví dụ Tran đã thử.
 */
export const TEMPLATE_DEFAULT_DIMENSIONS: Partial<
  Record<AiEquipmentShapeFamily, TemplateDefaultDimensions>
> = {
  'graduated-glassware': { heightCm: 15, widthCm: 4, depthCm: 4, massG: 50, capacityMl: 100 },
  'test-tube': { heightCm: 15, widthCm: 1.6, depthCm: 1.6, massG: 20, capacityMl: 20 },
  'conical-flask': { heightCm: 13, widthCm: 8, depthCm: 8, massG: 120, capacityMl: 250 },
  'alcohol-burner': { heightCm: 9, widthCm: 7, depthCm: 7, massG: 150, capacityMl: 150 },
  'analog-ammeter-voltmeter': { heightCm: 15, widthCm: 12, depthCm: 5, massG: 300, capacityMl: null },
  'digital-multimeter': { heightCm: 18, widthCm: 9, depthCm: 4, massG: 350, capacityMl: null },
  'spring-dynamometer': { heightCm: 25, widthCm: 3, depthCm: 3, massG: 80, capacityMl: null },
  'thermometer': { heightCm: 30, widthCm: 1, depthCm: 1, massG: 30, capacityMl: null },
  'electronic-balance': { heightCm: 10, widthCm: 25, depthCm: 20, massG: 2000, capacityMl: null },
  'optical-lens': { heightCm: 10, widthCm: 10, depthCm: 2, massG: 100, capacityMl: null },
  'microscope-biology': { heightCm: 35, widthCm: 18, depthCm: 20, massG: 3000, capacityMl: null },
  'rheostat': { heightCm: 8, widthCm: 22, depthCm: 6, massG: 400, capacityMl: null },
  'permanent-magnet': { heightCm: 5, widthCm: 18, depthCm: 3, massG: 250, capacityMl: null },
  'magnetic-compass': { heightCm: 6, widthCm: 6, depthCm: 2, massG: 60, capacityMl: null },
};

export function getTemplateDefaults(
  templateId: AiEquipmentShapeFamily | null | undefined,
): TemplateDefaultDimensions | null {
  if (!templateId) return null;
  return TEMPLATE_DEFAULT_DIMENSIONS[templateId] ?? null;
}

/** Các mẫu có thân hình trụ tròn (ống đong, ống nghiệm, bình nón, đèn cồn...). */
export const CYLINDRICAL_TEMPLATE_IDS: readonly AiEquipmentShapeFamily[] = [
  'graduated-glassware',
  'test-tube',
  'conical-flask',
  'alcohol-burner',
];

export function isCylindricalTemplateId(
  templateId: AiEquipmentShapeFamily | string | null | undefined,
): boolean {
  if (!templateId) return false;
  return (CYLINDRICAL_TEMPLATE_IDS as readonly string[]).includes(templateId);
}

/* ------------------------------------------------------------------ */
/* FIX 2 — Kiểm tra dữ liệu trước khi chạy AI + cảnh báo trùng tên     */
/* ------------------------------------------------------------------ */

export interface DesignerInputForValidation {
  nameVi: string;
  category: string;
  heightCm: number;
  widthCm: number;
  depthCm: number;
  isCylinder: boolean;
}

/** Lỗi tiếng Việt rõ ràng, hiện dưới nút chạy AI khi dữ liệu chưa đủ. */
export function validateDesignerInput(input: DesignerInputForValidation): string[] {
  const errors: string[] = [];
  if (!input.nameVi.trim()) {
    errors.push('Chưa nhập tên dụng cụ.');
  }
  if (!input.category.trim()) {
    errors.push('Chưa chọn nhóm dụng cụ.');
  }
  if (!(input.heightCm > 0)) {
    errors.push('Chiều cao phải lớn hơn 0 cm.');
  }
  if (!(input.widthCm > 0)) {
    errors.push(
      input.isCylinder
        ? 'Đường kính Ø phải lớn hơn 0 cm.'
        : 'Chiều rộng phải lớn hơn 0 cm.',
    );
  }
  if (!input.isCylinder && !(input.depthCm > 0)) {
    errors.push('Chiều sâu phải lớn hơn 0 cm.');
  }
  return errors;
}

function stripVietnameseDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function normalizeEquipmentName(text: string): string {
  return stripVietnameseDiacritics(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export interface DuplicateNameMatch {
  kind: 'exact' | 'near';
  existingName: string;
}

/**
 * Cảnh báo nhẹ khi tên mới trùng hoặc gần trùng tên đã có trong kho.
 * exact: giống hệt (không phân biệt hoa/thường, khoảng trắng).
 * near: giống sau khi bỏ dấu, hoặc 1 tên chứa tên còn lại.
 */
export function findDuplicateEquipmentName(
  nameVi: string,
  existingNames: readonly string[],
): DuplicateNameMatch | null {
  const cleaned = nameVi.trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  for (const existing of existingNames) {
    if (existing.trim().toLowerCase() === lower) {
      return { kind: 'exact', existingName: existing };
    }
  }
  const normalized = normalizeEquipmentName(cleaned);
  if (!normalized) return null;
  for (const existing of existingNames) {
    const existingNormalized = normalizeEquipmentName(existing);
    if (!existingNormalized) continue;
    if (existingNormalized === normalized) {
      return { kind: 'near', existingName: existing };
    }
    if (
      normalized.length >= 4 &&
      existingNormalized.length >= 4 &&
      (existingNormalized.includes(normalized) || normalized.includes(existingNormalized))
    ) {
      return { kind: 'near', existingName: existing };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* FIX 4 — Gợi ý hỏi đáp theo đúng loại dụng cụ đang thiết kế         */
/* ------------------------------------------------------------------ */

const QA_SUGGESTIONS_BY_TEMPLATE: Partial<
  Record<AiEquipmentShapeFamily, string[]>
> = {
  'graduated-glassware': [
    'Đây là Ống đong thủy tinh hình trụ tròn, có vạch chia độ theo ml, miệng rót và chân đế, cao 15 cm, đường kính 4 cm, dung tích 100 ml',
    'Đây là Cốc đong thủy tinh hình trụ, có vạch ml và mỏ rót, cao 12 cm, đường kính 7 cm, dung tích 250 ml',
  ],
  'test-tube': [
    'Đây là Ống nghiệm thủy tinh, đáy tròn, miệng hở, cao 15 cm, đường kính 1,6 cm, dùng để đựng ít chất lỏng khi làm phản ứng',
  ],
  'conical-flask': [
    'Đây là Bình nón (bình tam giác) cổ hẹp, đáy rộng, cao 13 cm, đường kính đáy 8 cm, dung tích 250 ml, dùng để đựng dung dịch và lắc đều khi chuẩn độ',
  ],
  'alcohol-burner': [
    'Đây là Đèn cồn thủy tinh có bầu chứa cồn, bấc và nắp chụp, cao 9 cm, đường kính 7 cm, dùng để đun nóng khi làm thí nghiệm',
  ],
  'analog-ammeter-voltmeter': [
    'Đây là Ampe kế vỏ hộp chữ nhật bo góc, mặt chia độ kim chỉ và chốt cắm (+/-), cao 15 cm, rộng 12 cm',
    'Đây là Vôn kế vỏ hộp chữ nhật, mặt chia độ kim chỉ và chốt cắm (+/-), cao 15 cm, rộng 12 cm',
  ],
  'digital-multimeter': [
    'Đây là Đồng hồ vạn năng số có màn hình hiển thị số, núm xoay chọn thang đo và 2 que đo đỏ/đen, cao 18 cm, rộng 9 cm',
  ],
  'spring-dynamometer': [
    'Đây là Lực kế lò xo hình trụ, có thang đo lực (N), móc treo phía trên và móc kéo phía dưới, cao 25 cm',
  ],
  'thermometer': [
    'Đây là Nhiệt kế thủy tinh hình trụ dài, có bầu chứa chất lỏng và vạch chia độ theo °C, cao 30 cm',
  ],
  'electronic-balance': [
    'Đây là Cân điện tử có mặt đĩa cân tròn và màn hình số hiển thị khối lượng (g), cao 10 cm, rộng 25 cm',
  ],
  'rheostat': [
    'Đây là Biến trở con chạy có cuộn dây hợp kim trên ống sứ và thanh trượt phía trên, cao 8 cm, rộng 22 cm',
  ],
  'permanent-magnet': [
    'Đây là Thanh nam châm vĩnh cửu hình hộp chữ nhật, chia 2 cực Bắc (N - màu đỏ) và Nam (S - màu xanh), dài 18 cm, cao 5 cm',
  ],
  'magnetic-compass': [
    'Đây là La bàn có kim chỉ hướng Bắc - Nam quay tự do trong hộp tròn, đường kính 6 cm',
  ],
  'optical-lens': [
    'Đây là Thấu kính hội tụ bằng thủy tinh trong, viền tròn, đường kính 10 cm, tiêu cự 10 cm',
  ],
  'microscope-biology': [
    'Đây là Kính hiển vi quang học có thị kính, vật kính, bàn đặt mẫu và gương/đèn chiếu sáng, cao 35 cm',
  ],
};

const QA_SUGGESTIONS_GENERIC: string[] = [
  'Đây là dụng cụ hình trụ tròn, thân trong suốt, có vạch chia độ, cao 15 cm, đường kính 4 cm',
  'Đây là dụng cụ hình hộp chữ nhật, có mặt hiển thị và nút điều chỉnh, cao 15 cm, rộng 12 cm',
];

/** Gợi ý trả lời nhanh theo đúng loại dụng cụ đang thiết kế. */
export function getQaSuggestions(
  templateId: AiEquipmentShapeFamily | string | null | undefined,
  equipmentName: string,
): string[] {
  const name = (equipmentName || '').trim();
  const byTemplate = templateId
    ? QA_SUGGESTIONS_BY_TEMPLATE[templateId as AiEquipmentShapeFamily]
    : undefined;
  if (byTemplate && byTemplate.length > 0) return [...byTemplate];
  if (name) {
    return [
      `Đây là ${name}, mô tả hình dáng, kích thước và cách dùng thật ngắn gọn để AI vẽ đúng`,
      ...QA_SUGGESTIONS_GENERIC,
    ];
  }
  return [...QA_SUGGESTIONS_GENERIC];
}

/** Dòng trạng thái khi người dùng bỏ qua bước hỏi đáp (FIX 4). */
export const QA_SKIPPED_STATUS_VI = 'Đã bỏ qua bước hỏi đáp';

/* ------------------------------------------------------------------ */
/* FIX 5 — Nguyên lý hoạt động                                        */
/* ------------------------------------------------------------------ */

export interface OperatingPrincipleDefinition {
  id: AiOperatingPrincipleId;
  labelVi: string;
  descriptionVi: string;
}

export const OPERATING_PRINCIPLES: OperatingPrincipleDefinition[] = [
  {
    id: 'container',
    labelVi: 'Dụng cụ chứa',
    descriptionVi: 'Đựng được chất lỏng, rót được và hiện mức chất lỏng.',
  },
  {
    id: 'meter',
    labelVi: 'Đồng hồ đo',
    descriptionVi: 'Kim chỉ (hoặc số) nhích theo giá trị đo được.',
  },
  {
    id: 'circuit-connectable',
    labelVi: 'Nối mạch được',
    descriptionVi: 'Có đầu nối để cắm dây mạch điện vào dùng thật.',
  },
  {
    id: 'reaction-vessel',
    labelVi: 'Bình phản ứng',
    descriptionVi: 'Đựng được hóa chất và tham gia phản ứng hóa học.',
  },
  {
    id: 'static-model',
    labelVi: 'Chỉ để xem hình dáng (mô hình tĩnh)',
    descriptionVi: 'Không có hành vi thật — chỉ xem hình dáng, chưa dùng được như thật.',
  },
];

/** Nhãn cảnh báo bắt buộc hiện ở thư viện + bảng chi tiết khi chọn mô hình tĩnh. */
export const STATIC_MODEL_WARNING_VI =
  'Chỉ để xem hình dáng — chưa dùng được như thật';

export function getOperatingPrincipleLabelVi(
  principleId: AiOperatingPrincipleId | null | undefined,
): string {
  if (!principleId) return '';
  return (
    OPERATING_PRINCIPLES.find((item) => item.id === principleId)?.labelVi ?? ''
  );
}

/**
 * Nguyên lý nào gắn được hành vi thật vào từng họ hình dáng.
 * Chỉ dùng hành vi đã có sẵn trong app; họ nào không gắn được thì chỉ còn
 * "mô hình tĩnh" — không để dụng cụ trông dùng được mà thật ra không làm gì.
 */
export function getCompatiblePrinciples(
  shapeFamily: AiEquipmentShapeFamily | string | null | undefined,
): AiOperatingPrincipleId[] {
  switch (shapeFamily) {
    case 'graduated-glassware':
      return ['container', 'reaction-vessel', 'static-model'];
    case 'test-tube':
    case 'conical-flask':
      return ['container', 'reaction-vessel', 'static-model'];
    case 'alcohol-burner':
      // Đèn cồn KHÔNG phải bình chứa để rót: điều khiển của nó là nhiệt độ
      // ngọn lửa (temperatureC). Ép thành "Dụng cụ chứa" sẽ đổi stateKey
      // thành liquidLevelMl trong khi mô hình 3D vẫn đọc temperatureC —
      // thanh trượt không còn tác dụng, lửa cháy theo mức chất lỏng, và
      // logic rót còn cho nghiêng đèn đang cháy để rót cồn ra ngoài.
      // Đèn cồn chỉ còn "mô hình tĩnh" (hành vi đốt nóng vẫn chạy qua
      // điều khiển nhiệt độ như trước, cờ tĩnh chỉ là nhãn hiển thị).
      return ['static-model'];
    case 'analog-ammeter-voltmeter':
    case 'digital-multimeter':
      return ['meter', 'circuit-connectable', 'static-model'];
    case 'rheostat':
      return ['circuit-connectable', 'static-model'];
    case 'spring-dynamometer':
    case 'thermometer':
    case 'electronic-balance':
      return ['meter', 'static-model'];
    default:
      return ['static-model'];
  }
}

/**
 * Chốt nguyên lý cho 1 hình dáng: nếu nguyên lý yêu cầu gắn được thì giữ,
 * không gắn được thì rơi về "mô hình tĩnh" kèm nhãn rõ ràng.
 */
export function resolveOperatingPrinciple(
  shapeFamily: AiEquipmentShapeFamily | string | null | undefined,
  requestedId: AiOperatingPrincipleId | null | undefined,
): AiOperatingPrincipleId {
  const compatible = getCompatiblePrinciples(shapeFamily);
  if (requestedId && compatible.includes(requestedId)) return requestedId;
  return 'static-model';
}

export interface PrincipleBehaviorFlags {
  canHoldLiquid: boolean;
  canConnectCircuit: boolean;
  isStaticModel: boolean;
  /** Số đầu nối vẽ trong mô hình 3D; undefined = giữ nguyên như AI đã vẽ. */
  terminalCount?: number;
}

/** Cờ hành vi thật gắn theo nguyên lý (đi vào moduleControls của dụng cụ). */
export function getPrincipleBehaviorFlags(
  principleId: AiOperatingPrincipleId,
): PrincipleBehaviorFlags {
  switch (principleId) {
    case 'container':
    case 'reaction-vessel':
      return {
        canHoldLiquid: true,
        canConnectCircuit: false,
        isStaticModel: false,
        terminalCount: 0,
      };
    case 'circuit-connectable':
      return {
        canHoldLiquid: false,
        canConnectCircuit: true,
        isStaticModel: false,
        terminalCount: 3,
      };
    case 'meter':
      return {
        canHoldLiquid: false,
        canConnectCircuit: false,
        isStaticModel: false,
        terminalCount: 3,
      };
    case 'static-model':
    default:
      return {
        canHoldLiquid: false,
        canConnectCircuit: false,
        isStaticModel: true,
      };
  }
}

/**
 * Áp nguyên lý vào moduleControls của dụng cụ AI:
 * - container / reaction-vessel (đồ thủy tinh): ép điều khiển mức chất lỏng
 *   (liquidLevelMl) để rót/đựng được thật trong phòng thí nghiệm.
 * - circuit-connectable: có đầu nối + terminalCount = 3.
 * - static-model: tắt mọi hành vi, gắn cờ mô hình tĩnh.
 */
export function applyPrincipleToModuleControls<
  T extends {
    stateKey: string;
    label: string;
    unit: string;
    min: number;
    max: number;
    step: number;
    defaultValue: number;
    canHoldLiquid?: boolean;
    canConnectCircuit?: boolean;
    isStaticModel?: boolean;
  },
>(
  controls: T,
  principleId: AiOperatingPrincipleId | null | undefined,
  shapeFamily: AiEquipmentShapeFamily | string | null | undefined,
  capacityMl: number | null,
): T & { terminalCount?: number } {
  // Chưa chọn nguyên lý (đang xem trước phác thảo): giữ nguyên hành vi cũ
  // của bộ tổng hợp, chưa ép gì cả. Chỉ khi đã chọn mới áp nguyên lý.
  if (!principleId) {
    return { ...controls };
  }
  const resolved = resolveOperatingPrinciple(shapeFamily, principleId);
  const flags = getPrincipleBehaviorFlags(resolved);
  if (resolved === 'container' || resolved === 'reaction-vessel') {
    const maxMl = capacityMl && capacityMl > 0 ? capacityMl : 100;
    return {
      ...controls,
      stateKey: 'liquidLevelMl',
      label: 'Thể tích chất lỏng V',
      unit: 'ml',
      min: 0,
      max: maxMl,
      step: Math.max(1, Math.round(maxMl / 50)),
      defaultValue: Math.round(maxMl * 0.5),
      canHoldLiquid: true,
      canConnectCircuit: false,
      isStaticModel: false,
      terminalCount: 0,
    };
  }
  if (resolved === 'circuit-connectable') {
    return {
      ...controls,
      canHoldLiquid: false,
      canConnectCircuit: true,
      isStaticModel: false,
      terminalCount: 3,
    };
  }
  if (resolved === 'meter') {
    // Đồng hồ đo thật phải được nối dây vào mạch mới đo được: với họ
    // điện (ampe kế / vôn kế / vạn năng số), nguyên lý "Đồng hồ đo" cũng
    // bật nối mạch (cọc cắm + tham gia bộ giải mạch) chứ không chỉ quay
    // kim theo thanh trượt. Các họ đo khác (nhiệt kế, lực kế, cân) không
    // có cọc mạch nên giữ nguyên điều khiển cũ.
    const isElectricalFamily =
      shapeFamily === 'analog-ammeter-voltmeter' ||
      shapeFamily === 'digital-multimeter';
    if (isElectricalFamily) {
      return {
        ...controls,
        canHoldLiquid: false,
        canConnectCircuit: true,
        isStaticModel: false,
        terminalCount: 3,
      };
    }
  }
  if (resolved === 'static-model') {
    return {
      ...controls,
      canHoldLiquid: false,
      canConnectCircuit: false,
      isStaticModel: true,
    };
  }
  return {
    ...controls,
    canHoldLiquid: flags.canHoldLiquid,
    canConnectCircuit: flags.canConnectCircuit,
    isStaticModel: flags.isStaticModel,
    terminalCount: flags.terminalCount,
  };
}

/** Kiểm tra trước khi lưu: bắt buộc phải chọn nguyên lý (FIX 5). */
export function validateBeforeSave(
  principleId: AiOperatingPrincipleId | null | undefined,
): string[] {
  if (!principleId) {
    return ['Chưa chọn nguyên lý hoạt động. Hãy chọn 1 nguyên lý trước khi lưu vào kho.'];
  }
  return [];
}

/* ------------------------------------------------------------------ */
/* FIX 3 — Hình minh họa theo họ hình dáng (sửa ảnh Fallback SVG      */
/* đang hiện nhầm đồng hồ đo cho mọi dụng cụ AI)                       */
/* ------------------------------------------------------------------ */

/**
 * SVG minh họa cấu tạo theo đúng họ hình dáng (viewBox 80x80).
 * Dùng cho template "real-photo" (Minh họa cấu tạo — Fallback SVG) của
 * module .HTML, thay cho icon đồng hồ đo dùng chung trước đây.
 */
export function buildShapeIllustrationSvg(
  shapeFamily: AiEquipmentShapeFamily | string | null | undefined,
  primaryHex: string,
  secondaryHex: string,
): string {
  const primary = primaryHex || '#38BDF8';
  const secondary = secondaryHex || '#0EA5E9';
  const glass = '#BAE6FD';
  const liquid = '#0284C7';
  const outline = '#0C4A6E';
  const common = `xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"`;
  switch (shapeFamily) {
    case 'graduated-glassware':
      return `<svg ${common}><rect x="28" y="8" width="24" height="56" rx="3" fill="${glass}" fill-opacity="0.55" stroke="${outline}" stroke-width="2"/><rect x="30" y="34" width="20" height="28" fill="${liquid}" fill-opacity="0.75"/><rect x="24" y="64" width="32" height="5" rx="2" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><line x1="34" y1="16" x2="42" y2="16" stroke="${outline}" stroke-width="1.6"/><line x1="34" y1="24" x2="42" y2="24" stroke="${outline}" stroke-width="1.6"/><line x1="34" y1="32" x2="42" y2="32" stroke="${outline}" stroke-width="1.6"/><line x1="34" y1="40" x2="42" y2="40" stroke="${outline}" stroke-width="1.6"/><line x1="34" y1="48" x2="42" y2="48" stroke="${outline}" stroke-width="1.6"/><text x="40" y="76" text-anchor="middle" font-size="7" fill="${outline}">Ống đong</text></svg>`;
    case 'test-tube':
      return `<svg ${common}><rect x="32" y="10" width="16" height="52" rx="8" fill="${glass}" fill-opacity="0.55" stroke="${outline}" stroke-width="2"/><rect x="34" y="36" width="12" height="24" rx="6" fill="${liquid}" fill-opacity="0.75"/><rect x="30" y="8" width="20" height="4" rx="2" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><text x="40" y="76" text-anchor="middle" font-size="7" fill="${outline}">Ống nghiệm</text></svg>`;
    case 'conical-flask':
      return `<svg ${common}><path d="M34 8 h12 v14 L58 56 a4 4 0 0 1 -4 5 H26 a4 4 0 0 1 -4 -5 L34 22 Z" fill="${glass}" fill-opacity="0.55" stroke="${outline}" stroke-width="2"/><path d="M26 44 h28 l4 12 a4 4 0 0 1 -4 5 H26 a4 4 0 0 1 -4 -5 Z" fill="${liquid}" fill-opacity="0.75"/><rect x="32" y="6" width="16" height="4" rx="2" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><text x="40" y="76" text-anchor="middle" font-size="7" fill="${outline}">Bình nón</text></svg>`;
    case 'alcohol-burner':
      return `<svg ${common}><circle cx="40" cy="52" r="16" fill="${glass}" fill-opacity="0.55" stroke="${outline}" stroke-width="2"/><rect x="37" y="28" width="6" height="12" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><path d="M40 28 c-3 -6 3 -8 0 -14 c3 6 -3 8 0 14" fill="#F59E0B" stroke="#B45309" stroke-width="1"/><rect x="24" y="66" width="32" height="4" rx="2" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><text x="40" y="78" text-anchor="middle" font-size="7" fill="${outline}">Đèn cồn</text></svg>`;
    case 'analog-ammeter-voltmeter':
    case 'digital-multimeter':
      return `<svg ${common}><rect x="18" y="14" width="44" height="52" rx="6" fill="${primary}" fill-opacity="0.85" stroke="${outline}" stroke-width="2"/><rect x="24" y="20" width="32" height="18" rx="3" fill="#FFFFFF" stroke="${outline}" stroke-width="1.5"/><line x1="40" y1="36" x2="50" y2="24" stroke="#DC2626" stroke-width="2"/><circle cx="40" cy="36" r="2.5" fill="${outline}"/><rect x="26" y="46" width="10" height="8" rx="2" fill="#FFFFFF" stroke="${outline}" stroke-width="1.2"/><rect x="44" y="46" width="10" height="8" rx="2" fill="#FFFFFF" stroke="${outline}" stroke-width="1.2"/><text x="40" y="76" text-anchor="middle" font-size="7" fill="${outline}">Đồng hồ đo</text></svg>`;
    case 'spring-dynamometer':
      return `<svg ${common}><rect x="32" y="10" width="16" height="46" rx="8" fill="${glass}" fill-opacity="0.55" stroke="${outline}" stroke-width="2"/><path d="M36 18 h8 M36 24 h8 M36 30 h8 M36 36 h8" stroke="#DC2626" stroke-width="1.8"/><circle cx="40" cy="8" r="3" fill="none" stroke="${outline}" stroke-width="1.8"/><rect x="36" y="56" width="8" height="8" rx="2" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><text x="40" y="76" text-anchor="middle" font-size="7" fill="${outline}">Lực kế</text></svg>`;
    case 'thermometer':
      return `<svg ${common}><rect x="36" y="8" width="8" height="44" rx="4" fill="${glass}" fill-opacity="0.55" stroke="${outline}" stroke-width="2"/><rect x="38" y="22" width="4" height="28" fill="#DC2626"/><circle cx="40" cy="56" r="9" fill="#DC2626" stroke="${outline}" stroke-width="2"/><text x="40" y="76" text-anchor="middle" font-size="7" fill="${outline}">Nhiệt kế</text></svg>`;
    case 'electronic-balance':
      return `<svg ${common}><rect x="16" y="48" width="48" height="16" rx="4" fill="${primary}" fill-opacity="0.85" stroke="${outline}" stroke-width="2"/><ellipse cx="40" cy="46" rx="18" ry="5" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><rect x="24" y="54" width="32" height="6" rx="2" fill="#FFFFFF" stroke="${outline}" stroke-width="1.2"/><text x="40" y="76" text-anchor="middle" font-size="7" fill="${outline}">Cân điện tử</text></svg>`;
    case 'rheostat':
      return `<svg ${common}><rect x="14" y="44" width="52" height="16" rx="4" fill="${secondary}" stroke="${outline}" stroke-width="2"/><path d="M20 52 h40" stroke="#FFFFFF" stroke-width="2"/><rect x="36" y="34" width="8" height="12" rx="2" fill="${primary}" stroke="${outline}" stroke-width="1.5"/><circle cx="20" cy="64" r="3" fill="none" stroke="${outline}" stroke-width="1.8"/><circle cx="60" cy="64" r="3" fill="none" stroke="${outline}" stroke-width="1.8"/><text x="40" y="78" text-anchor="middle" font-size="7" fill="${outline}">Biến trở</text></svg>`;
    case 'permanent-magnet':
      return `<svg ${common}><rect x="14" y="30" width="52" height="18" rx="4" fill="#DC2626" stroke="${outline}" stroke-width="2"/><rect x="14" y="30" width="26" height="18" fill="#2563EB" stroke="${outline}" stroke-width="2"/><text x="27" y="43" text-anchor="middle" font-size="11" font-weight="bold" fill="#FFFFFF">N</text><text x="53" y="43" text-anchor="middle" font-size="11" font-weight="bold" fill="#FFFFFF">S</text><text x="40" y="66" text-anchor="middle" font-size="7" fill="${outline}">Nam châm</text></svg>`;
    case 'optical-lens':
      return `<svg ${common}><ellipse cx="40" cy="36" rx="10" ry="24" fill="${glass}" fill-opacity="0.6" stroke="${outline}" stroke-width="2"/><line x1="10" y1="36" x2="70" y2="36" stroke="${outline}" stroke-width="1.4" stroke-dasharray="4 3"/><line x1="40" y1="8" x2="40" y2="64" stroke="${outline}" stroke-width="1.2"/><text x="40" y="76" text-anchor="middle" font-size="7" fill="${outline}">Thấu kính</text></svg>`;
    case 'microscope-biology':
      return `<svg ${common}><rect x="22" y="62" width="36" height="6" rx="3" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><rect x="36" y="30" width="8" height="32" fill="${primary}" stroke="${outline}" stroke-width="1.5"/><rect x="30" y="18" width="20" height="14" rx="3" fill="${primary}" stroke="${outline}" stroke-width="1.5"/><circle cx="40" cy="14" r="4" fill="${glass}" stroke="${outline}" stroke-width="1.5"/><rect x="28" y="52" width="24" height="4" rx="2" fill="${secondary}" stroke="${outline}" stroke-width="1.5"/><text x="40" y="78" text-anchor="middle" font-size="7" fill="${outline}">Kính hiển vi</text></svg>`;
    default:
      return `<svg ${common}><rect x="20" y="16" width="40" height="44" rx="6" fill="${primary}" fill-opacity="0.85" stroke="${outline}" stroke-width="2"/><rect x="28" y="24" width="24" height="14" rx="3" fill="#FFFFFF" stroke="${outline}" stroke-width="1.5"/><rect x="28" y="44" width="24" height="6" rx="2" fill="${secondary}" stroke="${outline}" stroke-width="1.2"/><text x="40" y="72" text-anchor="middle" font-size="7" fill="${outline}">Dụng cụ</text></svg>`;
  }
}
