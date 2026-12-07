import type { SceneInstance } from './kieu-du-lieu';
import { LAB_STAND_DIM } from '../phong-lab-3d/luc-ke/cau-hinh';

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// ============================================================================
// 1. Môi trường bàn thí nghiệm & Kệ gỗ treo tường
// ============================================================================

export const BENCH_SURFACE_Y = 0.82;

export const WALL_SHELF_BACK_Z = -3.75;
export const WALL_SHELF_DEPTH_M = 0.28;
export const WALL_SHELF_FRONT_Z = Number(
  (WALL_SHELF_BACK_Z + WALL_SHELF_DEPTH_M).toFixed(3),
);
export const WALL_SHELF_CENTER_Z = Number(
  (WALL_SHELF_BACK_Z + WALL_SHELF_DEPTH_M / 2).toFixed(3),
);
export const WALL_SHELF_THICKNESS_M = 0.028;

export const WALL_SHELF_MIN_X = 2.58;
export const WALL_SHELF_MAX_X = 5.06;
export const WALL_SHELF_WIDTH_M = Number(
  (WALL_SHELF_MAX_X - WALL_SHELF_MIN_X).toFixed(3),
);
export const WALL_SHELF_CENTER_X = Number(
  ((WALL_SHELF_MIN_X + WALL_SHELF_MAX_X) / 2).toFixed(3),
);

export const SHELF_1_TOP_Y = 1.82;
export const SHELF_2_TOP_Y = 2.3;
export const WALL_SHELF_SURFACE_CLEARANCE_M = 0.002;

export interface WallShelfSurfaceSpec {
  surfaceId: 'wall-shelf-1' | 'wall-shelf-2';
  tier: 1 | 2;
  labelVi: string;
  topY: number;
  bottomY: number;
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
}

export const WALL_SHELF_SURFACES: readonly [
  WallShelfSurfaceSpec,
  WallShelfSurfaceSpec,
] = [
  {
    surfaceId: 'wall-shelf-1',
    tier: 1,
    labelVi: 'Kệ Gỗ Treo Tường — Tầng 1 (dưới)',
    topY: SHELF_1_TOP_Y,
    bottomY: Number((SHELF_1_TOP_Y - WALL_SHELF_THICKNESS_M).toFixed(4)),
    bounds: {
      minX: WALL_SHELF_MIN_X,
      maxX: WALL_SHELF_MAX_X,
      minZ: WALL_SHELF_BACK_Z,
      maxZ: WALL_SHELF_FRONT_Z,
    },
  },
  {
    surfaceId: 'wall-shelf-2',
    tier: 2,
    labelVi: 'Kệ Gỗ Treo Tường — Tầng 2 (trên)',
    topY: SHELF_2_TOP_Y,
    bottomY: Number((SHELF_2_TOP_Y - WALL_SHELF_THICKNESS_M).toFixed(4)),
    bounds: {
      minX: WALL_SHELF_MIN_X,
      maxX: WALL_SHELF_MAX_X,
      minZ: WALL_SHELF_BACK_Z,
      maxZ: WALL_SHELF_FRONT_Z,
    },
  },
] as const;

export function matchWallShelfAtWorldPosition(
  worldX: number,
  worldY: number,
  worldZ: number,
): WallShelfSurfaceSpec | null {
  if (
    worldX < WALL_SHELF_MIN_X - 0.12 ||
    worldX > WALL_SHELF_MAX_X + 0.12 ||
    worldZ < WALL_SHELF_BACK_Z - 0.08 ||
    worldZ > WALL_SHELF_FRONT_Z + 0.18
  ) {
    return null;
  }
  let best: WallShelfSurfaceSpec | null = null;
  let bestDy = Infinity;
  for (const spec of WALL_SHELF_SURFACES) {
    const dy = Math.abs(worldY - spec.topY);
    if (dy < 0.24 && dy < bestDy) {
      bestDy = dy;
      best = spec;
    }
  }
  return best;
}

// ============================================================================
// 2. Quang học Laser & Âm học & Lực kế
// ============================================================================

