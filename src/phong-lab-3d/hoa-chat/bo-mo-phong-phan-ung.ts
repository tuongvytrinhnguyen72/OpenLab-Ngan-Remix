/**
 * reactionSimulator.ts — Mô phỏng 12 phản ứng trong ống nghiệm / bình chứa
 * của OpenLab 3D (Vy OpenLab 3D).
 *
 * Module thuần logic (không import three.js): quyết định phản ứng nào xảy ra
 * từ chất rắn + chất lỏng trong bình + có đang đun nóng hay không, và mô tả
 * hiện tượng quan sát được để cả App (state), thẻ Kết Quả (React) và
 * viewport 3D (bọt khí, đổi màu, khói, chớp sáng) dùng chung một nguồn.
 *
 * NGUỒN DỮ LIỆU: các phương trình đã có sẵn trong hoachatData.ts
 * (Zn+2HCl, CaCO3+2HCl, Zn+CuSO4) + đặc tả Tran duyệt ngày 2026-12-02
 * (Zn+Br2, Zn+S khi đun nóng) + lọ H₂SO₄ 1 M (Zn+H₂SO₄, CaCO₃+H₂SO₄)
 * + lọ NaOH rắn 500 g (NaOH+H₂O/CuSO₄/HCl/H₂SO₄/Br₂). KHÔNG bịa thêm
 * phản ứng.
 *
 * CÁC CẶP KHÁC ĐÃ KIỂM TRA trong hoachatData.ts nhưng KHÔNG bổ sung vì
 * thiếu chất hoặc thiếu điều kiện trong dự án:
 *  - Fe + CuSO4 → FeSO4 + Cu: không có lọ Fe trong dự án (chỉ có 6 lọ
 *    Zn, S, CaCO3, CuSO4, Br2, HCl) nên không thể thực hiện.
 *  - CaCO3 —(t°)→ CaO + CO2: cần ~900 °C; đèn cồn trong app chỉ ~100 °C
 *    nên không thể nhiệt phân đá vôi trong ống nghiệm.
 *  - S + O2 —(t°)→ SO2, Br2 + KI, Br2 + alkene: cần O2 / KI / alkene,
 *    đều không có trong dự án.
 *  - NaOH (rắn) + AgNO3 → Ag2O↓ nâu đen (AgOH không bền): ĐÃ BỔ SUNG
 *    (R22 — Tran quyết 2026-12-03 23:21: làm luôn, sát thực tế, đúng
 *    tính chất hóa học; mesh kết tủa nâu Ag2O trong HoachatBottles3D).
 */

export type TubeReactionId =
  | 'none'
  | 'zn-hcl'
  | 'zn-h2so4'
  | 'caco3-hcl'
  | 'caco3-h2so4'
  | 'zn-cuso4'
  | 'zn-br2'
  | 'zn-s-heated'
  | 'naoh-water'
  | 'naoh-cuso4'
  | 'naoh-hcl'
  | 'naoh-h2so4'
  | 'naoh-br2'
  | 'naoh-agno3'
  | 'cu-agno3'
  | 'fe-agno3'
  | 'nacl-water'
  | 'fecl3-water';

export type TubeSolidId =
  | 'zn'
  | 's'
  | 'caco3'
  | 'naoh'
  | 'p'
  | 'cu'
  | 'fe'
  | 'ag'
  | 'agcl'
  | 'cuoh2'
  | 'caso4'
  | 'zns'
  | 'nacl'
  | 'fecl3'
  | 'feoh3'
  | 'cuo'
  | 'none';
export type TubeLiquidId =
  | 'water'
  | 'hcl'
  | 'h2so4'
  | 'cuso4'
  | 'br2'
  | 'agno3'
  | 'naoh'
  | 'cu-no3-2'
  | 'fe-no3-2'
  | 'hno3'
  | 'fecl3'
  | 'h3po4'
  | undefined;

