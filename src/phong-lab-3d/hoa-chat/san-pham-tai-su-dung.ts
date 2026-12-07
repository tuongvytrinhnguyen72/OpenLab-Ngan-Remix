/**
 * productReuse.ts — Logic TÁI SỬ DỤNG SẢN PHẨM cho OpenLab 3D
 * (theo TAI-SU-DUNG-SAN-PHAM-SPEC.md, đợt implement 2026-12-03).
 *
 * Module thuần logic (không import three.js / React) để test được bằng
 * `npx tsx kiem-thu/san-pham-tai-su-dung.test.ts`.
 *
 * NGUYÊN TẮC (mục 1.1 của đặc tả): "cái gì còn trong bình sau phản ứng
 * thì lấy ra được" — mọi con số lấy từ engine định lượng chung
 * (`solveStoichiometry` / `vesselStoichFromState`) + trạng thái thành
 * phần đã theo dõi trong bình (`phAcidMmol`, `phBaseMmol`, `phCuMmol`,
 * `phBr2Mmol`, `phAgMmol`). KHÔNG hard-code lượng sản phẩm theo mẫu.
 * Bình chứa vơi đi đúng tỉ lệ lượng đã lấy.
 *
 * CÁC TRƯỜNG instanceState MỚI do module này định nghĩa (xem
 * src/nghiep-vu/kieu-du-lieu.ts):
 *  - `vesselDissolvedMmol`: Record<id chất tan, mmol> — các chất đã hòa
 *    tan trong dung dịch của bình (ZnCl₂, Na₂SO₄, FeCl₃, HNO₃...).
 *    Đây là "sổ sách" thứ hai song song với ph*Mmol: ph*Mmol theo dõi
 *    đương lượng acid/base/Cu²⁺/Br₂/Ag⁺ để tính pH; vesselDissolvedMmol
 *    theo dõi DANH TÍNH từng chất tan để hiển thị + giải phản ứng tiếp
 *    theo (R20 cần biết acid là HNO₃, R21 cần biết FeCl₃ còn bao nhiêu).
 *  - `vesselPrecipitateMassG`: khối lượng kết tủa còn lại (g) — đi kèm
 *    `vesselPrecipitate` (loại kết tủa) đã có.
 *  - `pipetteAcidMmol` / `pipetteBaseMmol` / `pipetteCuMmol` /
 *    `pipetteBr2Mmol` / `pipetteAgMmol` / `pipetteDissolvedMmol` /
 *    `pipetteSourceLabelVi`: số mol THỰC TẾ pipette đang mang (quy tắc
 *    vàng mục 1.2 — KHÔNG tính lại từ nồng độ lọ gốc).
 *  - `naohSourceLabelVi`: nhãn nguồn dung dịch tái sử dụng, dạng
 *    "NaOH tự điều chế (từ Na + H₂O, 0,5 g Na, 0,043 M)" (Q11).
 *  - `cl2RemainingMl`: khí Cl₂ còn lại trong bình nón (mL) — dùng chung
 *    R15/R16, nạp lại bằng nút "Nạp lại khí Cl₂" (Q10).
 *  - `reactionProductsPublished`: đã công bố sản phẩm của lần phản ứng
 *    hiện tại ra instanceState hay chưa (tránh công bố trùng).
 *  - `vesselLastReactionId` / `vesselLastReactionInputs`: lượng chất
 *    GỐC đã cho vào lần phản ứng vừa công bố — để thẻ Kết Quả vẫn hiện
 *    đúng 4 bước tính sau khi ph*Mmol đã được hiệu chỉnh về số dư
 *    (xem vesselStoichForCard).
 */

import { solveFeClStoich } from '../sat-clo/luong-chat';
import { HOACHAT_BY_ID } from './du-lieu';
import {
  DISSOLVED_HYDROLYSIS_PH,
  DISSOLVED_HYDROLYSIS_PRIORITY,
} from '../giay-ph/dong-co';
import {
  computePostReactionPh,
  SOLUTION_MOLARITY_M,
  STOICH_REACTIONS,
  solveStoichiometry,
  spectatorAcidMmol,
  stoichToPhInput,
  vesselStoichFromState,
  type StoichInputAmount,
  type VesselStateLike,
} from './dinh-luong';
import type { TubeLiquidId, TubeSolidId } from './bo-mo-phong-phan-ung';

/* ------------------------------------------------------------------ */
/* Bảng chất rắn thu hồi (múc bằng thìa từ bình) — mục 5.4            */
/* ------------------------------------------------------------------ */

export type RecoveredSolidId =
  | 'zn'
  | 's'
  | 'caco3'
  | 'naoh'
  | 'p'
  | 'cu'
  | 'ag'
  | 'agcl'
  | 'cuoh2'
  | 'caso4'
  | 'zns'
  | 'nacl'
  | 'fecl3'
  | 'feoh3'
  | 'cuo';

/** Chất rắn có thể thả vào bình để phản ứng tiếp (đi qua
 *  resolveTubeReaction). Các loại còn lại (kết tủa đã tạo thành,
 *  ZnS, Fe(OH)₃, CuO) chỉ lấy ra để quan sát / cân — thả vào bình
 *  thì không phản ứng (resolveTubeReaction trả về 'none'). */
export type ReactiveSpoonSolidId = 'zn' | 's' | 'caco3' | 'naoh' | 'cu' | 'nacl' | 'fecl3';

export interface RecoveredSolidSpec {
  id: RecoveredSolidId;
  formula: string;
  nameVi: string;
  /** M theo bảng STOICHIOMETRY-SPEC.md mục 3 (SGK làm tròn). */
  molarMass: number;
  /** Màu hiển thị trên thìa / trong panel (hex). */
  swatchHex: string;
}

/** Chỉ các chất KHÔNG có lọ riêng trong catalog (không có trong
 *  HOACHAT_BY_ID) mới cần bảng này. Zn / S / CaCO₃ / NaOH dùng
 *  HOACHAT_BY_ID như cũ (xem solidSpecFor). */
export const RECOVERED_SOLID_SPECS: Record<
  Exclude<RecoveredSolidId, 'zn' | 's' | 'caco3' | 'naoh'>,
  RecoveredSolidSpec
> = {
  p: { id: 'p', formula: 'P', nameVi: 'Phosphor đỏ (P)', molarMass: 31, swatchHex: '#6B1D19' },
  cu: { id: 'cu', formula: 'Cu', nameVi: 'Đồng (Cu)', molarMass: 64, swatchHex: '#B45309' },
  ag: { id: 'ag', formula: 'Ag', nameVi: 'Bạc (Ag)', molarMass: 108, swatchHex: '#E5E7EB' },
  agcl: { id: 'agcl', formula: 'AgCl', nameVi: 'Silver chloride (AgCl)', molarMass: 143.5, swatchHex: '#F8FAFC' },
  cuoh2: { id: 'cuoh2', formula: 'Cu(OH)₂', nameVi: 'Copper(II) hydroxide (Cu(OH)₂)', molarMass: 98, swatchHex: '#0284C7' },
  caso4: { id: 'caso4', formula: 'CaSO₄', nameVi: 'Calcium sulfate (CaSO₄)', molarMass: 136, swatchHex: '#F8FAFC' },
  zns: { id: 'zns', formula: 'ZnS', nameVi: 'Zinc sulfide (ZnS)', molarMass: 97, swatchHex: '#E7E5E4' },
  nacl: { id: 'nacl', formula: 'NaCl', nameVi: 'Natri chloride (NaCl)', molarMass: 58.5, swatchHex: '#FFFFFF' },
  fecl3: { id: 'fecl3', formula: 'FeCl₃', nameVi: 'Iron(III) chloride (FeCl₃)', molarMass: 162.5, swatchHex: '#9A3412' },
  feoh3: { id: 'feoh3', formula: 'Fe(OH)₃', nameVi: 'Iron(III) hydroxide (Fe(OH)₃)', molarMass: 107, swatchHex: '#7C2D12' },
  cuo: { id: 'cuo', formula: 'CuO', nameVi: 'Copper(II) oxide (CuO)', molarMass: 80, swatchHex: '#1F2937' },
};

