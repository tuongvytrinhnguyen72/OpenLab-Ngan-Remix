import React from 'react';
import type { SceneInstance } from '../../nghiep-vu/kieu-du-lieu';
import {
  LIQUID_REACTIONS,
  NO_REACTION_MESSAGE,
  TUBE_REACTIONS,
  reactionTemperatureAt,
  resolveTubeReaction,
} from '../../phong-lab-3d/hoa-chat/bo-mo-phong-phan-ung';
import {
  buildStoichCardData,
} from '../../phong-lab-3d/hoa-chat/dinh-luong';
import { vesselStoichForCard } from '../../phong-lab-3d/hoa-chat/san-pham-tai-su-dung';

interface ReactionResultCardProps {
  /** Bình/ống nghiệm đang chọn. */
  instance: SceneInstance;
  /** Tên hiển thị của bình (vd "Cốc thủy tinh 250 ml"). */
  vesselName: string;
  /** Nút "Rửa ống nghiệm đang chọn" gọi về. */
  onWash: () => void;
}

/**
 * Thẻ Kết Quả Phản Ứng — glassmorphism, nhỏ gọn, hiển thị phương trình
 * cân bằng chuẩn (chỉ số dưới), hiện tượng quan sát được, trạng thái
 * tỏa nhiệt và nhiệt độ theo tiến trình phản ứng. Khi cặp chất không
 * phản ứng thì hiện "Không xảy ra phản ứng ở điều kiện thường".
 */