export type OpticArchetype =
  | 'optic-prism-60'
  | 'optic-lens-converging'
  | 'optic-lens-diverging'
  | 'optic-lens-plano-convex'
  | 'optic-lens-plano-concave';

export function isOpticArchetype(arch?: string): arch is OpticArchetype {
  return (
    arch === 'optic-prism-60' ||
    arch === 'optic-lens-converging' ||
    arch === 'optic-lens-diverging' ||
    arch === 'optic-lens-plano-convex' ||
    arch === 'optic-lens-plano-concave'
  );
}

export const ACOUSTIC_WORLD_SCALE = 0.105;
export const MIC_YOKE_LOCAL_Y_M = 1.84 * ACOUSTIC_WORLD_SCALE;

export const DYNAMO_STB_WORLD_SCALE = 0.09;
export const STAND_CENTER_OFFSET_X = 0.525;
export const STAND_CENTER_OFFSET_Z = 0.3;
export const DYN_STAND_HANG_ROOT_Y_M =
  (LAB_STAND_DIM.RING_HANG_Y - LAB_STAND_DIM.HOOK_PIVOT_Y) *
  DYNAMO_STB_WORLD_SCALE;

export function parseDynStandSlotIndex(
  slot: SceneInstance['instanceState']['attachmentSlot'] | string | undefined,
): number | null {
  if (slot === 'dyn-stand-slot-0') return 0;
  if (slot === 'dyn-stand-slot-1') return 1;
  if (slot === 'dyn-stand-slot-2') return 2;
  return null;
}

export function getStandSlotLocalOffsetM(slotIndex: number): [number, number, number] {
  const clampedIdx = clampNumber(
    Math.round(slotIndex),
    0,
    LAB_STAND_DIM.HANG_SLOTS_X.length - 1,
  );
  const xM =
    (LAB_STAND_DIM.HANG_SLOTS_X[clampedIdx] + STAND_CENTER_OFFSET_X) *
    DYNAMO_STB_WORLD_SCALE;
  const yM = DYN_STAND_HANG_ROOT_Y_M;
  const zM =
    (LAB_STAND_DIM.CROSSBAR_Z + STAND_CENTER_OFFSET_Z) *
    DYNAMO_STB_WORLD_SCALE;
  return [
    Number(xM.toFixed(4)),
    Number(yM.toFixed(4)),
    Number(zM.toFixed(4)),
  ];
}

// ============================================================================
// 3. Bình thông nhau Pascal, Cân Roberval & Giấy chỉ thị pH / Quỳ
// ============================================================================

export const PASCAL_CONSTANTS = {
  S2_CM2: 10,
  S1_CM2: 20,
  WEIGHT_FORCE_N: 1.0,
  WEIGHT_MASS_G: 100,
  MAX_TOTAL_WEIGHTS: 8,
  CM_PER_UNIT_IMBALANCE: 1.0,
  MAX_DELTA_H1_CM: 2.5,
};

export const PAS_CYL_HEIGHT = 4.6;
export const PAS_EQUILIBRIUM_LIQUID_H = 2.25;
export const PAS_CM_TO_WORLD_Y = 0.38;

