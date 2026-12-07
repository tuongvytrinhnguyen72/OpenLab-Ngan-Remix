/**
 * Test thí nghiệm Thanh sắt uốn cong (Fe) + Dung dịch AgNO₃ (SGK KHTN 9).
 * Chạy bằng: npx tsx kiem-thu/sat-bac-nitrat.test.ts
 */

import * as THREE from 'three';

function installDomShim(): void {
  const ctxProxy = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'measureText') return () => ({ width: 42 });
        if (prop === 'canvas') return undefined;
        return (..._args: unknown[]) => ctxProxy;
      },
      set() {
        return true;
      },
    },
  );
  const fakeCanvas = () => ({
    width: 256,
    height: 256,
    getContext: () => ctxProxy,
    toDataURL: () => '',
  });
  (globalThis as unknown as { document: unknown }).document = {
    createElement: (tag: string) => (tag === 'canvas' ? fakeCanvas() : {}),
  };
}
installDomShim();

import { MOCK_EQUIPMENT_ASSETS } from '../src/du-lieu/danh-muc-dung-cu';
import type { SceneInstance } from '../src/nghiep-vu/kieu-du-lieu';
import {
  BENT_IRON_BASE_MASS_G,
  applyBentIronRodStateToObject3D,
  buildBentIronRodModel,
  computeBentIronReactionInfo,
  computeFeAgNO3SolutionColors,
  stepBentIronRodAnimation,
} from '../src/phong-lab-3d/fe-agno3-3d';
import {
  buildProceduralEquipmentGroup,
  applyInstanceStateToObject3D,
} from '../src/phong-lab-3d/mo-hinh-dung-cu-3d';
import {
  TUBE_REACTIONS,
  resolveTubeReaction,
} from '../src/phong-lab-3d/hoa-chat/bo-mo-phong-phan-ung';
import {
  STOICH_REACTIONS,
  solveStoichiometry,
} from '../src/phong-lab-3d/hoa-chat/dinh-luong';

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    throw new Error(`ASSERT FAIL: ${msg}`);
  }
}

function makeInstance(
  instanceId: string,
  assetId: string,
  patch: Partial<SceneInstance['instanceState']> = {},
): SceneInstance {
  return {
    instanceId,
    assetId,
    assetVersion: '1.0.0',
    customLabel: instanceId,
    parentZone: 'bench-main',
    transform: {
      positionM: [0, 0, 0],
      rotationRad: [0, 0, 0],
      displayScale: [1, 1, 1],
    },
    visible: true,
    locked: false,
    labelVisible: true,
    instanceState: {
      chemicalReactionMode: 'pure',
      reactionProgress: 0,
      ...patch,
    },
  };
}

// 1. Catalog & Archetype verification
const feRodAsset = MOCK_EQUIPMENT_ASSETS.find(
  (a) => a.geometry.proceduralArchetype === 'bent-iron-rod',
);
assert(Boolean(feRodAsset), 'Catalog must include bent-iron-rod');
assert(
  feRodAsset!.assetId === 'OL3D-EQP-FE-ROD-0001',
  'bent-iron-rod assetId must be OL3D-EQP-FE-ROD-0001',
);
assert(
  feRodAsset!.scientificProperties.referenceMass?.value === BENT_IRON_BASE_MASS_G,
  'bent-iron-rod base mass must match 8.5 g',
);