export interface TubeReactionSpec {
  id: Exclude<TubeReactionId, 'none'>;
  /** Phương trình cân bằng, dùng ký tự chỉ số dưới Unicode để hiển thị. */
  equation: string;
  /** Tên gọi ngắn gọn, tiếng Việt. */
  nameVi: string;
  /** Hiện tượng quan sát được, tiếng Việt. */
  observations: string[];
  /** 'tỏa nhiệt' | 'thu nhiệt' | 'không đổi rõ rệt' */
  thermal: 'tỏa nhiệt' | 'thu nhiệt' | 'không đổi rõ rệt';
  tempStartC: number;
  tempEndC: number;
  /** Loại bọt khí sinh ra. */
  gas: 'none' | 'h2' | 'co2';
  /** Tốc độ sủi bọt tương đối (1 = vừa, >1 = mạnh hơn). */
  bubbleRate: number;
  /** Thời gian mô phỏng một lần phản ứng (giây). */
  durationSec: number;
  /** Màu dung dịch lúc bắt đầu → lúc kết thúc (hex). */
  liquidFromHex: number;
  liquidToHex: number;
  /** Chất rắn cuối cùng còn lại trong bình. */
  solidEnd: 'zn-nho-dan' | 'tan-het' | 'dong-do-bam-day' | 'zns-trang-xam' | 'caso4-trang-duc' | 'ag2o-nau-den' | 'bac-trang-bam-day' | 'khong-doi';
  /** Lớp bọt trắng mỏng trên mặt thoáng (CaCO3 + HCl). */
  foam: boolean;
  /** Bùng cháy sáng chói + pointLight lóe sáng (Zn + S khi đun). */
  flash: boolean;
  /** Khói trắng nhẹ bay lên miệng ống (Zn + S khi đun). */
  smoke: boolean;
  /** Chỉ xảy ra khi đun nóng trên đèn cồn đang cháy. */
  requiresHeating: boolean;
}