export function computePascalSimulationMetrics(n1: number, n2: number) {
  const {
    S1_CM2,
    S2_CM2,
    WEIGHT_FORCE_N,
    CM_PER_UNIT_IMBALANCE,
    MAX_DELTA_H1_CM,
  } = PASCAL_CONSTANTS;
  const clampedN1 = Math.max(0, Math.min(8, Math.round(n1)));
  const clampedN2 = Math.max(0, Math.min(8 - clampedN1, Math.round(n2)));

  const f1N = clampedN1 * WEIGHT_FORCE_N;
  const f2N = clampedN2 * WEIGHT_FORCE_N;

  const p1NCm2 = f1N / S1_CM2;
  const p2NCm2 = f2N / S2_CM2;
  const p1Pa = p1NCm2 * 10000;
  const p2Pa = p2NCm2 * 10000;

  const netImbalance = 0.5 * clampedN1 - clampedN2;
  const rawDeltaH1 = -netImbalance * CM_PER_UNIT_IMBALANCE;
  const deltaH1Cm = Math.max(
    -MAX_DELTA_H1_CM,
    Math.min(MAX_DELTA_H1_CM, rawDeltaH1),
  );
  const deltaH2Cm = -2 * deltaH1Cm;
  const displacedVolumeCm3 = Math.abs(S1_CM2 * deltaH1Cm);
  const isBalanced = Math.abs(netImbalance) < 1e-6;

  const liquidHeight1Units = clampNumber(
    PAS_EQUILIBRIUM_LIQUID_H + deltaH1Cm * PAS_CM_TO_WORLD_Y,
    0.45,
    PAS_CYL_HEIGHT - 0.35,
  );
  const liquidHeight2Units = clampNumber(
    PAS_EQUILIBRIUM_LIQUID_H + deltaH2Cm * PAS_CM_TO_WORLD_Y,
    0.45,
    PAS_CYL_HEIGHT - 0.35,
  );

  return {
    n1: clampedN1,
    n2: clampedN2,
    f1N,
    f2N,
    p1NCm2,
    p2NCm2,
    p1Pa,
    p2Pa,
    deltaH1Cm,
    deltaH2Cm,
    liquidHeight1Units,
    liquidHeight2Units,
    displacedVolumeCm3,
    isBalanced,
    equilibriumRatioTarget: 'n₁ = 2 · n₂  ⇔  F₂ / F₁ = S₂ / S₁ = 1 / 2',
  };
}

export function generateRandomMysteryMassG(): number {
  const steps = Math.floor(Math.random() * ((188 - 12) / 0.2 + 1));
  return Math.round((12 + steps * 0.2) * 10) / 10;
}

export const PH_PAPER_STRIP_COUNT = 6;
export const LITMUS_STRIP_COUNT = 6;

// ============================================================================
// 4. Tính toán phản ứng hóa học Đồng (Cu) & Thanh sắt uốn cong (Fe + AgNO3)
// ============================================================================

export function computeCopperReactionInfo(mode: string, progress: number): {
  currentMassG: number;
  badgeText: string;
  equationText: string;
  detailText: string;
} {
  const p = clampNumber(progress, 0, 1);
  switch (mode) {
    case 'o2': {
      const m = 3.0 + 0.75 * p;
      return {
        currentMassG: m,
        badgeText: 'Oxi hóa nhiệt: Phủ CuO đen',
        equationText: '2Cu + O₂ —(t°)→ 2CuO (đen)',
        detailText: `Đun nóng với O₂: Bề mặt đồng chuyển thành Đồng(II) oxit (CuO) màu đen. Khối lượng chất rắn tăng từ 3,00g lên ${m.toFixed(2).replace('.', ',')} g.`,
      };
    }
    case 'cl2': {
      const m = 3.0 + 1.5 * p;
      return {
        currentMassG: m,
        badgeText: 'Tác dụng với Cl₂ / S (t°)',
        equationText: 'Cu + Cl₂ —(t°)→ CuCl₂ • Cu + S —(t°)→ CuS',
        detailText: `Đun nóng trong khí Clo tạo khói nâu vàng CuCl₂ hoặc với Lưu huỳnh tạo lớp CuS đen (m = ${m.toFixed(2).replace('.', ',')} g).`,
      };
    }
    case 'hcl_o2': {
      const m = 3.0 - 0.85 * p;
      return {
        currentMassG: m,
        badgeText: 'HCl / H₂SO₄ loãng + O₂',
        equationText: '2Cu + 4H⁺ + O₂ → 2Cu²⁺ (xanh) + 2H₂O',
        detailText: `Đồng không phản ứng với HCl/H₂SO₄ loãng khi thiếu O₂, nhưng tan dần khi có mặt O₂ tạo dung dịch muối Cu²⁺ màu xanh lam.`,
      };
    }
    case 'hno3_conc': {
      const m = 3.0 * (1 - p * 0.8);
      return {
        currentMassG: m,
        badgeText: 'HNO₃ đặc: Khí NO₂ nâu đỏ',
        equationText: 'Cu + 4HNO₃(đặc) → Cu(NO₃)₂ + 2NO₂↑ + 2H₂O',
        detailText: `Vòng đồng tan mạnh trong HNO₃ đặc, sủi khí NO₂ màu nâu đỏ và tạo dung dịch Cu(NO₃)₂ xanh lam (m còn lại = ${m.toFixed(2).replace('.', ',')} g).`,
      };
    }
    case 'hno3_dil': {
      const m = 3.0 * (1 - p * 0.65);
      return {
        currentMassG: m,
        badgeText: 'HNO₃ loãng: Khí NO hóa nâu',
        equationText: '3Cu + 8HNO₃(loãng) → 3Cu(NO₃)₂ + 2NO↑ + 4H₂O',
        detailText: `Bọt khí NO không màu thoát lên mặt thoáng gặp O₂ không khí hóa nâu đỏ NO₂.`,
      };
    }
    case 'agno3': {
      const m = 3.0 + (3.24 - 0.96) * p;
      return {
        currentMassG: m,
        badgeText: 'Phủ tinh thể Bạc (Ag↓)',
        equationText: 'Cu + 2AgNO₃ → Cu(NO₃)₂ (xanh) + 2Ag↓ (trắng bạc)',
        detailText: `Nhúng vào 300ml dd AgNO₃ 0,1M (0,03 mol): 0,96g Cu tan ra và 3,24g tinh thể Bạc (Ag↓) bám lấp lánh quanh vòng đồng → m rắn = ${m.toFixed(2).replace('.', ',')} g.`,
      };
    }
    default:
      return {
        currentMassG: 3.0,
        badgeText: 'Đồng nguyên chất (Cu · M=64)',
        equationText: 'Cu (M = 64 g/mol, rắn, đỏ hồng ánh kim) — Bền ở t° thường',
        detailText:
          'Vòng dây đồng nguyên chất (M = 64) nặng 3,00g (n = 0,0469 mol) được uốn tròn và xoắn gài hai đầu.',
      };
  }
}

