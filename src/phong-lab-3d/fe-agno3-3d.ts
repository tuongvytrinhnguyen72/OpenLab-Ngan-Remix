import * as THREE from 'three';
import { SceneInstance } from '../nghiep-vu/kieu-du-lieu';

export const BENT_IRON_BASE_MASS_G = 8.5;
export const BENT_IRON_TOTAL_HEIGHT_M = 0.185;
export const BENT_IRON_WIRE_RADIUS_M = 0.0022;
export const BENT_IRON_DEFAULT_SUBMERGED_M = 0.055;
export const BENT_IRON_MAX_SUBMERGED_M = 0.138;

interface CrystalSlotMeta {
  localY: number;
  baseMatrix: THREE.Matrix4;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  targetScale: THREE.Vector3;
  appearAt: number;
}

interface SheathSlotMeta {
  localY: number;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  targetScale: THREE.Vector3;
  appearAt: number;
}

interface FlecksMeta {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  phase: number;
  speed: number;
  flutterAmp: number;
  scale: number;
  rotY: number;
}

// Pre-allocated scratch math objects (zero GC in 60 FPS animation loop)
const _tmpMat4 = new THREE.Matrix4();
const _tmpVec3 = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _zeroScale = new THREE.Vector3(0, 0, 0);
const _tmpEuler = new THREE.Euler();
const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();
const _tmpColorC = new THREE.Color();

let cachedIronBumpTexture: THREE.CanvasTexture | null = null;
let cachedSilverBumpTexture: THREE.CanvasTexture | null = null;

function getBrushedIronBumpTexture(): THREE.CanvasTexture {
  if (cachedIronBumpTexture) return cachedIronBumpTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      const v = 112 + Math.floor(Math.sin(y * 1.7) * 16 + ((y * 37) % 19));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, 128, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  cachedIronBumpTexture = tex;
  return tex;
}

function getSilverCrystalBumpTexture(): THREE.CanvasTexture {
  if (cachedSilverBumpTexture) return cachedSilverBumpTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#787878';
    ctx.fillRect(0, 0, 128, 128);
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 420; i++) {
      const x = rand() * 128;
      const y = rand() * 128;
      const r = 1.2 + rand() * 3.4;
      const lum = Math.floor(135 + rand() * 120);
      ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 5);
  cachedSilverBumpTexture = tex;
  return tex;
}

function createBentIronCurve(): THREE.CatmullRomCurve3 {
  // Toàn bộ đường cong nằm gọn trong bán kính <= 0.0085 m (đường kính ~17 mm),
  // lọt êm qua cổ lọ AgNO3 (r_trong = 0.0233 m) và cốc 100ml (r_trong = 0.0232 m).
  // Đáy dưới chạm sát y = 0.0022 (cộng bán kính dây 0.0022 = yMin 0.0000).
  const pts = [
    new THREE.Vector3(-0.0046, 0.1835, 0.0),
    new THREE.Vector3(-0.0046, 0.125, 0.0),
    new THREE.Vector3(-0.0046, 0.068, 0.0),
    new THREE.Vector3(-0.0048, 0.022, 0.0),
    new THREE.Vector3(-0.0042, 0.0085, 0.0),
    new THREE.Vector3(0.0004, 0.0024, 0.0),
    new THREE.Vector3(0.0052, 0.0085, 0.0),
    new THREE.Vector3(0.0064, 0.024, 0.0),
    new THREE.Vector3(0.0062, 0.044, 0.0012),
    new THREE.Vector3(0.0044, 0.056, 0.0026),
  ];
  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.45);
}

/**
 * Dựng mô hình 3D PBR cho "Thanh sắt uốn cong (Fe)" gồm:
 * - Thân thanh sắt thẳng đứng + đầu uốn cong chữ U nhỏ gọn (cao 185 mm, rộng 16 mm)
 * - Lớp áo tinh thể Bạc (Ag) kết tủa dạng InstancedMesh bám dọc theo đường cong
 *   chỉ hiển thị trong vùng `localY <= submergedCutoffY` (trên mặt thoáng vẫn giữ nguyên màu xám sắt)
 * - Các hạt tinh thể Bạc li ti bong nhẹ và lắng xuống đáy lọ/cốc trong lúc phản ứng
 */