/* ------------------------------------------------------------------ */
/* Bảng chất hòa tan trong dung dịch — mục 3 + §8                      */
/* ------------------------------------------------------------------ */

export type DissolvedProductId =
  | 'zncl2'
  | 'znso4'
  | 'znbr2'
  | 'cacl2'
  | 'na2so4'
  | 'nabr'
  | 'nabro'
  | 'nacl'
  | 'hno3'
  | 'fecl3'
  | 'cu-no3-2'
  | 'fe-no3-2'
  | 'naoh';

export interface DissolvedProductInfo {
  id: DissolvedProductId;
  formula: string;
  nameVi: string;
  molarMass: number;
  /** pH ước tính PTN của dung dịch muối này khi là chất tan duy nhất
   *  (thủy phân — xem HYDROLYSIS_PH). Acid/base mạnh thì không ghi ở
   *  đây mà tính qua phAcidMmol / phBaseMmol. */
  hydrolysisPh?: number;
}

export const DISSOLVED_PRODUCT_INFO: Record<DissolvedProductId, DissolvedProductInfo> = {
  zncl2: { id: 'zncl2', formula: 'ZnCl₂', nameVi: 'Kẽm chloride (ZnCl₂)', molarMass: 136, hydrolysisPh: 5 },
  znso4: { id: 'znso4', formula: 'ZnSO₄', nameVi: 'Kẽm sulfate (ZnSO₄)', molarMass: 161, hydrolysisPh: 5 },
  znbr2: { id: 'znbr2', formula: 'ZnBr₂', nameVi: 'Kẽm bromide (ZnBr₂)', molarMass: 225, hydrolysisPh: 5 },
  cacl2: { id: 'cacl2', formula: 'CaCl₂', nameVi: 'Calcium chloride (CaCl₂)', molarMass: 111, hydrolysisPh: 7 },
  na2so4: { id: 'na2so4', formula: 'Na₂SO₄', nameVi: 'Natri sulfate (Na₂SO₄)', molarMass: 142, hydrolysisPh: 7 },
  nabr: { id: 'nabr', formula: 'NaBr', nameVi: 'Natri bromide (NaBr)', molarMass: 103, hydrolysisPh: 7 },
  nabro: { id: 'nabro', formula: 'NaBrO', nameVi: 'Natri hypobromite (NaBrO)', molarMass: 119, hydrolysisPh: 10.5 },
  nacl: { id: 'nacl', formula: 'NaCl', nameVi: 'Natri chloride (NaCl)', molarMass: 58.5, hydrolysisPh: 7 },
  hno3: { id: 'hno3', formula: 'HNO₃', nameVi: 'Nitric acid (HNO₃)', molarMass: 63 },
  fecl3: { id: 'fecl3', formula: 'FeCl₃', nameVi: 'Iron(III) chloride (FeCl₃)', molarMass: 162.5, hydrolysisPh: 2.5 },
  'cu-no3-2': { id: 'cu-no3-2', formula: 'Cu(NO₃)₂', nameVi: 'Đồng(II) nitrate (Cu(NO₃)₂)', molarMass: 188, hydrolysisPh: 4 },
  'fe-no3-2': { id: 'fe-no3-2', formula: 'Fe(NO₃)₂', nameVi: 'Sắt(II) nitrate (Fe(NO₃)₂)', molarMass: 180, hydrolysisPh: 4.5 },
  naoh: { id: 'naoh', formula: 'NaOH', nameVi: 'Natri hydroxide (NaOH)', molarMass: 40 },
};

/** pH thủy phân tra cứu theo chất tan (dùng trong phPaperEngine qua
 *  dissolvedMmol — xem measureSolutionPh). Thứ tự ưu tiên khi nhiều
 *  chất tan cùng có mặt: FeCl₃ > muối kẽm > Cu(NO₃)₂ > NaBrO > AgNO₃
 *  > muối trung tính. (Định nghĩa gốc ở phPaperEngine.ts.) */
export const HYDROLYSIS_PH: Record<string, number> = DISSOLVED_HYDROLYSIS_PH;

/** Thứ tự ưu tiên khi chọn chất tan "chủ đạo" để suy pH (mạnh → yếu). */
export const HYDROLYSIS_PRIORITY: string[] = DISSOLVED_HYDROLYSIS_PRIORITY;

/** Loại kết tủa theo dõi được bằng khối lượng (vesselPrecipitate). */
export type PrecipitateId = 'agcl' | 'cuoh2' | 'caso4' | 'feoh3';

/** Sản phẩm rắn nào đi vào kết tủa (hiện trong bình), sản phẩm rắn
 *  nào đi vào ngăn chất rắn (múc bằng thìa). */
export const SOLID_PRODUCT_TO_PRECIPITATE: Record<string, PrecipitateId> = {
  agcl: 'agcl',
  cuoh2: 'cuoh2',
  caso4: 'caso4',
  feoh3: 'feoh3',
};

/** Sản phẩm của R8 dùng id 'naoh-dissolved' trong stoichiometry.ts —
 *  gộp về 'naoh' khi ghi vào vesselDissolvedMmol. */
export function normalizeDissolvedId(id: string): string {
  return id === 'naoh-dissolved' ? 'naoh' : id;
}

/** Thông số hiển thị cho MỌI chất rắn có thể nằm trên thìa / trong
 *  bình — dùng chung cho panel thìa, panel bình, tooltip (thay cho
 *  HOACHAT_BY_ID[sType] vốn chỉ biết 4 chất gốc). */
export interface SolidSpecLike {
  formula: string;
  nameVi: string;
  swatchHex: string;
  /** M (g/mol) theo SGK làm tròn — để tính mol khi cần. */
  molarMass: number;
}

const BASE_SOLID_MOLAR_MASS: Record<string, number> = {
  zn: 65,
  s: 32,
  caco3: 100,
  naoh: 40,
};

export function solidSpecFor(id: string): SolidSpecLike | null {
  if (!id || id === 'none') return null;
  const base = (
    HOACHAT_BY_ID as Record<
      string,
      { formula: string; nameVi: string; swatchHex: string } | undefined
    >
  )[id];
  if (base) {
    return {
      formula: base.formula,
      nameVi: base.nameVi,
      swatchHex: base.swatchHex,
      molarMass: BASE_SOLID_MOLAR_MASS[id] ?? 0,
    };
  }
  const rec =
    RECOVERED_SOLID_SPECS[id as keyof typeof RECOVERED_SOLID_SPECS];
  if (rec) {
    return {
      formula: rec.formula,
      nameVi: rec.nameVi,
      swatchHex: rec.swatchHex,
      molarMass: rec.molarMass,
    };
  }
  return null;
}

/** Nhãn nguồn dung dịch pipette đang mang — hiển thị trong panel
 *  pipette (mục 1.4). Ưu tiên nhãn "tự điều chế" (Q11) khi có; nếu
 *  dung dịch chứa chất tan (VD: ZnCl₂ sau Zn + HCl) thì ghi thêm
 *  tên chất tan để học sinh biết mình đang cầm gì. */