export const BENT_IRON_BASE_MASS_G = 8.5;

export interface BentIronReactionReadout {
  currentMassG: number;
  depositedAgG: number;
  badgeText: string;
  equationText: string;
  detailText: string;
}

export function computeBentIronReactionInfo(
  mode: string,
  progress: number,
  excessAgNO3 = false,
): BentIronReactionReadout {
  const p = clampNumber(progress, 0, 1);
  if (mode === 'fe-agno3' && p > 0.01) {
    const reactedFeG = 0.28 * p;
    const depositedAgG = (reactedFeG / 56) * 2 * 108;
    const currentMassG = BENT_IRON_BASE_MASS_G - reactedFeG + depositedAgG;
    return {
      currentMassG: Number(currentMassG.toFixed(2)),
      depositedAgG: Number(depositedAgG.toFixed(2)),
      badgeText:
        p >= 0.99
          ? 'Đã phủ lớp Bạc (Ag↓) trắng sáng'
          : `Đang kết tủa Bạc (Ag↓) · ${Math.round(p * 100)}%`,
      equationText: excessAgNO3
        ? 'Fe + 2AgNO₃ → Fe(NO₃)₂ + 2Ag↓ (dư: Fe(NO₃)₂ + AgNO₃ → Fe(NO₃)₃ + Ag↓)'
        : 'Fe + 2AgNO₃ → Fe(NO₃)₂ + 2Ag↓',
      detailText:
        'Lớp kim loại bạc (Ag) màu trắng sáng bám ngoài phần thanh sắt ngập dung dịch; phía trên mặt thoáng giữ nguyên màu xám sắt.',
    };
  }
  return {
    currentMassG: BENT_IRON_BASE_MASS_G,
    depositedAgG: 0,
    badgeText: 'Sắt nguyên chất (Fe · M = 56)',
    equationText: 'Fe + 2AgNO₃ → Fe(NO₃)₂ + 2Ag↓',
    detailText:
      'Kéo thanh sắt uốn cong lại gần miệng lọ AgNO₃ đã mở nắp hoặc cốc chứa AgNO₃ để nhúng xuống.',
  };
}
