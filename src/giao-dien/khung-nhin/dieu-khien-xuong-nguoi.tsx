import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  LogOut,
  RotateCcw,
  RotateCw,
  Search,
  Tag,
  Ungroup,
  X,
} from 'lucide-react';
import type { SceneInstance } from '../../nghiep-vu/kieu-du-lieu';
import {
  SKELETON_BONE_TYPE_LABELS,
  SKELETON_FILTER_LABELS,
  SKELETON_GROUP_LABELS,
  SKELETON_JOINT_LABELS,
  SKELETON_OVERVIEW,
  filterSkeletonRegions,
  getSkeletonRegion,
  searchSkeletonRegions,
  type SkeletonFilter,
  type SkeletonRegion,
} from '../../phong-lab-3d/xuong-nguoi/du-lieu';

/**
 * Bảng điều khiển + Thẻ thông tin Bộ xương người (chế độ Quan sát & Tra cứu
 * 360°). Hiển thị trong device sheet khi đang chọn bộ xương — KHÔNG hiện
 * danh sách bước, KHÔNG khóa bước (nguyên tắc môi trường tự do của Tran).
 */

export interface SkeletonControlsProps {
  instance: SceneInstance;
  selectedRegionId: string | null;
  autoRotate: boolean;
  labelsVisible: boolean;
  filter: SkeletonFilter;
  /** Id các vùng xương đang tháo rời khỏi bộ xương. */
  detachedRegionIds: string[];
  onSelectRegion: (id: string | null) => void;
  onToggleAutoRotate: () => void;
  onToggleLabels: () => void;
  onFilterChange: (filter: SkeletonFilter) => void;
  onResetView: () => void;
  onExit: () => void;
  /** Tháo rời một vùng xương (bóng mờ ở lại ổ cắm). */
  onDetachRegion: (id: string) => void;
  /** Lắp lại một vùng xương đã tháo. */
  onReattachRegion: (id: string) => void;
  /** Lắp lại tất cả xương đã tháo. */
  onReassembleAll: () => void;
}

const FILTERS: SkeletonFilter[] = ['all', 'head', 'trunk', 'upper', 'lower'];

