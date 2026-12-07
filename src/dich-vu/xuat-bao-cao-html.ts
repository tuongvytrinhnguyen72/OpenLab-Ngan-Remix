import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type {
  AssetDefinition,
  ExperimentDefinition,
  SceneInstance,
} from '../nghiep-vu/kieu-du-lieu';
import type { ProjectPptxExportInput } from './tien-ich-bao-cao-html';
import {
  applyInstanceStateToObject3D,
  buildProceduralEquipmentGroup,
} from '../phong-lab-3d/mo-hinh-dung-cu-3d';
import { BENCH_SURFACE_Y } from '../nghiep-vu/hang-so-va-tinh-toan-lab';

/**
 * ============================================================================
 * OPENLAB 3D — LƯU 3D TƯƠNG TÁC (.HTML) & XUẤT MÔ HÌNH 3D (.GLB)
 * ============================================================================
 * - Chỉ lọc đúng các thiết bị đang đặt trên bàn thí nghiệm (`sceneInstances`),
 *   bỏ qua khung xương sàn phòng (`room-floor`), thiết bị ẩn, kho thư viện,
 *   thanh tạo dụng cụ, bảng hướng dẫn và báo cáo slide.
 * - Lưu 3D Tương tác (.HTML): nhúng `benchObjectsGroup` dưới dạng `.glb` +
 *   Three.js / OrbitControls / GLTFLoader chạy offline hoàn toàn, hiển thị bàn
 *   thí nghiệm 3D toàn màn hình với đầy đủ kéo thả, cân điện tử + TARE,
 *   nước dâng ΔV, bật/tắt đèn cồn & tia laser, phản ứng Fe/Cu + AgNO₃ và
 *   1 thanh nổi siêu nhỏ ở góc trên để xem tên dự án & Đặt lại (Reset).
 * - Xuất file 3D (.GLB): gom đúng `benchObjectsGroup` và xuất bằng
 *   `GLTFExporter` để chèn trực tiếp vào PowerPoint 3D Models hoặc Windows
 *   3D Viewer.
 */

export interface ProjectHtmlExportInput extends ProjectPptxExportInput {
  /** Mô hình cảnh 3D dạng .glb (base64, KHÔNG kèm tiền tố data:). */
  glbB64?: string | null;
}

/** Mã nguồn trình xem 3D (base64) để nhúng vào file HTML độc lập. */
export interface HtmlViewerSources {
  /** three.module.js (base64). */
  threeB64: string;
  /** OrbitControls.js (base64). */
  orbitB64: string;
  /** GLTFLoader.js (base64). */
  gltfB64: string;
  /** BufferGeometryUtils.js (base64) — GLTFLoader cần. */
  bufferGeometryUtilsB64: string;
  /** SkeletonUtils.js (base64) — GLTFLoader cần. */
  skeletonUtilsB64: string;
}

export interface BuildBenchGroupOptions {
  /**
   * Khi true (Xuất .GLB độc lập): dịch nhóm thiết bị về gốc (0, 0, 0) và đáy
   * thấp nhất ở y = 0 để PowerPoint / Windows 3D Viewer đóng khung vừa vặn.
   */
  centerForStandaloneGlb?: boolean;
  /**
   * Khi true (Lưu 3D Tương tác .HTML): giữ nguyên tọa độ bàn `BENCH_SURFACE_Y`
   * và gắn `userData.olInstanceId` cho từng thiết bị để raycasting & vật lí
   * hoạt động chính xác 100%.
   */
  forInteractiveHtml?: boolean;
}

export interface InteractiveBenchDeviceSpecs {
  referenceMassG: number;
  referenceVolumeCm3: number;
  capacityMl: number;
  heightM: number;
  widthM: number;
  depthM: number;
  isLiquidVessel: boolean;
  isBalance: boolean;
  isSolidSpecimen: boolean;
  isHeater: boolean;
  isPowerToggle: boolean;
  isMicroscope: boolean;
  isIronDipper: boolean;
  isCopperDipper: boolean;
  isSodium: boolean;
  isZinc: boolean;
}

export interface InteractiveBenchDevice {
  instanceId: string;
  assetId: string;
  label: string;
  archetype: string;
  category: string;
  positionM: [number, number, number];
  rotationRad: [number, number, number];
  displayScale: [number, number, number];
  instanceState: Record<string, unknown>;
  specs: InteractiveBenchDeviceSpecs;
}

export interface InteractiveBenchPayload {
  projectTitle: string;
  experimentTitle: string;
  savedAt: string;
  benchSurfaceY: number;
  instances: InteractiveBenchDevice[];
}

/* ------------------------------------------------------------------ */
/* Hàm thuần: thoát HTML, tên file, base64, lọc thiết bị trên bàn     */
/* ------------------------------------------------------------------ */

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Tên file an toàn từ tiêu đề dự án (bỏ dấu tiếng Việt, chỉ giữ a-z0-9_-). */
export function slugifyProjectTitle(title: string): string {
  const slug = (title || 'Du_An_Thi_Nghiem_3D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return slug || 'Du_An_OpenLab3D';
}

/** ArrayBuffer/Uint8Array -> base64 (chia nhỏ để không tràn ngăn xếp). */
export function arrayBufferToBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(
      null,
      Array.from(bytes.subarray(i, i + CHUNK)),
    );
  }
  return btoa(binary);
}

/** Chuỗi UTF-8 -> base64 (an toàn với tiếng Việt). */
export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return arrayBufferToBase64(bytes);
}

/** base64 -> Uint8Array (dùng trong test để kiểm tra file .glb). */
export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Lọc DUY NHẤT các đối tượng đang đặt trên bàn thí nghiệm (`sceneInstances`).
 * Loại bỏ đối tượng ẩn và mô hình đặt dưới sàn phòng (`room-floor`).
 */
export function filterBenchInstances(
  instances: SceneInstance[],
): SceneInstance[] {
  return (instances ?? []).filter(
    (inst) => inst && inst.visible !== false && inst.parentZone !== 'room-floor',
  );
}

/* ------------------------------------------------------------------ */
/* Viết lại import trong mã nguồn trình xem 3D                        */
/* ------------------------------------------------------------------ */