export function buildBentIronRodModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'bent_iron_rod_root';

  const ironBodyGroup = new THREE.Group();
  ironBodyGroup.name = 'body';
  group.add(ironBodyGroup);

  const curve = createBentIronCurve();
  const rodRadius = BENT_IRON_WIRE_RADIUS_M;

  // 1. Thân sắt nguyên chất (xám sắt ánh kim, giữ nguyên trên mặt thoáng)
  const tubeGeo = new THREE.TubeGeometry(curve, 96, rodRadius, 18, false);
  const ironMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x646b75),
    metalness: 0.88,
    roughness: 0.36,
    clearcoat: 0.16,
    clearcoatRoughness: 0.28,
    bumpMap: getBrushedIronBumpTexture(),
    bumpScale: 0.00045,
  });

  const ironMesh = new THREE.Mesh(tubeGeo, ironMat);
  ironMesh.name = 'iron_rod_mesh';
  ironMesh.castShadow = true;
  ironMesh.receiveShadow = true;
  ironBodyGroup.add(ironMesh);

  // Hai đầu bịt tròn cho đầu trên (tay cầm) và đầu móc uốn cong
  const capGeo = new THREE.SphereGeometry(rodRadius * 1.02, 14, 12);
  const topCap = new THREE.Mesh(capGeo, ironMat);
  topCap.name = 'handle';
  topCap.position.set(-0.0046, 0.1835, 0.0);
  topCap.castShadow = true;
  ironBodyGroup.add(topCap);

  // Vòng đánh dấu tay cầm nhẹ ở đỉnh thanh sắt giúp học sinh dễ nhận biết khi nhúng trong lọ nâu
  const collarGeo = new THREE.CylinderGeometry(rodRadius * 1.28, rodRadius * 1.28, 0.012, 18);
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.72,
    roughness: 0.42,
  });
  const topCollar = new THREE.Mesh(collarGeo, collarMat);
  topCollar.position.set(-0.0046, 0.174, 0.0);
  ironBodyGroup.add(topCollar);

  const tipCap = new THREE.Mesh(capGeo, ironMat);
  tipCap.position.copy(curve.getPoint(1));
  ironBodyGroup.add(tipCap);

  // 2. Vật liệu Bạc (Ag) kết tủa chuẩn PBR theo yêu cầu (#F1F5F9, metalness 0.95, roughness 0.18)
  const silverCoatMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xf1f5f9),
    emissive: new THREE.Color(0x94a3b8),
    emissiveIntensity: 0.14,
    metalness: 0.95,
    roughness: 0.18,
    bumpMap: getSilverCrystalBumpTexture(),
    bumpScale: 0.0008,
  });

  // 2a. Lớp bọc sần kim loại bạc (InstancedMesh các đốt phồng dọc theo nửa dưới đường cong)
  // Hỗ trợ cắt chính xác theo mực chất lỏng (localY <= submergedCutoffY)
  const sheathSlots: SheathSlotMeta[] = [];
  const sheathGeo = new THREE.SphereGeometry(rodRadius * 1.22, 12, 10);
  const sheathSampleCount = 86;
  const upAxis = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < sheathSampleCount; i++) {
    const t = i / (sheathSampleCount - 1);
    const pt = curve.getPointAt(t);
    if (pt.y > BENT_IRON_MAX_SUBMERGED_M + 0.004) continue;
    const tangent = curve.getTangentAt(t).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(upAxis, tangent);
    const bulge = 1.0 + 0.18 * Math.sin(i * 2.7) + 0.1 * Math.cos(i * 4.3);
    sheathSlots.push({
      localY: pt.y,
      position: pt.clone(),
      quaternion: quat,
      targetScale: new THREE.Vector3(bulge, 1.35, bulge),
      appearAt: (i % 7) * 0.035,
    });
  }

  const silverSheathInst = new THREE.InstancedMesh(
    sheathGeo,
    silverCoatMat,
    Math.max(1, sheathSlots.length),
  );
  silverSheathInst.name = 'silver_sheath_instanced';
  silverSheathInst.castShadow = true;
  silverSheathInst.receiveShadow = true;
  silverSheathInst.frustumCulled = false;

  // Khởi tạo scale = 0
  for (let i = 0; i < sheathSlots.length; i++) {
    _tmpMat4.compose(sheathSlots[i].position, sheathSlots[i].quaternion, _zeroScale);
    silverSheathInst.setMatrixAt(i, _tmpMat4);
  }
  silverSheathInst.instanceMatrix.needsUpdate = true;
  silverSheathInst.visible = false;
  silverSheathInst.userData.slots = sheathSlots;
  ironBodyGroup.add(silverSheathInst);

  // 2b. Tinh thể Bạc (Ag) đa diện lấp lánh bám quanh phần sắt ngập
  const crystalSlots: CrystalSlotMeta[] = [];
  const crystalGeo = new THREE.DodecahedronGeometry(0.00115, 0);
  let seed = 9137;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const crystalSampleCount = 148;
  const baseNormalRef = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < crystalSampleCount; i++) {
    const t = 0.28 + (i / (crystalSampleCount - 1)) * 0.72;
    const pt = curve.getPointAt(Math.min(1, t));
    if (pt.y > BENT_IRON_MAX_SUBMERGED_M + 0.003) continue;

    const tangent = curve.getTangentAt(Math.min(1, t)).normalize();
    const angle = rand() * Math.PI * 2;
    const orthoA = new THREE.Vector3().crossVectors(tangent, baseNormalRef);
    if (orthoA.lengthSq() < 1e-6) {
      orthoA.crossVectors(tangent, new THREE.Vector3(1, 0, 0));
    }
    orthoA.normalize();
    const orthoB = new THREE.Vector3().crossVectors(tangent, orthoA).normalize();

    const radialDir = new THREE.Vector3()
      .addScaledVector(orthoA, Math.cos(angle))
      .addScaledVector(orthoB, Math.sin(angle))
      .normalize();

    const offsetDist = rodRadius * (0.96 + rand() * 0.36);
    const pos = pt.clone().addScaledVector(radialDir, offsetDist);
    const euler = new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    const quat = new THREE.Quaternion().setFromEuler(euler);
    const sBase = 0.65 + rand() * 0.95;
    const scaleVec = new THREE.Vector3(
      sBase * (0.85 + rand() * 0.45),
      sBase * (0.85 + rand() * 0.55),
      sBase * (0.85 + rand() * 0.45),
    );
    const mat = new THREE.Matrix4().compose(pos, quat, _zeroScale);
    crystalSlots.push({
      localY: pt.y,
      baseMatrix: mat,
      position: pos,
      quaternion: quat,
      targetScale: scaleVec,
      appearAt: rand() * 0.32,
    });
  }

  const silverCrystalInst = new THREE.InstancedMesh(
    crystalGeo,
    silverCoatMat,
    Math.max(1, crystalSlots.length),
  );
  silverCrystalInst.name = 'silver_crystal_instanced';
  silverCrystalInst.castShadow = true;
  silverCrystalInst.frustumCulled = false;
  for (let i = 0; i < crystalSlots.length; i++) {
    silverCrystalInst.setMatrixAt(i, crystalSlots[i].baseMatrix);
  }
  silverCrystalInst.instanceMatrix.needsUpdate = true;
  silverCrystalInst.visible = false;
  silverCrystalInst.userData.slots = crystalSlots;
  ironBodyGroup.add(silverCrystalInst);

  // 3. Hạt bạc li ti bong nhẹ rơi lắng xuống đáy lọ/cốc (InstancedMesh 32 hạt)
  const fleckCount = 32;
  const fleckGeo = new THREE.OctahedronGeometry(0.00085, 0);
  const fleckMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xf8fafc),
    emissive: new THREE.Color(0xcbd5e1),
    emissiveIntensity: 0.22,
    metalness: 0.95,
    roughness: 0.16,
  });
  const flecksInst = new THREE.InstancedMesh(fleckGeo, fleckMat, fleckCount);
  flecksInst.name = 'silver_flecks_instanced';
  flecksInst.frustumCulled = false;
  flecksInst.visible = false;

  const flecksMeta: FlecksMeta[] = [];
  for (let i = 0; i < fleckCount; i++) {
    const tCurve = 0.45 + rand() * 0.52;
    const pt = curve.getPointAt(Math.min(1, tCurve));
    const rAngle = rand() * Math.PI * 2;
    const endRadius = 0.002 + rand() * 0.011; // Luôn <= 0.013 m, chống xuyên thành cốc/lọ
    const startPos = new THREE.Vector3(
      pt.x + (rand() - 0.5) * 0.004,
      Math.max(0.006, pt.y),
      pt.z + (rand() - 0.5) * 0.004,
    );
    const endPos = new THREE.Vector3(
      Math.cos(rAngle) * endRadius,
      0.0012 + rand() * 0.0016,
      Math.sin(rAngle) * endRadius,
    );
    flecksMeta.push({
      startPos,
      endPos,
      phase: rand(),
      speed: 0.16 + rand() * 0.14,
      flutterAmp: 0.0008 + rand() * 0.0012,
      scale: 0.65 + rand() * 0.75,
      rotY: rand() * Math.PI * 2,
    });
    _tmpMat4.compose(startPos, _tmpQuat, _zeroScale);
    flecksInst.setMatrixAt(i, _tmpMat4);
  }
  flecksInst.instanceMatrix.needsUpdate = true;
  flecksInst.userData.flecks = flecksMeta;
  group.add(flecksInst);

  // Đảm bảo min.y của hình học >= 0 (chống xuyên mặt bàn / đáy lọ)
  const box = new THREE.Box3().setFromObject(ironBodyGroup);
  if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.00005) {
    ironBodyGroup.position.y -= box.min.y;
  }

  return group;
}