export const SkeletonControls: React.FC<SkeletonControlsProps> = ({
  instance,
  selectedRegionId,
  autoRotate,
  labelsVisible,
  filter,
  detachedRegionIds,
  onSelectRegion,
  onToggleAutoRotate,
  onToggleLabels,
  onFilterChange,
  onResetView,
  onExit,
  onDetachRegion,
  onReattachRegion,
  onReassembleAll,
}) => {
  const [searchText, setSearchText] = useState('');
  const [collapsed, setCollapsed] = useState(false);

  const selectedRegion = getSkeletonRegion(selectedRegionId);
  const isSelectedDetached =
    selectedRegionId !== null && detachedRegionIds.includes(selectedRegionId);
  const detachedRegions = useMemo(
    () =>
      detachedRegionIds
        .map((id) => getSkeletonRegion(id))
        .filter((r): r is SkeletonRegion => r !== null),
    [detachedRegionIds],
  );
  const matches = useMemo(
    () => searchSkeletonRegions(searchText).slice(0, 5),
    [searchText],
  );
  const visibleRegions = useMemo(
    () => filterSkeletonRegions(filter),
    [filter],
  );

  const pickRegion = (region: SkeletonRegion) => {
    setSearchText('');
    onSelectRegion(region.id);
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-700/60 bg-slate-900/80 p-3 text-slate-100 shadow-lg">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <span aria-hidden>🦴</span>
            Bộ xương người — Quan sát 360°
          </div>
          <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
            Mô hình Erler-Zimmer &quot;Oscar&quot; 178 cm · Bấm vào từng vùng
            xương để xem tên, loại xương, chức năng và khớp nối (SGK Sinh học
            8, Bài 7: Bộ xương).
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="shrink-0 rounded-md border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
          title={collapsed ? 'Mở rộng bảng xương' : 'Thu gọn bảng xương'}
        >
          {collapsed ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </button>
      </div>

      {!collapsed && (
        <>
          {/* Ô tìm kiếm xương bằng tiếng Việt */}
          <div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && matches.length > 0) {
                    pickRegion(matches[0]);
                  }
                }}
                placeholder="Tìm xương: xương đùi, cột sống, hộp sọ…"
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 py-1.5 pl-8 pr-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-200"
                  title="Xóa tìm kiếm"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {searchText.trim() !== '' && (
              <div className="mt-1.5 space-y-1">
                {matches.length === 0 && (
                  <div className="rounded-md bg-slate-800/60 px-2 py-1.5 text-xs text-slate-400">
                    Không tìm thấy xương nào tên &quot;{searchText.trim()}
                    &quot; — thử &quot;xương đùi&quot;, &quot;cột sống&quot; hay
                    &quot;hộp sọ&quot;.
                  </div>
                )}
                {matches.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => pickRegion(r)}
                    className="block w-full rounded-md bg-amber-500/10 px-2 py-1.5 text-left text-xs text-amber-200 hover:bg-amber-500/20"
                  >
                    <span className="font-medium">{r.nameVi}</span>
                    <span className="text-slate-400"> — {r.nameEn}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Gạt xoay tự động + gạt nhãn */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onToggleAutoRotate}
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                autoRotate
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title="Tự xoay bộ xương 360° quanh trục đứng"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Xoay 360° tự động: {autoRotate ? 'BẬT' : 'TẮT'}
            </button>
            <button
              type="button"
              onClick={onToggleLabels}
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                labelsVisible
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title="Hiện/ẩn nhãn tên xương theo con trỏ"
            >
              <Tag className="h-3.5 w-3.5" />
              Nhãn tên xương: {labelsVisible ? 'BẬT' : 'TẮT'}
            </button>
          </div>

          {/* Lọc nhanh theo nhóm xương */}
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => onFilterChange(f)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  filter === f
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {SKELETON_FILTER_LABELS[f]}
              </button>
            ))}
          </div>

          {/* Thẻ thông tin: vùng đang chọn, hoặc tổng quan hệ xương */}
          {selectedRegion ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-amber-200">
                    {selectedRegion.nameVi}
                  </div>
                  <div className="text-xs italic text-slate-400">
                    {selectedRegion.nameEn}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectRegion(null)}
                  className="shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-200"
                  title="Đóng thẻ vùng xương này"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                  {SKELETON_GROUP_LABELS[selectedRegion.group]}
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  {SKELETON_BONE_TYPE_LABELS[selectedRegion.boneType]}
                </span>
                <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-300">
                  {SKELETON_JOINT_LABELS[selectedRegion.joint]}
                </span>
                <span className="rounded-full bg-slate-500/15 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                  {selectedRegion.countText}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-200">
                {selectedRegion.func}
              </p>
              {isSelectedDetached ? (
                <button
                  type="button"
                  onClick={() => onReattachRegion(selectedRegion.id)}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                  title="Lắp xương này trở lại đúng ổ cắm của nó"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Lắp lại xương này
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onDetachRegion(selectedRegion.id)}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/15 px-2 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/25"
                  title="Tháo xương này ra khỏi bộ xương để xem riêng mọi mặt (bóng mờ ở lại ổ cắm)"
                >
                  <Ungroup className="h-3.5 w-3.5" />
                  Tháo xương này ra
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-700/60 bg-slate-800/50 p-2.5">
              <div className="text-sm font-semibold text-slate-100">
                Hệ xương người — {SKELETON_OVERVIEW.totalBones} xương
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1 text-[11px] text-slate-300">
                {SKELETON_OVERVIEW.parts.map((p) => (
                  <button
                    key={p.group}
                    type="button"
                    onClick={() => onFilterChange(p.group)}
                    className="rounded-md bg-slate-700/50 px-2 py-1 text-left hover:bg-slate-700"
                    title={`Lọc xem ${p.label}`}
                  >
                    <span className="font-medium">{p.label}</span>
                    <span className="text-slate-400"> · {p.count} xương</span>
                  </button>
                ))}
              </div>
              <div className="mt-2 space-y-1 text-[11px] leading-snug text-slate-300">
                <div className="font-medium text-slate-200">
                  5 chức năng chung:
                </div>
                {SKELETON_OVERVIEW.functions.map((f) => (
                  <div key={f.title}>
                    <span className="font-medium text-amber-300">
                      {f.title}:
                    </span>{' '}
                    {f.text}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Danh sách vùng xương theo bộ lọc (bấm để focus + mở thẻ) */}
          <div className="space-y-1">
            <div className="text-[11px] font-medium text-slate-400">
              {filter === 'all'
                ? 'Các vùng xương (bấm để xem chi tiết):'
                : `${SKELETON_FILTER_LABELS[filter]} — các vùng xương:`}
            </div>
            <div className="flex flex-wrap gap-1">
              {visibleRegions.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => pickRegion(r)}
                  className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                    selectedRegionId === r.id
                      ? 'border-amber-500 bg-amber-500/20 font-medium text-amber-200'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {r.nameVi}
                </button>
              ))}
            </div>
          </div>

          {/* Xương đã tháo rời — lắp lại từng xương hoặc tất cả một lần */}
          {detachedRegions.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5">
              <div className="text-xs font-semibold text-amber-200">
                Xương đã tháo rời ({detachedRegions.length})
              </div>
              <div className="mt-1 text-[11px] leading-snug text-slate-400">
                Kéo xương về gần bóng mờ vàng tại ổ cắm để lắp lại.
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {detachedRegions.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onReattachRegion(r.id)}
                    className="rounded-md border border-amber-500/40 bg-slate-800 px-2 py-1 text-[11px] text-amber-200 hover:bg-slate-700"
                    title={`Lắp lại ${r.nameVi}`}
                  >
                    {r.nameVi} · Lắp lại
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onReassembleAll}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                title="Lắp lại tất cả xương đã tháo về đúng ổ cắm của chúng"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Lắp lại tất cả
              </button>
            </div>
          )}

          {/* Đặt lại góc nhìn / Thoát */}
          <div className="flex flex-wrap gap-1.5 border-t border-slate-700/60 pt-2.5">
            <button
              type="button"
              onClick={onResetView}
              className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <RotateCw className="h-3.5 w-3.5 text-amber-400" />
              Đặt lại góc nhìn
            </button>
            <button
              type="button"
              onClick={onExit}
              className="flex items-center gap-1.5 rounded-md border border-red-500/50 bg-red-500/15 px-2.5 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/25"
            >
              <LogOut className="h-3.5 w-3.5" />
              Thoát chế độ xem
            </button>
          </div>

          <div className="text-[10px] leading-snug text-slate-500">
            Bấm đúp vào xương để tháo rời · Kéo xương đã tháo về gần bóng mờ
            để lắp lại · Kéo vòng xanh quanh chân đế để xoay xương quanh trục
            đứng · Kéo thân bộ xương để lăn chân đế trên sàn · Instance:{' '}
            {instance.instanceId}
          </div>
        </>
      )}
    </div>
  );
};
