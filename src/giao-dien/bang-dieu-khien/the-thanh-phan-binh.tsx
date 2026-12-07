import React from 'react';
import { measureSolutionPh } from '../../phong-lab-3d/giay-ph/dong-co';
import {
  DISSOLVED_PRODUCT_INFO,
  REUSE_CHAIN_HINTS,
  dissolvedConcentrationM,
  naClProducts,
  solidSpecFor,
  vesselHasReusableContent,
  type VesselCompositionLike,
} from '../../phong-lab-3d/hoa-chat/san-pham-tai-su-dung';

/**
 * VesselCompositionCard — "Thành phần trong bình" (tái sử dụng sản phẩm,
 * mục 1.4 của TAI-SU-DUNG-SAN-PHAM-SPEC.md).
 *
 * Liệt kê những gì còn trong bình sau phản ứng để học sinh biết lấy gì
 * ra dùng tiếp: dung dịch (tên / mL / mmol / nồng độ / pH ước tính),
 * chất rắn ngăn 1–2, kết tủa (+ gam), dòng "Có thể dùng tiếp cho: …"
 * theo REUSE_CHAIN_HINTS. Khi bình cạn thì báo "không còn gì để lấy ra".
 * Dùng chung cho panel bình (InspectorPanel), panel Na + H₂O
 * (NaH2OControls) và tab bình clo.
 */
