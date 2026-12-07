import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bone,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Focus,
  Layers,
  RotateCcw,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  MODERN_FILTER_TABS,
  filterModernBones,
  getModernBoneInfo,
  type ModernFilterId,
} from '../../phong-lab-3d/xuong-nguoi/du-lieu-modern';
import type { ModernSkeletonCameraPreset } from '../../phong-lab-3d/xuong-nguoi/mo-hinh-modern-3d';

export interface ModernSkeletonHoverTooltipState {
  x: number;
  y: number;
  boneId: string | null;
}

interface ModernSkeletonOverlayProps {
  hoveredTooltip: ModernSkeletonHoverTooltipState | null;
  isOpen: boolean;
  selectedBoneId: string | null;
  activeFilter: ModernFilterId;
  autoRotate: boolean;
  yawDeg: number;
  onSelectBone: (boneId: string, focusCam?: boolean) => void;
  onCloseBoneCard: () => void;
  onFilterChange: (filter: ModernFilterId) => void;
  onFocusBoneCamera: (boneId: string) => void;
  onCameraPreset: (preset: ModernSkeletonCameraPreset) => void;
  onToggleAutoRotate: () => void;
  onStepYawDeg: (deltaDeg: number) => void;
  onFlipFrontBack: () => void;
  onExitToLab: () => void;
}