export function describePipetteSource(st: VesselCompositionLike): string {
  const sub = st.liquidSubstance ?? 'water';
  let base: string;
  if (sub === 'naoh' && st.naohSourceLabelVi) {
    base = st.naohSourceLabelVi;
  } else {
    base =
      sub === 'hcl'
        ? 'HCl 1 M'
        : sub === 'h2so4'
          ? 'H₂SO₄ 1 M'
          : sub === 'naoh'
            ? 'NaOH (lọ 0,1 M)'
            : sub === 'cuso4'
              ? 'CuSO₄ 10%'
              : sub === 'br2'
                ? 'Br₂ 1 M'
                : sub === 'agno3'
                  ? 'AgNO₃ 0,1 M'
                  : sub === 'hno3'
                    ? 'HNO₃ 1 M'
                    : sub === 'fecl3'
                      ? 'FeCl₃ (tự điều chế)'
                      : sub === 'cu-no3-2'
                        ? 'Cu(NO₃)₂ (từ Cu + AgNO₃)'
                        : sub === 'fe-no3-2'
                          ? 'Fe(NO₃)₂ (từ Fe + AgNO₃)'
                          : 'Nước cất';
  }
  const dissolved = st.vesselDissolvedMmol ?? {};
  const mainDissolved = Object.entries(dissolved)
    .filter(([, mmol]) => (mmol ?? 0) > 0.05)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
  if (mainDissolved) {
    const info = DISSOLVED_PRODUCT_INFO[mainDissolved[0] as DissolvedProductId];
    if (info && !base.includes(info.formula)) {
      return `${base} — chứa ${info.nameVi} (${info.formula})`;
    }
  }
  return base;
}

/** Dung dịch "hiệu dụng" để giải phản ứng lỏng–lỏng — mục 5.3.
 *  liquidSubstance là NHÃN DANH TÍNH GỐC của dung dịch, nhưng sau khi
 *  acid/base đã bị tiêu thụ hết (ph*Mmol ≈ 0) thì dung dịch chỉ còn
 *  muối đã hòa tan — rót nó vào NaOH/HCl KHÔNG được giải thành phản
 *  ứng trung hòa giả. VD: dung dịch ZnCl₂ (nhãn 'hcl', acidMmol = 0)
 *  rót vào NaOH → không phản ứng (chỉ trộn lẫn). */
export function effectiveLiquidForReaction(
  sub: TubeLiquidId,
  st: VesselCompositionLike,
): TubeLiquidId {
  const spent = (mmol: number | undefined) => (mmol ?? 0) <= 0.05;
  if (
    (sub === 'hcl' || sub === 'h2so4' || sub === 'hno3') &&
    spent(st.phAcidMmol)
  ) {
    return 'water';
  }
  if (sub === 'naoh' && spent(st.phBaseMmol)) return 'water';
  if (sub === 'cuso4' && spent(st.phCuMmol)) return 'water';
  if (sub === 'br2' && spent(st.phBr2Mmol)) return 'water';
  if (sub === 'agno3' && spent(st.phAgMmol)) return 'water';
  return sub;
}

/** Chặn đỏ khi rót dung dịch vào đèn cồn — mục 7
 *  #R-2. Trả về thông báo chặn (tiếng Việt) hoặc null khi được
 *  phép rót. Dùng chung cho dock handler (App) và test T9. */
export function pourTargetBlockedReason(
  targetArch: string | undefined,
): string | null {
  if (targetArch === 'alcohol-burner') {
    return '⛔ KHÔNG rót dung dịch vào đèn cồn đang cháy — cồn bắt lửa, gây cháy lan. Tắt đèn cồn trước khi rót.';
  }
  return null;
}

/** "Có thể dùng tiếp cho: ..." — mục 1.4 + §8. */
export const REUSE_CHAIN_HINTS: Record<string, string> = {
  naoh: 'kết tủa Cu(OH)₂ (R9), trung hòa HCl (R10), trung hòa H₂SO₄ (R11), mất màu Br₂ (R12), trung hòa HNO₃ (R20), kết tủa Fe(OH)₃ (R21)',
  cu: 'đẩy bạc ra khỏi dung dịch AgNO₃ (R14)',
  ag: 'chỉ để quan sát / cân (chưa có phản ứng tiếp theo trong engine)',
  nacl: 'hòa tan trong nước → dung dịch NaCl (pH = 7)',
  fecl3: 'kết tủa Fe(OH)₃ với NaOH (R21), thử quỳ tím / giấy pH (pH ≈ 2–3)',
  hno3: 'trung hòa bằng NaOH (R20)',
  cuoh2: 'đun nóng → CuO đen + H₂O',
  agcl: 'chỉ để quan sát / cân (chưa có phản ứng tiếp theo trong engine)',
  caso4: 'chỉ để quan sát / cân (chưa có phản ứng tiếp theo trong engine)',
  zns: 'chỉ để quan sát / cân (chưa có phản ứng tiếp theo trong engine)',
  feoh3: 'chỉ để quan sát / cân (chưa có phản ứng tiếp theo trong engine)',
  cuo: 'chỉ để quan sát / cân (chưa có phản ứng tiếp theo trong engine)',
  zncl2: 'chỉ thử quỳ tím / giấy pH (pH ≈ 5)',
  znso4: 'chỉ thử quỳ tím / giấy pH (pH ≈ 5)',
  znbr2: 'chỉ thử quỳ tím / giấy pH (pH ≈ 5)',
  cacl2: 'chỉ thử quỳ tím / giấy pH (pH = 7)',
  na2so4: 'chỉ thử quỳ tím / giấy pH (pH = 7)',
  nabr: 'chỉ thử quỳ tím / giấy pH (pH ≈ 10–11, do NaBrO đi kèm)',
  'cu-no3-2': 'chỉ thử quỳ tím / giấy pH (pH ≈ 4)',
  'fe-no3-2': 'chỉ thử quỳ tím / giấy pH (pH ≈ 4,5)',
};

/* ------------------------------------------------------------------ */
/* Kiểu trạng thái bình (subset của instanceState)                     */
/* ------------------------------------------------------------------ */

export interface VesselCompositionLike extends VesselStateLike {
  vesselDissolvedMmol?: Record<string, number>;
  /** Kết tủa trong bình ('ag2o' chỉ xuất hiện qua R22 NaOH rắn + AgNO₃). */
  vesselPrecipitate?: 'none' | PrecipitateId | 'ag2o';
  vesselPrecipitateMassG?: number;
  /** Tiến trình phản ứng ống nghiệm (0..1) — dùng để cổng kiểm tra. */
  reactionProgress?: number;
  /** Bình đang đun trên đèn cồn — dùng để cổng kiểm tra + Q6. */
  vesselHeating?: boolean;
  /** Dung dịch NaOH tự điều chế — nhãn nguồn (Q11). */
  naohSourceLabelVi?: string;
  /** Khí Cl₂ còn lại trong bình nón (mL). */
  cl2RemainingMl?: number;
  /** Đã công bố sản phẩm của lần phản ứng hiện tại chưa. */
  reactionProductsPublished?: boolean;
  vesselLastReactionId?: string;
  vesselLastReactionInputs?: StoichInputAmount[];
  /** Trạng thái riêng của thí nghiệm Na + H₂O (đọc từ dish instance). */
  naH2OReactionRunning?: boolean;
  naH2OReactionDone?: boolean;
  naH2OFlaskCooled?: boolean;
  /** Trạng thái riêng của thí nghiệm Na + Cl₂ / Fe + Cl₂. */
  naClReactionRunning?: boolean;
  naClReactionDone?: boolean;
  naClFlaskCooled?: boolean;
  naClSodiumMassG?: number | null;
  feClReactionRunning?: boolean;
  feClReactionDone?: boolean;
  feClFlaskCooled?: boolean;
}