export function rewriteViewerModuleSource(
  src: string,
  threeUrl: string,
  bufferGeometryUtilsUrl: string,
  skeletonUtilsUrl: string,
): string {
  return src
    .replace(/from\s+['"]three['"]/g, `from '${threeUrl}'`)
    .replace(
      /from\s+['"][^'"]*BufferGeometryUtils\.js['"]/g,
      `from '${bufferGeometryUtilsUrl}'`,
    )
    .replace(
      /from\s+['"][^'"]*SkeletonUtils\.js['"]/g,
      `from '${skeletonUtilsUrl}'`,
    );
}

/* ------------------------------------------------------------------ */
/* Phân loại & đóng gói trạng thái tương tác cho các thiết bị trên bàn */
/* ------------------------------------------------------------------ */

const LIQUID_VESSEL_ARCHETYPES = new Set([
  'graduated-cylinder',
  'beaker-250',
  'beaker-bomex-100',
  'thermal-heating-vessel',
  'overflow-can',
  'water-dispenser',
  'erlenmeyer-flask',
  'porcelain-dish',
  'evaporating-porcelain-dish',
  'distillation-flask',
  'separatory-funnel',
  'glass-basin',
  'petri-dish',
  'reagent-bottle-agno3-400',
]);

const SOLID_SPECIMEN_ARCHETYPES = new Set([
  'pascal-weight-100g',
  'copper-wire-ring-3g',
  'friction-wood-block',
  'roberval-eraser',
  'roberval-chalk-box',
  'roberval-wood-block',
  'roberval-mystery-weight',
  'bent-iron-rod',
  'iron-wire-coil',
  'bar-magnet-3d',
  'chemical-bottle-zn',
  'chemical-bottle-na-metal',
]);

function vesselCapacityMlFor(arch: string, asset?: AssetDefinition): number {
  if (arch === 'overflow-can') return 210;
  if (arch === 'glass-basin') return 500;
  if (arch === 'petri-dish') return 20;
  if (arch === 'reagent-bottle-agno3-400') return 400;
  if (arch === 'water-dispenser') return 1000;
  return asset?.scientificProperties?.capacity?.value ?? 100;
}

function defaultLiquidMlFor(arch: string, capacityMl: number): number {
  if (arch === 'overflow-can') return 210;
  if (arch === 'water-dispenser') return 850;
  if (arch === 'reagent-bottle-agno3-400') return 300;
  if (
    arch === 'beaker-bomex-100' ||
    arch === 'thermal-heating-vessel' ||
    arch === 'evaporating-porcelain-dish' ||
    arch === 'porcelain-dish' ||
    arch === 'glass-basin' ||
    arch === 'petri-dish'
  ) {
    return 0;
  }
  return Number((capacityMl * 0.5).toFixed(1));
}

function cloneInstanceState(
  rawState: SceneInstance['instanceState'] | undefined,
): Record<string, unknown> {
  if (!rawState || typeof rawState !== 'object') return {};
  try {
    return JSON.parse(JSON.stringify(rawState)) as Record<string, unknown>;
  } catch {
    return { ...rawState };
  }
}

export function buildInteractiveBenchPayload(
  input: ProjectHtmlExportInput,
): InteractiveBenchPayload {
  const benchInstances = filterBenchInstances(input.instances);

  // Tính thể tích vật đang chìm sẵn trong từng bình để bảo toàn baseLiquidLevelMl chính xác
  const preSubmergedVolByVessel = new Map<string, number>();
  for (const inst of benchInstances) {
    const slot = inst.instanceState?.attachmentSlot;
    const hostId = inst.instanceState?.attachedToInstanceId;
    if (slot === 'inside-vessel' && hostId) {
      const asset = input.assetsMap.get(inst.assetId);
      const vol = asset?.scientificProperties?.referenceVolume?.value ?? 24.5;
      preSubmergedVolByVessel.set(
        hostId,
        (preSubmergedVolByVessel.get(hostId) ?? 0) + vol,
      );
    }
  }

  const serializedDevices: InteractiveBenchDevice[] = benchInstances.map((inst) => {
    const asset = input.assetsMap.get(inst.assetId);
    const arch = asset?.geometry?.proceduralArchetype ?? 'beaker-250';
    const category = asset?.category ?? 'laboratory-glassware';
    const isLiquidVessel = LIQUID_VESSEL_ARCHETYPES.has(arch);
    const isBalance =
      arch === 'electronic-balance' || arch === 'roberval-balance';
    const isHeater = arch === 'alcohol-burner' || arch === 'porcelain-dish';
    const isPowerToggle =
      arch === 'laser-source' ||
      arch === 'laser-3beam-source' ||
      arch === 'optical-beam-lamp' ||
      arch === 'optical-prism';
    const isMicroscope = arch === 'optical-microscope';
    const isIronDipper =
      arch === 'bent-iron-rod' || arch === 'iron-wire-coil';
    const isCopperDipper = arch === 'copper-wire-ring-3g';
    const isSodium = arch === 'chemical-bottle-na-metal';
    const isZinc = arch === 'chemical-bottle-zn';
    const isSolidSpecimen =
      !isLiquidVessel &&
      !isBalance &&
      !isHeater &&
      !isPowerToggle &&
      !isMicroscope &&
      (category === 'solid-specimens' ||
        category === 'hollow-specimens' ||
        SOLID_SPECIMEN_ARCHETYPES.has(arch));

    const capacityMl = vesselCapacityMlFor(arch, asset);
    const clonedState = cloneInstanceState(inst.instanceState);

    if (isLiquidVessel) {
      const fallbackMl = defaultLiquidMlFor(arch, capacityMl);
      const currentMl =
        typeof clonedState.liquidLevelMl === 'number'
          ? clonedState.liquidLevelMl
          : fallbackMl;
      clonedState.liquidLevelMl = currentMl;
      if (typeof clonedState.baseLiquidLevelMl !== 'number') {
        const subVol = preSubmergedVolByVessel.get(inst.instanceId) ?? 0;
        clonedState.baseLiquidLevelMl = Math.max(0, currentMl - subVol);
      }
      if (arch === 'reagent-bottle-agno3-400' && !clonedState.liquidSubstance) {
        clonedState.liquidSubstance = 'agno3';
      }
    }

    const pos = inst.transform?.positionM ?? [0, 0, 0];
    const rot = inst.transform?.rotationRad ?? [0, 0, 0];
    const scale = inst.transform?.displayScale ?? [1, 1, 1];

    return {
      instanceId: inst.instanceId,
      assetId: inst.assetId,
      label: inst.customLabel || asset?.name?.vi || inst.assetId,
      archetype: arch,
      category,
      positionM: [
        Number(pos[0] ?? 0),
        Number(pos[1] ?? 0),
        Number(pos[2] ?? 0),
      ],
      rotationRad: [
        Number(rot[0] ?? 0),
        Number(rot[1] ?? 0),
        Number(rot[2] ?? 0),
      ],
      displayScale: [
        Number(scale[0] ?? 1),
        Number(scale[1] ?? 1),
        Number(scale[2] ?? 1),
      ],
      instanceState: clonedState,
      specs: {
        referenceMassG:
          asset?.scientificProperties?.referenceMass?.value ?? 66.25,
        referenceVolumeCm3:
          arch === 'thermometer'
            ? 0
            : (asset?.scientificProperties?.referenceVolume?.value ?? 24.5),
        capacityMl,
        heightM: asset?.geometry?.boundingBoxM?.height ?? 0.14,
        widthM: asset?.geometry?.boundingBoxM?.width ?? 0.08,
        depthM: asset?.geometry?.boundingBoxM?.depth ?? 0.08,
        isLiquidVessel,
        isBalance,
        isSolidSpecimen,
        isHeater,
        isPowerToggle,
        isMicroscope,
        isIronDipper,
        isCopperDipper,
        isSodium,
        isZinc,
      },
    };
  });

  return {
    projectTitle:
      input.project?.title?.trim() || 'Thí nghiệm 3D OpenLab',
    experimentTitle:
      input.experiment?.title?.trim() || 'Bàn thí nghiệm 3D tương tác',
    savedAt: input.project?.createdAt || new Date().toLocaleString('vi-VN'),
    benchSurfaceY: BENCH_SURFACE_Y,
    instances: serializedDevices,
  };
}

/* ------------------------------------------------------------------ */
/* Gom nhóm mesh trên bàn (`benchObjectsGroup`) & xuất .GLB            */
/* ------------------------------------------------------------------ */

function buildNodeFallbackGroup(
  asset: AssetDefinition,
): THREE.Group {
  const g = new THREE.Group();
  const bb = asset.geometry?.boundingBoxM ?? {
    width: 0.08,
    height: 0.12,
    depth: 0.08,
  };
  const h = Math.max(0.02, bb.height || 0.12);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(
      Math.max(0.02, bb.width || 0.08),
      h,
      Math.max(0.02, bb.depth || 0.08),
    ),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 }),
  );
  mesh.position.y = h / 2;
  g.add(mesh);
  return g;
}

export function buildBenchObjectsGroup(
  instances: SceneInstance[],
  assetsMap: Map<string, AssetDefinition>,
  options: BuildBenchGroupOptions = {},
): {
  benchObjectsGroup: THREE.Group;
  builtCount: number;
  totalCount: number;
} {
  const benchInstances = filterBenchInstances(instances);
  const benchObjectsGroup = new THREE.Group();
  benchObjectsGroup.name = 'benchObjectsGroup';

  let builtCount = 0;
  const hasDom = typeof document !== 'undefined';

  for (const inst of benchInstances) {
    const asset = assetsMap.get(inst.assetId);
    if (!asset) continue;
    try {
      const group = hasDom
        ? buildProceduralEquipmentGroup(asset, true)
        : buildNodeFallbackGroup(asset);

      if (hasDom) {
        applyInstanceStateToObject3D(group, inst, asset);
      }

      const [px, py, pz] = inst.transform?.positionM ?? [0, 0, 0];
      const baseY = options.centerForStandaloneGlb ? py : BENCH_SURFACE_Y + py;
      group.position.set(px ?? 0, baseY ?? 0, pz ?? 0);

      const rot = inst.transform?.rotationRad ?? [0, 0, 0];
      group.rotation.set(rot[0] ?? 0, rot[1] ?? 0, rot[2] ?? 0);

      const scale = inst.transform?.displayScale ?? [1, 1, 1];
      group.scale.set(scale[0] ?? 1, scale[1] ?? 1, scale[2] ?? 1);

      if (options.forInteractiveHtml) {
        group.name = inst.instanceId;
      } else {
        group.name = inst.customLabel || asset.name.vi || inst.assetId;
      }
      group.userData = {
        ...group.userData,
        olInstanceId: inst.instanceId,
        assetId: inst.assetId,
        archetype: asset.geometry?.proceduralArchetype,
      };

      benchObjectsGroup.add(group);
      builtCount += 1;
    } catch {
      continue;
    }
  }

  if (options.centerForStandaloneGlb && benchObjectsGroup.children.length > 0) {
    benchObjectsGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(benchObjectsGroup);
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3());
      benchObjectsGroup.position.set(-center.x, -box.min.y, -center.z);
    }
  }

  return {
    benchObjectsGroup,
    builtCount,
    totalCount: benchInstances.length,
  };
}