function updateSilverCoatingMatrices(
  instanceRoot: THREE.Object3D,
  progress: number,
  submergedCutoffY: number,
): void {
  const clampedP = THREE.MathUtils.clamp(progress, 0, 1);
  const cutoff = THREE.MathUtils.clamp(
    submergedCutoffY,
    0.012,
    BENT_IRON_MAX_SUBMERGED_M,
  );
  const lastStateKey = `${clampedP.toFixed(3)}|${cutoff.toFixed(4)}`;
  if (instanceRoot.userData.__lastSilverCoatKey === lastStateKey) {
    return;
  }
  instanceRoot.userData.__lastSilverCoatKey = lastStateKey;

  const sheathInst = instanceRoot.getObjectByName('silver_sheath_instanced') as
    | THREE.InstancedMesh
    | undefined;
  const crystalInst = instanceRoot.getObjectByName('silver_crystal_instanced') as
    | THREE.InstancedMesh
    | undefined;

  if (sheathInst) {
    const slots = (sheathInst.userData.slots as SheathSlotMeta[] | undefined) ?? [];
    if (clampedP <= 0.015) {
      sheathInst.visible = false;
    } else {
      sheathInst.visible = true;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (s.localY > cutoff) {
          _tmpMat4.compose(s.position, s.quaternion, _zeroScale);
          sheathInst.setMatrixAt(i, _tmpMat4);
          continue;
        }
        const localT = THREE.MathUtils.clamp(
          (clampedP - s.appearAt) / Math.max(0.2, 1 - s.appearAt),
          0,
          1,
        );
        if (localT <= 0.01) {
          _tmpMat4.compose(s.position, s.quaternion, _zeroScale);
        } else {
          const eased = 1 - Math.pow(1 - localT, 1.8);
          const grow = 0.25 + eased * 0.92;
          _tmpScale.set(
            s.targetScale.x * grow,
            s.targetScale.y * Math.min(1.05, 0.35 + eased * 0.7),
            s.targetScale.z * grow,
          );
          _tmpMat4.compose(s.position, s.quaternion, _tmpScale);
        }
        sheathInst.setMatrixAt(i, _tmpMat4);
      }
      sheathInst.instanceMatrix.needsUpdate = true;
    }
  }

  if (crystalInst) {
    const slots = (crystalInst.userData.slots as CrystalSlotMeta[] | undefined) ?? [];
    if (clampedP <= 0.025) {
      crystalInst.visible = false;
    } else {
      crystalInst.visible = true;
      for (let i = 0; i < slots.length; i++) {
        const c = slots[i];
        if (c.localY > cutoff) {
          _tmpMat4.compose(c.position, c.quaternion, _zeroScale);
          crystalInst.setMatrixAt(i, _tmpMat4);
          continue;
        }
        const localT = THREE.MathUtils.clamp(
          (clampedP - c.appearAt) / Math.max(0.18, 1 - c.appearAt),
          0,
          1,
        );
        if (localT <= 0.01) {
          _tmpMat4.compose(c.position, c.quaternion, _zeroScale);
        } else {
          const eased = 1 - Math.pow(1 - localT, 1.75);
          const grow = 0.16 + eased * 1.15;
          _tmpScale.copy(c.targetScale).multiplyScalar(grow);
          _tmpMat4.compose(c.position, c.quaternion, _tmpScale);
        }
        crystalInst.setMatrixAt(i, _tmpMat4);
      }
      crystalInst.instanceMatrix.needsUpdate = true;
    }
  }
}

