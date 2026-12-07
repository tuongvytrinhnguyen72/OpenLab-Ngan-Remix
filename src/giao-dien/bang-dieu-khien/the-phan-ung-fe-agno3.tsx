import React from 'react';

interface FeAgNO3ReactionCardProps {
  visible: boolean;
  progress: number;
  isDipped: boolean;
  isReacting: boolean;
  isExcessAgNO3: boolean;
  vesselLabel: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onClose: () => void;
}

/**
 * Thẻ Thông Tin Phản Ứng Fe + AgNO₃ chuẩn SGK KHTN 9 (Glassmorphism — Tiếng Việt 100%).
 * Đặt gọn ở góc trên bên trái dưới thanh tiêu đề, tránh đè lên các thanh công cụ OpenLab 3D.
 */
export const FeAgNO3ReactionCard: React.FC<FeAgNO3ReactionCardProps> = ({
  visible,
  progress,
  isDipped,
  isReacting,
  isExcessAgNO3,
  vesselLabel,
  expanded,
  onToggleExpand,
  onClose,
}) => {
  if (!visible) return null;

  const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  const done = pct >= 99;

  const statusText = !isDipped
    ? done
      ? 'Đã rút thanh sắt · Còn lớp Ag↓ bám'
      : `Đã rút thanh sắt · ${pct}%`
    : done
      ? 'Phản ứng hoàn tất'
      : isReacting
        ? `Đang phản ứng · ${pct}%`
        : `Đang nhúng · ${pct}%`;

  const statusTone = !isDipped
    ? 'bg-slate-500/25 text-slate-200 border-slate-300/25'
    : done
      ? 'bg-emerald-500/25 text-emerald-200 border-emerald-300/35'
      : 'bg-cyan-500/25 text-cyan-200 border-cyan-300/35';

  if (!expanded) {
    return (
      <div className="pointer-events-auto max-w-[300px] rounded-xl border border-white/20 bg-slate-950/65 backdrop-blur-xl shadow-lg px-3 py-2 text-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-emerald-300 truncate">
              Fe + 2AgNO₃ → Fe(NO₃)₂ + 2Ag↓
            </div>
            <div className="text-[10px] text-slate-300 truncate">
              {statusText}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleExpand}
              className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-300/30 text-[10px] font-semibold text-emerald-200 cursor-pointer transition-colors"
            >
              Xem chi tiết
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Ẩn thẻ phản ứng"
              className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 text-xs flex items-center justify-center cursor-pointer transition-colors"
            >
              ×
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto w-[332px] sm:w-[356px] max-w-[calc(100vw-24px)] rounded-2xl border border-white/25 bg-slate-950/70 backdrop-blur-xl shadow-2xl p-3.5 text-slate-100 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-extrabold tracking-wide text-emerald-300">
              🧪 PHẢN ỨNG Fe + AgNO₃
            </span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/10 text-slate-200">
              SGK KHTN 9
            </span>
          </div>
          {vesselLabel && (
            <div className="text-[10px] text-slate-300 truncate mt-0.5">
              Vật chứa: {vesselLabel}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleExpand}
            className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-medium text-slate-200 cursor-pointer transition-colors"
          >
            Thu gọn
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Ẩn thẻ thông tin"
            className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs flex items-center justify-center cursor-pointer transition-colors"
          >
            ×
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusTone}`}
        >
          {isDipped && !done && (
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse" />
          )}
          {statusText}
        </span>
        <div className="flex items-center gap-1.5 text-[10px] text-slate-300">
          <span
            className="w-3 h-3 rounded-full border border-white/40 inline-block"
            style={{
              background:
                pct < 8
                  ? '#f8fafc'
                  : isExcessAgNO3 && pct > 72
                    ? 'linear-gradient(135deg, #86efac, #d6a85a)'
                    : '#86efac',
            }}
          />
          <span>
            {pct < 8
              ? 'Không màu'
              : isExcessAgNO3 && pct > 72
                ? 'Lục nhạt → Vàng nâu nhạt'
                : 'Lục nhạt Fe(NO₃)₂'}
          </span>
        </div>
      </div>

      <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-150"
          style={{
            width: `${pct}%`,
            background:
              isExcessAgNO3 && pct > 72
                ? 'linear-gradient(90deg, #34d399, #eab308)'
                : 'linear-gradient(90deg, #38bdf8, #34d399)',
          }}
        />
      </div>

      <div className="rounded-xl bg-white/10 border border-white/15 px-2.5 py-2 space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
          Phương trình hóa học
        </div>
        <div className="font-mono text-[12.5px] font-bold text-white leading-snug">
          Fe + 2AgNO₃ → Fe(NO₃)₂ + 2Ag↓
        </div>
        <div className="text-[10.5px] text-amber-200/95 italic leading-snug">
          (Nếu AgNO₃ dư: <span className="font-mono not-italic">Fe(NO₃)₂ + AgNO₃ → Fe(NO₃)₃ + Ag↓</span>)
        </div>
      </div>

      <div className="space-y-1.5 text-[11px] leading-relaxed text-slate-200">
        <div>
          <span className="font-bold text-cyan-200">Giải thích: </span>
          Sắt (Fe) hoạt động hóa học mạnh hơn bạc (Ag) nên đẩy được Ag ra khỏi dung dịch muối AgNO₃.
        </div>
        <div>
          <span className="font-bold text-emerald-200">Hiện tượng: </span>
          Lớp kim loại màu trắng bạc (Ag) bám dày ngoài phần thanh sắt ngập trong dung dịch; dung dịch không màu chuyển dần sang màu lục nhạt.
        </div>
      </div>
    </div>
  );
};