export const TUBE_REACTIONS: Record<Exclude<TubeReactionId, 'none'>, TubeReactionSpec> = {
  'zn-hcl': {
    id: 'zn-hcl',
    equation: 'Zn + 2HCl → ZnCl₂ + H₂↑',
    nameVi: 'Kẽm tác dụng với dung dịch hydrochloric acid',
    observations: [
      'Viên kẽm xám bạc nhỏ dần rồi tan hết',
      'Sủi nhiều bọt khí không màu (H₂) từ bề mặt kẽm',
      'Dung dịch vẫn trong suốt, không màu',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 34,
    gas: 'h2',
    bubbleRate: 1,
    durationSec: 8,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'zn-nho-dan',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'zn-h2so4': {
    id: 'zn-h2so4',
    equation: 'Zn + H₂SO₄ → ZnSO₄ + H₂↑',
    nameVi: 'Kẽm tác dụng với dung dịch sulfuric acid loãng',
    observations: [
      'Viên kẽm xám bạc nhỏ dần rồi tan hết',
      'Sủi nhiều bọt khí không màu (H₂) liên tục từ bề mặt kẽm',
      'Dung dịch vẫn trong suốt, không màu',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 35,
    gas: 'h2',
    bubbleRate: 1,
    durationSec: 8,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'zn-nho-dan',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'caco3-h2so4': {
    id: 'caco3-h2so4',
    equation: 'CaCO₃ + H₂SO₄ → CaSO₄ + H₂O + CO₂↑',
    nameVi: 'Calcium carbonate tác dụng với dung dịch sulfuric acid loãng',
    observations: [
      'Chất rắn CaCO₃ tan dần (chậm)',
      'Sủi bọt khí CO₂ không màu từ bề mặt chất rắn',
      'Không có kết tủa trắng lắng đáy — CaSO₄ bám lên bề mặt CaCO₃ làm phản ứng chậm lại',
      'Dung dịch trong suốt, không màu',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 27,
    gas: 'co2',
    bubbleRate: 1.55,
    durationSec: 6,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'tan-het',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'caco3-hcl': {
    id: 'caco3-hcl',
    equation: 'CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑',
    nameVi: 'Calcium carbonate tác dụng với dung dịch hydrochloric acid',
    observations: [
      'Bột trắng tan nhanh',
      'Sủi bọt khí CO₂ rất mạnh',
      'Lớp bọt trắng mỏng nổi trên mặt thoáng rồi tan dần',
      'Dung dịch trong suốt, không màu',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 27,
    gas: 'co2',
    bubbleRate: 1.55,
    durationSec: 6,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'tan-het',
    foam: true,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'zn-cuso4': {
    id: 'zn-cuso4',
    equation: 'Zn + CuSO₄ → ZnSO₄ + Cu↓',
    nameVi: 'Kẽm đẩy đồng ra khỏi dung dịch copper(II) sulfate',
    observations: [
      'Bề mặt kẽm phủ dần lớp đồng đỏ nâu',
      'Ít vụn đồng đỏ nâu lắng xuống đáy ống',
      'Dung dịch xanh lam nhạt dần sang xanh rất nhạt, gần như không màu',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 26,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 10,
    liquidFromHex: 0x0369a1,
    liquidToHex: 0xbfe4f7,
    solidEnd: 'dong-do-bam-day',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'zn-br2': {
    id: 'zn-br2',
    equation: 'Zn + Br₂ → ZnBr₂',
    nameVi: 'Kẽm tác dụng với dung dịch bromine',
    observations: [
      'Viên kẽm tan dần',
      'Dung dịch bromine vàng cam nhạt dần rồi mất màu hoàn toàn',
      'Không sủi bọt khí',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 29,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 8,
    liquidFromHex: 0xd97706,
    liquidToHex: 0xf8fafc,
    solidEnd: 'zn-nho-dan',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'zn-s-heated': {
    id: 'zn-s-heated',
    equation: 'Zn + S —(t°)→ ZnS',
    nameVi: 'Kẽm tác dụng với lưu huỳnh khi đun nóng',
    observations: [
      'Chỉ xảy ra khi đun trên đèn cồn đang cháy',
      'Hỗn hợp bùng cháy sáng chói, ánh sáng trắng xanh',
      'Khói trắng nhẹ bay lên miệng ống',
      'Để lại chất rắn trắng xám (ZnS)',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 100,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 4,
    liquidFromHex: 0xf8fafc,
    liquidToHex: 0xf8fafc,
    solidEnd: 'zns-trang-xam',
    foam: false,
    flash: true,
    smoke: true,
    requiresHeating: true,
  },
  'naoh-water': {
    id: 'naoh-water',
    equation: 'NaOH (rắn) → Na⁺ + OH⁻',
    nameVi: 'Sodium hydroxide tan trong nước (tỏa nhiệt mạnh)',
    observations: [
      'Viên NaOH trắng tan nhanh trong nước',
      'Dung dịch trong suốt, không màu',
      'Nhiệt độ ống tăng mạnh do tỏa nhiệt hòa tan',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 40,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 6,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'tan-het',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'naoh-cuso4': {
    id: 'naoh-cuso4',
    equation: '2NaOH + CuSO₄ → Cu(OH)₂↓ + Na₂SO₄',
    nameVi: 'Sodium hydroxide tác dụng với copper(II) sulfate',
    observations: [
      'Xuất hiện ngay kết tủa keo xanh lam Cu(OH)₂',
      'Kết tủa xanh lam lơ lửng rồi lắng xuống đáy ống',
      'Dung dịch xanh lam nhạt dần',
      'Viên NaOH tan hết',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 26,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 6,
    liquidFromHex: 0x0369a1,
    liquidToHex: 0xbfe4f7,
    solidEnd: 'tan-het',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'naoh-hcl': {
    id: 'naoh-hcl',
    equation: 'NaOH + HCl → NaCl + H₂O',
    nameVi: 'Phản ứng trung hòa sodium hydroxide – hydrochloric acid',
    observations: [
      'Viên NaOH trắng tan nhanh',
      'Không có kết tủa, không sủi bọt, không đổi màu',
      'Dung dịch vẫn trong suốt, không màu',
      'pH chuyển dần về ~7 (trung tính), tỏa nhiệt rõ',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 38,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 5,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'tan-het',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'naoh-h2so4': {
    id: 'naoh-h2so4',
    equation: '2NaOH + H₂SO₄ → Na₂SO₄ + 2H₂O',
    nameVi: 'Phản ứng trung hòa sodium hydroxide – sulfuric acid',
    observations: [
      'Viên NaOH trắng tan nhanh',
      'Không có kết tủa, không sủi bọt, không đổi màu',
      'Dung dịch vẫn trong suốt, không màu',
      'pH chuyển dần về ~7 (trung tính), tỏa nhiệt rõ',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 38,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 5,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'tan-het',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'naoh-br2': {
    id: 'naoh-br2',
    equation: '2NaOH + Br₂ → NaBr + NaBrO + H₂O',
    nameVi: 'Sodium hydroxide làm mất màu dung dịch bromine',
    observations: [
      'Viên NaOH trắng tan dần',
      'Dung dịch bromine vàng cam nhạt dần rồi mất màu hoàn toàn',
      'Không sủi bọt khí',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 27,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 8,
    liquidFromHex: 0xd97706,
    liquidToHex: 0xf8fafc,
    solidEnd: 'tan-het',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'naoh-agno3': {
    id: 'naoh-agno3',
    equation: '2NaOH + 2AgNO₃ → Ag₂O↓ + 2NaNO₃ + H₂O',
    nameVi: 'Sodium hydroxide rắn tác dụng với dung dịch silver nitrate',
    observations: [
      'Xuất hiện ngay kết tủa nâu đen Ag₂O, vón nhỏ',
      'Kết tủa nâu đen lơ lửng rồi lắng xuống đáy ống',
      'AgOH chỉ là chất trung gian không bền — kết tủa thật là Ag₂O, KHÔNG phải màu trắng',
      'Viên NaOH tan hết, tỏa nhiệt do hòa tan',
      'Dung dịch phía trên trong suốt, không màu',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 40,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 6,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'ag2o-nau-den',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'cu-agno3': {
    id: 'cu-agno3',
    equation: 'Cu + 2AgNO₃ → Cu(NO₃)₂ + 2Ag↓',
    nameVi: 'Đồng đẩy bạc ra khỏi dung dịch silver nitrate (R14 — tái sử dụng)',
    observations: [
      'Bề mặt đồng phủ dần lớp bạc xám trắng',
      'Dung dịch chuyển dần sang xanh lam (Cu(NO₃)₂)',
      'Lớp bạc xám bám quanh mẫu đồng',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 26,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 10,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0x60a5fa,
    solidEnd: 'bac-trang-bam-day',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'fe-agno3': {
    id: 'fe-agno3',
    equation: 'Fe + 2AgNO₃ → Fe(NO₃)₂ + 2Ag↓',
    nameVi: 'Sắt đẩy bạc ra khỏi dung dịch silver nitrate',
    observations: [
      'Lớp kim loại màu trắng bạc (Ag) bám dày ngoài phần thanh sắt ngập trong dung dịch',
      'Một ít tinh thể bạc li ti bong nhẹ và lắng xuống đáy bình',
      'Dung dịch không màu chuyển dần sang màu lục nhạt (Fe(NO₃)₂); nếu AgNO₃ dư có thể chuyển ánh vàng nâu nhạt (Fe(NO₃)₃)',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 26,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 6,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0x86efac,
    solidEnd: 'bac-trang-bam-day',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'nacl-water': {
    id: 'nacl-water',
    equation: 'NaCl (r) → NaCl (dd)',
    nameVi: 'Natri chloride tan trong nước (tái sử dụng)',
    observations: [
      'Muối trắng tan dần trong nước',
      'Dung dịch trong suốt, không màu, pH = 7',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 25,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 6,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0xe8f4fc,
    solidEnd: 'tan-het',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
  'fecl3-water': {
    id: 'fecl3-water',
    equation: 'FeCl₃ (r) → FeCl₃ (dd)',
    nameVi: 'Iron(III) chloride tan trong nước (tái sử dụng)',
    observations: [
      'Tinh thể nâu đỏ tan dần trong nước',
      'Dung dịch chuyển sang màu nâu đỏ',
      'Dung dịch có pH ≈ 2–3 (Fe³⁺ thủy phân mạnh)',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 25,
    gas: 'none',
    bubbleRate: 0,
    durationSec: 6,
    liquidFromHex: 0xe8f4fc,
    liquidToHex: 0x9a3412,
    solidEnd: 'tan-het',
    foam: false,
    flash: false,
    smoke: false,
    requiresHeating: false,
  },
};

/** Thông báo cho các cặp không phản ứng ở điều kiện thường. */
export const NO_REACTION_MESSAGE = 'Không xảy ra phản ứng ở điều kiện thường';

export interface NoReactionInfo {
  reason: string;
  /** Ghi chú hiển thị thêm (ví dụ bột S nổi trên mặt thoáng). */
  note?: string;
}

/**
 * Quyết định phản ứng từ chất rắn (có thể 2 chất rắn, ví dụ Zn + S) +
 * chất lỏng + trạng thái đun nóng. Trả về id phản ứng, hoặc 'none' kèm lý do.
 */
export function resolveTubeReaction(
  solidA: TubeSolidId,
  solidB: TubeSolidId,
  liquid: TubeLiquidId,
  liquidMl: number,
  heated: boolean,
): { reaction: TubeReactionId; noReaction?: NoReactionInfo } {
  const solids = new Set<TubeSolidId>([solidA, solidB].filter((s) => s !== 'none'));
  const hasLiquid = (liquidMl ?? 0) > 0.3 && liquid !== undefined && liquid !== 'water';

  // Các cặp không phản ứng ở điều kiện thường (đã kiểm chứng hóa học).
  const notes: Record<string, string> = {
    's+hcl': 'Bột lưu huỳnh không tan trong nước và không thấm nước nên nổi lơ lửng trên mặt thoáng.',
    's+h2so4': 'Bột lưu huỳnh không tan trong dung dịch acid và không thấm nước nên nổi lơ lửng trên mặt thoáng.',
    's+cuso4': 'Bột lưu huỳnh không tan trong dung dịch muối, nổi lơ lửng trên mặt thoáng.',
    'caco3+cuso4': 'Calcium carbonate không tan và không tác dụng với dung dịch CuSO₄ ở điều kiện thường.',
    'hcl+cuso4': 'Hai dung dịch chỉ trộn lẫn, không có phản ứng hóa học mới.',
    'caco3+br2': 'Calcium carbonate không tác dụng với dung dịch bromine ở điều kiện thường.',
    's+br2': 'Bột lưu huỳnh không tác dụng với dung dịch bromine loãng ở điều kiện thường.',
    'zn+water': 'Kẽm không tác dụng với nước ở nhiệt độ thường.',
    'caco3+water': 'Calcium carbonate không tan trong nước ở điều kiện thường.',
    's+water': 'Bột lưu huỳnh không tan trong nước và không thấm nước nên nổi lơ lửng trên mặt thoáng.',
  };

  // Zn + S: chỉ phản ứng khi đun nóng.
  if (solids.has('zn') && solids.has('s')) {
    if (heated) return { reaction: 'zn-s-heated' };
    return {
      reaction: 'none',
      noReaction: {
        reason: NO_REACTION_MESSAGE,
        note: 'Zn + S chỉ phản ứng khi đun nóng trên đèn cồn đang cháy.',
      },
    };
  }

  // Viên NaOH rắn tan trong nước (kể cả khi rót vào dung dịch NaOH loãng
  // đã có sẵn — nước là dung môi nên không tính vào hasLiquid ở dưới).
  if (
    solids.size === 1 &&
    solids.has('naoh') &&
    (liquid === 'water' || liquid === 'naoh') &&
    (liquidMl ?? 0) > 0.3
  ) {
    return { reaction: 'naoh-water' };
  }

  // Tái sử dụng — hòa tan sản phẩm rắn trong nước: NaCl (từ R15) và
  // FeCl₃ (từ R16) tan trong nước tạo dung dịch (không cần đun nóng).
  if (
    solids.size === 1 &&
    liquid === 'water' &&
    (liquidMl ?? 0) > 0.3
  ) {
    if (solids.has('nacl')) return { reaction: 'nacl-water' };
    if (solids.has('fecl3')) return { reaction: 'fecl3-water' };
  }

  if (!hasLiquid) {
    if (solids.size > 0) {
      // Nước là dung môi: vẫn xét cặp chất rắn + nước (VD: Zn + nước
      // không phản ứng) thay vì báo "chưa có dung dịch".
      if (liquid === 'water' && (liquidMl ?? 0) > 0.3) {
        const single = solids.size === 1 ? [...solids][0] : 'none';
        const key = `${single}+water`;
        if (single !== 'none' && notes[key]) {
          return {
            reaction: 'none',
            noReaction: { reason: NO_REACTION_MESSAGE, note: notes[key] },
          };
        }
        return { reaction: 'none', noReaction: { reason: NO_REACTION_MESSAGE } };
      }
      return {
        reaction: 'none',
        noReaction: { reason: 'Chưa có dung dịch trong ống nghiệm.' },
      };
    }
    return { reaction: 'none' };
  }

  const solid = solids.size === 1 ? [...solids][0] : 'none';
  if (solid === 'zn' && liquid === 'hcl') return { reaction: 'zn-hcl' };
  if (solid === 'zn' && liquid === 'h2so4') return { reaction: 'zn-h2so4' };
  if (solid === 'caco3' && liquid === 'hcl') return { reaction: 'caco3-hcl' };
  if (solid === 'caco3' && liquid === 'h2so4') return { reaction: 'caco3-h2so4' };
  if (solid === 'zn' && liquid === 'cuso4') return { reaction: 'zn-cuso4' };
  if (solid === 'zn' && liquid === 'br2') return { reaction: 'zn-br2' };
  if (solid === 'naoh' && liquid === 'cuso4') return { reaction: 'naoh-cuso4' };
  if (solid === 'naoh' && liquid === 'hcl') return { reaction: 'naoh-hcl' };
  if (solid === 'naoh' && liquid === 'h2so4') return { reaction: 'naoh-h2so4' };
  if (solid === 'naoh' && liquid === 'br2') return { reaction: 'naoh-br2' };
  if (solid === 'naoh' && liquid === 'agno3') return { reaction: 'naoh-agno3' };
  // Tái sử dụng (R14): đồng kim loại thu hồi từ Zn + CuSO₄ đẩy bạc ra
  // khỏi dung dịch AgNO₃ — chạy như phản ứng ống nghiệm bình thường.
  if (solid === 'cu' && liquid === 'agno3') return { reaction: 'cu-agno3' };
  if (solid === 'fe' && liquid === 'agno3') return { reaction: 'fe-agno3' };

  const key = `${solid}+${liquid}`;
  if (solid !== 'none' && notes[key]) {
    return {
      reaction: 'none',
      noReaction: { reason: NO_REACTION_MESSAGE, note: notes[key] },
    };
  }
  if (solid !== 'none') {
    return { reaction: 'none', noReaction: { reason: NO_REACTION_MESSAGE } };
  }
  return { reaction: 'none' };
}

/** 9 thí nghiệm mẫu cho menu "Chạy nhanh thí nghiệm mẫu". */
export interface SampleExperiment {
  index: number;
  title: string;
  reaction: Exclude<TubeReactionId, 'none'>;
  solid: TubeSolidId;
  secondSolid: TubeSolidId;
  liquid: 'hcl' | 'h2so4' | 'cuso4' | 'br2' | 'none';
  liquidMl: number;
  solidMassG: number;
  heated: boolean;
  /**
   * Đủ bộ dụng cụ cần để tự làm bài này (cốc + lọ hóa chất + muỗng + đèn
   * cồn nếu cần đun). Bấm bài mẫu CHỈ đặt các món này lên bàn (còn trống,
   * dùng được thật) — KHÔNG đặt sẵn hóa chất, KHÔNG chạy sẵn phản ứng.
   * Học sinh tự làm bài từ đầu (quyết của Tran 13:00 +07 ngày 2026-12-04).
   */
  equipmentAssetIds: string[];
}

export const SAMPLE_EXPERIMENTS: SampleExperiment[] = [
  {
    index: 1,
    title: 'Zn + HCl → H₂↑',
    reaction: 'zn-hcl',
    solid: 'zn',
    secondSolid: 'none',
    liquid: 'hcl',
    liquidMl: 30,
    solidMassG: 5,
    heated: false,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-ZN', 'OL3D-EQP-CHM-HCL', 'OL3D-EQP-SPOON-0001'],
  },
  {
    index: 2,
    title: 'CaCO₃ + HCl → CO₂↑',
    reaction: 'caco3-hcl',
    solid: 'caco3',
    secondSolid: 'none',
    liquid: 'hcl',
    liquidMl: 30,
    solidMassG: 5,
    heated: false,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-CACO3', 'OL3D-EQP-CHM-HCL', 'OL3D-EQP-SPOON-0001'],
  },
  {
    index: 3,
    title: 'Zn + CuSO₄ → Cu↓',
    reaction: 'zn-cuso4',
    solid: 'zn',
    secondSolid: 'none',
    liquid: 'cuso4',
    liquidMl: 30,
    solidMassG: 5,
    heated: false,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-ZN', 'OL3D-EQP-CHM-CUSO4', 'OL3D-EQP-SPOON-0001'],
  },
  {
    index: 4,
    title: 'Zn + Br₂ → mất màu',
    reaction: 'zn-br2',
    solid: 'zn',
    secondSolid: 'none',
    liquid: 'br2',
    liquidMl: 30,
    solidMassG: 5,
    heated: false,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-ZN', 'OL3D-EQP-CHM-BR2', 'OL3D-EQP-SPOON-0001'],
  },
  {
    index: 5,
    title: 'Zn + S —(t°)→ ZnS',
    reaction: 'zn-s-heated',
    solid: 'zn',
    secondSolid: 's',
    liquid: 'none',
    liquidMl: 0,
    solidMassG: 5,
    heated: true,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-ZN', 'OL3D-EQP-CHM-S', 'OL3D-EQP-SPOON-0001', 'OL3D-EQP-ALC-0001'],
  },
  {
    index: 6,
    title: 'Zn + H₂SO₄ → H₂↑',
    reaction: 'zn-h2so4',
    solid: 'zn',
    secondSolid: 'none',
    liquid: 'h2so4',
    liquidMl: 30,
    solidMassG: 5,
    heated: false,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-ZN', 'OL3D-EQP-CHM-H2SO4', 'OL3D-EQP-SPOON-0001'],
  },
  {
    index: 7,
    title: 'CaCO₃ + H₂SO₄ → CO₂↑',
    reaction: 'caco3-h2so4',
    solid: 'caco3',
    secondSolid: 'none',
    liquid: 'h2so4',
    liquidMl: 30,
    solidMassG: 5,
    heated: false,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-CACO3', 'OL3D-EQP-CHM-H2SO4', 'OL3D-EQP-SPOON-0001'],
  },
  {
    index: 8,
    title: 'NaOH + CuSO₄ → Cu(OH)₂↓',
    reaction: 'naoh-cuso4',
    solid: 'naoh',
    secondSolid: 'none',
    liquid: 'cuso4',
    liquidMl: 30,
    solidMassG: 5,
    heated: false,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-NAOH', 'OL3D-EQP-CHM-CUSO4', 'OL3D-EQP-SPOON-0001'],
  },
  {
    index: 9,
    title: 'NaOH + H₂O → tan, tỏa nhiệt',
    reaction: 'naoh-water',
    solid: 'naoh',
    secondSolid: 'none',
    liquid: 'none',
    liquidMl: 30,
    solidMassG: 5,
    heated: false,
    equipmentAssetIds: ['OL3D-EQP-BKR-0001', 'OL3D-EQP-CHM-NAOH', 'OL3D-EQP-SPOON-0001', 'OL3D-EQP-WDP-1000'],
  },
];

/**
 * Bấm bài mẫu: CHỈ đặt đủ bộ dụng cụ của bài lên bàn (còn trống, dùng
 * được thật) — KHÔNG đặt sẵn hóa chất, KHÔNG chạy sẵn phản ứng.
 * `addAsset` là handleAddAssetToScene (tự rải vị trí theo số món trên bàn).
 * Trả về danh sách assetId đã đặt (để test + thông báo).
 */
export function placeSampleEquipmentOnBench(
  sample: SampleExperiment,
  addAsset: (assetId: string) => void,
): string[] {
  const placed: string[] = [];
  for (const assetId of sample.equipmentAssetIds) {
    addAsset(assetId);
    placed.push(assetId);
  }
  return placed;
}

/** Nhiệt độ hiển thị theo tiến trình phản ứng (0..1), nội suy tuyến tính. */
export function reactionTemperatureAt(spec: TubeReactionSpec, progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  return spec.tempStartC + (spec.tempEndC - spec.tempStartC) * p;
}

/* ------------------------------------------------------------------ */
/* Phản ứng lỏng – lỏng (rót trộn 2 dung dịch trong bình)              */
/* Cả 3 cặp dưới đây đều có dữ liệu trong code gốc: lọ AgNO3 0,1M là    */
/* thiết bị thật trong catalog (ChemicalLabModels3D); dung dịch NaOH    */
/* giờ do học sinh TỰ ĐIỀU CHẾ (Na + H₂O hoặc hòa tan NaOH rắn) rồi rót */
/* vào bình — lọ NaOH lỏng 0,1M đã xóa khỏi catalog (đợt sửa 2026-12-04).*/
/* hạt kết tủa AgCl / Cu(OH)2 đã có sẵn trong companion beaker.       */
/* ------------------------------------------------------------------ */

export type LiquidReactionId = 'none' | 'agno3-hcl' | 'naoh-hcl' | 'naoh-h2so4' | 'naoh-cuso4' | 'naoh-br2' | 'hno3-naoh' | 'fecl3-naoh';

export interface LiquidReactionSpec {
  id: Exclude<LiquidReactionId, 'none'>;
  equation: string;
  nameVi: string;
  observations: string[];
  thermal: 'tỏa nhiệt' | 'thu nhiệt' | 'không đổi rõ rệt';
  tempStartC: number;
  tempEndC: number;
  /** Kết tủa nhìn thấy được trong bình (nếu có). */
  precipitate: 'none' | 'agcl' | 'cuoh2' | 'feoh3';
  durationSec: number;
}

export const LIQUID_REACTIONS: Record<Exclude<LiquidReactionId, 'none'>, LiquidReactionSpec> = {
  'agno3-hcl': {
    id: 'agno3-hcl',
    equation: 'AgNO₃ + HCl → AgCl↓ + HNO₃',
    nameVi: 'Silver nitrate tác dụng với hydrochloric acid',
    observations: [
      'Xuất hiện ngay kết tủa trắng AgCl, vón cục',
      'Kết tủa trắng lắng dần xuống đáy bình',
      'Dung dịch phía trên trong suốt, không màu',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 25,
    precipitate: 'agcl',
    durationSec: 4,
  },
  'naoh-hcl': {
    id: 'naoh-hcl',
    equation: 'NaOH + HCl → NaCl + H₂O',
    nameVi: 'Phản ứng trung hòa acid – base',
    observations: [
      'Không có kết tủa, không sủi bọt, không đổi màu',
      'Dung dịch vẫn trong suốt, không màu',
      'pH chuyển dần về ~7 (trung tính), tỏa nhiệt nhẹ',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 28,
    precipitate: 'none',
    durationSec: 4,
  },
  'naoh-h2so4': {
    id: 'naoh-h2so4',
    equation: '2NaOH + H₂SO₄ → Na₂SO₄ + 2H₂O',
    nameVi: 'Phản ứng trung hòa sulfuric acid – base',
    observations: [
      'Không có kết tủa, không sủi bọt, không đổi màu',
      'Dung dịch vẫn trong suốt, không màu',
      'pH chuyển dần về ~7 (trung tính), tỏa nhiệt nhẹ',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 28,
    precipitate: 'none',
    durationSec: 4,
  },
  'naoh-cuso4': {
    id: 'naoh-cuso4',
    equation: '2NaOH + CuSO₄ → Cu(OH)₂↓ + Na₂SO₄',
    nameVi: 'Sodium hydroxide tác dụng với copper(II) sulfate',
    observations: [
      'Xuất hiện ngay kết tủa keo xanh lam Cu(OH)₂',
      'Kết tủa xanh lam lơ lửng rồi lắng xuống đáy',
      'Dung dịch xanh lam nhạt dần',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 26,
    precipitate: 'cuoh2',
    durationSec: 6,
  },
  'naoh-br2': {
    id: 'naoh-br2',
    equation: '2NaOH + Br₂ → NaBr + NaBrO + H₂O',
    nameVi: 'Sodium hydroxide làm mất màu dung dịch bromine (R12 — lỏng–lỏng, tái sử dụng)',
    observations: [
      'Dung dịch bromine vàng cam nhạt dần rồi mất màu hoàn toàn',
      'Không có kết tủa, không sủi bọt khí',
      'Dung dịch sau không màu, tỏa nhiệt nhẹ',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 28,
    precipitate: 'none',
    durationSec: 5,
  },
  'hno3-naoh': {
    id: 'hno3-naoh',
    equation: 'HNO₃ + NaOH → NaNO₃ + H₂O',
    nameVi: 'Nitric acid trung hòa bằng sodium hydroxide (R20 — tái sử dụng)',
    observations: [
      'Không có kết tủa, không sủi bọt, không đổi màu',
      'Dung dịch vẫn trong suốt, không màu',
      'pH chuyển dần về ~7 (trung tính), tỏa nhiệt nhẹ',
    ],
    thermal: 'tỏa nhiệt',
    tempStartC: 25,
    tempEndC: 28,
    precipitate: 'none',
    durationSec: 4,
  },
  'fecl3-naoh': {
    id: 'fecl3-naoh',
    equation: 'FeCl₃ + 3NaOH → Fe(OH)₃↓ + 3NaCl',
    nameVi: 'Iron(III) chloride tác dụng với sodium hydroxide (R21 — tái sử dụng)',
    observations: [
      'Xuất hiện ngay kết tủa nâu đỏ Fe(OH)₃',
      'Kết tủa nâu đỏ lơ lửng rồi lắng xuống đáy',
      'Dung dịch nâu đỏ nhạt dần',
    ],
    thermal: 'không đổi rõ rệt',
    tempStartC: 25,
    tempEndC: 26,
    precipitate: 'feoh3',
    durationSec: 6,
  },
};

/**
 * Quyết định phản ứng lỏng – lỏng khi rót dung dịch `poured` vào bình
 * đang chứa dung dịch `existing` (cả 2 chiều đều xét). Trả về 'none'
 * khi chỉ trộn lẫn mà không có phản ứng mới.
 */
export function resolveLiquidReaction(
  existing: TubeLiquidId,
  poured: TubeLiquidId,
): LiquidReactionId {
  const pair = new Set([existing, poured]);
  if (pair.has('agno3') && pair.has('hcl')) return 'agno3-hcl';
  if (pair.has('naoh') && pair.has('hcl')) return 'naoh-hcl';
  if (pair.has('naoh') && pair.has('h2so4')) return 'naoh-h2so4';
  if (pair.has('naoh') && pair.has('cuso4')) return 'naoh-cuso4';
  // Tái sử dụng (R12 — lỏng–lỏng): dung dịch NaOH (VD từ Na + H₂O)
  // làm mất màu dung dịch bromine → NaBr + NaBrO + H₂O.
  if (pair.has('naoh') && pair.has('br2')) return 'naoh-br2';
  // Tái sử dụng (R20): HNO₃ tạo thành từ R13 (AgNO₃ + HCl vừa đủ)
  // trung hòa bằng NaOH → NaNO₃ + H₂O.
  if (pair.has('hno3') && pair.has('naoh')) return 'hno3-naoh';
  // Tái sử dụng (R21): dung dịch FeCl₃ (từ R16, sau khi phun nước)
  // + NaOH → kết tủa nâu đỏ Fe(OH)₃.
  if (pair.has('fecl3') && pair.has('naoh')) return 'fecl3-naoh';
  // AgNO₃ + H₂SO₄: Ag₂SO₄ ít tan nhưng ở nồng độ PTN này không có hiện
  // tượng rõ ở điều kiện thường — KHÔNG bịa kết tủa, trả về 'none'.
  return 'none';
}