/**
 * Cập nhật trạng thái tĩnh & lớp phủ Bạc trên phần Thanh sắt uốn cong ngập dung dịch.
 * Khi rút thanh sắt ra khỏi bình, `reactionProgress` và `ironDipSubmergedHeightM` được giữ
 * nguyên để lớp bạc bám ngoài phần sắt từng ngập vẫn hiển thị rõ rệt.
 */
export function applyBentIronRodStateToObject3D(
  instanceRoot: THREE.Object3D,
  instance: SceneInstance,
): void {
  const mode = instance.instanceState.chemicalReactionMode || 'pure';
  const progress = THREE.MathUtils.clamp(
    instance.instanceState.reactionProgress ?? 0,
    0,
    1,
  );
  const submergedCutoffY = THREE.MathUtils.clamp(
    instance.instanceState.ironDipSubmergedHeightM ?? BENT_IRON_DEFAULT_SUBMERGED_M,
    0.015,
    BENT_IRON_MAX_SUBMERGED_M,
  );

  const effectiveProgress = mode === 'fe-agno3' || progress > 0.01 ? progress : 0;
  updateSilverCoatingMatrices(instanceRoot, effectiveProgress, submergedCutoffY);

  const flecksInst = instanceRoot.getObjectByName('silver_flecks_instanced') as
    | THREE.InstancedMesh
    | undefined;
  const isDippedInVessel =
    instance.instanceState.attachmentSlot === 'inside-vessel' &&
    Boolean(instance.instanceState.attachedToInstanceId);
  if (flecksInst && (!isDippedInVessel || effectiveProgress <= 0.04)) {
    flecksInst.visible = false;
  }
}