/**
 * Xuất một THREE.Scene / THREE.Object3D ra `.glb` (base64).
 * Dùng `{ binary: true, onlyVisible: false }` khi cần giữ node ẩn cho HTML
 * tương tác, hoặc `{ binary: true, onlyVisible: true }` khi xuất `.glb` xem
 * trực tiếp bằng PowerPoint / Windows 3D Viewer.
 */
export async function exportSceneToGlbBase64(
  rootObject: THREE.Object3D,
  onlyVisible = true,
): Promise<string> {
  const exporter = new GLTFExporter();
  const out = await exporter.parseAsync(rootObject, {
    binary: true,
    onlyVisible,
  });
  const buf =
    out instanceof ArrayBuffer
      ? out
      : ((out as unknown as { buffer: ArrayBuffer }).buffer ?? out);
  return arrayBufferToBase64(buf as ArrayBuffer);
}

/**
 * Chỉ gom nhóm các thiết bị đang đặt trên bàn (`benchObjectsGroup`) và xuất
 * ra `.glb` (dạng ArrayBuffer nhị phân hoặc base64).
 */
function disposeExportBenchGroup(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.LineSegments ||
      child instanceof THREE.Line ||
      child instanceof THREE.Points
    ) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material)
        ? child.material
        : [child.material];
      for (const m of mats) {
        if (!m) continue;
        const rec = m as unknown as Record<string, unknown>;
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
          const tex = rec[key];
          if (tex && typeof (tex as THREE.Texture).dispose === 'function') {
            (tex as THREE.Texture).dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

export async function exportBenchObjectsGroupGlbBuffer(
  instances: SceneInstance[],
  assetsMap: Map<string, AssetDefinition>,
  options: BuildBenchGroupOptions = { centerForStandaloneGlb: true },
): Promise<{
  buffer: ArrayBuffer;
  builtCount: number;
  totalCount: number;
}> {
  const { benchObjectsGroup, builtCount, totalCount } = buildBenchObjectsGroup(
    instances,
    assetsMap,
    options,
  );
  try {
    const exporter = new GLTFExporter();
    const onlyVisible = !options.forInteractiveHtml;
    const out = await exporter.parseAsync(benchObjectsGroup, {
      binary: true,
      onlyVisible,
    });
    const rawBuf =
      out instanceof ArrayBuffer
        ? out
        : ((out as unknown as { buffer: ArrayBuffer }).buffer ?? out);
    return {
      buffer: rawBuf as ArrayBuffer,
      builtCount,
      totalCount,
    };
  } finally {
    disposeExportBenchGroup(benchObjectsGroup);
  }
}

export async function exportBenchObjectsGroupGlbBase64(
  instances: SceneInstance[],
  assetsMap: Map<string, AssetDefinition>,
  options: BuildBenchGroupOptions = { forInteractiveHtml: true },
): Promise<string> {
  const { buffer } = await exportBenchObjectsGroupGlbBuffer(
    instances,
    assetsMap,
    options,
  );
  return arrayBufferToBase64(buffer);
}

/* ------------------------------------------------------------------ */
/* Tải mã nguồn trình xem 3D (chạy trong trình duyệt khi xuất HTML)   */
/* ------------------------------------------------------------------ */

export async function loadViewerSources(): Promise<HtmlViewerSources> {
  const [threeMod, orbitMod, gltfMod, bguMod, skelMod] = await Promise.all([
    import('three?raw'),
    import('three/examples/jsm/controls/OrbitControls.js?raw'),
    import('three/examples/jsm/loaders/GLTFLoader.js?raw'),
    import('three/examples/jsm/utils/BufferGeometryUtils.js?raw'),
    import('three/examples/jsm/utils/SkeletonUtils.js?raw'),
  ]);
  return {
    threeB64: utf8ToBase64(threeMod.default),
    orbitB64: utf8ToBase64(orbitMod.default),
    gltfB64: utf8ToBase64(gltfMod.default),
    bufferGeometryUtilsB64: utf8ToBase64(bguMod.default),
    skeletonUtilsB64: utf8ToBase64(skelMod.default),
  };
}

/* ------------------------------------------------------------------ */
/* Dựng file HTML 3D tương tác độc lập                                */
/* ------------------------------------------------------------------ */

function serializeSafeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function buildInteractiveRuntimeScript(
  payload: InteractiveBenchPayload,
  glbB64: string,
  viewerSources: HtmlViewerSources,
): string {
  const payloadJson = serializeSafeJsonForScript(payload);

  return `<script>
(function () {
  var THREE_B64 = "${viewerSources.threeB64}";
  var ORBIT_B64 = "${viewerSources.orbitB64}";
  var GLTF_B64 = "${viewerSources.gltfB64}";
  var BGU_B64 = "${viewerSources.bufferGeometryUtilsB64}";
  var SKEL_B64 = "${viewerSources.skeletonUtilsB64}";
  var GLB_B64 = "${glbB64}";
  var SAVED_SNAPSHOT = ${payloadJson};

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function b64ToText(b64) {
    return new TextDecoder().decode(b64ToBytes(b64));
  }
  function b64ToBlob(b64, type) {
    return new Blob([b64ToBytes(b64)], { type: type });
  }
  function rewrite(src, threeUrl, bguUrl, skelUrl) {
    return src
      .replace(/from\\s+['"]three['"]/g, "from '" + threeUrl + "'")
      .replace(/from\\s+['"][^'"]*BufferGeometryUtils\\.js['"]/g, "from '" + bguUrl + "'")
      .replace(/from\\s+['"][^'"]*SkeletonUtils\\.js['"]/g, "from '" + skelUrl + "'");
  }
  function cloneDeep(v) {
    return JSON.parse(JSON.stringify(v));
  }
  function clamp(v, mn, mx) {
    return Math.max(mn, Math.min(mx, v));
  }

  function showError(msg) {
    var el = document.getElementById('loading-overlay');
    if (el) {
      el.textContent = msg;
      el.style.color = '#fca5a5';
      el.style.display = 'flex';
    }
  }

  async function bootInteractiveLab() {
    try {
      var threeUrl = URL.createObjectURL(b64ToBlob(THREE_B64, 'text/javascript'));
      var bguUrl = URL.createObjectURL(new Blob([rewrite(b64ToText(BGU_B64), threeUrl, '', '')], { type: 'text/javascript' }));
      var skelUrl = URL.createObjectURL(new Blob([rewrite(b64ToText(SKEL_B64), threeUrl, '', '')], { type: 'text/javascript' }));
      var gltfUrl = URL.createObjectURL(new Blob([rewrite(b64ToText(GLTF_B64), threeUrl, bguUrl, skelUrl)], { type: 'text/javascript' }));
      var orbitUrl = URL.createObjectURL(new Blob([rewrite(b64ToText(ORBIT_B64), threeUrl, '', '')], { type: 'text/javascript' }));

      var THREE = await import(threeUrl);
      var OrbitControls = (await import(orbitUrl)).OrbitControls;
      var GLTFLoader = (await import(gltfUrl)).GLTFLoader;

      var viewport = document.getElementById('lab-canvas-root');
      if (!viewport) return;

      var renderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false
        });
      } catch (_primaryErr) {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          powerPreference: 'low-power',
          preserveDrawingBuffer: false,
          failIfMajorPerformanceCaveat: false
        });
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      renderer.domElement.addEventListener('webglcontextlost', function (ev) {
        ev.preventDefault();
      });
      viewport.appendChild(renderer.domElement);

      var scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0b1528);

      // Ánh sáng phòng thí nghiệm chuẩn
      var hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.35);
      scene.add(hemi);
      var keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
      keyLight.position.set(2.2, 3.6, 2.4);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      scene.add(keyLight);
      var fillLight = new THREE.DirectionalLight(0xbae6fd, 0.65);
      fillLight.position.set(-2.4, 2.0, -1.5);
      scene.add(fillLight);

      var BENCH_Y = SAVED_SNAPSHOT.benchSurfaceY || 0.82;

      // Sàn phòng tối giản + Bàn thí nghiệm gạch men 3D
      var floor = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 14),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72, metalness: 0.05 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      scene.add(floor);

      var benchGroup = new THREE.Group();
      var benchTop = new THREE.Mesh(
        new THREE.BoxGeometry(5.2, 0.048, 2.52),
        new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.34, metalness: 0.06 })
      );
      benchTop.position.set(0, BENCH_Y - 0.024, 0);
      benchTop.receiveShadow = true;
      benchGroup.add(benchTop);

      var benchRim = new THREE.Mesh(
        new THREE.BoxGeometry(5.24, 0.052, 2.56),
        new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.55, metalness: 0.25 })
      );
      benchRim.position.set(0, BENCH_Y - 0.029, 0);
      benchGroup.add(benchRim);

      var gridHelper = new THREE.GridHelper(5.0, 25, 0x94a3b8, 0xcbd5e1);
      gridHelper.position.set(0, BENCH_Y + 0.0008, 0);
      if (gridHelper.material) {
        gridHelper.material.transparent = true;
        gridHelper.material.opacity = 0.28;
      }
      benchGroup.add(gridHelper);

      var legPositions = [
        [-2.42, (BENCH_Y - 0.048) / 2, -1.12],
        [2.42, (BENCH_Y - 0.048) / 2, -1.12],
        [-2.42, (BENCH_Y - 0.048) / 2, 1.12],
        [2.42, (BENCH_Y - 0.048) / 2, 1.12]
      ];
      var legGeo = new THREE.BoxGeometry(0.08, BENCH_Y - 0.048, 0.08);
      var legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
      for (var li = 0; li < legPositions.length; li++) {
        var leg = new THREE.Mesh(legGeo, legMat);
        leg.position.set(legPositions[li][0], legPositions[li][1], legPositions[li][2]);
        benchGroup.add(leg);
      }
      scene.add(benchGroup);

      var camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.01, 60);
      camera.position.set(0.85, BENCH_Y + 0.72, 1.35);

      var controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.maxPolarAngle = Math.PI * 0.49;
      controls.minDistance = 0.22;
      controls.maxDistance = 6.5;
      controls.target.set(0, BENCH_Y + 0.08, 0);

      // Trạng thái thiết bị đang chạy
      var liveDevices = cloneDeep(SAVED_SNAPSHOT.instances || []);
      var deviceById = new Map();
      var nodeById = new Map();
      var selectedId = null;
      var benchObjectsRoot = new THREE.Group();
      scene.add(benchObjectsRoot);

      function rebuildDeviceIndex() {
        deviceById.clear();
        for (var i = 0; i < liveDevices.length; i++) {
          deviceById.set(liveDevices[i].instanceId, liveDevices[i]);
        }
      }
      rebuildDeviceIndex();

      // CanvasTexture LCD cho cân điện tử trong file độc lập
      function createOhausLcdTexture(valueText, unitText) {
        var cvs = document.createElement('canvas');
        cvs.width = 512;
        cvs.height = 176;
        var ctx = cvs.getContext('2d');
        ctx.fillStyle = '#031814';
        ctx.fillRect(0, 0, 512, 176);
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, 504, 168);
        ctx.fillStyle = '#052922';
        ctx.fillRect(12, 12, 488, 152);
        ctx.fillStyle = '#5eead4';
        ctx.font = 'bold 20px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('OHAUS SCOUT · OPENLAB 3D', 24, 40);
        ctx.fillStyle = '#ccfbf1';
        ctx.font = 'bold 68px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(valueText + ' ' + (unitText || 'g'), 478, 128);
        var tex = new THREE.CanvasTexture(cvs);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      }

      function syncDeviceTransform(dev) {
        var node = nodeById.get(dev.instanceId);
        if (!node) return;
        node.position.set(dev.positionM[0], BENCH_Y + dev.positionM[1], dev.positionM[2]);
        node.rotation.set(dev.rotationRad[0], dev.rotationRad[1], dev.rotationRad[2]);
        node.scale.set(dev.displayScale[0], dev.displayScale[1], dev.displayScale[2]);
      }

      function syncDeviceVisual(dev) {
        var node = nodeById.get(dev.instanceId);
        if (!node) return;
        var st = dev.instanceState || {};
        var arch = dev.archetype;

        syncDeviceTransform(dev);

        // 1. Cân điện tử: cập nhật màn hình LCD & độ lún đĩa cân
        if (dev.specs.isBalance) {
          var tare = Number(st.tareOffsetG || 0);
          var rawMass = Number(st.measuredMassG || 0);
          var disp = Math.max(0, rawMass - tare).toFixed(2);
          var lcd = node.getObjectByName('scale_display');
          if (lcd && lcd.material) {
            if (lcd.userData.lastDisp !== disp) {
              lcd.userData.lastDisp = disp;
              var tex = createOhausLcdTexture(disp, 'g');
              if (lcd.material.map && lcd.userData.ownsTex) lcd.material.map.dispose();
              lcd.material.map = tex;
              lcd.userData.ownsTex = true;
              lcd.material.needsUpdate = true;
            }
          }
          var pan = node.getObjectByName('weighing_pan');
          if (pan) {
            pan.position.y = rawMass > 0.1 ? -0.0022 : 0;
          }
        }

        // 2. Bình chứa chất lỏng: mực nước + màu phản ứng AgNO3 + sôi
        if (dev.specs.isLiquidVessel) {
          var liq = node.getObjectByName('liquid_surface');
          if (liq) {
            var maxCap = dev.specs.capacityMl || 100;
            var ml = typeof st.liquidLevelMl === 'number' ? st.liquidLevelMl : 0;
            if (arch === 'overflow-can') ml = Math.min(210, ml);
            if (ml <= 0.2) {
              liq.visible = false;
            } else {
              liq.visible = true;
              var ratio = clamp(ml / maxCap, 0.04, arch === 'overflow-can' ? 1.0 : 1.04);
              if (arch === 'evaporating-porcelain-dish') {
                var sy = clamp(0.45 + ratio * 1.15, 0.45, 1.6);
                var sxz = clamp(0.72 + ratio * 0.42, 0.72, 1.14);
                liq.scale.set(sxz, sy, sxz);
              } else {
                var scaleY = ratio / 0.5;
                liq.scale.set(1, scaleY, 1);
                var men = liq.getObjectByName('meniscus_wall');
                if (men) men.scale.set(1, 1 / Math.max(0.18, scaleY), 1);
              }

              var sub = st.liquidSubstance;
              var rxMode = st.vesselGasReaction || st.chemicalReactionMode || 'none';
              var rxP = clamp(Number(st.solutionReactionProgress || st.reactionProgress || 0), 0, 1);
              if (sub === 'fe-no3-2' || rxMode === 'fe-agno3') {
                var cFeBody = new THREE.Color(0xf8fafc).lerp(new THREE.Color(0x6ee7b7), rxP);
                var cFeCap = new THREE.Color(0xffffff).lerp(new THREE.Color(0xa7f3d0), rxP);
                liq.traverse(function (ch) {
                  if (ch.isMesh && ch.material && ch.material.color) {
                    if (ch.name === 'surface_cap' || ch.name === 'meniscus_wall') {
                      ch.material.color.copy(cFeCap);
                      ch.material.opacity = 0.34 + rxP * 0.28;
                    } else {
                      ch.material.color.copy(cFeBody);
                      ch.material.opacity = 0.26 + rxP * 0.34;
                    }
                  }
                });
              } else if (sub === 'cu-no3-2' || rxMode === 'cu-agno3') {
                var cCuBody = new THREE.Color(0xf8fafc).lerp(new THREE.Color(0x67c3f3), rxP);
                var cCuCap = new THREE.Color(0xffffff).lerp(new THREE.Color(0x93c5fd), rxP);
                liq.traverse(function (ch) {
                  if (ch.isMesh && ch.material && ch.material.color) {
                    if (ch.name === 'surface_cap' || ch.name === 'meniscus_wall') {
                      ch.material.color.copy(cCuCap);
                      ch.material.opacity = 0.34 + rxP * 0.28;
                    } else {
                      ch.material.color.copy(cCuBody);
                      ch.material.opacity = 0.26 + rxP * 0.32;
                    }
                  }
                });
              } else if (sub === 'agno3') {
                liq.traverse(function (ch) {
                  if (ch.isMesh && ch.material && ch.material.color) {
                    ch.material.color.setHex(0xf1f5f9);
                    ch.material.opacity = 0.26;
                  }
                });
              }
            }
          }
          var tempC = Number(st.temperatureC || 25);
          var hasWater = Number(st.liquidLevelMl || 0) > 1;
          var bubbles = node.getObjectByName('boiling_bubbles_group');
          if (bubbles) bubbles.visible = hasWater && tempC >= 92;
          var steam = node.getObjectByName('steam_plume_group');
          if (steam) steam.visible = hasWater && tempC >= 70;
          if (arch === 'overflow-can') {
            var spS = node.getObjectByName('spout_stream');
            var spW = node.getObjectByName('spout_water');
            var activeFlow = Boolean(st.isValveOpen);
            if (spS) spS.visible = activeFlow;
            if (spW) spW.visible = activeFlow;
          }
        }

        // 3. Đèn cồn & chén sứ nung
        if (dev.specs.isHeater) {
          var lit = Boolean(st.isHeating);
          var flame = node.getObjectByName('flame_group') || node.getObjectByName('alcohol_flame_group');
          if (flame) flame.visible = lit;
          var cap = node.getObjectByName('alcohol_snuffer_cap');
          if (cap) {
            if (lit) {
              cap.position.set(0.054, 0.002, 0.018);
              cap.rotation.z = 0.08;
            } else {
              cap.position.set(0, 0.07, 0);
              cap.rotation.z = 0;
            }
          }
        }

        // 4. Nguồn laser / quang học
        if (dev.specs.isPowerToggle) {
          var isOn = st.isPoweredOn !== false;
          var beams = node.getObjectByName('laser_beams');
          if (beams) beams.visible = isOn;
          var spec = node.getObjectByName('dispersion_spectrum');
          if (spec) spec.visible = isOn;
        }

        // 5. Kính hiển vi
        if (dev.specs.isMicroscope) {
          var lamp = node.getObjectByName('microscope_lamp');
          if (lamp && lamp.material) {
            var lampOn = st.microscopeLampOn !== false;
            var bright = Number(st.microscopeLampBrightness != null ? st.microscopeLampBrightness : 80);
            lamp.material.emissiveIntensity = lampOn ? 0.2 + (bright / 100) * 1.6 : 0.02;
          }
        }

        // 6. Lực kế & Thước kẹp
        if (arch === 'spring-dynamometer') {
          var fN = Number(st.springExtensionN || 0);
          var rF = clamp(fN / 5.0, 0, 1);
          var plung = node.getObjectByName('plunger');
          if (plung) plung.position.y = -rF * 0.045;
          var coil = node.getObjectByName('spring_coil');
          if (coil) coil.scale.set(1, 1 + rF * 1.02, 1);
        }
        if (arch === 'vernier-caliper') {
          var jaw = node.getObjectByName('plunger');
          if (jaw) {
            var openMm = Number(st.jawOpeningMm || 0);
            jaw.position.x = -0.088 + clamp(openMm / 150, 0, 1) * 0.165;
          }
        }
      }

      function syncAllVisuals() {
        for (var i = 0; i < liveDevices.length; i++) {
          syncDeviceVisual(liveDevices[i]);
        }
      }

      function distXZ(a, b) {
        var dx = a.positionM[0] - b.positionM[0];
        var dz = a.positionM[2] - b.positionM[2];
        return Math.sqrt(dx * dx + dz * dz);
      }

      function computeItemMassG(dev) {
        var mass = Number(dev.specs.referenceMassG || 0);
        if (dev.specs.isLiquidVessel) {
          var baseMl = Number(
            dev.instanceState.baseLiquidLevelMl != null
              ? dev.instanceState.baseLiquidLevelMl
              : (dev.instanceState.liquidLevelMl || 0)
          );
          mass += baseMl;
          for (var i = 0; i < liveDevices.length; i++) {
            var child = liveDevices[i];
            if (
              child.instanceState &&
              child.instanceState.attachedToInstanceId === dev.instanceId &&
              child.instanceState.attachmentSlot === 'inside-vessel'
            ) {
              mass += Number(child.specs.referenceMassG || 0);
            }
          }
        }
        return mass;
      }

      function reconcilePhysics(preserveInitialBalanceIfEmpty) {
        // A. Cập nhật mực nước dâng (ΔV) trong từng bình
        for (var i = 0; i < liveDevices.length; i++) {
          var v = liveDevices[i];
          if (!v.specs.isLiquidVessel) continue;
          var baseMl = Number(
            v.instanceState.baseLiquidLevelMl != null
              ? v.instanceState.baseLiquidLevelMl
              : (v.instanceState.liquidLevelMl || 0)
          );
          var displaced = 0;
          for (var j = 0; j < liveDevices.length; j++) {
            var sub = liveDevices[j];
            if (
              sub.instanceState &&
              sub.instanceState.attachedToInstanceId === v.instanceId &&
              sub.instanceState.attachmentSlot === 'inside-vessel'
            ) {
              displaced += Number(sub.specs.referenceVolumeCm3 || 0);
            }
          }
          var totalMl = Math.min(v.specs.capacityMl || 100, baseMl + displaced);
          v.instanceState.liquidLevelMl = Number(totalMl.toFixed(1));
          if (v.archetype === 'overflow-can') {
            v.instanceState.isValveOpen = baseMl + displaced > 210.5;
          }
        }

        // B. Cập nhật số cân điện tử cho từng cân trên bàn
        for (var k = 0; k < liveDevices.length; k++) {
          var bal = liveDevices[k];
          if (!bal.specs.isBalance) continue;
          var panMass = 0;
          var hasPanItem = false;
          for (var m = 0; m < liveDevices.length; m++) {
            var item = liveDevices[m];
            if (item.instanceId === bal.instanceId) continue;
            var attachedToBal =
              item.instanceState &&
              item.instanceState.attachedToInstanceId === bal.instanceId &&
              item.instanceState.attachmentSlot === 'balance-pan';
            if (attachedToBal) {
              hasPanItem = true;
              panMass += computeItemMassG(item);
            }
          }
          if (hasPanItem || !preserveInitialBalanceIfEmpty) {
            bal.instanceState.measuredMassG = Number(panMass.toFixed(2));
          }
        }
      }

      function handleDropDocking(draggedDev) {
        draggedDev.positionM[1] = 0;
        draggedDev.instanceState.attachedToInstanceId = null;
        draggedDev.instanceState.attachmentSlot = 'bench';

        // 1. Thử thả lên đĩa cân điện tử
        for (var i = 0; i < liveDevices.length; i++) {
          var target = liveDevices[i];
          if (target.instanceId === draggedDev.instanceId) continue;
          if (target.specs.isBalance && distXZ(draggedDev, target) < 0.135) {
            draggedDev.positionM[0] = target.positionM[0];
            draggedDev.positionM[1] = 0.088;
            draggedDev.positionM[2] = target.positionM[2];
            draggedDev.instanceState.attachedToInstanceId = target.instanceId;
            draggedDev.instanceState.attachmentSlot = 'balance-pan';
            reconcilePhysics(false);
            return;
          }
        }

        // 2. Thử thả vật rắn / thanh sắt / dây đồng vào bình chất lỏng
        var canSubmerge =
          draggedDev.specs.isSolidSpecimen ||
          draggedDev.specs.isIronDipper ||
          draggedDev.specs.isCopperDipper ||
          draggedDev.specs.isSodium ||
          draggedDev.specs.isZinc;
        if (canSubmerge) {
          for (var j = 0; j < liveDevices.length; j++) {
            var vessel = liveDevices[j];
            if (vessel.instanceId === draggedDev.instanceId) continue;
            if (!vessel.specs.isLiquidVessel) continue;
            if (distXZ(draggedDev, vessel) < 0.115 && Number(vessel.instanceState.liquidLevelMl || 0) > 0.5) {
              draggedDev.positionM[0] = vessel.positionM[0];
              draggedDev.positionM[1] = 0.024;
              draggedDev.positionM[2] = vessel.positionM[2];
              draggedDev.instanceState.attachedToInstanceId = vessel.instanceId;
              draggedDev.instanceState.attachmentSlot = 'inside-vessel';

              var sub = vessel.instanceState.liquidSubstance;
              if (draggedDev.specs.isIronDipper && (sub === 'agno3' || sub === 'fe-no3-2')) {
                vessel.instanceState.vesselGasReaction = 'fe-agno3';
                vessel.instanceState.chemicalReactionMode = 'fe-agno3';
                vessel.instanceState.liquidSubstance = 'fe-no3-2';
                vessel.instanceState.solutionReactionProgress = Math.max(0.12, Number(vessel.instanceState.solutionReactionProgress || 0));
              } else if (draggedDev.specs.isCopperDipper && (sub === 'agno3' || sub === 'cu-no3-2')) {
                vessel.instanceState.vesselGasReaction = 'cu-agno3';
                vessel.instanceState.chemicalReactionMode = 'agno3';
                vessel.instanceState.liquidSubstance = 'cu-no3-2';
                vessel.instanceState.solutionReactionProgress = Math.max(0.12, Number(vessel.instanceState.solutionReactionProgress || 0));
              } else if (draggedDev.specs.isZinc && (sub === 'hcl' || sub === 'h2so4')) {
                vessel.instanceState.vesselGasReaction = sub === 'hcl' ? 'zn-hcl' : 'zn-h2so4';
                vessel.instanceState.reactionProgress = Math.max(0.15, Number(vessel.instanceState.reactionProgress || 0));
              } else if (draggedDev.specs.isSodium) {
                vessel.instanceState.vesselGasReaction = 'na-h2o';
                vessel.instanceState.reactionProgress = Math.max(0.15, Number(vessel.instanceState.reactionProgress || 0));
              }
              reconcilePhysics(false);
              return;
            }
          }
        }

        reconcilePhysics(false);
      }

      // Cập nhật thanh nổi siêu nhỏ ở góc trên
      function reactionLabelFor(dev) {
        var rx = dev.instanceState.vesselGasReaction || dev.instanceState.liquidReaction || 'none';
        if (rx === 'fe-agno3') return 'Fe + 2AgNO₃ → Fe(NO₃)₂ + 2Ag↓';
        if (rx === 'cu-agno3') return 'Cu + 2AgNO₃ → Cu(NO₃)₂ + 2Ag↓';
        if (rx === 'zn-hcl') return 'Zn + 2HCl → ZnCl₂ + H₂↑';
        if (rx === 'zn-h2so4') return 'Zn + H₂SO₄ → ZnSO₄ + H₂↑';
        if (rx === 'na-h2o') return '2Na + 2H₂O → 2NaOH + H₂↑';
        if (rx === 'agno3-hcl') return 'AgNO₃ + HCl → AgCl↓ + HNO₃';
        return '';
      }

      function updateTopBar() {
        var infoEl = document.getElementById('hud-live-info');
        var actionsEl = document.getElementById('hud-quick-actions');
        if (!infoEl || !actionsEl) return;

        var parts = [];
        var actionButtons = '';

        // Ưu tiên hiển thị thiết bị đang chọn, kèm số cân nếu có cân trên bàn
        var selectedDev = selectedId ? deviceById.get(selectedId) : null;
        if (selectedDev) {
          parts.push('Đang chọn: ' + selectedDev.label);
          if (selectedDev.specs.isBalance) {
            var net = Math.max(
              0,
              Number(selectedDev.instanceState.measuredMassG || 0) -
                Number(selectedDev.instanceState.tareOffsetG || 0)
            );
            parts.push('Cân: ' + net.toFixed(2) + ' g');
            actionButtons += '<button type="button" class="hud-btn hud-btn-accent" data-act="tare" data-id="' + selectedDev.instanceId + '">TARE (Trừ bì)</button>';
          } else if (selectedDev.specs.isLiquidVessel) {
            var ml = Number(selectedDev.instanceState.liquidLevelMl || 0);
            var baseMl = Number(selectedDev.instanceState.baseLiquidLevelMl || 0);
            var deltaV = Math.max(0, ml - baseMl);
            parts.push('Mực chất lỏng: ' + ml.toFixed(1) + ' ml' + (deltaV > 0.2 ? ' (ΔV = +' + deltaV.toFixed(1) + ' cm³)' : ''));
            var eq = reactionLabelFor(selectedDev);
            if (eq) parts.push(eq);
          } else if (selectedDev.specs.isHeater) {
            var on = Boolean(selectedDev.instanceState.isHeating);
            parts.push(on ? 'Đang đốt nóng' : 'Đang tắt lửa');
            actionButtons += '<button type="button" class="hud-btn hud-btn-accent" data-act="toggle-heat" data-id="' + selectedDev.instanceId + '">' + (on ? 'Tắt đèn cồn' : 'Bật đèn cồn') + '</button>';
          } else if (selectedDev.specs.isPowerToggle) {
            var pwr = selectedDev.instanceState.isPoweredOn !== false;
            parts.push(pwr ? 'Đang bật tia' : 'Đang tắt');
            actionButtons += '<button type="button" class="hud-btn hud-btn-accent" data-act="toggle-power" data-id="' + selectedDev.instanceId + '">' + (pwr ? 'Tắt nguồn' : 'Bật nguồn') + '</button>';
          } else if (selectedDev.specs.isMicroscope) {
            var lampOn = selectedDev.instanceState.microscopeLampOn !== false;
            parts.push(lampOn ? 'Đèn kính: BẬT' : 'Đèn kính: TẮT');
            actionButtons += '<button type="button" class="hud-btn hud-btn-accent" data-act="toggle-scope" data-id="' + selectedDev.instanceId + '">' + (lampOn ? 'Tắt đèn kính' : 'Bật đèn kính') + '</button>';
          }
        } else {
          // Hiển thị tóm tắt trực tiếp cân / bình phản ứng trên bàn nếu có
          for (var i = 0; i < liveDevices.length; i++) {
            var d = liveDevices[i];
            if (d.specs.isBalance) {
              var m = Math.max(0, Number(d.instanceState.measuredMassG || 0) - Number(d.instanceState.tareOffsetG || 0));
              parts.push(d.label + ': ' + m.toFixed(2) + ' g');
              actionButtons += '<button type="button" class="hud-btn hud-btn-accent" data-act="tare" data-id="' + d.instanceId + '">TARE</button>';
              break;
            }
          }
          for (var j = 0; j < liveDevices.length; j++) {
            var eq2 = reactionLabelFor(liveDevices[j]);
            if (eq2) {
              parts.push(eq2);
              break;
            }
          }
          if (parts.length === 0) {
            parts.push(liveDevices.length + ' thiết bị trên bàn · Kéo chuột lên dụng cụ để tương tác · Kéo nền để xoay 360°');
          }
        }

        infoEl.textContent = parts.join(' · ');
        actionsEl.innerHTML = actionButtons;
      }

      // Xử lý click các nút hành động nhanh ngay trên thanh nổi
      document.getElementById('floating-top-bar').addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-act]') : null;
        if (!btn) return;
        var act = btn.getAttribute('data-act');
        var id = btn.getAttribute('data-id');
        var dev = id ? deviceById.get(id) : null;
        if (!dev) return;
        if (act === 'tare') {
          dev.instanceState.tareOffsetG = Number(dev.instanceState.measuredMassG || 0);
        } else if (act === 'toggle-heat') {
          dev.instanceState.isHeating = !Boolean(dev.instanceState.isHeating);
        } else if (act === 'toggle-power') {
          dev.instanceState.isPoweredOn = dev.instanceState.isPoweredOn === false;
        } else if (act === 'toggle-scope') {
          dev.instanceState.microscopeLampOn = dev.instanceState.microscopeLampOn === false;
        }
        syncAllVisuals();
        updateTopBar();
      });

      // Nút Đặt lại (Reset) về đúng trạng thái lúc lưu
      document.getElementById('btn-reset-scene').addEventListener('click', function () {
        liveDevices = cloneDeep(SAVED_SNAPSHOT.instances || []);
        rebuildDeviceIndex();
        selectedId = null;
        syncAllVisuals();
        controls.target.set(0, BENCH_Y + 0.08, 0);
        camera.position.set(0.85, BENCH_Y + 0.72, 1.35);
        controls.update();
        updateTopBar();
      });

      // Nạp mô hình .glb chứa đúng benchObjectsGroup
      var glbBytes = b64ToBytes(GLB_B64);
      var glbBuf = glbBytes.buffer.slice(glbBytes.byteOffset, glbBytes.byteOffset + glbBytes.byteLength);

      new GLTFLoader().parse(glbBuf, '', function (gltf) {
        benchObjectsRoot.add(gltf.scene);

        // Lập chỉ mục từng thiết bị gốc trong GLTF theo userData.olInstanceId hoặc name
        var candidates = [];
        gltf.scene.traverse(function (obj) {
          var uid = obj.userData && obj.userData.olInstanceId;
          if (uid && deviceById.has(uid)) {
            nodeById.set(uid, obj);
            candidates.push(obj);
          } else if (obj.name && deviceById.has(obj.name) && !nodeById.has(obj.name)) {
            obj.userData.olInstanceId = obj.name;
            nodeById.set(obj.name, obj);
            candidates.push(obj);
          }
        });

        // Fallback theo thứ tự nếu exporter đổi tên group
        if (nodeById.size === 0 && gltf.scene.children.length > 0) {
          var rootChildren = gltf.scene.children[0] && gltf.scene.children[0].children && gltf.scene.children[0].children.length === liveDevices.length
            ? gltf.scene.children[0].children
            : gltf.scene.children;
          for (var ci = 0; ci < Math.min(rootChildren.length, liveDevices.length); ci++) {
            var dId = liveDevices[ci].instanceId;
            rootChildren[ci].userData.olInstanceId = dId;
            nodeById.set(dId, rootChildren[ci]);
          }
        }

        // Gán con trỏ sở hữu tới mọi mesh con để raycast tìm ngược rất nhanh
        nodeById.forEach(function (rootObj, instId) {
          rootObj.traverse(function (ch) {
            ch.userData.ownerInstanceId = instId;
            if (ch.isMesh) {
              ch.castShadow = true;
              ch.receiveShadow = true;
            }
          });
        });

        // Áp trạng thái ban đầu và căn camera ôm gọn bàn thiết bị
        syncAllVisuals();
        updateTopBar();

        var box = new THREE.Box3().setFromObject(benchObjectsRoot);
        if (!box.isEmpty()) {
          var center = box.getCenter(new THREE.Vector3());
          var size = box.getSize(new THREE.Vector3());
          var radius = Math.max(size.x, size.y, size.z, 0.55);
          controls.target.set(center.x, Math.max(BENCH_Y + 0.05, center.y), center.z);
          camera.position.set(
            center.x + radius * 0.95,
            Math.max(BENCH_Y + 0.35, center.y + radius * 0.72),
            center.z + radius * 1.25
          );
          controls.update();
        }

        var loaderEl = document.getElementById('loading-overlay');
        if (loaderEl) loaderEl.style.display = 'none';

        // Raycasting kéo thả tương tác trực tiếp bằng chuột / cảm ứng
        var raycaster = new THREE.Raycaster();
        var pointerNdc = new THREE.Vector2();
        var benchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BENCH_Y);
        var planeHit = new THREE.Vector3();
        var dragState = null;

        function setNdcFromEvent(ev) {
          var rect = renderer.domElement.getBoundingClientRect();
          pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        }

        function pickDeviceFromEvent(ev) {
          setNdcFromEvent(ev);
          raycaster.setFromCamera(pointerNdc, camera);
          var hits = raycaster.intersectObjects(benchObjectsRoot.children, true);
          for (var h = 0; h < hits.length; h++) {
            var o = hits[h].object;
            if (o.name === 'contact_shadow' || !o.visible) continue;
            var ownerId = o.userData && o.userData.ownerInstanceId;
            if (ownerId && deviceById.has(ownerId)) {
              return ownerId;
            }
          }
          return null;
        }

        renderer.domElement.addEventListener('pointerdown', function (ev) {
          if (ev.button !== 0) return;
          var pickedId = pickDeviceFromEvent(ev);
          if (!pickedId) {
            selectedId = null;
            updateTopBar();
            return;
          }
          var dev = deviceById.get(pickedId);
          if (!dev) return;
          controls.enabled = false;
          setNdcFromEvent(ev);
          raycaster.setFromCamera(pointerNdc, camera);
          var offsetX = 0;
          var offsetZ = 0;
          if (raycaster.ray.intersectPlane(benchPlane, planeHit)) {
            offsetX = planeHit.x - dev.positionM[0];
            offsetZ = planeHit.z - dev.positionM[2];
          }
          dragState = {
            instanceId: pickedId,
            offsetX: offsetX,
            offsetZ: offsetZ,
            startClientX: ev.clientX,
            startClientY: ev.clientY,
            moved: false
          };
          selectedId = pickedId;
          renderer.domElement.style.cursor = 'grabbing';
          updateTopBar();
        });

        window.addEventListener('pointermove', function (ev) {
          if (!dragState) {
            var hoverId = pickDeviceFromEvent(ev);
            renderer.domElement.style.cursor = hoverId ? 'grab' : 'default';
            return;
          }
          var dxPx = ev.clientX - dragState.startClientX;
          var dyPx = ev.clientY - dragState.startClientY;
          if (!dragState.moved && dxPx * dxPx + dyPx * dyPx > 16) {
            dragState.moved = true;
          }
          if (!dragState.moved) return;

          var dev = deviceById.get(dragState.instanceId);
          if (!dev) return;
          setNdcFromEvent(ev);
          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(benchPlane, planeHit)) {
            var nextX = clamp(planeHit.x - dragState.offsetX, -2.4, 2.4);
            var nextZ = clamp(planeHit.z - dragState.offsetZ, -1.12, 1.12);
            var deltaX = nextX - dev.positionM[0];
            var deltaZ = nextZ - dev.positionM[2];
            dev.positionM[0] = Number(nextX.toFixed(4));
            dev.positionM[1] = 0.032;
            dev.positionM[2] = Number(nextZ.toFixed(4));
            syncDeviceTransform(dev);

            // Nếu đang kéo cân hoặc bình có vật đặt lên, kéo vật đi cùng mượt mà
            for (var c = 0; c < liveDevices.length; c++) {
              var ch = liveDevices[c];
              if (ch.instanceState && ch.instanceState.attachedToInstanceId === dev.instanceId) {
                ch.positionM[0] = Number((ch.positionM[0] + deltaX).toFixed(4));
                ch.positionM[2] = Number((ch.positionM[2] + deltaZ).toFixed(4));
                syncDeviceTransform(ch);
              }
            }
          }
        });

        window.addEventListener('pointerup', function () {
          if (!dragState) return;
          var dev = deviceById.get(dragState.instanceId);
          var wasMoved = dragState.moved;
          dragState = null;
          controls.enabled = true;
          renderer.domElement.style.cursor = 'default';
          if (dev && wasMoved) {
            handleDropDocking(dev);
            syncAllVisuals();
            updateTopBar();
          }
        });

        renderer.domElement.addEventListener('dblclick', function (ev) {
          var pickedId = pickDeviceFromEvent(ev);
          if (!pickedId) return;
          var dev = deviceById.get(pickedId);
          if (!dev) return;
          selectedId = pickedId;
          if (dev.specs.isHeater) {
            dev.instanceState.isHeating = !Boolean(dev.instanceState.isHeating);
          } else if (dev.specs.isPowerToggle) {
            dev.instanceState.isPoweredOn = dev.instanceState.isPoweredOn === false;
          } else if (dev.specs.isMicroscope) {
            dev.instanceState.microscopeLampOn = dev.instanceState.microscopeLampOn === false;
          } else if (dev.specs.isBalance) {
            dev.instanceState.tareOffsetG = Number(dev.instanceState.measuredMassG || 0);
          }
          syncAllVisuals();
          updateTopBar();
        });

        // Vòng lặp 60 FPS: cập nhật phản ứng hóa học, lửa đèn cồn & đun nóng
        var clock = new THREE.Clock();
        (function animate() {
          requestAnimationFrame(animate);
          var dt = Math.min(clock.getDelta(), 0.1);
          var needsSync = false;

          for (var i = 0; i < liveDevices.length; i++) {
            var d = liveDevices[i];
            // Tiến trình phản ứng dung dịch Fe/Cu + AgNO3 & Zn + axit
            if (
              (d.instanceState.vesselGasReaction === 'fe-agno3' ||
                d.instanceState.vesselGasReaction === 'cu-agno3') &&
              Number(d.instanceState.solutionReactionProgress || 0) < 1
            ) {
              d.instanceState.solutionReactionProgress = Math.min(
                1,
                Number(d.instanceState.solutionReactionProgress || 0) + dt * 0.22
              );
              needsSync = true;
            }
            if (
              (d.instanceState.vesselGasReaction === 'zn-hcl' ||
                d.instanceState.vesselGasReaction === 'zn-h2so4' ||
                d.instanceState.vesselGasReaction === 'na-h2o') &&
              Number(d.instanceState.reactionProgress || 0) < 1
            ) {
              d.instanceState.reactionProgress = Math.min(
                1,
                Number(d.instanceState.reactionProgress || 0) + dt * 0.28
              );
              needsSync = true;
            }
            // Nhấp nháy ngọn lửa đèn cồn
            if (d.specs.isHeater && d.instanceState.isHeating) {
              var n = nodeById.get(d.instanceId);
              var fl = n && (n.getObjectByName('flame_group') || n.getObjectByName('alcohol_flame_group'));
              if (fl) {
                var pulse = 0.94 + Math.sin(performance.now() * 0.015 + i) * 0.08;
                fl.scale.set(pulse, 0.92 + Math.cos(performance.now() * 0.019) * 0.12, pulse);
              }
              // Gia nhiệt cho bình đặt ngay gần phía trên đèn cồn
              for (var j = 0; j < liveDevices.length; j++) {
                var v = liveDevices[j];
                if (v.specs.isLiquidVessel && distXZ(d, v) < 0.16 && Number(v.instanceState.liquidLevelMl || 0) > 1) {
                  var prevT = Number(v.instanceState.temperatureC || 25);
                  if (prevT < 100) {
                    v.instanceState.temperatureC = Math.min(100, prevT + dt * 12);
                    needsSync = true;
                  }
                }
              }
            }
          }

          if (needsSync) syncAllVisuals();
          controls.update();
          renderer.render(scene, camera);
        })();
      }, function () {
        showError('Không mở được mô hình 3D (.glb) trên trình duyệt này.');
      });

      window.addEventListener('resize', function () {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight, false);
      });
    } catch (err) {
      showError('Không thể khởi chạy trình xem 3D: ' + (err && err.message ? err.message : 'Lỗi WebGL'));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootInteractiveLab);
  } else {
    bootInteractiveLab();
  }
})();
</script>`;
}

export function buildInteractiveLabHtml(
  payload: InteractiveBenchPayload,
  glbB64: string | null,
  viewerSources: HtmlViewerSources | null,
): string {
  const esc = escapeHtml;
  const hasViewer = Boolean(glbB64 && viewerSources);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(payload.projectTitle)} — 3D Tương tác OpenLab</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: #0b1528;
    color: #f8fafc;
    font-family: "Segoe UI", Arial, sans-serif;
    user-select: none;
  }
  #lab-canvas-root {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
  }
  #floating-top-bar {
    position: fixed;
    top: 12px;
    left: 12px;
    right: 12px;
    display: flex;
    justify-content: center;
    pointer-events: none;
    z-index: 20;
  }
  .hud-pill {
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    max-width: 96vw;
    padding: 7px 12px;
    border-radius: 10px;
    background: rgba(11, 21, 40, 0.9);
    border: 1px solid rgba(56, 189, 248, 0.35);
    box-shadow: 0 8px 24px rgba(2, 6, 23, 0.45);
    font-size: 12.5px;
  }
  .hud-title {
    font-weight: 800;
    color: #ffffff;
    white-space: nowrap;
  }
  .hud-sep {
    width: 1px;
    height: 16px;
    background: rgba(148, 163, 184, 0.35);
  }
  .hud-info {
    color: #bae6fd;
    font-weight: 600;
    max-width: 52vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hud-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .hud-btn {
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    padding: 4px 10px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.4);
    background: #13284a;
    color: #e0f2fe;
    cursor: pointer;
    white-space: nowrap;
  }
  .hud-btn:hover {
    background: #1e6bff;
    border-color: #38bdf8;
    color: #ffffff;
  }
  .hud-btn-accent {
    background: #065f46;
    border-color: #34d399;
    color: #ecfdf5;
  }
  .hud-btn-accent:hover {
    background: #059669;
  }
  #loading-overlay {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #0b1528;
    color: #7dd3fc;
    font-weight: 700;
    font-size: 15px;
    z-index: 10;
    padding: 24px;
    text-align: center;
  }