// 2. Chemical reaction & stoichiometry verification
const resolved = resolveTubeReaction('fe', 'none', 'agno3', 50, false);
assert(
  resolved.reaction === 'fe-agno3',
  'resolveTubeReaction(fe, none, agno3, 50, false) must return fe-agno3',
);
const spec = TUBE_REACTIONS['fe-agno3'];
assert(
  spec.equation.includes('Fe + 2AgNO₃ → Fe(NO₃)₂ + 2Ag↓'),
  'TUBE_REACTIONS[fe-agno3] must have SGK equation',
);
assert(
  Boolean(STOICH_REACTIONS['fe-agno3']),
  'STOICH_REACTIONS must include fe-agno3',
);
const stoich = solveStoichiometry('fe-agno3', [
  { speciesId: 'fe', amount: 0.56, unit: 'g' }, // 0.01 mol Fe
  { speciesId: 'agno3', amount: 100, unit: 'mL', concentrationM: 0.1 }, // 0.01 mol AgNO3
]);
assert(
  Math.abs((stoich.products['ag']?.moles ?? 0) - 0.01) < 1e-4,
  '100 mL 0.1M AgNO3 (0.01 mol) + excess Fe must yield 0.01 mol Ag',
);
assert(
  Math.abs((stoich.products['fe-no3-2']?.moles ?? 0) - 0.005) < 1e-4,
  '100 mL 0.1M AgNO3 + excess Fe must yield 0.005 mol Fe(NO3)2',
);

// 3. 3D Geometry containment & strictly submerged silver crystals + pull-out preservation
const rodModel = buildBentIronRodModel();
const rodBox = new THREE.Box3().setFromObject(rodModel);
assert(
  rodBox.min.y >= -0.0005,
  `bent-iron-rod min.y must be >= 0 (got ${rodBox.min.y})`,
);
const maxHalfSpan = Math.max(
  Math.abs(rodBox.min.x),
  Math.abs(rodBox.max.x),
  Math.abs(rodBox.min.z),
  Math.abs(rodBox.max.z),
);
assert(
  maxHalfSpan < 0.015,
  `bent-iron-rod radial extent (${maxHalfSpan.toFixed(4)}m) must fit cleanly through AgNO3 bottle & beaker neck (< 0.023m)`,
);

// Pure state: silver coating & flecks hidden
const pureInst = makeInstance('fe-1', 'OL3D-EQP-FE-ROD-0001', {
  chemicalReactionMode: 'pure',
  reactionProgress: 0,
});
applyBentIronRodStateToObject3D(rodModel, pureInst);
const sheathMesh = rodModel.getObjectByName(
  'silver_sheath_instanced',
) as THREE.InstancedMesh;
const crystalMesh = rodModel.getObjectByName(
  'silver_crystal_instanced',
) as THREE.InstancedMesh;
const flecksMesh = rodModel.getObjectByName(
  'silver_flecks_instanced',
) as THREE.InstancedMesh;
assert(Boolean(sheathMesh && crystalMesh && flecksMesh), 'Silver instanced meshes must exist');
assert(!sheathMesh.visible && !crystalMesh.visible, 'Pure rod must hide silver coating');

// Reacting dipped state with cutoff 0.055m: only crystals <= cutoff have non-zero scale
const dippedInst = makeInstance('fe-1', 'OL3D-EQP-FE-ROD-0001', {
  chemicalReactionMode: 'fe-agno3',
  reactionProgress: 1.0,
  ironDipSubmergedHeightM: 0.055,
  attachedToInstanceId: 'bottle-1',
  attachmentSlot: 'inside-vessel',
});
applyBentIronRodStateToObject3D(rodModel, dippedInst);
assert(
  sheathMesh.visible && crystalMesh.visible,
  'Reacted rod must show silver sheath & crystals',
);

const crystalSlots = crystalMesh.userData.slots as Array<{ localY: number }>;
const m4 = new THREE.Matrix4();
let visibleBelow = 0;
let visibleAbove = 0;
for (let i = 0; i < crystalSlots.length; i++) {
  crystalMesh.getMatrixAt(i, m4);
  const col0LenSq =
    m4.elements[0] * m4.elements[0] +
    m4.elements[1] * m4.elements[1] +
    m4.elements[2] * m4.elements[2];
  const nonZero = col0LenSq > 1e-6;
  if (crystalSlots[i].localY <= 0.055 && nonZero) visibleBelow++;
  if (crystalSlots[i].localY > 0.055 && nonZero) visibleAbove++;
}
assert(visibleBelow > 15, `Expected >15 silver crystals below meniscus (got ${visibleBelow})`);
assert(visibleAbove === 0, `Expected 0 silver crystals above meniscus (got ${visibleAbove})`);