/* ------------------------------------------------------------------ */
/* Tiện ích map mmol                                                   */
/* ------------------------------------------------------------------ */

export function scaleDissolvedMmol(
  map: Record<string, number> | undefined,
  frac: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!map) return out;
  for (const [id, mmol] of Object.entries(map)) {
    const v = Number((mmol * frac).toFixed(3));
    if (v > 0.0005) out[id] = v;
  }
  return out;
}

/** Cộng gộp 2 map mmol (cùng chất thì cộng số). */
export function mergeDissolvedMmol(
  base: Record<string, number> | undefined,
  add: Record<string, number> | undefined,
): Record<string, number> {
  const out: Record<string, number> = { ...(base ?? {}) };
  if (!add) return out;
  for (const [id, mmol] of Object.entries(add)) {
    out[id] = Number(((out[id] ?? 0) + mmol).toFixed(3));
  }
  for (const id of Object.keys(out)) {
    if (out[id] <= 0.0005) delete out[id];
  }
  return out;
}

/** Trừ map `sub` khỏi `base` (dùng khi lấy dung dịch ra khỏi bình). */
export function subtractDissolvedMmol(
  base: Record<string, number> | undefined,
  sub: Record<string, number> | undefined,
): Record<string, number> {
  const out: Record<string, number> = { ...(base ?? {}) };
  if (!sub) return out;
  for (const [id, mmol] of Object.entries(sub)) {
    out[id] = Number(Math.max(0, (out[id] ?? 0) - mmol).toFixed(3));
  }
  for (const id of Object.keys(out)) {
    if (out[id] <= 0.0005) delete out[id];
  }
  return out;
}

export function dissolvedTotalMmol(
  map: Record<string, number> | undefined,
): number {
  if (!map) return 0;
  return Object.values(map).reduce((a, b) => a + b, 0);
}

/* ------------------------------------------------------------------ */
/* Công bố sản phẩm khi phản ứng ống nghiệm chạy xong — mục 5.1        */
/*                                                                     */
/* Gọi đúng 1 lần khi reactionProgress đạt 1 (tick trong App.tsx).    */
/* Tính lại toàn bộ thành phần sau phản ứng từ solveStoichiometry:     */
/*  - ph*Mmol → số dư sau phản ứng (để lần rót/hút sau lấy đúng số    */
/*    mol thực tế — quy tắc vàng mục 1.2);                             */
/*  - vesselDissolvedMmol += sản phẩm tan (cộng dồn với mẻ trước);    */
/*  - chất rắn: chất dư về ngăn rắn, sản phẩm rắn về ngăn rắn thứ     */
/*    hai, kết tủa về vesselPrecipitate + vesselPrecipitateMassG;     */
/*  - lưu lại lượng chất GỐC (vesselLastReactionInputs) để thẻ Kết    */
/*    Quả vẫn hiện đúng 4 bước tính (xem vesselStoichForCard).        */
/* ------------------------------------------------------------------ */

export interface PublishedProductsPatch {
  phAcidMmol: number;
  phBaseMmol: number;
  phCuMmol: number;
  phBr2Mmol: number;
  phAgMmol: number;
  /** Số mol HNO₃ riêng (mmol) — phần acid là HNO₃ (sản phẩm R13),
   *  tách khỏi HCl để giải lại R13 không tính thừa AgCl. */
  phHno3Mmol: number;
  vesselDissolvedMmol: Record<string, number>;
  vesselPrecipitate: 'none' | PrecipitateId | 'ag2o';
  vesselPrecipitateMassG: number;
  vesselSolidType: TubeSolidId;
  vesselSolidMassG: number;
  vesselSecondSolidType: TubeSolidId;
  vesselSecondSolidMassG: number;
  reactionProductsPublished: boolean;
  vesselLastReactionId: string;
  vesselLastReactionInputs: StoichInputAmount[];
  /** Chỉ đặt khi dung dịch sau phản ứng đổi danh tính (R13 vừa đủ:
   *  HCl hết hẳn, acid còn lại là HNO₃). */
  liquidSubstance?: TubeLiquidId;
}

export function publishTubeReactionProducts(
  st: VesselCompositionLike,
): PublishedProductsPatch | null {
  let solved: ReturnType<typeof vesselStoichFromState>;
  try {
    solved = vesselStoichFromState(st);
  } catch {
    // Trạng thái bình không khớp với def định lượng (VD: Zn thả vào
    // dung dịch HNO₃ — cặp này engine chưa mô hình hóa) → không công bố.
    return null;
  }
  if (!solved) return null;
  const { solution, totalVolumeMl } = solved;
  const ph = stoichToPhInput(solution, totalVolumeMl);

  // Chất tan: sản phẩm pha 'aqueous' (cộng dồn với mẻ trước — VD: rót
  // thêm HCl vào bình ZnCl₂ rồi phản ứng tiếp thì ZnCl₂ tăng thêm).
  const newDissolved: Record<string, number> = {};
  for (const [id, mmol] of Object.entries(productAqueousMmol(solution))) {
    newDissolved[normalizeDissolvedId(id)] = Number(mmol.toFixed(3));
  }
  const vesselDissolvedMmol = mergeDissolvedMmol(
    st.vesselDissolvedMmol,
    newDissolved,
  );

  // Chất rắn + kết tủa: chất dư về ngăn rắn, sản phẩm rắn về ngăn rắn
  // thứ hai, kết tủa về vesselPrecipitate (+ khối lượng).
  const solids: Array<{ type: TubeSolidId; massG: number }> = [];
  let precipitate: 'none' | PrecipitateId | 'ag2o' = st.vesselPrecipitate ?? 'none';
  let precipitateMassG = st.vesselPrecipitateMassG ?? 0;
  for (const [id, amt] of Object.entries(solution.excess)) {
    const reactant = reactantOf(solution.reactionId, id);
    if (reactant?.phase === 'solid' && amt.moles > 0.0000001) {
      solids.push({ type: id as TubeSolidId, massG: Number(amt.grams.toFixed(2)) });
    }
  }
  for (const [id, amt] of Object.entries(solution.products)) {
    if (amt.moles <= 0.0000001) continue;
    const product = productOf(solution.reactionId, id);
    if (product?.phase !== 'solid') continue;
    const ppt = SOLID_PRODUCT_TO_PRECIPITATE[id];
    if (ppt) {
      if (precipitate === ppt) {
        precipitateMassG = Number((precipitateMassG + amt.grams).toFixed(3));
      } else {
        precipitate = ppt;
        precipitateMassG = Number(amt.grams.toFixed(3));
      }
    } else {
      solids.push({ type: id as TubeSolidId, massG: Number(amt.grams.toFixed(2)) });
    }
  }
  // Gộp trùng loại, giữ 2 loại nặng nhất (thực tế tối đa 2 loại rắn
  // trong bình: 1 chất dư + 1 sản phẩm rắn — xem ghi chú trong đặc tả).
  const mergedSolids = new Map<TubeSolidId, number>();
  for (const s of solids) {
    mergedSolids.set(s.type, Number(((mergedSolids.get(s.type) ?? 0) + s.massG).toFixed(2)));
  }
  const sortedSolids = [...mergedSolids.entries()]
    .map(([type, massG]) => ({ type, massG }))
    .sort((a, b) => b.massG - a.massG)
    .slice(0, 2);
  const first = sortedSolids[0];
  const second = sortedSolids[1];

  // Ag⁺ dư (R13/R14): số mol AgNO₃ còn lại.
  const agExcessMmol = Number(
    ((solution.excess['agno3']?.moles ?? 0) * 1000).toFixed(3),
  );

  return {
    phAcidMmol: Number((ph.acidMmol ?? 0).toFixed(3)),
    phBaseMmol: Number((ph.baseMmol ?? 0).toFixed(3)),
    phCuMmol: Number((ph.cuMmol ?? 0).toFixed(3)),
    phBr2Mmol: Number((ph.br2Mmol ?? 0).toFixed(3)),
    phAgMmol: agExcessMmol,
    // HNO₃ riêng (sản phẩm R13 / dư R20) — tách khỏi HCl.
    phHno3Mmol: Number((ph.hno3Mmol ?? 0).toFixed(3)),
    vesselDissolvedMmol,
    vesselPrecipitate: precipitate,
    vesselPrecipitateMassG: Number(precipitateMassG.toFixed(3)),
    vesselSolidType: first ? first.type : 'none',
    vesselSolidMassG: first ? first.massG : 0,
    vesselSecondSolidType: second ? second.type : 'none',
    vesselSecondSolidMassG: second ? second.massG : 0,
    reactionProductsPublished: true,
    vesselLastReactionId: solution.reactionId,
    vesselLastReactionInputs: solution.inputs,
  };
}