export function VesselCompositionCard({
  state,
  vesselName,
}: {
  state: VesselCompositionLike;
  vesselName: string;
}) {
  const liquidMl = Math.max(
    0,
    state.baseLiquidLevelMl ?? state.liquidLevelMl ?? 0,
  );
  const sub = state.liquidSubstance;
  const dissolved = state.vesselDissolvedMmol ?? {};
  const dissolvedEntries = Object.entries(dissolved).filter(
    ([, mmol]) => (mmol ?? 0) > 0.0005,
  );
  const hasContent = vesselHasReusableContent(state);

  // pH ước tính của dung dịch hiện tại (cùng engine đo pH của giấy).
  let phText: string | null = null;
  if (liquidMl > 0.5 && (sub !== undefined || dissolvedEntries.length > 0)) {
    try {
      const m = measureSolutionPh({
        liquid: sub ?? 'water',
        liquidMl,
        acidMmol: state.phAcidMmol,
        baseMmol: state.phBaseMmol,
        cuMmol: state.phCuMmol,
        br2Mmol: state.phBr2Mmol,
        agMmol: state.phAgMmol,
        dissolvedMmol: dissolved,
      });
      phText = `pH ≈ ${m.ph.toFixed(1)}`;
    } catch {
      phText = null;
    }
  }

  // Natri kim loại còn thừa trong bình clo (R-4): cảnh báo đỏ, không lấy ra.
  const naLeftoverG =
    state.naClReactionDone && (state.naClSodiumMassG ?? 0) > 0
      ? naClProducts(state.naClSodiumMassG ?? 0).sodiumLeftoverG
      : 0;

  const solidRows: Array<{
    id: string;
    label: string;
    massG: number;
    hint: string;
  }> = [];
  const s1 = state.vesselSolidType ?? 'none';
  const m1 = state.vesselSolidMassG ?? 0;
  if (s1 !== 'none' && m1 > 0.05) {
    const spec = solidSpecFor(s1);
    solidRows.push({
      id: s1,
      label: spec ? `${spec.nameVi} (${spec.formula})` : s1,
      massG: m1,
      hint: REUSE_CHAIN_HINTS[s1] ?? '',
    });
  }
  const s2 = state.vesselSecondSolidType ?? 'none';
  const m2 = state.vesselSecondSolidMassG ?? 0;
  if (s2 !== 'none' && m2 > 0.05) {
    const spec = solidSpecFor(s2);
    solidRows.push({
      id: s2,
      label: spec ? `${spec.nameVi} (${spec.formula})` : s2,
      massG: m2,
      hint: REUSE_CHAIN_HINTS[s2] ?? '',
    });
  }
  const ppt = state.vesselPrecipitate ?? 'none';
  const pptMass = state.vesselPrecipitateMassG ?? 0;
  if (ppt !== 'none' && pptMass > 0.05) {
    const spec = solidSpecFor(ppt);
    solidRows.push({
      id: ppt,
      label: `Kết tủa ${spec ? `${spec.nameVi} (${spec.formula})` : ppt}`,
      massG: pptMass,
      hint: REUSE_CHAIN_HINTS[ppt] ?? '',
    });
  }

  const liquidLabel =
    sub === 'hcl'
      ? 'HCl'
      : sub === 'h2so4'
        ? 'H₂SO₄'
        : sub === 'naoh'
          ? 'NaOH'
          : sub === 'cuso4'
            ? 'CuSO₄'
            : sub === 'br2'
              ? 'Br₂'
              : sub === 'agno3'
                ? 'AgNO₃'
                : sub === 'hno3'
                  ? 'HNO₃'
                  : sub === 'fecl3'
                    ? 'FeCl₃'
                    : sub === 'cu-no3-2'
                      ? 'Cu(NO₃)₂'
                      : sub === 'fe-no3-2'
                        ? 'Fe(NO₃)₂'
                        : sub === 'water'
                        ? 'Nước cất'
                        : 'Dung dịch';
  const liquidHint =
    sub && sub !== 'water' ? REUSE_CHAIN_HINTS[sub] ?? '' : '';

  return (
    <div className="p-2 rounded bg-slate-900/70 border border-slate-800 space-y-1.5 text-[11px]">
      <div className="font-semibold text-slate-200">
        🧪 Thành phần trong {vesselName}
      </div>
      {!hasContent && (
        <div className="text-[11px] text-slate-400">
          Bình đã cạn — không còn gì để lấy ra. Rót/hút/múc thêm hóa chất
          vào rồi làm phản ứng để có sản phẩm dùng lại.
        </div>
      )}
      {hasContent && (
        <>
          {liquidMl > 0.5 && (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Dung dịch:</span>
                <span className="font-mono font-semibold text-sky-300">
                  {state.naohSourceLabelVi && sub === 'naoh'
                    ? state.naohSourceLabelVi
                    : `${liquidLabel} — ${liquidMl.toFixed(0)} mL`}
                  {phText ? ` · ${phText}` : ''}
                </span>
              </div>
              {dissolvedEntries.map(([id, mmol]) => {
                const info =
                  DISSOLVED_PRODUCT_INFO[
                    id as keyof typeof DISSOLVED_PRODUCT_INFO
                  ];
                const conc = dissolvedConcentrationM(mmol, liquidMl);
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between pl-2 text-[10.5px]"
                  >
                    <span className="text-slate-400">
                      ↳ {info ? `${info.nameVi} (${info.formula})` : id}:
                    </span>
                    <span className="font-mono text-slate-200">
                      {mmol.toFixed(2)} mmol · {conc.toFixed(3)} M
                    </span>
                  </div>
                );
              })}
              {liquidHint && (
                <div className="pl-2 text-[10px] text-emerald-300">
                  Có thể dùng tiếp cho: {liquidHint}.
                </div>
              )}
            </div>
          )}
          {solidRows.map((row) => (
            <div key={row.id} className="space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">{row.label}:</span>
                <span className="font-mono font-semibold text-amber-300">
                  {row.massG.toFixed(2)} g
                </span>
              </div>
              {row.hint && (
                <div className="pl-2 text-[10px] text-emerald-300">
                  Có thể dùng tiếp cho: {row.hint}.
                </div>
              )}
            </div>
          ))}
        </>
      )}
      {naLeftoverG > 0.05 && (
        <div className="p-1.5 rounded bg-rose-950/50 border border-rose-500/40 text-[10.5px] text-rose-200">
          ⛔ Còn {naLeftoverG.toFixed(2)} g natri kim loại chưa phản ứng hết
          trong bình — KHÔNG lấy ra (gặp nước/độ ẩm sẽ phản ứng mạnh, gây
          bỏng/cháy). Để nguyên trong bình, gọi giáo viên xử lý khi dọn dẹp.
        </div>
      )}
    </div>
  );
}