export const ModernSkeletonOverlay: React.FC<ModernSkeletonOverlayProps> = ({
  hoveredTooltip,
  isOpen,
  selectedBoneId,
  activeFilter,
  autoRotate,
  yawDeg,
  onSelectBone,
  onCloseBoneCard,
  onFilterChange,
  onFocusBoneCamera,
  onCameraPreset,
  onToggleAutoRotate,
  onStepYawDeg,
  onFlipFrontBack,
  onExitToLab,
}) => {
  const [isDockCollapsed, setIsDockCollapsed] = useState(false);

  const hoveredBone = useMemo(
    () => getModernBoneInfo(hoveredTooltip?.boneId),
    [hoveredTooltip],
  );
  const selectedBone = useMemo(
    () => getModernBoneInfo(selectedBoneId),
    [selectedBoneId],
  );
  const filteredBones = useMemo(
    () => filterModernBones(activeFilter),
    [activeFilter],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedBone) {
          onCloseBoneCard();
        } else {
          onExitToLab();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, selectedBone, onCloseBoneCard, onExitToLab]);

  const tooltipLeft =
    hoveredTooltip && typeof window !== 'undefined'
      ? Math.min(hoveredTooltip.x + 14, window.innerWidth - 266)
      : (hoveredTooltip?.x ?? 0) + 14;
  const tooltipTop =
    hoveredTooltip && typeof window !== 'undefined'
      ? Math.min(hoveredTooltip.y + 18, window.innerHeight - 96)
      : (hoveredTooltip?.y ?? 0) + 18;

  return (
    <>
      {/* 1. Nhãn nổi theo con trỏ khi rê chuột lên từng vùng/xương */}
      {hoveredTooltip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-40 w-[252px] rounded-xl border border-cyan-300/45 bg-slate-950/38 px-3 py-2 text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] shadow-[0_8px_28px_rgba(2,6,23,0.4)]"
          style={{
            left: 0,
            top: 0,
            transform: `translate3d(${tooltipLeft}px, ${tooltipTop}px, 0)`,
          }}
        >
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-cyan-500/25 border border-cyan-300/45 flex items-center justify-center shrink-0">
              <Bone className="w-4 h-4 text-cyan-200" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white leading-tight truncate">
                {hoveredBone
                  ? hoveredBone.shortNameVi
                  : 'Bộ xương người 3D (KHTN 8)'}
              </div>
              <div className="text-[11px] text-slate-100 leading-tight truncate">
                {hoveredBone
                  ? `${hoveredBone.groupLabelVi} • ${hoveredBone.boneTypeVi}`
                  : 'Nhấp để vào chế độ Giải phẫu 360°'}
              </div>
            </div>
          </div>
          {hoveredBone && (
            <div className="mt-1.5 pt-1 border-t border-white/15 text-[10.5px] text-cyan-200">
              Nhấp để xem Tên, Phân loại &amp; Chức năng
            </div>
          )}
        </div>
      )}

      {/* 2. Thẻ Thông Tin Giải Phẫu trong suốt bên phải (không đè thanh công cụ OpenLab 3D) */}
      {isOpen && selectedBone && (
        <aside
          aria-label={`Thông tin giải phẫu của ${selectedBone.nameVi}`}
          className="fixed z-40 right-3 top-28 sm:right-5 sm:top-[108px] max-h-[calc(100vh-248px)] w-[min(368px,calc(100vw-24px))] flex flex-col rounded-2xl border border-white/25 bg-slate-950/30 text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.88)] shadow-[0_8px_32px_rgba(2,6,23,0.35)] overflow-hidden"
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {/* Viền màu nhấn phía trên */}
          <div className="h-1 w-full shrink-0 bg-gradient-to-r from-amber-400 via-cyan-400 to-sky-500 opacity-90" />

          {/* Đầu thẻ: 1) Tên xương (Tiếng Việt) + tên tiếng Anh nhỏ bên dưới */}
          <div className="flex items-start justify-between gap-2.5 px-4 pt-3.5 pb-3 border-b border-white/15 shrink-0">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="mt-0.5 w-9 h-9 rounded-xl bg-amber-500/25 border border-amber-300/50 flex items-center justify-center shrink-0">
                <Bone className="w-5 h-5 text-amber-200" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white leading-snug">
                  {selectedBone.nameVi}
                </h2>
                <p className="mt-0.5 text-[11px] font-medium text-slate-200/90">
                  {selectedBone.nameEn}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseBoneCard}
              className="p-1 rounded-lg bg-slate-950/25 border border-white/20 text-slate-100 hover:text-white hover:bg-white/15 transition-colors shrink-0 cursor-pointer"
              aria-label="Đóng thẻ thông tin giải phẫu"
              title="Đóng thẻ thông tin"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Nội dung 4 mục chuẩn KHTN 8 */}
          <div className="flex-1 overflow-y-auto lab-scroll px-4 py-3 space-y-2.5 text-xs">
            {/* 2) Thuộc phần & Loại xương */}
            <div className="rounded-xl border border-white/18 bg-slate-950/25 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Thuộc phần &amp; Loại xương</span>
              </div>
              <div className="mt-1 font-semibold text-white">
                {selectedBone.groupLabelVi} • {selectedBone.boneTypeVi}
              </div>
            </div>

            {/* 3) Chức năng chính */}
            <div className="rounded-xl border border-white/18 bg-slate-950/25 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Chức năng chính (SGK KHTN 8)</span>
              </div>
              <p className="mt-1 leading-relaxed text-slate-100">
                {selectedBone.mainFunctionVi}
              </p>
            </div>

            {/* 4) Đặc điểm nổi bật */}
            <div className="rounded-xl border border-amber-300/30 bg-amber-950/22 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Đặc điểm nổi bật</span>
              </div>
              <p className="mt-1 leading-relaxed text-slate-100">
                {selectedBone.highlightFeatureVi}
              </p>
            </div>
          </div>

          {/* Nút thao tác nhanh góc dưới thẻ */}
          <div className="px-4 py-2.5 border-t border-white/15 bg-slate-950/25 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onFocusBoneCamera(selectedBone.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/80 hover:bg-cyan-500 border border-cyan-300/45 text-white text-xs font-semibold transition-colors cursor-pointer [text-shadow:none]"
            >
              <Focus className="w-3.5 h-3.5" />
              <span>Zoom cận cảnh xương này</span>
            </button>
            <button
              type="button"
              onClick={() => onCameraPreset('front')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950/30 hover:bg-white/15 border border-white/20 text-slate-100 text-xs font-medium transition-colors cursor-pointer"
            >
              Toàn thân
            </button>
          </div>
        </aside>
      )}

      {/* 3. Thanh lọc nhanh theo 4 vùng & điều khiển Quan sát Giải phẫu 360° ở đáy màn hình */}
      {isOpen && (
        <div
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center w-[min(940px,calc(100vw-16px))]"
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {/* Nút thu gọn / mở rộng thanh điều khiển */}
          <button
            type="button"
            onClick={() => setIsDockCollapsed((c) => !c)}
            className="mb-1 flex items-center gap-1.5 px-3 py-0.5 rounded-t-lg bg-slate-950/35 hover:bg-slate-950/50 border border-b-0 border-white/25 text-[11px] font-medium text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] cursor-pointer"
          >
            {isDockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5 text-cyan-300" />
                <span>Mở thanh Giải phẫu 360°</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5 text-cyan-300" />
                <span>Thu gọn</span>
              </>
            )}
          </button>

          {!isDockCollapsed && (
            <div className="w-full rounded-2xl bg-slate-950/30 border border-white/25 shadow-[0_8px_32px_rgba(2,6,23,0.35)] px-3 py-2 flex flex-col gap-2 text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.88)]">
              {/* Hàng 1: 5 nút lọc nhanh theo nhóm xương chuẩn SGK */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/25 border border-white/18">
                  {MODERN_FILTER_TABS.map((tab) => {
                    const isActive = activeFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => onFilterChange(tab.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          isActive
                            ? 'bg-cyan-500/80 border border-cyan-300/50 text-white shadow-sm [text-shadow:none]'
                            : 'text-slate-100 hover:text-white hover:bg-white/15'
                        }`}
                      >
                        <span className="hidden sm:inline">{tab.label}</span>
                        <span className="sm:hidden">{tab.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Điều khiển xoay 360° & Quay lại phòng Lab */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950/25 border border-white/18">
                    <button
                      type="button"
                      onClick={() => onStepYawDeg(-45)}
                      className="flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-semibold text-slate-100 hover:bg-white/15 cursor-pointer"
                      title="Xoay trái 45°"
                    >
                      <RotateCcw className="w-3 h-3 text-cyan-300" />
                      <span>-45°</span>
                    </button>
                    <span className="font-mono-tabular px-1.5 text-[11px] text-slate-100 min-w-[38px] text-center">
                      {Math.round(yawDeg)}°
                    </span>
                    <button
                      type="button"
                      onClick={() => onStepYawDeg(45)}
                      className="flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-semibold text-slate-100 hover:bg-white/15 cursor-pointer"
                      title="Xoay phải 45°"
                    >
                      <RotateCw className="w-3 h-3 text-cyan-300" />
                      <span>+45°</span>
                    </button>
                    <button
                      type="button"
                      onClick={onFlipFrontBack}
                      className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-100 hover:bg-white/15 cursor-pointer"
                      title="Xoay 180° xem mặt trước / mặt sau (cột sống, xương bả vai)"
                    >
                      Trước/Sau
                    </button>
                    <button
                      type="button"
                      onClick={onToggleAutoRotate}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        autoRotate
                          ? 'bg-cyan-500/80 text-white [text-shadow:none]'
                          : 'text-slate-100 hover:text-white hover:bg-white/15'
                      }`}
                      title="Tự động xoay tròn 360°"
                    >
                      Xoay 360°
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCameraPreset('front')}
                    className="h-7 px-2.5 rounded-lg bg-slate-950/28 hover:bg-white/15 border border-white/20 text-slate-100 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Toàn thân
                  </button>

                  <button
                    type="button"
                    onClick={onExitToLab}
                    className="flex items-center gap-1 h-7 px-2.5 rounded-lg bg-sky-500/85 hover:bg-sky-500 border border-sky-300/45 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer [text-shadow:none]"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Quay lại phòng Lab</span>
                  </button>
                </div>
              </div>

              {/* Hàng 2: Chọn nhanh tên từng xương (giúp chọn dễ dàng xương nhỏ như xương đòn, xương bánh chè) */}
              <div className="flex items-center gap-1.5 overflow-x-auto lab-scroll pb-0.5">
                <span className="text-[11px] font-semibold text-slate-200 whitespace-nowrap shrink-0">
                  Chọn nhanh ({filteredBones.length}):
                </span>
                {filteredBones.map((bone) => {
                  const isSel = selectedBoneId === bone.id;
                  return (
                    <button
                      key={bone.id}
                      type="button"
                      onClick={() => onSelectBone(bone.id, true)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        isSel
                          ? 'bg-amber-500/35 border border-amber-300/75 text-amber-100 font-semibold'
                          : 'bg-slate-950/25 hover:bg-white/15 border border-white/18 text-slate-100'
                      }`}
                    >
                      {bone.shortNameVi}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