</style>
</head>
<body>
<div id="lab-canvas-root"></div>
<div id="floating-top-bar">
  <div class="hud-pill">
    <span class="hud-title">🧪 ${esc(payload.projectTitle)}</span>
    <span class="hud-sep"></span>
    <span id="hud-live-info" class="hud-info">${payload.instances.length} thiết bị trên bàn</span>
    <span id="hud-quick-actions" class="hud-actions"></span>
    <button id="btn-reset-scene" type="button" class="hud-btn" title="Đặt lại toàn bộ vị trí và thông số về đúng trạng thái lúc lưu">↺ Đặt lại</button>
  </div>
</div>
<div id="loading-overlay">${hasViewer ? 'Đang khởi tạo Bàn thí nghiệm 3D Tương tác…' : 'Không thể nhúng trình xem 3D trên môi trường này (vui lòng mở bằng trình duyệt hỗ trợ WebGL).'}</div>
${hasViewer && viewerSources && glbB64 ? buildInteractiveRuntimeScript(payload, glbB64, viewerSources) : ''}
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/* Kích hoạt tải file mượt mà bằng Blob + <a download>                */
/* ------------------------------------------------------------------ */

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);
}

/**
 * Lưu 3D Tương tác (.HTML): chỉ đóng gói các thiết bị đang đặt trên bàn
 * (`benchObjectsGroup` + `SAVED_SNAPSHOT`) và tải xuống `<slug>-3d.html`.
 */
