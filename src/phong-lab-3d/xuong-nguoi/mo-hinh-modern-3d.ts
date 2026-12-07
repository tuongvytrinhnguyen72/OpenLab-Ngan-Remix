import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import {
  MODERN_BONES,
  MODERN_FILTER_TABS,
  findNearestModernBoneAtLocalPoint,
  getModernBoneInfo,
  type ModernFilterId,
} from './du-lieu-modern';

/**
 * Mô hình Giải Phẫu Xương Người 3D hiện đại (Meshy AI GLB + PBR textures)
 * đặt trên sàn phòng thí nghiệm, bên TRÁI bảng đen tương tác
 * (bảng đen chiếm X ∈ [-2.40, +2.40], tường sau tại Z = -3.75 m).
 */
function resolvePublicAssetUrl(relativePath: string): string {
  const cleanRel = relativePath.replace(/^\/+/, '');
  const base =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { BASE_URL?: string } }).env
        ?.BASE_URL) ||
    '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${cleanRel}`;
}

export const MODERN_SKELETON_GLB_URL = resolvePublicAssetUrl(
  'models/modern-skeleton-anatomy.glb',
);
export const MODERN_SKELETON_DRACO_PATH = resolvePublicAssetUrl('draco/gltf/');

let sharedDracoLoader: DRACOLoader | null = null;
let cachedSkeletonBufferPromise: Promise<ArrayBuffer> | null = null;

function getSharedDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(MODERN_SKELETON_DRACO_PATH);
    sharedDracoLoader.preload();
  }
  return sharedDracoLoader;
}