/* ------------------------------------------------------------------ */
/* Công bố sản phẩm khi rót trộn 2 dung dịch — mục 5.1 + 5.3          */
/*                                                                     */
/* Khác với phản ứng ống nghiệm (tính theo MẺ — cộng dồn), phản ứng   */
/* lỏng–lỏng tính theo TỔNG (số mol đã theo dõi trong bình là tổng    */
/* lượng đã rót vào từ đầu) nên kết tủa + chất tan GHI ĐÈ theo tổng   */
/* (không cộng dồn — nếu không sẽ đếm trùng). ph*Mmol cũng ghi đè    */
/* bằng số dư sau phản ứng (stoichToPhInput).                          */
/* ------------------------------------------------------------------ */

export function publishLiquidReactionProducts(
  st: VesselCompositionLike,
): PublishedProductsPatch | null {
  let solved: ReturnType<typeof vesselStoichFromState>;
  try {
    solved = vesselStoichFromState(st);
  } catch {
    return null;
  }
  if (!solved) return null;
  const { solution } = solved;
  const def = STOICH_REACTIONS[solution.reactionId];
  const reactedMol = (id: string) => solution.reactedMoles[id] ?? 0;
  const hEqOf = (id: string) =>
    def?.reactants.find((r) => r.id === id)?.hEqPerMol ?? 0;

  // --- Số dư sau phản ứng: BẢO TOÀN (trước − đã phản ứng + tạo mới).
  // Mẻ giải chỉ tính phần thuốc thử HIỆN CÓ trong bình (đã gồm mẻ
  // trước còn dư + phần mới rót vào); acid/chất tan KHÁN GIẢ từ mẻ
  // trước (VD: HNO₃ cũ sau R13 vừa đủ — không tham gia R13) phải
  // được giữ lại. Ghi đè bằng số dư của riêng mẻ giải sẽ làm mất
  // HNO₃ cũ (lỗi biên R13: rót thêm AgNO₃ tính thừa AgCl) và sai
  // pH/lần rót sau. Với mẻ giải đầu tiên (chưa có khán giả) thì
  // công thức này cho đúng số dư như cũ (dư + sản phẩm).
  const consumedAcidEqMmol = ['hcl', 'h2so4', 'hno3'].reduce(
    (sum, id) => sum + reactedMol(id) * hEqOf(id) * 1000,
    0,
  );
  const producedAcidEqMmol = def?.acidProduct
    ? (solution.products[def.acidProduct.id]?.moles ?? 0) *
      def.acidProduct.hEqPerMol *
      1000
    : 0;
  const producedBaseEqMmol = def?.baseProduct
    ? (solution.products[def.baseProduct.id]?.moles ?? 0) *
      def.baseProduct.ohEqPerMol *
      1000
    : 0;
  const r3 = (v: number) => Number(Math.max(0, v).toFixed(3));
  // HNO₃ riêng: trước − HNO₃ đã phản ứng (R20) + HNO₃ tạo mới (R13).
  // Không bao giờ vượt tổng acid (trung hòa hỗn hợp HCl+HNO₃ thì
  // phần còn lại tính theo tổng acid).
  const postHno3Mmol = Math.min(
    r3(
      (st.phHno3Mmol ?? 0) -
        reactedMol('hno3') * Math.max(1, hEqOf('hno3')) * 1000 +
        (def?.acidProduct?.id === 'hno3' ? producedAcidEqMmol : 0),
    ),
    r3((st.phAcidMmol ?? 0) - consumedAcidEqMmol + producedAcidEqMmol),
  );
  const postAcidMmol = r3(
    (st.phAcidMmol ?? 0) - consumedAcidEqMmol + producedAcidEqMmol,
  );
  const postBaseMmol = r3(
    (st.phBaseMmol ?? 0) -
      reactedMol('naoh') * 1000 +
      producedBaseEqMmol,
  );
  const postCuMmol = r3((st.phCuMmol ?? 0) - reactedMol('cuso4') * 1000);
  const postBr2Mmol = r3((st.phBr2Mmol ?? 0) - reactedMol('br2') * 1000);
  const postAgMmol = r3((st.phAgMmol ?? 0) - reactedMol('agno3') * 1000);

  const dissolved = { ...(st.vesselDissolvedMmol ?? {}) };
  // Sản phẩm tan CỘNG DỒN với mẻ trước (VD: HNO₃ mẻ R13 trước + mẻ
  // mới rót thêm AgNO₃) — ghi đè sẽ làm mất sản phẩm mẻ trước.
  for (const [id, mmol] of Object.entries(productAqueousMmol(solution))) {
    const key = normalizeDissolvedId(id);
    dissolved[key] = Number(((dissolved[key] ?? 0) + mmol).toFixed(3));
  }
  // Chất dư dạng dung dịch (VD: FeCl₃ dư sau R21, HNO₃ dư sau R20)
  // vẫn còn tan trong bình — ghi vào sổ chất tan (ghi đè: số dư là
  // lượng CÒN LẠI, không cộng dồn).
  for (const [id, amt] of Object.entries(solution.excess)) {
    if (amt.moles <= 0.0000001) continue;
    const reactant = reactantOf(solution.reactionId, id);
    if (reactant?.phase === 'aqueous' || reactant?.phase === 'solution') {
      if (DISSOLVED_PRODUCT_INFO[id as DissolvedProductId]) {
        dissolved[id] = Number((amt.moles * 1000).toFixed(3));
      }
    }
  }
  for (const id of Object.keys(dissolved)) {
    if (dissolved[id] <= 0.0005) delete dissolved[id];
  }

  let precipitate: 'none' | PrecipitateId | 'ag2o' = st.vesselPrecipitate ?? 'none';
  let precipitateMassG = st.vesselPrecipitateMassG ?? 0;
  for (const [id, amt] of Object.entries(solution.products)) {
    if (amt.moles <= 0.0000001) continue;
    const product = productOf(solution.reactionId, id);
    if (product?.phase !== 'solid') continue;
    const ppt = SOLID_PRODUCT_TO_PRECIPITATE[id];
    if (ppt) {
      // Kết tủa CỘNG DỒN với mẻ trước khi cùng loại (VD: AgCl mẻ R13
      // trước + mẻ mới) — ghi đè sẽ làm "mất" kết tủa mẻ trước.
      // Làm tròn 3 chữ số thập phân: kết tủa thường nhỏ (VD Cu(OH)₂
      // 0,011 g) — làm tròn 2 chữ số sẽ mất gần hết (0,01 g).
      if (precipitate === ppt) {
        precipitateMassG = Number((precipitateMassG + amt.grams).toFixed(3));
      } else {
        precipitate = ppt;
        precipitateMassG = Number(amt.grams.toFixed(3));
      }
    }
  }

  const agExcessMmol = postAgMmol;

  // R13 vừa đủ (HCl hết hẳn): acid còn lại là HNO₃ — đổi danh tính
  // dung dịch để lần rót NaOH sau giải đúng R20 (thay vì R10).
  let liquidSubstance: TubeLiquidId | undefined;
  if (
    solution.reactionId === 'agno3-hcl' &&
    (solution.excess['hcl']?.moles ?? 0) <= 0.00005
  ) {
    liquidSubstance = 'hno3';
  }

  return {
    // Số dư bảo toàn (trước − đã phản ứng + tạo mới) — xem ghi chú
    // ở đầu hàm: ghi đè bằng số dư mẻ giải sẽ làm mất khán giả.
    phAcidMmol: postAcidMmol,
    phBaseMmol: postBaseMmol,
    phCuMmol: postCuMmol,
    phBr2Mmol: postBr2Mmol,
    phAgMmol: agExcessMmol,
    // HNO₃ riêng (sản phẩm R13 / dư R20) — tách khỏi HCl.
    phHno3Mmol: postHno3Mmol,
    vesselDissolvedMmol: dissolved,
    vesselPrecipitate: precipitate,
    vesselPrecipitateMassG: Number(precipitateMassG.toFixed(3)),
    // Phản ứng lỏng–lỏng không chạm tới ngăn chất rắn — giữ nguyên.
    vesselSolidType: st.vesselSolidType ?? 'none',
    vesselSolidMassG: st.vesselSolidMassG ?? 0,
    vesselSecondSolidType: st.vesselSecondSolidType ?? 'none',
    vesselSecondSolidMassG: st.vesselSecondSolidMassG ?? 0,
    reactionProductsPublished: true,
    vesselLastReactionId: solution.reactionId,
    vesselLastReactionInputs: solution.inputs,
    ...(liquidSubstance ? { liquidSubstance } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Tra cứu phase của chất trong STOICH_REACTIONS (nội bộ)              */
/* ------------------------------------------------------------------ */

function reactantOf(reactionId: string, speciesId: string) {
  return STOICH_REACTIONS[reactionId]?.reactants.find((r) => r.id === speciesId);
}

function productOf(reactionId: string, speciesId: string) {
  return STOICH_REACTIONS[reactionId]?.products.find((p) => p.id === speciesId);
}

/** mmol sản phẩm pha 'aqueous' của một StoichSolution. */
export function productAqueousMmol(solution: {
  reactionId: string;
  products: Record<string, { moles: number; grams: number }>;
}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, amt] of Object.entries(solution.products)) {
    const product = productOf(solution.reactionId, id);
    if (product?.phase === 'aqueous' && amt.moles > 0.0000001) {
      out[id] = Number((amt.moles * 1000).toFixed(3));
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Hút bằng pipette từ bình — mục 5.2 (Q1)                            */
/*                                                                     */
/* Lấy đúng tỉ lệ: V hút / V bình. Pipette mang theo số mol thực tế   */
/* (ph*Mmol + vesselDissolvedMmol tỉ lệ), KHÔNG tính lại từ nồng độ   */
/* lọ gốc. Trả về cả lượng cần trừ khỏi bình nguồn.                    */
/* ------------------------------------------------------------------ */

export interface PipetteDrawResult {
  /** Thể tích thực tế hút được (mL) — bằng lượng yêu cầu, hoặc hết
   *  bình nếu bình còn ít hơn. */
  ml: number;
  acidMmol: number;
  baseMmol: number;
  cuMmol: number;
  br2Mmol: number;
  agMmol: number;
  /** Số mol HNO₃ riêng trong phần acid hút được (mmol) — để rót vào
   *  AgNO₃ không tính HNO₃ thành HCl. */
  hno3Mmol: number;
  dissolvedMmol: Record<string, number>;
  /** Chất lỏng chính mang theo (để pipette hiển thị đúng màu). */
  liquidSubstance: TubeLiquidId;
}

export function pipetteDrawFromVessel(
  st: VesselCompositionLike,
  requestedMl: number,
): PipetteDrawResult | null {
  const availMl = Math.max(
    0,
    st.baseLiquidLevelMl ?? st.liquidLevelMl ?? 0,
  );
  if (availMl <= 0.5) return null;
  const ml = Number(Math.min(Math.max(0, requestedMl), availMl).toFixed(1));
  if (ml <= 0.05) return null;
  const frac = ml / availMl;
  const r3 = (v: number) => Number((v * frac).toFixed(3));
  return {
    ml,
    acidMmol: r3(st.phAcidMmol ?? 0),
    baseMmol: r3(st.phBaseMmol ?? 0),
    cuMmol: r3(st.phCuMmol ?? 0),
    br2Mmol: r3(st.phBr2Mmol ?? 0),
    agMmol: r3(st.phAgMmol ?? 0),
    hno3Mmol: r3(st.phHno3Mmol ?? 0),
    dissolvedMmol: scaleDissolvedMmol(st.vesselDissolvedMmol, frac),
    liquidSubstance: st.liquidSubstance ?? 'water',
  };
}

/* ------------------------------------------------------------------ */
/* Múc bằng thìa từ bình — mục 5.4                                     */
/* ------------------------------------------------------------------ */

export interface SpoonScoopVesselResult {
  /** Loại chất rắn múc được. */
  solidId: RecoveredSolidId;
  /** Khối lượng thực tế múc được (g) — cắt về lượng còn lại. */
  takeG: number;
  /** Khối lượng còn lại trong bình sau khi múc (g). */
  remainingG: number;
  /** true = múc từ kết tủa (vesselPrecipitateMassG), false = múc từ
   *  ngăn chất rắn (vesselSolidMassG / vesselSecondSolidMassG). */
  fromPrecipitate: boolean;
}

/**
 * Tìm chất rắn có thể múc trong bình (ưu tiên: kết tủa → chất rắn
 * ngăn 1 → chất rắn ngăn 2). Trả về null khi bình không còn gì để múc.
 * `wantedId` (nếu có) chỉ múc đúng loại đó.
 */
export function spoonScoopFromVessel(
  st: VesselCompositionLike,
  requestedG: number,
  wantedId?: string,
): SpoonScoopVesselResult | null {
  const candidates: Array<{
    solidId: RecoveredSolidId;
    availG: number;
    fromPrecipitate: boolean;
  }> = [];
  const ppt = st.vesselPrecipitate ?? 'none';
  const pptMass = st.vesselPrecipitateMassG ?? 0;
  if (ppt !== 'none' && pptMass > 0.05) {
    candidates.push({
      solidId: ppt as RecoveredSolidId,
      availG: pptMass,
      fromPrecipitate: true,
    });
  }
  const s1 = st.vesselSolidType ?? 'none';
  const m1 = st.vesselSolidMassG ?? 0;
  if (s1 !== 'none' && m1 > 0.05) {
    candidates.push({ solidId: s1 as RecoveredSolidId, availG: m1, fromPrecipitate: false });
  }
  const s2 = st.vesselSecondSolidType ?? 'none';
  const m2 = st.vesselSecondSolidMassG ?? 0;
  if (s2 !== 'none' && m2 > 0.05) {
    candidates.push({ solidId: s2 as RecoveredSolidId, availG: m2, fromPrecipitate: false });
  }
  const pick = wantedId
    ? candidates.find((c) => c.solidId === wantedId)
    : candidates[0];
  if (!pick) return null;
  const takeG = Number(
    Math.min(Math.max(0, requestedG), pick.availG).toFixed(2),
  );
  if (takeG <= 0.05) return null;
  return {
    solidId: pick.solidId,
    takeG,
    remainingG: Number((pick.availG - takeG).toFixed(2)),
    fromPrecipitate: pick.fromPrecipitate,
  };
}

/* ------------------------------------------------------------------ */
/* Dung dịch NaOH từ Natri + Nước (R19) — mục 2.1                     */
/* ------------------------------------------------------------------ */

export interface NaH2OSolutionInfo {
  naohMmol: number;
  naohMassG: number;
  /** Nồng độ thực tế (mol/L). */
  concentrationM: number;
  /** pH ước tính (14 + log[OH⁻], kẹp 1–14). */
  ph: number;
  /** Nhãn nguồn (Q11): "NaOH tự điều chế (từ Na + H₂O, 0,5 g Na, 0,043 M)". */
  sourceLabelVi: string;
}

export function naH2OSolution(
  droppedMassG: number,
  waterMl: number,
): NaH2OSolutionInfo | null {
  if (droppedMassG <= 0 || waterMl <= 0) return null;
  const solution = solveStoichiometry('na-h2o', [
    { speciesId: 'na', amount: droppedMassG, unit: 'g' },
    { speciesId: 'h2o', amount: waterMl, unit: 'mL' },
  ]);
  const naohMoles = solution.products['naoh']?.moles ?? 0;
  const naohMmol = Number((naohMoles * 1000).toFixed(3));
  const concentrationM = waterMl > 0 ? naohMoles / (waterMl / 1000) : 0;
  const ph = Math.max(
    1,
    Math.min(14, 14 + Math.log10(Math.max(1e-14, concentrationM))),
  );
  const concStr = concentrationM.toFixed(3).replace('.', ',');
  return {
    naohMmol,
    naohMassG: Number((naohMoles * 40).toFixed(2)),
    concentrationM: Number(concentrationM.toFixed(4)),
    ph: Number(ph.toFixed(1)),
    sourceLabelVi: `NaOH tự điều chế (từ Na + H₂O, ${droppedMassG.toFixed(1).replace('.', ',')} g Na, ${concStr} M)`,
  };
}

/* ------------------------------------------------------------------ */
/* Sản phẩm Na + Cl₂ (R15) và Fe + Cl₂ (R16) — mục 3                  */
/* ------------------------------------------------------------------ */

export interface NaClProducts {
  naclMassG: number;
  naclMoles: number;
  /** Khí Cl₂ còn lại trong bình (mL). */
  cl2RemainingMl: number;
  /** Natri còn dư trong bình (g) — KHÔNG được lấy ra (mục 7 #R-4). */
  sodiumLeftoverG: number;
}

export function naClProducts(
  sodiumMassG: number,
  cl2AvailableMl = 250,
): NaClProducts {
  const solution = solveStoichiometry('na-cl', [
    { speciesId: 'na', amount: Math.max(0, sodiumMassG), unit: 'g' },
    { speciesId: 'cl2', amount: Math.max(0, cl2AvailableMl), unit: 'mL' },
  ]);
  const naclMoles = solution.products['nacl']?.moles ?? 0;
  return {
    naclMassG: Number((naclMoles * 58.5).toFixed(2)),
    naclMoles: Number(naclMoles.toFixed(4)),
    cl2RemainingMl: Number(
      ((solution.excess['cl2']?.ml ?? 0)).toFixed(1),
    ),
    sodiumLeftoverG: Number(
      (solution.excess['na']?.grams ?? 0).toFixed(2),
    ),
  };
}

export interface FeClProducts {
  feCl3MassG: number;
  feCl3Mmol: number;
  cl2RemainingMl: number;
  feLeftoverG: number;
}

export function feClProducts(
  feMassG: number,
  cl2AvailableMl = 250,
): FeClProducts {
  // Dùng engine chung 'fe-cl' (đã kiểm chứng chéo với feClStoich.ts
  // trong test định lượng) để tính đúng với Cl₂ còn lại trong bình
  // dùng chung (không phải lúc nào cũng đầy 250 mL).
  if (cl2AvailableMl >= 249.5) {
    const r = solveFeClStoich(Math.max(0, feMassG));
    return {
      feCl3MassG: Number(r.feCl3MassG.toFixed(2)),
      feCl3Mmol: Number((r.feCl3Moles * 1000).toFixed(3)),
      cl2RemainingMl: Number(r.cl2RemainingMl.toFixed(1)),
      feLeftoverG: Number(r.feRemainingG.toFixed(2)),
    };
  }
  const solution = solveStoichiometry('fe-cl', [
    { speciesId: 'fe', amount: Math.max(0, feMassG), unit: 'g' },
    { speciesId: 'cl2', amount: Math.max(0, cl2AvailableMl), unit: 'mL' },
  ]);
  const feCl3Moles = solution.products['fecl3']?.moles ?? 0;
  return {
    feCl3MassG: Number((feCl3Moles * 162.5).toFixed(2)),
    feCl3Mmol: Number((feCl3Moles * 1000).toFixed(3)),
    cl2RemainingMl: Number((solution.excess['cl2']?.ml ?? 0).toFixed(1)),
    feLeftoverG: Number((solution.excess['fe']?.grams ?? 0).toFixed(2)),
  };
}

/* ------------------------------------------------------------------ */
/* Q6 — Đun Cu(OH)₂ → CuO + H₂O (Tran chốt làm luôn 23:06 +07)        */
/* Cu(OH)₂ (98) → CuO (80) + H₂O (18). Màu: kết tủa xanh lam → bột   */
/* đen. Đun trên đèn cồn, cần kẹp gỗ / bát sứ (vesselHeating).        */
/* ------------------------------------------------------------------ */

export interface Cuoh2HeatingResult {
  cuoMassG: number;
  waterMassG: number;
}

export function heatCuoh2ToCuo(cuoh2MassG: number): Cuoh2HeatingResult {
  const moles = Math.max(0, cuoh2MassG) / 98;
  return {
    cuoMassG: Number((moles * 80).toFixed(2)),
    waterMassG: Number((moles * 18).toFixed(2)),
  };
}

/* ------------------------------------------------------------------ */
/* Cổng kiểm tra an toàn khi lấy ra — mục 6 + 7 (dạng thuần logic)    */
/*                                                                     */
/* Trả về null = được lấy; ngược lại = {level, messageVi} để UI chặn  */
/* + hiện cảnh báo. PPE (R-5) và cảnh báo khí Br₂ (R-13) cần trạng   */
/* giao diện toàn cục nên KHÔNG kiểm ở đây — UI kiểm riêng tại chỗ    */
/* lấy (xem LabViewport3D / InspectorPanel).                           */
/* ------------------------------------------------------------------ */

export interface ReuseGateResult {
  level: 'red' | 'amber';
  messageVi: string;
}

export function reuseGateForVessel(
  st: VesselCompositionLike,
  naH2O?: { running: boolean; done: boolean; cooled: boolean } | null,
): ReuseGateResult | null {
  // 6.2 — Phản ứng ống nghiệm đang chạy (bọt khí chưa hết).
  const rx = st.vesselGasReaction ?? 'none';
  if (rx !== 'none' && (st.reactionProgress ?? 0) < 0.999) {
    return {
      level: 'amber',
      messageVi:
        'Đợi phản ứng kết thúc hẳn mới lấy dung dịch/chất rắn ra — thành phần trong bình chưa ổn định, số mol lấy ra sẽ không đúng.',
    };
  }
  // 6.2/6.3 — Natri + Nước đang chạy hoặc chưa nguội.
  if (naH2O) {
    if (naH2O.running) {
      return {
        level: 'amber',
        messageVi:
          'Đợi phản ứng Natri + Nước kết thúc hẳn mới lấy dung dịch ra — natri đang tan, dung dịch chưa ổn định.',
      };
    }
    if (naH2O.done && !naH2O.cooled) {
      return {
        level: 'amber',
        messageVi:
          'Đợi dung dịch nguội hẳn mới lấy ra — dung dịch NaOH nóng, ăn mòn.',
      };
    }
  }
  // 6.6 — Bình đang đun trên đèn cồn.
  if (st.vesselHeating) {
    return {
      level: 'amber',
      messageVi:
        'Hạ bình xuống khỏi đèn cồn, đợi nguội rồi mới lấy dung dịch/chất rắn ra.',
    };
  }
  // 6.5/R-4 — Bình clo còn natri kim loại chưa phản ứng hết.
  if (
    st.naClReactionDone &&
    (st.naClSodiumMassG ?? 0) > 0
  ) {
    const leftover = naClProducts(st.naClSodiumMassG ?? 0).sodiumLeftoverG;
    if (leftover > 0.05) {
      return {
        level: 'red',
        messageVi:
          'KHÔNG lấy natri kim loại còn thừa ra — natri gặp nước/độ ẩm sẽ phản ứng mạnh, sinh H₂ + NaOH, gây bỏng/cháy. Để nguyên trong bình, gọi giáo viên xử lý khi dọn dẹp.',
      };
    }
  }
  // Bình clo đang chạy / chưa nguội: đợi như ống nghiệm.
  if (
    (st.naClReactionRunning || st.feClReactionRunning) ||
    ((st.naClReactionDone || st.feClReactionDone) &&
      !(st.naClFlaskCooled ?? true) &&
      !(st.feClFlaskCooled ?? true))
  ) {
    return {
      level: 'amber',
      messageVi:
        'Đợi phản ứng trong bình clo kết thúc và bình nguội hẳn mới lấy sản phẩm ra.',
    };
  }
  return null;
}

/** Bình có gì để lấy ra không (dung dịch / rắn / kết tủa). */
export function vesselHasReusableContent(st: VesselCompositionLike): boolean {
  const liquidMl = st.baseLiquidLevelMl ?? st.liquidLevelMl ?? 0;
  const hasLiquid =
    liquidMl > 0.5 &&
    (st.liquidSubstance !== undefined && st.liquidSubstance !== 'water'
      ? true
      : dissolvedTotalMmol(st.vesselDissolvedMmol) > 0.0005 ||
        (st.phAcidMmol ?? 0) > 0.0005 ||
        (st.phBaseMmol ?? 0) > 0.0005 ||
        (st.phCuMmol ?? 0) > 0.0005 ||
        (st.phBr2Mmol ?? 0) > 0.0005 ||
        (st.phAgMmol ?? 0) > 0.0005);
  const hasSolid =
    ((st.vesselSolidType ?? 'none') !== 'none' && (st.vesselSolidMassG ?? 0) > 0.05) ||
    ((st.vesselSecondSolidType ?? 'none') !== 'none' && (st.vesselSecondSolidMassG ?? 0) > 0.05);
  const hasPrecipitate =
    (st.vesselPrecipitate ?? 'none') !== 'none' &&
    (st.vesselPrecipitateMassG ?? 0) > 0.05;
  return hasLiquid || hasSolid || hasPrecipitate;
}

/* ------------------------------------------------------------------ */
/* Thẻ Kết Quả sau khi đã công bố — dùng lượng GỐC đã lưu              */
/*                                                                     */
/* vesselStoichFromState suy lại từ trạng thái HIỆN TẠI của bình; sau  */
/* khi ph*Mmol đã hiệu chỉnh về số dư thì suy lại sẽ ra lượng chất    */
/* đã cho vào SAI (VD: CuSO₄ chỉ còn số dư). Vì vậy lúc công bố,     */
/* publish* lưu lại lượng GỐC vào vesselLastReactionInputs; thẻ Kết   */
/* Quả ưu tiên giải lại từ lượng gốc này. Khi bắt đầu phản ứng mới,   */
/* App xóa vesselLastReactionInputs để thẻ giải lại từ trạng thái mới. */
/* ------------------------------------------------------------------ */

export function vesselStoichForCard(st: VesselCompositionLike) {
  if (
    st.vesselLastReactionId &&
    st.vesselLastReactionInputs &&
    st.vesselLastReactionInputs.length > 0
  ) {
    try {
      const solution = solveStoichiometry(
        st.vesselLastReactionId,
        st.vesselLastReactionInputs,
      );
      const totalVolumeMl = Math.max(
        0,
        st.baseLiquidLevelMl ?? st.liquidLevelMl ?? 0,
      );
      return {
        reactionId: st.vesselLastReactionId,
        solution,
        // pH tính trên TỔNG H⁺ còn trong bình (gồm H⁺ khán giả từ mẻ
        // trước — VD: HNO₃ cũ sau R13 vừa đủ khi rót thêm AgNO₃).
        ph: computePostReactionPh(
          solution,
          totalVolumeMl,
          spectatorAcidMmol(st, st.vesselLastReactionInputs) / 1000,
        ),
        totalVolumeMl,
      };
    } catch {
      // Lượng gốc không giải được (VD: bình đã rửa) → rơi về suy lại.
    }
  }
  return vesselStoichFromState(st);
}

/** Nồng độ mol của một chất tan trong bình (mol/L) — để panel hiển thị. */
export function dissolvedConcentrationM(
  mmol: number,
  volumeMl: number,
): number {
  if (volumeMl <= 0) return 0;
  return Number((mmol / volumeMl).toFixed(4));
}

/** Dung dịch NaOH trong bình có phải từ Na + H₂O không (để panel ghi
 *  đúng nguồn — Q11 "tự điều chế"). */
export function solutionSourceLabel(
  st: VesselCompositionLike,
): string | null {
  if (st.naohSourceLabelVi) return st.naohSourceLabelVi;
  return null;
}

/** Kiểm tra nhanh: dung dịch trong pipette có phải từ bình (đã hút từ
 *  bình — dùng pipette*Mmol) hay từ lọ (dùng pourEquivalents). */
export function pipetteHasTrackedMoles(pipette: {
  pipetteAcidMmol?: number;
  pipetteBaseMmol?: number;
  pipetteCuMmol?: number;
  pipetteBr2Mmol?: number;
  pipetteAgMmol?: number;
  pipetteHno3Mmol?: number;
  pipetteDissolvedMmol?: Record<string, number>;
}): boolean {
  return (
    pipette.pipetteAcidMmol !== undefined ||
    pipette.pipetteBaseMmol !== undefined ||
    pipette.pipetteCuMmol !== undefined ||
    pipette.pipetteBr2Mmol !== undefined ||
    pipette.pipetteAgMmol !== undefined ||
    pipette.pipetteHno3Mmol !== undefined ||
    pipette.pipetteDissolvedMmol !== undefined
  );
}

export { SOLUTION_MOLARITY_M };