export const ReactionResultCard: React.FC<ReactionResultCardProps> = ({
  instance,
  vesselName,
  onWash,
}) => {
  const st = instance.instanceState;
  const reaction = st.vesselGasReaction ?? 'none';
  const liquidReaction = st.liquidReaction ?? 'none';
  const progress = Math.max(0, Math.min(1, st.reactionProgress ?? 0));
  const hasSolid =
    (st.vesselSolidType ?? 'none') !== 'none' ||
    (st.vesselSecondSolidType ?? 'none') !== 'none';
  const hasLiquid = (st.liquidLevelMl ?? 0) > 0.3;
  const noRx =
    reaction === 'none' && liquidReaction === 'none' && hasSolid && hasLiquid
      ? resolveTubeReaction(
          st.vesselSolidType ?? 'none',
          st.vesselSecondSolidType ?? 'none',
          st.liquidSubstance,
          st.liquidLevelMl ?? 0,
          Boolean(st.vesselHeating),
        ).noReaction
      : undefined;

  if (reaction === 'none' && liquidReaction === 'none' && !noRx && !hasSolid && !hasLiquid) {
    return null;
  }

  const spec = reaction !== 'none' ? TUBE_REACTIONS[reaction] : null;
  const liqSpec = !spec && liquidReaction !== 'none' ? LIQUID_REACTIONS[liquidReaction] : null;
  const tempC = spec ? reactionTemperatureAt(spec, progress) : (liqSpec?.tempEndC ?? 25);
  const done = progress >= 0.999;

  // Định lượng (đợt stoichiometry + tái sử dụng): suy ra LƯỜI từ trạng
  // thái thực của bình (chất rắn lúc phản ứng bắt đầu + số mol đã theo
  // dõi khi rót/múc). Sau khi công bố sản phẩm, ph*Mmol chỉ còn số DƯ
  // nên thẻ ưu tiên giải lại từ lượng chất GỐC đã lưu
  // (vesselLastReactionInputs) — xem vesselStoichForCard.
  const stoich = vesselStoichForCard(st);
  const stoichCard = stoich ? buildStoichCardData(stoich) : null;

  return (
    <div className="rounded-2xl border border-white/25 bg-white/10 backdrop-blur-md shadow-xl p-3 space-y-2 text-slate-100">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold tracking-wide">🧪 KẾT QUẢ PHẢN ỨNG</span>
        <span className="text-[10px] text-slate-300 truncate max-w-[45%]" title={vesselName}>
          {vesselName}
        </span>
      </div>

      {spec && (
        <>
          <div className="font-mono text-[13px] font-bold text-emerald-200 leading-snug">
            {spec.equation}
          </div>
          <div className="text-[11px] text-slate-200">{spec.nameVi}</div>
          <ul className="text-[11px] text-slate-200 space-y-0.5 list-disc pl-4">
            {spec.observations.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
          <div className="flex items-center gap-2 text-[11px]">
            <span
              className={`px-1.5 py-0.5 rounded-full font-bold ${
                spec.thermal === 'tỏa nhiệt'
                  ? 'bg-orange-500/30 text-orange-200'
                  : 'bg-sky-500/30 text-sky-200'
              }`}
            >
              {spec.thermal === 'tỏa nhiệt' ? '🔥 Tỏa nhiệt' : '🌡️ Nhiệt độ gần như không đổi'}
            </span>
            <span className="font-mono">
              {tempC.toFixed(0)} °C
              <span className="text-slate-300">
                {' '}
                ({spec.tempStartC} → {spec.tempEndC} °C)
              </span>
            </span>
          </div>
          <div>
            <div className="flex justify-between text-[10px] text-slate-300">
              <span>Tiến trình phản ứng</span>
              <span>{done ? 'Đã hoàn tất' : `Đang diễn ra — ${Math.round(progress * 100)}%`}</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/20 overflow-hidden mt-0.5">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          </div>
        </>
      )}

      {liqSpec && (
        <>
          <div className="font-mono text-[13px] font-bold text-sky-200 leading-snug">
            {liqSpec.equation}
          </div>
          <div className="text-[11px] text-slate-200">{liqSpec.nameVi}</div>
          <ul className="text-[11px] text-slate-200 space-y-0.5 list-disc pl-4">
            {liqSpec.observations.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
          <div className="flex items-center gap-2 text-[11px]">
            <span className="px-1.5 py-0.5 rounded-full font-bold bg-sky-500/30 text-sky-200">
              {liqSpec.thermal === 'tỏa nhiệt' ? '🔥 Tỏa nhiệt nhẹ' : '🌡️ Nhiệt độ gần như không đổi'}
            </span>
            <span className="font-mono">{liqSpec.tempEndC} °C</span>
          </div>
        </>
      )}

      {noRx && (
        <div className="text-[11px] text-amber-200 bg-amber-500/15 border border-amber-300/30 rounded-lg px-2 py-1.5">
          <div className="font-bold">{NO_REACTION_MESSAGE}</div>
          {noRx.note && <div className="text-amber-100/90 mt-0.5">{noRx.note}</div>}
        </div>
      )}

      {/* Định lượng — 4 bước tính (SGK): đổi ra mol → chất hết/dư →
          sản phẩm theo chất hết → chất dư; kèm pH + quỳ tím sau phản ứng. */}
      {stoichCard && (
        <div className="rounded-xl border border-amber-300/30 bg-amber-500/10 p-2.5 space-y-1.5">
          <div className="text-[11px] font-bold text-amber-200">
            📐 ĐỊNH LƯỢNG — 4 BƯỚC TÍNH
          </div>
          <div className="text-[11px] text-slate-200">{stoichCard.inputLine}</div>
          {stoichCard.insufficientNote ? (
            <div className="text-[11px] text-amber-200">
              {stoichCard.insufficientNote}
            </div>
          ) : (
            <>
              <ol className="text-[11px] text-slate-200 space-y-1 list-decimal pl-4">
                <li>
                  <span className="font-semibold text-slate-100">
                    Đổi ra mol:{' '}
                  </span>
                  {stoichCard.step1Lines.join('; ')}
                </li>
                <li>
                  <span className="font-semibold text-slate-100">
                    Chất hết / chất dư:{' '}
                  </span>
                  {stoichCard.step2Line}
                </li>
                <li>
                  <span className="font-semibold text-slate-100">
                    Sản phẩm (theo chất hết):{' '}
                  </span>
                  {stoichCard.step3Lines.join('; ')}
                </li>
                <li>
                  <span className="font-semibold text-slate-100">
                    Chất dư:{' '}
                  </span>
                  {stoichCard.step4Lines.join('; ')}
                </li>
              </ol>
              <div className="text-[11px] text-slate-200">
                {stoichCard.phLine}
              </div>
              <div className="text-[11px] text-slate-200">
                {stoichCard.litmusLine}
              </div>
              {stoichCard.hints.map((h) => (
                <div
                  key={h}
                  className="text-[11px] text-amber-200 bg-amber-500/15 rounded-lg px-2 py-1"
                >
                  💡 {h}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {reaction === 'none' && liquidReaction === 'none' && !noRx && (
        <div className="text-[11px] text-slate-300">
          Chưa có phản ứng. Hãy cho chất rắn (Zn / S / CaCO₃ / NaOH) bằng muỗng và dung dịch
          (HCl / CuSO₄ / Br₂ / AgNO₃) bằng pipette hoặc rót vào bình.
        </div>
      )}

      <button
        type="button"
        onClick={onWash}
        className="w-full py-1.5 text-[11px] font-bold rounded-lg bg-cyan-500/80 hover:bg-cyan-400 text-slate-950 cursor-pointer"
      >
        🧼 Rửa ống nghiệm đang chọn
      </button>
    </div>
  );
};