/**
 * Vòng lặp 60 FPS cho Thanh sắt uốn cong:
 * - Hạ êm thanh sắt từ miệng lọ/cốc xuống ngập đầu uốn cong sau khi Smart Snap
 * - Dựng chuyển động hạt bạc li ti bong nhẹ rơi lắng xuống đáy lọ/cốc
 */
export function stepBentIronRodAnimation(
  instanceRoot: THREE.Object3D,
  instance: SceneInstance,
  dt: number,
  timeSec: number,
): boolean {
  let active = false;

  // 1. Hạ êm thanh sắt xuống dung dịch sau Smart Snap
  const dipTargetY = instanceRoot.userData.bentIronDipTargetWorldY as number | undefined;
  if (typeof dipTargetY === 'number' && Number.isFinite(dipTargetY)) {
    const diff = dipTargetY - instanceRoot.position.y;
    if (Math.abs(diff) > 0.0006) {
      instanceRoot.position.y = THREE.MathUtils.damp(
        instanceRoot.position.y,
        dipTargetY,
        7.5,
        Math.min(0.05, dt),
      );
      // Căn trục thẳng đứng trong lúc hạ vào cổ lọ
      instanceRoot.rotation.x = THREE.MathUtils.damp(instanceRoot.rotation.x, 0, 12, dt);
      instanceRoot.rotation.z = THREE.MathUtils.damp(instanceRoot.rotation.z, 0, 12, dt);
      active = true;
    } else {
      instanceRoot.position.y = dipTargetY;
      delete instanceRoot.userData.bentIronDipTargetWorldY;
    }
  }

  // 2. Hạt tinh thể bạc li ti bong nhẹ lắng xuống đáy bình
  const progress = THREE.MathUtils.clamp(
    instance.instanceState.reactionProgress ?? 0,
    0,
    1,
  );
  const mode = instance.instanceState.chemicalReactionMode || 'pure';
  const submergedCutoffY = THREE.MathUtils.clamp(
    instance.instanceState.ironDipSubmergedHeightM ?? BENT_IRON_DEFAULT_SUBMERGED_M,
    0.015,
    BENT_IRON_MAX_SUBMERGED_M,
  );
  const isDippedInVessel =
    instance.instanceState.attachmentSlot === 'inside-vessel' &&
    Boolean(instance.instanceState.attachedToInstanceId);

  const flecksInst = instanceRoot.getObjectByName('silver_flecks_instanced') as
    | THREE.InstancedMesh
    | undefined;

  if (flecksInst) {
    if (!isDippedInVessel || mode !== 'fe-agno3' || progress <= 0.04) {
      flecksInst.visible = false;
    } else {
      flecksInst.visible = true;
      const flecks = (flecksInst.userData.flecks as FlecksMeta[] | undefined) ?? [];
      const activeRatio = THREE.MathUtils.clamp(progress * 1.35, 0.15, 1.0);
      const settledCap = progress >= 0.99 ? 0.55 : 1.0;

      for (let i = 0; i < flecks.length; i++) {
        const f = flecks[i];
        if (f.startPos.y > submergedCutoffY + 0.004 || i / flecks.length > activeRatio) {
          _tmpMat4.compose(f.endPos, _tmpQuat, _zeroScale);
          flecksInst.setMatrixAt(i, _tmpMat4);
          continue;
        }
        // Khi phản ứng đang diễn ra: rơi lặp từ bề mặt thanh sắt xuống đáy bình;
        // khi đã hoàn tất (progress >= 0.99): giữ phần hạt bạc lắng yên dưới đáy bình
        const cycle = (timeSec * f.speed + f.phase) % 1;
        const fallT =
          progress >= 0.99
            ? i % 2 === 0
              ? 1.0
              : THREE.MathUtils.clamp(cycle * 1.15, 0, 1) * settledCap + (1 - settledCap)
            : THREE.MathUtils.clamp(cycle * 1.22, 0, 1);

        const easeFall = fallT < 0.85 ? fallT / 0.85 : 1.0;
        const x =
          THREE.MathUtils.lerp(f.startPos.x, f.endPos.x, easeFall) +
          Math.sin(timeSec * 3.2 + i * 1.7) * f.flutterAmp * (1 - easeFall);
        const y = THREE.MathUtils.lerp(
          Math.min(f.startPos.y, submergedCutoffY),
          f.endPos.y,
          easeFall,
        );
        const z =
          THREE.MathUtils.lerp(f.startPos.z, f.endPos.z, easeFall) +
          Math.cos(timeSec * 2.8 + i * 1.3) * f.flutterAmp * (1 - easeFall);

        _tmpVec3.set(x, y, z);
        _tmpEuler.set(timeSec * 0.9 + f.rotY, timeSec * 1.3 + f.rotY, 0);
        _tmpQuat.setFromEuler(_tmpEuler);
        const fadeOut = progress < 0.99 && fallT > 0.92 ? (1 - fallT) / 0.08 : 1.0;
        _tmpScale.setScalar(f.scale * Math.max(0.35, fadeOut));
        _tmpMat4.compose(_tmpVec3, _tmpQuat, _tmpScale);
        flecksInst.setMatrixAt(i, _tmpMat4);
      }
      flecksInst.instanceMatrix.needsUpdate = true;
      active = true;
    }
  }

  return active;
}