// Step animation when dipped -> flecks visible
stepBentIronRodAnimation(rodModel, dippedInst, 0.016, 1.5);
assert(flecksMesh.visible, 'Settling silver flecks must be visible while dipped & reacting');

// Pull-out state: silver coating stays preserved, flecks hidden
const pulledOutInst = makeInstance('fe-1', 'OL3D-EQP-FE-ROD-0001', {
  chemicalReactionMode: 'fe-agno3',
  reactionProgress: 1.0,
  ironDipSubmergedHeightM: 0.055,
  attachedToInstanceId: null,
  attachmentSlot: 'bench',
});
applyBentIronRodStateToObject3D(rodModel, pulledOutInst);
stepBentIronRodAnimation(rodModel, pulledOutInst, 0.016, 2.0);
assert(
  sheathMesh.visible && crystalMesh.visible,
  'Silver coating must stay visible after pulling rod out',
);
assert(!flecksMesh.visible, 'Falling flecks must hide once pulled out onto bench');

// 4. Solution color transition verification (colorless -> pale green -> excess amber)
const bodyC = new THREE.Color();
const emC = new THREE.Color();
const capC = new THREE.Color();
const menC = new THREE.Color();

computeFeAgNO3SolutionColors(0.0, false, bodyC, emC, capC, menC);
assert(bodyC.r > 0.9 && bodyC.g > 0.9 && bodyC.b > 0.9, 'Initial AgNO3 must be near colorless');

computeFeAgNO3SolutionColors(1.0, false, bodyC, emC, capC, menC);
assert(
  bodyC.g > bodyC.r && bodyC.g > bodyC.b,
  `Stoichiometric Fe(NO3)2 must turn pale green (got r=${bodyC.r.toFixed(2)}, g=${bodyC.g.toFixed(2)}, b=${bodyC.b.toFixed(2)})`,
);

computeFeAgNO3SolutionColors(1.0, true, bodyC, emC, capC, menC);
assert(
  bodyC.r > bodyC.b && bodyC.g > bodyC.b,
  `Excess AgNO3 -> Fe(NO3)3 must shift toward pale brownish-yellow (got r=${bodyC.r.toFixed(2)}, g=${bodyC.g.toFixed(2)}, b=${bodyC.b.toFixed(2)})`,
);

// 5. Integration with buildProceduralEquipmentGroup & applyInstanceStateToObject3D
const beakerAsset = MOCK_EQUIPMENT_ASSETS.find(
  (a) => a.geometry.proceduralArchetype === 'beaker-bomex-100',
);
assert(Boolean(beakerAsset), 'beaker-bomex-100 asset must exist');
const builtBeaker = buildProceduralEquipmentGroup(beakerAsset!, false);
const beakerInst = makeInstance('beaker-1', beakerAsset!.assetId, {
  liquidSubstance: 'fe-no3-2',
  liquidLevelMl: 60,
  baseLiquidLevelMl: 60,
  vesselGasReaction: 'fe-agno3',
  solutionReactionProgress: 0.9,
  ironAgNO3Excess: false,
});
applyInstanceStateToObject3D(builtBeaker, beakerInst, beakerAsset!);

const infoDone = computeBentIronReactionInfo('fe-agno3', 1.0, false);
assert(infoDone.depositedAgG > 0.5, 'Deposited silver mass readout must be > 0');
assert(infoDone.currentMassG > BENT_IRON_BASE_MASS_G, 'Rod mass increases as Ag deposits');

console.log('ALL sat-bac-nitrat TESTS PASSED!');