function fetchSkeletonBufferWithCache(): Promise<ArrayBuffer> {
  if (cachedSkeletonBufferPromise) {
    return cachedSkeletonBufferPromise;
  }
  cachedSkeletonBufferPromise = (async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(MODERN_SKELETON_GLB_URL);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} loading skeleton GLB`);
        }
        return await response.arrayBuffer();
      } catch (err) {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 650));
          continue;
        }
        cachedSkeletonBufferPromise = null;
        throw err;
      }
    }
    cachedSkeletonBufferPromise = null;
    throw new Error('Failed to load skeleton GLB');
  })();
  return cachedSkeletonBufferPromise;
}

async function loadModernSkeletonGltfWithCache() {
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(getSharedDracoLoader());
  const rawBuffer = await fetchSkeletonBufferWithCache();
  // Tạo bản sao nhẹ từ RAM để parse độc lập mà không detach buffer đã cache
  return gltfLoader.parseAsync(rawBuffer.slice(0), '');
}

export const MODERN_SKELETON_POS_X = -2.95;
export const MODERN_SKELETON_POS_Y = 0;
export const MODERN_SKELETON_POS_Z = -2.95;
export const MODERN_SKELETON_TARGET_HEIGHT_M = 1.66;
export const MODERN_SKELETON_STAND_FOOT_Y_M = 0.14;

export type ModernSkeletonCameraPreset = 'front' | 'closeup' | 'workbench';

export interface ModernSkeletonBoneHitUserData {
  isModernSkeleton: true;
  isModernSkeletonBone: true;
  boneId: string;
  hitPriority: number;
}

export interface ModernSkeletonRayResult {
  hitExhibit: boolean;
  boneId: string | null;
  distance: number;
}

export interface ModernSkeletonHandle {
  group: THREE.Group;
  spinGroup: THREE.Group;
  interactiveMeshes: THREE.Object3D[];
  boneHitMeshes: THREE.Mesh[];
  isLoaded: () => boolean;
  setHovered: (hovered: boolean) => boolean;
  setSelected: (selected: boolean) => boolean;
  setHoveredBone: (boneId: string | null) => boolean;
  getHoveredBone: () => string | null;
  setSelectedBone: (boneId: string | null) => boolean;
  getSelectedBone: () => string | null;
  setFilterGroup: (filter: ModernFilterId) => boolean;
  setAutoRotate: (enabled: boolean) => void;
  setYawRad: (yawRad: number) => void;
  animateYawTo: (targetYawRad: number) => void;
  getYawRad: () => number;
  stepAnimation: (dt: number) => boolean;
  getWorldCenter: (out: THREE.Vector3) => void;
  getLocalPointWorldPosition: (
    local: { x: number; y: number; z: number },
    out: THREE.Vector3,
  ) => void;
  raycastAnatomy: (
    raycaster: THREE.Raycaster,
    maxDistance: number,
  ) => ModernSkeletonRayResult;
  dispose: () => void;
}

const _rayPointLocal = new THREE.Vector3();
const _emptyBoxMin = new THREE.Vector3(999, 999, 999);
const _emptyBoxMax = new THREE.Vector3(-999, -999, -999);

function shortestAngleDiff(fromRad: number, toRad: number): number {
  let diff = (toRad - fromRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function buildModernSkeletonLeftBoard3D(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  onModelUpdated?: () => void,
): ModernSkeletonHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  let disposed = false;
  let loaded = false;
  let hovered = false;
  let selected = false;
  let hoveredBoneId: string | null = null;
  let selectedBoneId: string | null = null;
  let filterGroup: ModernFilterId = 'all';
  let autoRotate = false;
  let yawRad = 0.18; // Xoay nhẹ hướng về phía bàn thí nghiệm trung tâm
  let targetYawAnimRad: number | null = null;

  const rootGroup = new THREE.Group();
  rootGroup.name = 'modern_skeleton_left_board_group';
  rootGroup.position.set(
    MODERN_SKELETON_POS_X,
    MODERN_SKELETON_POS_Y,
    MODERN_SKELETON_POS_Z,
  );

  const standGroup = new THREE.Group();
  standGroup.name = 'modern_skeleton_stand_group';
  rootGroup.add(standGroup);

  const spinGroup = new THREE.Group();
  spinGroup.name = 'modern_skeleton_spin_group';
  spinGroup.rotation.y = yawRad;
  rootGroup.add(spinGroup);

  // 1. Chân đế y tế 5 nhánh bằng thép không gỉ + bánh xe chạm sàn y = 0
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.24,
    }),
  );
  const darkWheelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.15,
      roughness: 0.65,
    }),
  );
  const wheelHubMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.65,
      roughness: 0.35,
    }),
  );

  const wheelRadius = 0.024;
  const armLength = 0.28;
  const centerHubY = 0.072;

  const centerHub = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.042, 0.048, 0.055, 24)),
    chromeMat,
  );
  centerHub.position.y = centerHubY;
  centerHub.castShadow = !isSoftwareGl;
  centerHub.receiveShadow = true;
  standGroup.add(centerHub);

  // Vòng LED viền nhẹ quanh tâm đế để phản hồi hover/selected
  const accentRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.15,
      metalness: 0.4,
      roughness: 0.3,
    }),
  );
  const accentRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.052, 0.0045, 10, 32)),
    accentRingMat,
  );
  accentRing.rotation.x = Math.PI / 2;
  accentRing.position.y = centerHubY + 0.028;
  standGroup.add(accentRing);

  const armGeo = track(new THREE.BoxGeometry(0.024, 0.018, armLength));
  const wheelGeo = track(
    new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.018, 18),
  );
  wheelGeo.rotateZ(Math.PI / 2);
  const forkGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 0.036, 12));

  for (let i = 0; i < 5; i++) {
    const angle = (i * Math.PI * 2) / 5;
    const armPivot = new THREE.Group();
    armPivot.rotation.y = angle;

    const arm = new THREE.Mesh(armGeo, chromeMat);
    arm.position.set(0, centerHubY - 0.01, armLength * 0.5 + 0.025);
    arm.rotation.x = 0.08;
    arm.castShadow = !isSoftwareGl;
    arm.receiveShadow = true;
    armPivot.add(arm);

    const fork = new THREE.Mesh(forkGeo, wheelHubMat);
    fork.position.set(0, wheelRadius + 0.018, armLength + 0.015);
    armPivot.add(fork);

    const wheel = new THREE.Mesh(wheelGeo, darkWheelMat);
    wheel.position.set(0, wheelRadius, armLength + 0.015);
    wheel.castShadow = !isSoftwareGl;
    armPivot.add(wheel);

    standGroup.add(armPivot);
  }

  // Trụ đỡ thép dọc phía sau xương sống
  const poleHeight = 1.06;
  const poleMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.014, 0.016, poleHeight, 20)),
    chromeMat,
  );
  poleMesh.position.set(0, centerHubY + poleHeight / 2, -0.09);
  poleMesh.castShadow = !isSoftwareGl;
  poleMesh.receiveShadow = true;
  standGroup.add(poleMesh);

  // Thanh ngang giữ xương chậu
  const bracketMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 14)),
    chromeMat,
  );
  bracketMesh.rotation.x = Math.PI / 2;
  bracketMesh.position.set(0, 0.96, -0.045);
  standGroup.add(bracketMesh);

  // Bảng tên nhỏ gắn ở chân đế
  const plaqueCanvas = document.createElement('canvas');
  plaqueCanvas.width = 512;
  plaqueCanvas.height = 128;
  const pCtx = plaqueCanvas.getContext('2d');
  if (pCtx) {
    pCtx.fillStyle = '#0f172a';
    pCtx.fillRect(0, 0, 512, 128);
    pCtx.strokeStyle = '#38bdf8';
    pCtx.lineWidth = 4;
    pCtx.strokeRect(6, 6, 500, 116);
    pCtx.fillStyle = '#38bdf8';
    pCtx.font = 'bold 24px system-ui, -apple-system, sans-serif';
    pCtx.textAlign = 'center';
    pCtx.fillText('MÔ HÌNH GIẢI PHẪU 3D', 256, 54);
    pCtx.fillStyle = '#f8fafc';
    pCtx.font = '600 22px system-ui, -apple-system, sans-serif';
    pCtx.fillText('BỘ XƯƠNG NGƯỜI (KHTN 8)', 256, 92);
  }
  const plaqueTex = track(new THREE.CanvasTexture(plaqueCanvas));
  plaqueTex.colorSpace = THREE.SRGBColorSpace;
  plaqueTex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));

  const plaqueMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.28, 0.07)),
    track(
      new THREE.MeshStandardMaterial({
        map: plaqueTex,
        roughness: 0.35,
        metalness: 0.15,
      }),
    ),
  );
  plaqueMesh.position.set(0, 0.072, 0.21);
  plaqueMesh.rotation.x = -0.58;
  standGroup.add(plaqueMesh);

  // 2. Placeholder mảnh gọn trong lúc tải mô hình GLB
  const placeholderGroup = new THREE.Group();
  placeholderGroup.name = 'modern_skeleton_loading_placeholder';
  const placeholderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.6,
      metalness: 0.05,
      transparent: true,
      opacity: 0.55,
    }),
  );
  const phSpine = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.025, 0.03, 0.95, 12)),
    placeholderMat,
  );
  phSpine.position.y = 0.95;
  placeholderGroup.add(phSpine);
  const phHead = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.095, 16, 12)),
    placeholderMat,
  );
  phHead.position.y = 1.68;
  placeholderGroup.add(phHead);
  spinGroup.add(placeholderGroup);

  // 3. Hệ thống 19 Hitbox Giải phẫu Vô hình gắn chặt vào spinGroup (xoay đồng bộ 360° theo bộ xương)
  const invisibleHitMat = track(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    }),
  );
  const boneHitMeshes: THREE.Mesh[] = [];
  const boneHitGroup = new THREE.Group();
  boneHitGroup.name = 'modern_skeleton_bone_hitboxes';
  spinGroup.add(boneHitGroup);

  for (const bone of MODERN_BONES) {
    bone.boxes.forEach((box, idx) => {
      const sx = Math.max(0.01, box.max[0] - box.min[0]);
      const sy = Math.max(0.01, box.max[1] - box.min[1]);
      const sz = Math.max(0.01, box.max[2] - box.min[2]);
      const cx = (box.min[0] + box.max[0]) * 0.5;
      const cy = (box.min[1] + box.max[1]) * 0.5;
      const cz = (box.min[2] + box.max[2]) * 0.5;

      const hitMesh = new THREE.Mesh(
        track(new THREE.BoxGeometry(sx, sy, sz)),
        invisibleHitMat,
      );
      hitMesh.name = `hitbox_${bone.id}_${idx}`;
      hitMesh.position.set(cx, cy, cz);
      hitMesh.userData = {
        isModernSkeleton: true,
        isModernSkeletonBone: true,
        boneId: bone.id,
        hitPriority: bone.hitPriority,
      } satisfies ModernSkeletonBoneHitUserData;
      boneHitGroup.add(hitMesh);
      boneHitMeshes.push(hitMesh);
    });
  }

  // Hit proxy bao quanh chân đế để bấm vào phần chân đế vẫn kích hoạt chọn mô hình
  const hitProxyGeo = track(new THREE.CylinderGeometry(0.31, 0.31, 1.84, 16));
  const hitProxy = new THREE.Mesh(hitProxyGeo, invisibleHitMat);
  hitProxy.name = 'modern_skeleton_hit_proxy';
  hitProxy.position.y = 0.92;
  hitProxy.userData = { isModernSkeleton: true };
  rootGroup.add(hitProxy);

  // 4. Uniforms GPU Shader (tô sáng trực tiếp trên bề mặt xương GLB ở 60 FPS)
  const shaderUniforms = {
    uModelToSpin: { value: new THREE.Matrix4() },
    uHoverActive: { value: 0 },
    uHoverMin0: { value: _emptyBoxMin.clone() },
    uHoverMax0: { value: _emptyBoxMax.clone() },
    uHoverMin1: { value: _emptyBoxMin.clone() },
    uHoverMax1: { value: _emptyBoxMax.clone() },
    uSelectActive: { value: 0 },
    uSelectMin0: { value: _emptyBoxMin.clone() },
    uSelectMax0: { value: _emptyBoxMax.clone() },
    uSelectMin1: { value: _emptyBoxMin.clone() },
    uSelectMax1: { value: _emptyBoxMax.clone() },
    uFilterGroup: { value: 0 },
  };

  const syncUniformBoxes = () => {
    const hoverBone = getModernBoneInfo(hoveredBoneId);
    if (hoverBone && hoverBone.boxes.length > 0) {
      const b0 = hoverBone.boxes[0];
      const b1 = hoverBone.boxes[1];
      shaderUniforms.uHoverActive.value = 1;
      shaderUniforms.uHoverMin0.value.set(b0.min[0], b0.min[1], b0.min[2]);
      shaderUniforms.uHoverMax0.value.set(b0.max[0], b0.max[1], b0.max[2]);
      if (b1) {
        shaderUniforms.uHoverMin1.value.set(b1.min[0], b1.min[1], b1.min[2]);
        shaderUniforms.uHoverMax1.value.set(b1.max[0], b1.max[1], b1.max[2]);
      } else {
        shaderUniforms.uHoverMin1.value.copy(_emptyBoxMin);
        shaderUniforms.uHoverMax1.value.copy(_emptyBoxMax);
      }
    } else {
      shaderUniforms.uHoverActive.value = 0;
      shaderUniforms.uHoverMin0.value.copy(_emptyBoxMin);
      shaderUniforms.uHoverMax0.value.copy(_emptyBoxMax);
      shaderUniforms.uHoverMin1.value.copy(_emptyBoxMin);
      shaderUniforms.uHoverMax1.value.copy(_emptyBoxMax);
    }

    const selBone = getModernBoneInfo(selectedBoneId);
    if (selBone && selBone.boxes.length > 0) {
      const b0 = selBone.boxes[0];
      const b1 = selBone.boxes[1];
      shaderUniforms.uSelectActive.value = 1;
      shaderUniforms.uSelectMin0.value.set(b0.min[0], b0.min[1], b0.min[2]);
      shaderUniforms.uSelectMax0.value.set(b0.max[0], b0.max[1], b0.max[2]);
      if (b1) {
        shaderUniforms.uSelectMin1.value.set(b1.min[0], b1.min[1], b1.min[2]);
        shaderUniforms.uSelectMax1.value.set(b1.max[0], b1.max[1], b1.max[2]);
      } else {
        shaderUniforms.uSelectMin1.value.copy(_emptyBoxMin);
        shaderUniforms.uSelectMax1.value.copy(_emptyBoxMax);
      }
    } else {
      shaderUniforms.uSelectActive.value = 0;
      shaderUniforms.uSelectMin0.value.copy(_emptyBoxMin);
      shaderUniforms.uSelectMax0.value.copy(_emptyBoxMax);
      shaderUniforms.uSelectMin1.value.copy(_emptyBoxMin);
      shaderUniforms.uSelectMax1.value.copy(_emptyBoxMax);
    }

    const tab = MODERN_FILTER_TABS.find((t) => t.id === filterGroup);
    shaderUniforms.uFilterGroup.value = tab ? tab.groupIndex : 0;
  };

  // 5. Tải bất đồng bộ mô hình GLB Draco từ public/models/modern-skeleton-anatomy.glb
  //    Dùng bộ đệm ArrayBuffer + DRACOLoader dùng chung để khi chuyển màn hình quay lại
  //    Phòng thí nghiệm 3D không phải tải lại 9.5 MB qua mạng.
  const loadedMeshes: THREE.Mesh[] = [];

  loadModernSkeletonGltfWithCache()
    .then((gltf) => {
      if (disposed) {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const mats = Array.isArray(obj.material)
              ? obj.material
              : [obj.material];
            mats.forEach((m) => m?.dispose());
          }
        });
        return;
      }

      const model = gltf.scene;
      model.name = 'modern_skeleton_glb_scene';
      model.updateMatrixWorld(true);

      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const rawCenter = rawBox.getCenter(new THREE.Vector3());

      const safeHeight = Math.max(0.001, rawSize.y);
      const scaleFactor = MODERN_SKELETON_TARGET_HEIGHT_M / safeHeight;

      const normalizedHolder = new THREE.Group();
      normalizedHolder.name = 'modern_skeleton_normalized_holder';
      normalizedHolder.scale.setScalar(scaleFactor);
      normalizedHolder.position.set(
        -rawCenter.x * scaleFactor,
        -rawBox.min.y * scaleFactor + MODERN_SKELETON_STAND_FOOT_Y_M,
        -rawCenter.z * scaleFactor,
      );
      normalizedHolder.add(model);

      spinGroup.remove(placeholderGroup);
      spinGroup.add(normalizedHolder);
      rootGroup.updateMatrixWorld(true);

      const invSpinWorld = spinGroup.matrixWorld.clone().invert();
      let computedModelToSpin = false;

      const seenTextures = new Set<THREE.Texture>();
      const seenMaterials = new Set<THREE.Material>();

      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = !isSoftwareGl;
          child.receiveShadow = true;
          child.userData = {
            ...child.userData,
            isModernSkeleton: true,
          };
          loadedMeshes.push(child);

          if (!computedModelToSpin) {
            shaderUniforms.uModelToSpin.value
              .copy(invSpinWorld)
              .multiply(child.matrixWorld);
            computedModelToSpin = true;
          }

          if (child.geometry) {
            track(child.geometry);
          }
          const mats = Array.isArray(child.material)
            ? child.material
            : [child.material];
          mats.forEach((mat) => {
            if (!mat || seenMaterials.has(mat)) return;
            seenMaterials.add(mat);
            track(mat);

            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.envMapIntensity = 0.72;
              if (mat.map) {
                mat.map.colorSpace = THREE.SRGBColorSpace;
                mat.map.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
                mat.map.needsUpdate = true;
              }

              mat.customProgramCacheKey = () => 'modern-skeleton-anatomy-v1';
              mat.onBeforeCompile = (shader) => {
                Object.assign(shader.uniforms, shaderUniforms);

                shader.vertexShader = shader.vertexShader
                  .replace(
                    '#include <common>',
                    `#include <common>
uniform mat4 uModelToSpin;
varying vec3 vSpinPos;`,
                  )
                  .replace(
                    '#include <begin_vertex>',
                    `#include <begin_vertex>
vSpinPos = (uModelToSpin * vec4(transformed, 1.0)).xyz;`,
                  );

                shader.fragmentShader = shader.fragmentShader
                  .replace(
                    '#include <common>',
                    `#include <common>
varying vec3 vSpinPos;
uniform float uHoverActive;
uniform vec3 uHoverMin0;
uniform vec3 uHoverMax0;
uniform vec3 uHoverMin1;
uniform vec3 uHoverMax1;
uniform float uSelectActive;
uniform vec3 uSelectMin0;
uniform vec3 uSelectMax0;
uniform vec3 uSelectMin1;
uniform vec3 uSelectMax1;
uniform float uFilterGroup;

float modernBoxMask(vec3 p, vec3 bMin, vec3 bMax) {
  if (bMin.x > bMax.x) return 0.0;
  vec3 c = 0.5 * (bMin + bMax);
  vec3 h = max(vec3(0.001), 0.5 * (bMax - bMin));
  vec3 q = abs(p - c) - h;
  float d = length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
  return 1.0 - smoothstep(0.0, 0.011, d);
}

float modernIsBoneSurface(vec3 p) {
  if (p.y < 0.218) return 0.0;
  if (abs(p.x) < 0.025 && abs(p.z) < 0.029 && p.y < 0.985) return 0.0;
  return 1.0;
}

float modernGroupMatch(vec3 p, float grp) {
  if (grp < 0.5) return 1.0;
  if (grp < 1.5) {
    return (p.y >= 1.595 && abs(p.x) <= 0.088) ? 1.0 : 0.0;
  }
  if (grp < 2.5) {
    bool isClav = (p.y >= 1.505 && p.y < 1.572 && abs(p.x) > 0.028 && abs(p.x) <= 0.158 && p.z > 0.012);
    bool isScap = (p.y >= 1.355 && p.y < 1.555 && abs(p.x) > 0.040 && abs(p.x) <= 0.148 && p.z < -0.028);
    bool upperRibCage = (p.y >= 1.255 && p.y < 1.605 && abs(p.x) <= 0.138 && !isClav && !isScap);
    bool lowerSpine = (p.y >= 1.04 && p.y < 1.255 && abs(p.x) <= 0.042 && p.z < -0.020);
    return (upperRibCage || lowerSpine) ? 1.0 : 0.0;
  }
  if (grp < 3.5) {
    bool isClav = (p.y >= 1.505 && p.y < 1.572 && abs(p.x) > 0.028 && abs(p.x) <= 0.158 && p.z > 0.012);
    bool isScap = (p.y >= 1.355 && p.y < 1.555 && abs(p.x) > 0.040 && abs(p.x) <= 0.148 && p.z < -0.028);
    bool armsHands = (p.y >= 0.78 && p.y < 1.55 && abs(p.x) > 0.125);
    return (isClav || isScap || armsHands) ? 1.0 : 0.0;
  }
  if (grp < 4.5) {
    bool pelvis = (p.y >= 0.985 && p.y < 1.14 && abs(p.x) <= 0.138 && !(abs(p.x) <= 0.042 && p.z < -0.022));
    bool legsFeet = (p.y >= 0.220 && p.y < 0.985 && abs(p.x) >= 0.028 && abs(p.x) <= 0.148);
    return (pelvis || legsFeet) ? 1.0 : 0.0;
  }
  return 0.0;
}`,
                  )
                  .replace(
                    '#include <color_fragment>',
                    `#include <color_fragment>
float modernBoneActive = modernIsBoneSurface(vSpinPos);
if (uFilterGroup > 0.5 && modernBoneActive > 0.5 && uSelectActive < 0.5) {
  float grpMatch = modernGroupMatch(vSpinPos, uFilterGroup);
  diffuseColor.rgb *= mix(0.62, 1.04, grpMatch);
}`,
                  )
                  .replace(
                    '#include <emissivemap_fragment>',
                    `#include <emissivemap_fragment>
float anatBoneMask = modernIsBoneSurface(vSpinPos);
if (anatBoneMask > 0.5) {
  float anatFresnel = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.1);
  if (uFilterGroup > 0.5) {
    float fMask = modernGroupMatch(vSpinPos, uFilterGroup);
    totalEmissiveRadiance += vec3(0.05, 0.52, 0.72) * (fMask * (0.16 + 0.22 * anatFresnel));
  }
  if (uSelectActive > 0.5) {
    float sMask = max(modernBoxMask(vSpinPos, uSelectMin0, uSelectMax0), modernBoxMask(vSpinPos, uSelectMin1, uSelectMax1));
    totalEmissiveRadiance += (vec3(0.92, 0.62, 0.10) * 0.44 + vec3(0.18, 0.86, 1.0) * (0.42 * anatFresnel)) * sMask;
  }
  if (uHoverActive > 0.5) {
    float hMask = max(modernBoxMask(vSpinPos, uHoverMin0, uHoverMax0), modernBoxMask(vSpinPos, uHoverMin1, uHoverMax1));
    totalEmissiveRadiance += vec3(0.06, 0.82, 1.0) * (hMask * (0.36 + 0.48 * anatFresnel));
  }
}`,
                  );
              };
              mat.needsUpdate = true;
            }

            const textureKeys = [
              'map',
              'normalMap',
              'roughnessMap',
              'metalnessMap',
              'aoMap',
              'emissiveMap',
            ] as const;
            for (const key of textureKeys) {
              const tex = (mat as unknown as Record<string, unknown>)[key];
              if (tex instanceof THREE.Texture && !seenTextures.has(tex)) {
                seenTextures.add(tex);
                track(tex);
              }
            }
          });
        }
      });

      loaded = true;
      syncUniformBoxes();
      onModelUpdated?.();
    })
    .catch((err) => {
      if (!disposed) {
        console.error(
          'Không thể nạp mô hình Modern Skeleton Anatomy GLB:',
          err,
        );
      }
    });

  const refreshHighlightVisual = () => {
    if (selected || selectedBoneId !== null) {
      accentRingMat.color.setHex(0xfbbf24);
      accentRingMat.emissive.setHex(0xd97706);
      accentRingMat.emissiveIntensity = 0.85;
    } else if (hovered || hoveredBoneId !== null) {
      accentRingMat.color.setHex(0x7dd3fc);
      accentRingMat.emissive.setHex(0x38bdf8);
      accentRingMat.emissiveIntensity = 0.6;
    } else {
      accentRingMat.color.setHex(0x0ea5e9);
      accentRingMat.emissive.setHex(0x0284c7);
      accentRingMat.emissiveIntensity = 0.15;
    }
    syncUniformBoxes();
  };

  return {
    group: rootGroup,
    spinGroup,
    interactiveMeshes: [hitProxy, centerHub, plaqueMesh],
    boneHitMeshes,
    isLoaded: () => loaded,
    setHovered(nextHovered: boolean): boolean {
      if (hovered === nextHovered) return false;
      hovered = nextHovered;
      refreshHighlightVisual();
      onModelUpdated?.();
      return true;
    },
    setSelected(nextSelected: boolean): boolean {
      if (selected === nextSelected) return false;
      selected = nextSelected;
      refreshHighlightVisual();
      onModelUpdated?.();
      return true;
    },
    setHoveredBone(boneId: string | null): boolean {
      if (hoveredBoneId === boneId) return false;
      hoveredBoneId = boneId;
      refreshHighlightVisual();
      onModelUpdated?.();
      return true;
    },
    getHoveredBone(): string | null {
      return hoveredBoneId;
    },
    setSelectedBone(boneId: string | null): boolean {
      if (selectedBoneId === boneId) return false;
      selectedBoneId = boneId;
      refreshHighlightVisual();
      onModelUpdated?.();
      return true;
    },
    getSelectedBone(): string | null {
      return selectedBoneId;
    },
    setFilterGroup(filter: ModernFilterId): boolean {
      if (filterGroup === filter) return false;
      filterGroup = filter;
      syncUniformBoxes();
      onModelUpdated?.();
      return true;
    },
    setAutoRotate(enabled: boolean): void {
      autoRotate = enabled;
      if (enabled) targetYawAnimRad = null;
    },
    setYawRad(nextYaw: number): void {
      targetYawAnimRad = null;
      yawRad = nextYaw;
      spinGroup.rotation.y = yawRad;
      onModelUpdated?.();
    },
    animateYawTo(targetYawRad: number): void {
      autoRotate = false;
      targetYawAnimRad = targetYawRad;
    },
    getYawRad(): number {
      return yawRad;
    },
    stepAnimation(dt: number): boolean {
      if (autoRotate) {
        yawRad = (yawRad + dt * 0.45) % (Math.PI * 2);
        spinGroup.rotation.y = yawRad;
        return true;
      }
      if (targetYawAnimRad !== null) {
        const diff = shortestAngleDiff(yawRad, targetYawAnimRad);
        if (Math.abs(diff) < 0.004) {
          yawRad = targetYawAnimRad;
          spinGroup.rotation.y = yawRad;
          targetYawAnimRad = null;
          return false;
        }
        const alpha = 1 - Math.exp(-8 * dt);
        yawRad += diff * alpha;
        spinGroup.rotation.y = yawRad;
        return true;
      }
      return false;
    },
    getWorldCenter(out: THREE.Vector3): void {
      out.set(MODERN_SKELETON_POS_X, 0.94, MODERN_SKELETON_POS_Z);
    },
    getLocalPointWorldPosition(
      local: { x: number; y: number; z: number },
      out: THREE.Vector3,
    ): void {
      out.set(local.x, local.y, local.z);
      spinGroup.updateMatrixWorld(true);
      out.applyMatrix4(spinGroup.matrixWorld);
    },
    raycastAnatomy(
      raycaster: THREE.Raycaster,
      maxDistance: number,
    ): ModernSkeletonRayResult {
      const boneHits = raycaster.intersectObjects(boneHitMeshes, false);
      if (boneHits.length > 0 && boneHits[0].distance < maxDistance) {
        const closestDist = boneHits[0].distance;
        let bestHit = boneHits[0];
        let bestPriority =
          (bestHit.object.userData as ModernSkeletonBoneHitUserData)
            .hitPriority ?? 1;

        for (let i = 1; i < boneHits.length; i++) {
          const h = boneHits[i];
          if (h.distance - closestDist > 0.025) break;
          const prio =
            (h.object.userData as ModernSkeletonBoneHitUserData).hitPriority ??
            1;
          if (prio > bestPriority) {
            bestPriority = prio;
            bestHit = h;
          }
        }
        const uData = bestHit.object.userData as ModernSkeletonBoneHitUserData;
        return {
          hitExhibit: true,
          boneId: uData.boneId,
          distance: bestHit.distance,
        };
      }

      if (loadedMeshes.length > 0) {
        const meshHits = raycaster.intersectObjects(loadedMeshes, false);
        if (meshHits.length > 0 && meshHits[0].distance < maxDistance) {
          _rayPointLocal.copy(meshHits[0].point);
          spinGroup.worldToLocal(_rayPointLocal);
          const nearest = findNearestModernBoneAtLocalPoint(
            _rayPointLocal.x,
            _rayPointLocal.y,
            _rayPointLocal.z,
          );
          return {
            hitExhibit: true,
            boneId: nearest ? nearest.id : null,
            distance: meshHits[0].distance,
          };
        }
      }

      const proxyHits = raycaster.intersectObjects(
        [centerHub, plaqueMesh, hitProxy],
        false,
      );
      if (proxyHits.length > 0 && proxyHits[0].distance < maxDistance) {
        return {
          hitExhibit: true,
          boneId: null,
          distance: proxyHits[0].distance,
        };
      }

      return { hitExhibit: false, boneId: null, distance: Infinity };
    },
    dispose(): void {
      disposed = true;
      disposables.forEach((d) => d.dispose());
    },
  };
}