export async function exportProjectToHtml(
  input: ProjectHtmlExportInput,
): Promise<string> {
  const payload = buildInteractiveBenchPayload(input);
  let glbB64 = input.glbB64 ?? null;
  if (!glbB64) {
    glbB64 = await exportBenchObjectsGroupGlbBase64(
      input.instances,
      input.assetsMap,
      { forInteractiveHtml: true },
    );
  }
  const viewerSources = await loadViewerSources();
  const html = buildInteractiveLabHtml(payload, glbB64, viewerSources);
  const fileName = `${slugifyProjectTitle(input.project.title)}-3d.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, fileName);
  return fileName;
}

/**
 * Xuất file 3D (.GLB): gom đúng nhóm mesh thiết bị đang nằm trên bàn
 * (`benchObjectsGroup`) bằng `GLTFExporter` và tải xuống `<slug>-3d.glb`.
 */
export async function exportBenchObjectsToGlb(
  input: Pick<ProjectHtmlExportInput, 'project' | 'instances' | 'assetsMap'>,
): Promise<string> {
  const { buffer } = await exportBenchObjectsGroupGlbBuffer(
    input.instances,
    input.assetsMap,
    { centerForStandaloneGlb: true },
  );
  const fileName = `${slugifyProjectTitle(input.project.title)}-3d.glb`;
  const blob = new Blob([buffer], { type: 'model/gltf-binary' });
  triggerBlobDownload(blob, fileName);
  return fileName;
}