/**
 * Tính màu dung dịch AgNO₃ chuyển dần sang xanh lục nhạt Fe(NO₃)₂
 * và ánh vàng nâu nhạt Fe(NO₃)₃ nếu AgNO₃ dư nhiều.
 * Không tạo mới object mỗi frame.
 */
export function computeFeAgNO3SolutionColors(
  progress: number,
  excessAgNO3: boolean,
  outBody: THREE.Color,
  outEmissive: THREE.Color,
  outCap: THREE.Color,
  outMeniscus: THREE.Color,
): void {
  const p = THREE.MathUtils.clamp(progress, 0, 1);

  // Giai đoạn 1: Không màu -> Xanh lục nhạt Fe(NO₃)₂
  const greenStage = excessAgNO3 ? Math.min(1, p / 0.65) : p;
  // Giai đoạn 2 (chỉ khi AgNO₃ dư): Xanh lục nhạt -> Ánh vàng nâu nhạt Fe(NO₃)₃
  const amberStage = excessAgNO3 ? THREE.MathUtils.clamp((p - 0.58) / 0.42, 0, 1) : 0;

  _tmpColorA.setHex(0xf8fafc); // Không màu AgNO₃
  _tmpColorB.setHex(0x86efac); // Xanh lục nhạt Fe(NO₃)₂
  _tmpColorC.setHex(0xd6a85a); // Ánh vàng nâu nhạt Fe(NO₃)₃
  outBody.copy(_tmpColorA).lerp(_tmpColorB, greenStage);
  if (amberStage > 0) {
    outBody.lerp(_tmpColorC, amberStage * 0.88);
  }

  _tmpColorA.setHex(0x000000);
  _tmpColorB.setHex(0x22c55e);
  _tmpColorC.setHex(0xb45309);
  outEmissive.copy(_tmpColorA).lerp(_tmpColorB, greenStage);
  if (amberStage > 0) {
    outEmissive.lerp(_tmpColorC, amberStage * 0.85);
  }

  _tmpColorA.setHex(0xffffff);
  _tmpColorB.setHex(0xbbf7d0);
  _tmpColorC.setHex(0xfde68a);
  outCap.copy(_tmpColorA).lerp(_tmpColorB, greenStage);
  if (amberStage > 0) {
    outCap.lerp(_tmpColorC, amberStage * 0.8);
  }

  _tmpColorA.setHex(0xf1f5f9);
  _tmpColorB.setHex(0xdcfce7);
  _tmpColorC.setHex(0xfef3c7);
  outMeniscus.copy(_tmpColorA).lerp(_tmpColorB, greenStage);
  if (amberStage > 0) {
    outMeniscus.lerp(_tmpColorC, amberStage * 0.8);
  }
}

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
  const p = THREE.MathUtils.clamp(progress, 0, 1);
  if (mode === 'fe-agno3' && p > 0.01) {
    // Ước lượng lượng Fe phản ứng bề mặt khi nhúng: ~0.28 g Fe -> 1.08 g Ag bám (Δm ≈ +0.80 g)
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
