import { GaitPhase } from '../../src/render/characters/GaitPhase';
import { alphaCadence, heavyCadence } from '../../src/render/characters/heavyGait';
import { gallopCadence } from '../../src/render/characters/knuckleArms';
import { elephantCadence } from '../../src/render/characters/motion/elephantPoses';
import { lionCadence } from '../../src/render/characters/motion/lionPoses';
import { pursuitOccludesCourier as megaOccludesCourier } from '../../src/levels/L10/mega/presentation';
import { VfxTelegraphs } from '../../src/render/vfx/effects/VfxTelegraphs';
import type { VfxState } from '../../src/render/vfx/effects/VfxState';
import type { VfxServices } from '../../src/render/vfx/effects/VfxServices';
import { GroundField } from '../../src/render/GroundField';
// Shared render contracts: every crowd figure, corpse and prop in all levels goes through these paths. The compiled-program
// GPU-limit ground truth is tests/e2e/crowd-gpu-limits.spec.ts; these node tests pin the CPU-side layouts and math it relies on.
import {
  BufferAttribute,
  Float32BufferAttribute,
  BufferGeometry,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Color,
  DataTexture,
  FloatType,
  Frustum,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  OrthographicCamera,
  Quaternion,
  RGBAFormat,
  Vector3,
} from 'three';
import { Box3, InstancedMesh, LinearFilter, MeshLambertNodeMaterial, NodeFrame, NodeUpdateType, PerspectiveCamera, Scene, TextureNode } from 'three/webgpu';
import { float, uniform, vec3 } from 'three/tsl';
import { expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { staticBatch } from '../../src/render/assets/staticBatch';
import { gunzipSync } from 'node:zlib';
import { decodeCivilianBake, encodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { repairDeathPoses } from '../../src/render/characters/deathPose';
import { fitFigure } from '../../src/render/characters/fitFigure';
import { posedGeometry } from '../../src/render/characters/posedGeometry';
import { packCrowdParts } from '../../src/render/assets/crowd';
import { bakeInfected, bakeInfectedAsync, framesPerClip, infectedClips } from '../../src/render/characters/bakeInfected';
import { crowdVertexLayout, resolveCrowdAppearance, markCrowdAppearance } from '../../src/render/characters/CrowdAppearance';
import { createSkinnedCrowdFixture } from '../fixtures/skinnedCrowd';
import { packSkin, premultiplyRow, restInverses, skinnedVertexMatrix } from '../../src/render/characters/skinnedCrowd';
import { StaticCorpses } from '../../src/render/characters/StaticCorpses';
import { CrowdPosePalette } from '../../src/render/characters/CrowdPosePalette';
import { CrowdLocomotion } from '../../src/render/characters/CrowdLocomotion';
import { stripGlbTextures } from '../../tools/assets/stripGlbTextures';
import { PickBodies } from '../../src/render/characters/PickBodies';
import { CrowdView } from '../../src/render/CrowdView';
import { CivilianCrowd } from '../../src/render/npc/CivilianCrowd';
import { DistrictView } from '../../src/render/DistrictView';
import { CivilianRoutine } from '../../src/render/npc/civilian/batch/CivilianRoutine';
import { testInternals as preRenderInternals } from '../../src/render/PreRenderer';
import { workMotion } from '../../src/levels/L10/views/workMotion';
import { VehicleView } from '../../src/render/VehicleView';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { Lighting } from '../../src/render/Lighting';
import { LightField, type FieldLight } from '../../src/render/LightField';
import { corpseLod, crowdLod, pickLod, propLod } from '../../src/render/lodPolicy';
import { Materials } from '../../src/render/Materials';
import type { PaletteMaterial } from '../../src/render/PaletteMaterial';
import { installTextureRanges } from '../../src/render/TextureRanges';
import { uploadFloatTexture, type FloatUploadDevice } from '../../src/render/TextureUpload';
import { weatherMaterialFlags } from '../../src/render/WeatherView';
import { civilianMaterial } from '../../src/render/npc/CivilianMaterial';
import { RoutineProps } from '../../src/render/npc/RoutineProps';
import { interactionOwner } from '../../src/render/InteractionView';
import { crowdGunHolds, longGunHolds } from '../../src/render/characters/GunAim';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { crowdWeaponGeometry, crowdWeaponAssets } from '../../src/render/npc/crowdWeapons';
import { isCrowdVariant, registerCrowdModel } from '../../src/render/crowdModels';
import { Renderer, installTextureBindingIdentity } from '../../src/render/Renderer';
import { crowdSurfaceBindings, crowdTextureForDraw } from '../../src/render/characters/crowdTexture';
import { addHighwayRailJoints } from '../../src/render/assets/highwayRailJoints';
import { InstancedGroup } from '../../src/render/InstancedGroup';
import { batchPerimeterPosts } from '../../src/render/PerimeterPosts';
import { CrowdAccessories } from '../../src/render/characters/CrowdAccessories';
import { skinnedBrow } from '../../src/render/characters/headMeasurements';
import { characterNodes } from '../../src/data/survivor';
import { faceElevation } from '../../src/render/characters/facialMotion';
import { streetPerformance } from '../../src/render/characters/motion/infectedPoses';
import { alphaCrowdClips } from '../../src/render/characters/crowdClipNames';
import { AlphaMoves } from '../../src/render/characters/AlphaMoves';
import { AnimalMoves } from '../../src/render/characters/AnimalMoves';
import { l8FlamingoLanding } from '../../src/levels/L8/data/bosses';
import { InfectedMoves } from '../../src/render/characters/InfectedMoves';
import { airborneFootTrack, footVerticalStepMaxCm, summarizeMotion } from '../../src/debug/scenelab/motion';
import { LimbIK } from '../../src/render/characters/LimbIK';
import { retargetClip, skinClips } from '../../src/render/characters/clips';
import { alphaTypes } from '../../src/data/alphaTypes';
import { alphaLooks } from '../../src/data/alphaLooks';
import { courierPinWanted, crowdSurroundsCourier, bodiesOccludeCourier } from '../../src/render/courierForeground';
import { DistrictOcclusion } from '../../src/render/district/DistrictOcclusion';
import { CutawayWalls } from '../../src/render/district/CutawayWalls';
import { levelIds } from '../../src/sim/level/level';
import { preparePresetLayouts } from '../../src/sim/level/prepareLevelLayouts';
import type { DistrictWorld } from '../../src/sim/world/DistrictWorld';
import { assetCategory, isStructuralOccluder, worldAssets } from '../../src/content/assets/worldDefinitions';
import { destructionParts } from '../../src/content/assets/destructionModel';
import { compositions } from '../../src/content/compositions';
import type { DistrictLayout } from '../../src/content/districts/types';
import { isUncutProp } from '../../src/render/assets/DistrictAssets';
import { EntityAssets } from '../../src/render/EntityAssets';
import { portraitCode } from '../../src/render/characters/portrait';
import { VehicleOccupant } from '../../src/render/characters/VehicleOccupant';
import { createSurvivorPlaceholder } from '../../src/render/characters/placeholder';
import { prepareTransportModel } from '../../src/render/transportModel';
import { vehicleDef } from '../../src/data/vehicles';
import { AssetRegistry } from '../../src/render/assets/registry';
import { GroundContacts } from '../../src/render/characters/GroundContacts';
import { vehicleTrackVerdict, type VehicleMotionFrame } from '../../tools/scenelab/vehicle-motion-verdict';
import { resolveRig, disposeCharacter } from '../../src/render/characters/rig';
import { heroineStandingHeight } from '../../src/render/npc/figureHeight';
import { CorpseLayout } from '../../src/render/characters/CorpseLayout';
import { Vfx } from '../../src/render/vfx/Vfx';
import { EntityCache, fixedEpoch } from '../../src/render/EntityCache';
import { testInternals as vehicleViewInternals } from '../../src/render/VehicleView';

async function checkWarmPipelineDraws(): Promise<void> {
  {
    const object = { pipeline: {} },
      submitted: (typeof object)[] = [];
    let created = false,
      linked = false,
      release!: () => void;
    const link = new Promise<void>(resolve => {
      release = () => {
        linked = true;
        resolve();
      };
    });
    const backend = {
      createRenderPipeline(_object: typeof object, promises: Promise<unknown>[] | null) {
        expect(promises).not.toBeNull();
        created = true;
        promises!.push(link);
      },
      draw(value: typeof object) {
        expect(linked).toBe(true);
        submitted.push(value);
      },
    };
    const create = backend.createRenderPipeline,
      draw = backend.draw,
      nextNodeFrame = vi.fn();
    const renderer = { backend, nextNodeFrame } as unknown as Renderer;
    const warming = Renderer.prototype.prepareWarmRender.call(renderer, () => {
      if (!created) backend.createRenderPipeline(object, null);
      backend.draw(object);
    });
    expect(submitted).toEqual([]);
    expect(backend.createRenderPipeline).toBe(create);
    expect(backend.draw).toBe(draw);
    release();
    await warming;
    expect(submitted).toEqual([object]);
    expect(nextNodeFrame).toHaveBeenCalledTimes(2);
    expect(backend.createRenderPipeline).toBe(create);
    expect(backend.draw).toBe(draw);
  }
  {
    const backend = { createRenderPipeline: vi.fn(), draw: vi.fn() },
      create = backend.createRenderPipeline,
      draw = backend.draw;
    const renderer = { backend, nextNodeFrame: vi.fn() } as unknown as Renderer;
    await expect(
      Renderer.prototype.prepareWarmRender.call(renderer, () => {
        throw new Error('failed draw');
      }),
    ).rejects.toThrow('failed draw');
    expect(backend.createRenderPipeline).toBe(create);
    expect(backend.draw).toBe(draw);
  }
}

/** The shipped flamingo must keep its animated feather pivots through the prebuilt atlas path. */
async function checkFlamingoWingRig(): Promise<void> {
  await MeshoptDecoder.ready;
  const bytes = readFileSync('assets/inf.flamingo/model.skin.glb');
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(stripGlbTextures(bytes), '');
  // Both sides hinge at the same drawn knees, ankles and wing roots.
  scene.updateMatrixWorld(true);
  for (const joint of ['wing', 'foreArm', 'hand', 'leg', 'shin', 'foot']) {
    const [left, right] = ['L', 'R'].map(side => scene.getObjectByName(joint + side)!.matrixWorld.elements);
    expect(left[12]).toBeCloseTo(right[12], 4);
    expect(left[13]).toBeCloseTo(right[13], 4);
    expect(left[14]).toBeCloseTo(-right[14], 4);
  }
  const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    const packed = gunzipSync(readFileSync(`public${deliveries[`inf.flamingo:${lod}:infected`]}`));
    const clip = decodeCivilianBake(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength)).clip;
    for (const joint of ['wingL', 'wingR', 'foreArmL', 'foreArmR']) expect(clip.parts).toContain(joint);
    const row = Float32Array.from(clip.matrices.slice(0, clip.parts.length * 16)),
      rest = row.slice();
    const locomotion = new CrowdLocomotion(scene, clip);
    const pose = {
      crouch: 0,
      pitch: 0,
      roll: 0,
      head: 0,
      jaw: 0,
      front: 0,
      hind: 0,
      armsUp: 0,
      stamp: 0,
      trunk: 0,
      wing: 1,
      flap: 0.65,
      tip: 0,
      turn: 0,
      sweep: 0,
      ears: 0,
      airborne: true,
    };
    locomotion.correct(1, row, new Matrix4(), 0, 'run', 1, 0, { animal: pose });
    const left = clip.parts.indexOf('wingL') * 16,
      right = clip.parts.indexOf('wingR') * 16;
    expect(Array.from(row.slice(left, left + 12))).not.toEqual(Array.from(rest.slice(left, left + 12)));
    expect(Array.from(row.slice(right, right + 12))).not.toEqual(Array.from(rest.slice(right, right + 12)));
    const down = rest.slice();
    pose.flap = -0.65;
    locomotion.correct(1, down, new Matrix4(), 0, 'run', 1, 0, { animal: pose });
    expect(Array.from(down.slice(left, left + 12))).not.toEqual(Array.from(row.slice(left, left + 12)));
  }
}

/** r32-alphas: every humanoid Alpha look ships the authored move set, each move visibly moves the body, and each type maps to its own clip. */
function checkAlphaMoveSet(): void {
  const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
  for (const look of alphaLooks['inf.alpha'])
    for (const lod of ['lod0', 'lod2']) {
      const bytes = gunzipSync(readFileSync(`public${deliveries[`${look}:${lod}:infected`]}`));
      const clip = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)).clip;
      expect(clip.frames).toBe(alphaCrowdClips.length * framesPerClip);
      const posed = streetPerformance(clip, look);
      const elevation = faceElevation(look);
      for (let frame = infectedClips.length * framesPerClip; frame < posed.frames; frame++) {
        const head = (frame * posed.parts.length + posed.parts.indexOf('head')) * 16;
        const pitch = Math.atan2(posed.matrices[head + 1], posed.matrices[head + 5]) + elevation;
        expect(pitch).toBeLessThanOrEqual(1e-5);
        expect(pitch).toBeGreaterThanOrEqual(-0.20001);
      }
      if (look === 'inf.alpha-hoodie') {
        const first = alphaCrowdClips.indexOf('alpha-roar') * framesPerClip;
        for (let frame = first; frame < first + framesPerClip; frame++) {
          const axis = (frame * posed.parts.length + posed.parts.indexOf('head')) * 16;
          expect(Math.atan2(posed.matrices[axis + 1], posed.matrices[axis])).toBeLessThan(10 * (Math.PI / 180));
        }
      }
      const P = clip.parts.length,
        at = (name: string, phase: number, part: string) => {
          const row =
            (alphaCrowdClips.indexOf(name as (typeof alphaCrowdClips)[number]) * framesPerClip + Math.round(phase * (framesPerClip - 1))) *
              P +
            clip.parts.indexOf(part);
          return new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.matrices, row * 16));
        };
      // Rake: the right hand travels forward from the coil to the strike; slam: fists overhead, then at the ground.
      expect(at('alpha-strike', 0.62, 'handR').x - at('alpha-strike', 0.5, 'handR').x).toBeGreaterThan(0.25);
      expect(at('alpha-slam', 0.5, 'handL').y).toBeGreaterThan(at('alpha-slam', 0.5, 'head').y);
      expect(at('alpha-slam', 0.7, 'handL').y).toBeLessThan(at('alpha-slam', 0.7, 'hip').y);
      // Pounce coil sits low; the heave lifts the load overhead; the bash drives the hip forward.
      expect(at('alpha-pounce', 0.45, 'hip').y).toBeLessThan(at('alpha-pounce', 0, 'hip').y - 0.12);
      expect(at('alpha-heave', 0.55, 'handR').y).toBeGreaterThan(at('alpha-heave', 0.55, 'head').y);
      expect(at('alpha-bash', 0.7, 'hip').x).toBeGreaterThan(at('alpha-bash', 0.5, 'hip').x + 0.1);
      // The stationary bash drives the pelvis without dragging either boot.
      for (const foot of ['footL', 'footR']) {
        const planted = at('alpha-bash', 0, foot);
        for (let frame = 1; frame < framesPerClip; frame++) {
          const ankle = at('alpha-bash', frame / (framesPerClip - 1), foot);
          expect(Math.hypot(ankle.x - planted.x, ankle.z - planted.z)).toBeLessThan(0.01);
        }
      }
    }
  const moves = new AlphaMoves(),
    entity = (type: keyof typeof alphaTypes, extra: object) =>
      ({
        id: 9,
        archetype: 'infected.alpha',
        health: { current: 300 },
        infected: { alphaType: type, state: 'chase', until: 0, ...extra },
      }) as unknown as EntitySnapshot;
  const clips = new Set<string>();
  for (const [type, definition] of Object.entries(alphaTypes) as [keyof typeof alphaTypes, typeof alphaTypes.brute][]) {
    const own = new Set(
      definition.moves.map(
        move =>
          moves.sample(
            entity(type, { specialAttack: { move, stage: 'telegraph', startTick: 100, activeTick: 160, recoveryUntil: 0 } }),
            130,
            0.5,
            0,
          )!.clip,
      ),
    );
    for (const clip of own) {
      expect(clips.has(clip)).toBe(false);
      clips.add(clip);
    }
  }
  expect(clips.size).toBe(7); // brute: charge, slam, grab; thrower: heave; screamer: roar; leaper: pounce; armoured: bash
  // The ordinary strike keeps playing after the sim's strike tick, and an interrupted inhale reels instead of roaring.
  expect(moves.sample(entity('brute', { state: 'attack', until: 200 }), 190, 0.5, 0)).toEqual({
    clip: 'alpha-strike',
    phase: expect.closeTo(1 / 3, 3),
  });
  expect(moves.sample(entity('brute', { state: 'chase', until: 200 }), 210, 0.5, 2)?.clip).toBe('alpha-strike');
  expect(moves.sample(entity('brute', { state: 'chase', until: 200 }), 240, 0.5, 2)).toBeUndefined();
  expect(
    moves.sample(
      entity('screamer', { specialAttack: { move: 'alpha.roar', stage: 'recovery', startTick: 100, activeTick: 160, recoveryUntil: 178 } }),
      140,
      0.5,
      0,
    )?.clip,
  ).toBe('stagger-left');
}
/** s34-zombiehits: ordinary attacks persist through a render-only recovery and one-tick gun reactions remain visible. */
function checkOrdinaryInfectedPresentation(): void {
  const root = new Group(),
    upper = new Object3D(),
    middle = new Object3D(),
    end = new Object3D();
  root.add(upper);
  upper.add(middle);
  middle.add(end);
  middle.position.set(0, -0.4, 0);
  end.position.set(0, -0.3, 0);
  const ik = new LimbIK(upper, middle, end);
  // Retargeted animation changes a joint offset after solver construction.
  middle.position.set(0.03, -0.38, -0.09);
  end.position.set(0.01, -0.28, -0.03);
  root.updateMatrixWorld(true);
  const target = new Vector3(0.1, -0.5, 0.1);
  ik.solve(target, new Vector3(1, 0, 0), new Quaternion());
  expect(end.getWorldPosition(new Vector3()).distanceTo(target)).toBeLessThan(1e-5);
  const contact = (frame: number, x: number, clip = 'idle') => ({
    frame,
    clip,
    floor: 0,
    feet: [{ heel: [x, 0, 0], toe: [x + 0.1, 0, 0], yaw: 0 }],
  });
  expect(summarizeMotion([contact(1, 0), contact(2, 0.01)]).slideMaxCm).toBe(1);
  expect(summarizeMotion([contact(1, 0), contact(2, 0.01)]).slideP95Cm).toBe(1);
  expect(summarizeMotion([contact(1, 0), contact(2, 1, 'knockdown'), contact(3, 2)]).slideMaxCm).toBe(0);
  const flight = [contact(1, 0), contact(2, 3)].map(f => ({
    ...f,
    feet: f.feet.map(p => ({ ...p, heel: [p.heel[0], 0.5, 0], toe: [p.toe[0], 0.5, 0] })),
  }));
  expect(airborneFootTrack(flight, 2, 1)).toEqual({ complete: true, clearanceMinCm: 50, travelMinM: 3 });
  expect(airborneFootTrack(flight.slice(1), 2, 1).complete).toBe(false);
  expect(airborneFootTrack(flight, 2, 2).complete).toBe(false);
  expect(airborneFootTrack([contact(1, 0), contact(2, 3)], 2, 1).clearanceMinCm).toBe(0);
  expect(footVerticalStepMaxCm(flight, 2, 1)).toBe(0);
  expect(footVerticalStepMaxCm([contact(1, 0), flight[1]], 2, 1)).toBe(50);
  expect(footVerticalStepMaxCm(flight.slice(1), 2, 1)).toBe(Infinity);
  expect(footVerticalStepMaxCm(flight, 2, 2)).toBe(Infinity);
  const vehicleFrame = (frame: number, x: number, y = 0): VehicleMotionFrame => ({
    frame,
    tick: frame,
    clip: 'shamble',
    archetype: 'infected.runner',
    state: 'hull-ground',
    floor: 0,
    reaction: null,
    special: null,
    rising: false,
    feet: [0, 0.2].map(z => ({ heel: [x, y, z], toe: [x + 0.1, y, z] })),
  });
  // Native batch116 brute: the old cutoff retains only two airborne frames.
  const tankBoundary: VehicleMotionFrame[] = [
    {
      frame: 1319,
      tick: 5639,
      clip: 'infected-lurch',
      archetype: 'infected.brute',
      state: 'hull-ground',
      floor: 0.05,
      feet: [
        {
          heel: [-14.844072965001564, 0.0901542318500636, -0.44697688883149006],
          toe: [-14.817224890005342, 0.09013416892728704, -0.3146463101868013],
        },
        {
          heel: [-15.511822763456946, 0.0900123028493835, -1.5768959026200147],
          toe: [-15.510909260991086, 0.09003416946801002, -1.4418918992983376],
        },
      ],
      reaction: { heavy: true, started: 5427, until: 5547 },
      special: null,
      rising: false,
      phase: 0.9050362884615075,
      speed: 2.993531193603542,
      at: [-15.254632770172082, -0.6929133935815572],
    },
    {
      frame: 1320,
      tick: 5640,
      clip: 'infected-lurch',
      archetype: 'infected.brute',
      state: 'hull-ground',
      floor: 0.05,
      feet: [
        {
          heel: [-14.81503940627992, 0.08993792297253089, -0.39283449910166884],
          toe: [-14.788208526148921, 0.08992422112747586, -0.26049921977766705],
        },
        {
          heel: [-15.497295294492858, 0.08998464139663845, -1.531476643158857],
          toe: [-15.496380616343059, 0.09001578767003371, -1.3964651042139948],
        },
      ],
      reaction: { heavy: true, started: 5427, until: 5547 },
      special: null,
      rising: false,
      phase: 0.9449563276177051,
      speed: 2.994002936715172,
      at: [-15.24471209498521, -0.6440094562290778],
    },
    {
      frame: 1321,
      tick: 5641,
      clip: 'infected-lurch',
      archetype: 'infected.brute',
      state: 'hull-ground',
      floor: 0.05,
      feet: [
        {
          heel: [-14.815154562418574, 0.05071070635596875, -0.3931157906246994],
          toe: [-14.788307902860018, 0.050711885662119094, -0.260796633893535],
        },
        {
          heel: [-15.484490193270448, 0.09018949166240339, -1.4853534878157013],
          toe: [-15.482776676572975, 0.09020326501753437, -1.3503629300042002],
        },
      ],
      reaction: { heavy: true, started: 5427, until: 5547 },
      special: null,
      rising: false,
      phase: 0.9848821983005669,
      speed: 2.9944403012147194,
      at: [-15.234788844975531, -0.5950986033354307],
    },
    {
      frame: 1322,
      tick: 5642,
      clip: 'infected-lurch',
      archetype: 'infected.brute',
      state: 'hull-ground',
      floor: 0.05,
      feet: [
        {
          heel: [-14.815252054535511, 0.0505995294446058, -0.39323560218400017],
          toe: [-14.788392360829725, 0.050600323841341055, -0.26092353900795817],
        },
        {
          heel: [-15.474178247309107, 0.09008609144586294, -1.4378711558460688],
          toe: [-15.468539364237627, 0.09008714549236935, -1.3029874315555157],
        },
      ],
      reaction: { heavy: true, started: 5427, until: 5547 },
      special: null,
      rising: false,
      phase: 0.024813475490736092,
      speed: 2.994845789262607,
      at: [-15.224863176635125, -0.5461813452746942],
    },
  ];
  expect(vehicleTrackVerdict('tank-cutoff', tankBoundary.slice(0, 2))).toMatchObject({ pass: false, classification: 'unproven' });
  expect(vehicleTrackVerdict('tank-landing', tankBoundary)).toMatchObject({ pass: true, classification: 'grounded' });
  expect(vehicleTrackVerdict('walk', [vehicleFrame(1, 0), vehicleFrame(2, 0.01)]).pass).toBe(true);
  expect(vehicleTrackVerdict('max', [vehicleFrame(1, 0), vehicleFrame(2, 0.2)]).pass).toBe(false);
  expect(vehicleTrackVerdict('p95', [vehicleFrame(1, 0), vehicleFrame(2, 0.06)]).pass).toBe(false);
  const airborne = [vehicleFrame(1, 0, 0.5), vehicleFrame(2, 1, 0.5)];
  expect(vehicleTrackVerdict('floating-walk', airborne).pass).toBe(false);
  const attached = airborne.map(f => ({ ...f, state: 'attached' }));
  expect(vehicleTrackVerdict('cling', attached)).toMatchObject({
    pass: true,
    classification: 'airborne-attachment',
    motion: { slideP95Cm: null },
  });
  expect(vehicleTrackVerdict('missing-foot', [attached[0], { ...attached[1], feet: [] }]).pass).toBe(false);
  expect(
    vehicleTrackVerdict(
      'wrong-dog-rig',
      attached.map(f => ({ ...f, archetype: 'infected.dog' })),
    ).pass,
  ).toBe(false);
  expect(vehicleTrackVerdict('empty', []).pass).toBe(false);
  const knocked = [vehicleFrame(1, 0), vehicleFrame(2, 1)].map(f => ({
    ...f,
    clip: 'knockdown',
    reaction: { heavy: true, started: 0, until: 4 },
  }));
  expect(vehicleTrackVerdict('ram-reaction', knocked)).toMatchObject({ pass: true, classification: 'matched-unplanted-action' });
  expect(
    vehicleTrackVerdict(
      'unmatched-reaction',
      knocked.map(f => ({ ...f, reaction: null })),
    ).pass,
  ).toBe(false);
  expect(
    vehicleTrackVerdict(
      'stale-reaction',
      knocked.map(f => ({ ...f, reaction: { ...f.reaction, until: 0 } })),
    ).pass,
  ).toBe(false);
  expect(vehicleTrackVerdict('mixed-unplanted', [knocked[0], attached[1]])).toMatchObject({
    pass: true,
    classification: 'mixed-unplanted-actions',
  });
  const runningFlight = [vehicleFrame(1, 0, 0.016), vehicleFrame(2, 0.08, 0.05)].map((f, i) => ({
    ...f,
    clip: 'infected-sprint',
    speed: 4.8,
    phase: 0.1 + i * 0.1,
    at: [i * 0.08, 0],
  }));
  expect(vehicleTrackVerdict('short-running-flight', runningFlight)).toMatchObject({ pass: true, classification: 'running-flight-window' });
  expect(
    vehicleTrackVerdict(
      'frozen-running-flight',
      runningFlight.map(f => ({ ...f, phase: 0.1 })),
    ).pass,
  ).toBe(false);
  expect(
    vehicleTrackVerdict(
      'hovering-run',
      runningFlight.map(f => ({ ...f, feet: f.feet.map(foot => ({ heel: [foot.heel[0], 0.5, 0], toe: [foot.toe[0], 0.5, 0] })) })),
    ).pass,
  ).toBe(false);
  for (const action of ['pounce', 'charge']) {
    expect(
      vehicleTrackVerdict(
        'special-slide',
        knocked.map(f => ({ ...f, clip: `alpha-${action}`, special: `alpha.${action}` })),
      ).pass,
    ).toBe(false);
    expect(
      vehicleTrackVerdict(
        'special-air',
        airborne.map(f => ({ ...f, clip: `alpha-${action}`, special: `alpha.${action}` })),
      ).pass,
    ).toBe(true);
  }
  const crouch = [vehicleFrame(1, 0), vehicleFrame(2, 0)].map(f => ({
    ...f,
    clip: 'alpha-pounce',
    alphaType: 'leaper',
    phase: 0.22,
    speed: 0,
  }));
  expect(vehicleTrackVerdict('leaper-rest', crouch).pass).toBe(true);
  expect(
    vehicleTrackVerdict(
      'floating-leaper-rest',
      crouch.map(f => ({ ...f, feet: f.feet.map(foot => ({ heel: [foot.heel[0], 0.5, 0], toe: [foot.toe[0], 0.5, 0] })) })),
    ).pass,
  ).toBe(false);
  const moves = new InfectedMoves();
  const entity = (state: string, reaction?: object) =>
    ({
      id: 44,
      archetype: 'infected.runner',
      health: { current: 60 },
      infected: { state, until: 130, legLost: false },
      combat: { reaction },
    }) as unknown as EntitySnapshot;
  const windup = moves.sample(entity('attack'), 'attack', 130, 0.5, 115, 0, 2.4, 'infected-lurch');
  expect(windup.layers.attack).toBeCloseTo(0.25);
  expect(windup.layers.attackStyle).toBe(0);
  expect(moves.sample(entity('chase'), 'chase', 130, 0.5, 129.25, 0, 2.4, 'infected-lurch').layers.attack).toBe(0.5);
  const strike = moves.sample(entity('chase'), 'chase', 130, 0.5, 140, 0, 2.4, 'infected-lurch');
  expect(strike.layers.attack).toBeGreaterThan(0.5);
  const dogs = new AnimalMoves(),
    dog = { ...entity('attack'), archetype: 'infected.dog' };
  dogs.sample(dog, 129, 0, 0);
  const recoveringDog = { ...dog, infected: { ...dog.infected!, state: 'chase' as const } };
  dogs.sample(recoveringDog, 129.25, 0, 0);
  expect(dogs.dogPhase).toBeCloseTo(0.4);
  dogs.sample(recoveringDog, 140, 0, 0);
  expect(dogs.dogPhase).toBeGreaterThan(0.4);
  const flamingos = new AnimalMoves(fixedEpoch),
    flamingo = { ...entity('chase'), archetype: 'infected.flamingo' };
  flamingos.setHerdLandings(Array.from({ length: 26 }, (_, slot) => l8FlamingoLanding(slot)));
  expect(flamingos.sample(flamingo, 129, 1.2, 0)).toBeUndefined();
  expect(flamingos.lift).toBe(0);
  // The arena uses a 36-tick tell. Its presentation must take off within that
  // window and retain a distinct stab while it can hurt.
  const bird = {
    ...flamingo,
    transform: { x: 0, y: 0.7, z: 0 },
    infected: {
      ...flamingo.infected!,
      arenaBoss: { arena: 'flamingo', slot: 0 },
      specialAttack: {
        move: 'flamingo.dive',
        stage: 'telegraph',
        startTick: 200,
        activeTick: 236,
        recoveryUntil: 0,
        area: { x: 0, z: 0 },
        destination: { x: 15, z: 0 },
      },
    },
  } as unknown as EntitySnapshot;
  const fly = (tick: number) => flamingos.sample(bird, tick, 0, 0, { landingIndex: 0 })!;
  for (let tick = 200; tick <= 234; tick++) fly(tick);
  expect(flamingos.lift).toBeGreaterThan(1);
  // The tell hangs in the air with full wings and the head level: the stab must not start before the dive.
  const tell = fly(235);
  expect(tell.wing).toBeGreaterThan(0.99);
  expect(tell.head).toBeGreaterThan(-0.25);
  // The dive crosses its 15 m lane at 17 m/s. It hurts wherever the bird meets the courier, so in the middle of the lane
  // the bird must be down at her with the head stretched out below the body and the legs tucked.
  const attack = bird.infected!.specialAttack!;
  attack.stage = 'active';
  let tick = 236,
    top = flamingos.lift;
  const pass = { lift: Infinity, head: 0, hind: 0 };
  for (; bird.transform.x < 15; tick++) {
    bird.transform.x += 17 / 60;
    const pose = fly(tick);
    top = Math.max(top, flamingos.lift);
    if (bird.transform.x < 5 || bird.transform.x > 11) continue;
    pass.lift = Math.min(pass.lift, flamingos.lift);
    pass.head = Math.min(pass.head, pose.head);
    pass.hind = Math.min(pass.hind, pose.hind);
  }
  expect(pass.lift).toBeLessThan(top * 0.4);
  expect(pass.head).toBeLessThan(-0.6);
  expect(pass.hind).toBeLessThan(-1);
  // At the end of the lane it pecks once more, dropping again before the flight home.
  attack.impactTick = tick;
  const impactLift = flamingos.lift;
  const peck = { lift: Infinity, head: 0 };
  for (const end = tick + 24; tick < end; tick++) {
    peck.head = Math.min(peck.head, fly(tick).head);
    peck.lift = Math.min(peck.lift, flamingos.lift);
  }
  expect(peck.head).toBeLessThan(-0.9);
  expect(peck.lift).toBeLessThan(impactLift * 0.5);
  const reaction = {
    index: 0,
    started: 100,
    until: 101,
    direction: { x: 1, z: 0 },
    from: { x: 0, z: 0 },
    to: { x: 0, z: 0 },
    heavy: false,
  };
  // A hit builds up over four frames, so the body moves at once and is fully thrown back 0.07 s later.
  expect(InfectedMoves.flinch(entity('chase', reaction), 101)).toBeGreaterThan(0.1);
  expect(InfectedMoves.flinch(entity('chase', reaction), 104)).toBeGreaterThan(0.95);
  expect(InfectedMoves.flinch(entity('chase', reaction), 110)).toBeGreaterThan(0.5);
  expect(InfectedMoves.flinch(entity('chase', reaction), 120)).toBe(0);
  expect(InfectedMoves.staggerClip(entity('chase', reaction), 104, 0)).toBeUndefined();
  expect(InfectedMoves.staggerClip(entity('chase', { ...reaction, until: 115, direction: { x: 0, z: -1 } }), 104, 0)).toBe('stagger-left');
  expect(InfectedMoves.staggerClip(entity('chase', { ...reaction, until: 115, direction: { x: 0, z: 1 } }), 104, 0)).toBe('stagger-right');
  const repeat = entity('chase', { ...reaction, started: 106, until: 107 });
  expect(InfectedMoves.flinch(repeat, 107)).toBeLessThan(InfectedMoves.flinch(repeat, 109));
  expect(InfectedMoves.flinch(repeat, 116)).toBeLessThan(InfectedMoves.flinch(repeat, 109));
}
/** r39-l10nan: the in-place hit/attack clips that carry a crowd gaitShape (hurt, windup, swing, stagger-*) have no stride. Baking
 * them as a planted walk cycle made every leg/hip track NaN: the courier's first 'hurt' drew her invisible for the rest of the
 * level and NaN'd her gun muzzle (one RangeError per shot). Every retargeted clip must stay finite, rigid and skinned. */
function checkFiniteActionClips(): void {
  const rig = new Group(),
    node = (name: string, parent: Object3D, x: number, y: number, z: number) => {
      const n = new Object3D();
      n.name = name;
      n.position.set(x, y, z);
      parent.add(n);
      return n;
    };
  const hip = node('hip', rig, 0, 0.705, 0),
    torso = node('torso', hip, 0, 0.1, 0);
  for (const [side, z] of [
    ['L', 0.15],
    ['R', -0.15],
  ] as const)
    node(`hand${side}`, node(`foreArm${side}`, node(`arm${side}`, torso, 0, 0.3, z), 0, -0.2, 0), 0, -0.2, 0);
  for (const [side, z] of [
    ['L', 0.09],
    ['R', -0.09],
  ] as const)
    node(`foot${side}`, node(`shin${side}`, node(`leg${side}`, hip, 0, -0.05, z), 0, -0.3, 0), 0, -0.3, 0);
  for (const source of [undefined, skinClips])
    for (const name of ['hurt', 'windup', 'swing', 'stagger-left', 'stagger-right', ...(source ? [] : ['walk', 'run'])]) {
      const clip = retargetClip(rig, name, false, source);
      for (const track of clip.tracks)
        expect(Array.from(track.values).every(Number.isFinite), `${source ? 'skin' : 'rigid'} ${name} ${track.name}`).toBe(true);
    }
}
function checkFractionalCrowdPicking(): void {
  const matrices = new Float32Array(32);
  new Matrix4().toArray(matrices, 0);
  new Matrix4().makeTranslation(4, 2, 0).toArray(matrices, 16);
  const palette = new CrowdPosePalette(
    { parts: ['root'], frames: 2, duration: 1, matrices, binds: new Float32Array(new Matrix4().elements) },
    1,
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute('_parts', new Float32BufferAttribute(new Float32Array(12), 4));
  geometry.setAttribute('_skin', new Float32BufferAttribute(new Float32Array(12), 4));
  const bodies = new PickBodies();
  try {
    for (const frame of [0, 0.3, 0.7, 1]) {
      bodies.begin();
      bodies.add(16, new Matrix4(), palette, frame, frame, 1, geometry);
      const box = bodies.bounds(16, new Box3());
      expect(box).not.toBeNull();
      expect(box!.min.toArray()).toEqual([expect.closeTo(4 * frame, 5), expect.closeTo(2 * frame, 5), 0]);
      expect(box!.max.toArray()).toEqual([expect.closeTo(4 * frame + 1, 5), expect.closeTo(2 * frame + 1, 5), 0]);
      expect(bodies.top(16, new Matrix4())).toBeCloseTo(2 * frame + 1, 5);
      const pose = palette.pose(frame, frame, 1);
      expect([...pose].every(Number.isFinite)).toBe(true);
      expect(pose[12]).toBeCloseTo(4 * frame, 5);
      expect(pose[13]).toBeCloseTo(2 * frame, 5);
    }
  } finally {
    geometry.dispose();
    palette.texture.dispose();
  }
}

function checkChangingSupport(): void {
  const model = createSurvivorPlaceholder('female'),
    rig = resolveRig(model);
  const contacts = new GroundContacts(rig);
  try {
    for (const phase of [0.1, 0.4, 0.7, 0.9, 0.1, 0.58]) {
      model.position.x += 0.02;
      contacts.update(phase, 0.4, 0, 1, 0.6);
    }
    const plant = contacts.contact(0)!.target.clone();
    model.position.x += 0.02;
    // The previous phase exceeds the new stance, although it was planted last frame.
    contacts.update(0.61, 0.4, 0, 1, 0.55);
    const swing = contacts.contact(0)!.target;
    expect(Math.hypot(swing.x - plant.x, swing.z - plant.z)).toBeLessThan(1e-6);
    expect(swing.y).toBeGreaterThan(plant.y);
    // A resolved shove can exceed stance reach in a single tick. The recovery
    // must clear the floor and give IK a reachable target, rather than drag.
    model.position.x += 0.5;
    contacts.update(0.65, 0.4, 0, 1, 0.55);
    const recovery = contacts.contact(0)!.target,
      upper = rig.legL.getWorldPosition(new Vector3());
    expect(recovery.y).toBeGreaterThan(plant.y + 0.012);
    expect(upper.distanceTo(recovery)).toBeLessThan(rig.shinL.position.length() + rig.footL.position.length());
    // A moving hull can push an idle actor whose requested stride is zero.
    contacts.restore();
    model.position.x += 1;
    contacts.update(0, 0, 0, 1, 1);
    expect(contacts.contact(0)!.target.y).toBeGreaterThan(plant.y + 0.012);
  } finally {
    disposeCharacter(model);
  }
}

function checkClosedRoof(materials: Materials): void {
  // PO 11-29 "No roof" (P1, L2 fire engine "convertible" since 11-08): riders stay under the closed roof. Neither the seated L2
  // ride nor the crew left aboard at arrival may switch the truck's reveal into a roof cut (any `on` other than 0/1 cuts geometry).
  const truck = new Group();
  truck.userData.assetId = 'veh.fire-engine';
  const truckParent = new Group();
  truckParent.add(truck);
  const rider = Object.assign(new Group(), { actorId: 2, dispose: () => {} });
  truck.add(rider);
  const crewAboard = new Map([
    [1, { id: 1, hidden: true }],
    [2, { id: 2, passengerOf: 9 }],
  ]);
  for (const phase of ['ride', 'arrived'] as const) {
    const l2 = { truckId: 9, phase, seated: phase === 'ride', crewIds: [2] };
    const rideWorld = {
      entities: { get: (id: number) => crewAboard.get(id) },
      systems: { vehicles: { cars: new Map() }, missions: { state: { l2 } } },
      scenario: 'L2',
    } as unknown as SimWorld;
    const rideView = new VehicleView(rideWorld, materials, {} as ConstructorParameters<typeof VehicleView>[2]);
    vehicleViewInternals(rideView).records.set(9, {
      model: truck,
      parent: truckParent,
      bounds: new Box3(new Vector3(-4, 0, -1.3), new Vector3(4, 3, 1.3)),
    } as never);
    // Cut uniforms stay supplied so a reintroduced cut path fails on the assertion, not on a missing uniform.
    vehicleViewInternals(rideView).cars.set(9, {
      variants: new Map(),
      paintCopies: new Map(),
      reveal: {
        on: uniform(0),
        mask: float(1),
        cutInverse: uniform(new Matrix4()),
        cutMin: uniform(new Vector3()),
        cutMax: uniform(new Vector3()),
      } as never,
    });
    vehicleViewInternals(rideView).occupants.adopt(rider as never);
    try {
      rideView.updateReveal();
      expect(vehicleViewInternals(rideView).cars.get(9)!.reveal!.on.value, `${phase}: occupied fire engine keeps its roof`).toBe(0);
    } finally {
      vehicleViewInternals(rideView).records.clear();
      rideView.dispose();
    }
  }
}

async function checkSeatedBodyFrame(): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const registry = new AssetRegistry(
    event => {
      throw Error(JSON.stringify(event));
    },
    {
      load: async url => {
        const { scene } = await loader.parseAsync(new Uint8Array(readFileSync('public' + url)).buffer, '');
        scene.scale.setScalar(1.8);
        return scene;
      },
    },
  );
  // The headless fixture supplies both the scaled GLB and its external atlas.
  const albedo = vi.spyOn(registry, 'skinAlbedo').mockResolvedValue(new DataTexture());
  const source = await registry.loadSkin('civilian-man-a', 'lod1');
  const standingHeight = new Box3().setFromObject(source.getObjectByName('skin_body')!).getSize(new Vector3()).y;
  disposeCharacter(source);
  const lighting = new Lighting(new Scene()),
    materials = new Materials(lighting);
  const occupant = await VehicleOccupant.load(registry, 4, 'npc.civilian-man-a', materials);
  const portrait = occupant.getObjectByName('skin_body')!.userData.variant;
  expect(portrait.w).toBe(portraitCode(4));
  occupant.express(1, true);
  const speaking = portrait.w;
  occupant.express(1, false);
  expect(portrait.w).not.toBe(speaking);
  occupant.express(1, true);
  expect(portrait.w).toBe(speaking);
  expect(portrait.w % 512).toBe(portraitCode(4));
  expect(albedo).toHaveBeenCalledWith(registry.definition('skin.civilian-man-a').skinAlbedo!.lod1);
  const hull = new Group();
  prepareTransportModel(hull, vehicleDef('vehicle.military-apc'));
  hull.add(occupant);
  try {
    expect(occupant.model.scale.x / 1.8).toBeCloseTo(heroineStandingHeight / standingHeight, 6);
    for (let index = 0; index < 6; index++) {
      const seat = hull.getObjectByName(`passenger${index}`)!;
      occupant.pose(seat);
      hull.updateMatrixWorld(true);
      expect(
        occupant.model.getObjectByName('hip')!.getWorldPosition(new Vector3()).distanceTo(seat.getWorldPosition(new Vector3())),
      ).toBeLessThan(1e-6);
      const forward = new Vector3(1, 0, 0).applyQuaternion(occupant.quaternion);
      expect(forward.x).toBeCloseTo(0, 6);
      expect(forward.z * seat.position.z).toBeLessThan(0);
    }
    const cast = new Map([
      [1, { id: 1, survivor: { variant: 'female' }, health: { current: 100 } }],
      [2, { id: 2, civilian: { model: 'npc.civilian-man-a' }, health: { current: 100 } }],
      [3, { id: 3, civilian: { model: 'amb.monkey', enclosureAnimal: 'monkey' }, health: { current: 100 } }],
      [4, { id: 4, civilian: { model: 'amb.lioness', enclosureAnimal: 'lioness' }, health: { current: 100 } }],
    ]);
    const world = {
      entities: { get: (id: number) => cast.get(id), iterate: () => cast.values() },
      systems: { vehicles: { cars: new Map([[7, { entity: { id: 7 } }]]) }, missions: { state: {}, l8: { state: { carId: 7 } } } },
    } as unknown as SimWorld;
    const view = new VehicleView(world, materials, {} as ConstructorParameters<typeof VehicleView>[2]);
    vehicleViewInternals(view).records.set(7, { model: hull } as never);
    const load = vi
      .spyOn(VehicleOccupant, 'load')
      .mockImplementation(
        async (_registry, actorId) =>
          Object.assign(new Group(), { actorId, pose: () => {}, express: () => {}, dispose: () => {} }) as unknown as VehicleOccupant,
      );
    try {
      const restore = await view.prewarmOccupants();
      expect(
        load.mock.calls.map(call => call[2]),
        'transport warms the human escape cast, never seated zoo animals',
      ).toEqual(['char.courier-female', 'npc.civilian-man-a']);
      restore?.();
    } finally {
      load.mockRestore();
      view.dispose();
    }
    checkClosedRoof(materials);
  } finally {
    occupant.dispose();
    await registry.dispose();
    materials.dispose();
    lighting.dispose();
  }
}

function checkPassengerReveal(): void {
  const assets = Object.create(EntityAssets.prototype) as EntityAssets;
  const bus = new Mesh(new BoxGeometry(9, 3, 2), new MeshBasicMaterial());
  Object.assign(assets, {
    world: { entities: { get: () => ({ hidden: true, passengerOf: 50 }) } },
    records: new Map([[50, { model: bus }]]),
  });
  const bounds = new Box3();
  expect(assets.playerBounds(bounds)).toBe(true);
  expect(bounds.getSize(new Vector3()).toArray()).toEqual([9, 3, 2]);
  bus.geometry.dispose();
  bus.material.dispose();
}

/** Crowd headroom below the portable hard limits (16 attributes, 8 WebGPU vertex buffers). */
const CROWD = { attributes: 14, buffers: 7 };
const deathFrame = () => infectedClips.indexOf('death-back') * framesPerClip + framesPerClip - 1;

function checkStaticArtworkBatches(): void {
  const source = new MeshLambertNodeMaterial();
  source.userData.batchFeatures = 'diner-art';
  const geometry = new BoxGeometry(),
    root = new Group();
  root.add(new Mesh(geometry, source));
  const a = new InstancedGroup(root, [new Object3D()]),
    b = new InstancedGroup(root, [new Object3D(), new Object3D()]);
  try {
    const first = a.children[0] as InstancedMesh,
      second = b.children[0] as InstancedMesh;
    expect(first.userData.staticInstanceAttributes).toBe(true);
    expect(first.isInstancedMesh).toBe(false);
    expect(first.material).toBe(second.material);
    expect(first.geometry.getAttribute('_placement0')).not.toBe(second.geometry.getAttribute('_placement0'));
  } finally {
    a.dispose();
    b.dispose();
    source.dispose();
    geometry.dispose();
  }
}

test('highway models: invalid lantern transforms never poison the ramp bounds', checkHighwayModels, 60_000);

test('the courier locator detects intervening bodies and the Mega', checkCourierLocator, 60_000);

test('seated vehicle occupants keep the standing-height scale', checkSeatedBodyFrame, 60_000);

test('foot planting follows a changing ground support', checkChangingSupport, 60_000);

test('static artwork batches share material, not placement attributes', checkStaticArtworkBatches, 60_000);

test('a hidden passenger takes its bounds from the vehicle it rides', checkPassengerReveal, 60_000);

test('stacked supports pick the highest surface below the requested ceiling', () => {
  const supportField = new GroundField(),
    supportGeometry = new BoxGeometry(10, 0.2, 10),
    supportMaterial = new MeshBasicMaterial();
  for (const height of [3.8, 7.8]) {
    const mesh = new Mesh(supportGeometry, supportMaterial);
    mesh.position.y = height;
    mesh.updateMatrixWorld(true);
    supportField.add(mesh, Infinity);
  }
  expect(supportField.height(0, 0)).toBeCloseTo(7.9);
  expect(supportField.height(0, 0, 4)).toBeCloseTo(3.9);
  expect(supportField.height(0, 0, 3)).toBeNull();
  expect(supportField.height(0, 0)).toBeCloseTo(7.9);
  supportGeometry.dispose();
  supportMaterial.dispose();
});

type PolicyArgs = ConstructorParameters<typeof DistrictOcclusion>;

function checkForegroundSpans() {
  expect(isStructuralOccluder('prop.privacy-fence')).toBe(true);
  expect(isStructuralOccluder('prop.picket-fence')).toBe(true);
  expect(isStructuralOccluder('prop.trash-bags')).toBe(false);
  expect(isStructuralOccluder('bld.house-a')).toBe(false);
  expect(isUncutProp('prop.crowd-fence')).toBe(false);
  expect(isUncutProp('prop.privacy-fence', 1)).toBe(false);
  expect(isUncutProp('prop.bench')).toBe(true);
  const fence = new Object3D(),
    distantFence = new Object3D();
  fence.position.set(0, 0, 4);
  distantFence.position.set(30, 0, 30);
  const cut = {
    seeThrough: (enabled: boolean, ref: Object3D) => {
      ref.userData.occluder = enabled;
    },
  };
  const parts = {
    lodBatches: [
      {
        id: 'prop.privacy-fence',
        refs: [fence, distantFence],
        origin: [0, 0],
        height: 1.8,
        foot: { cx: 0, cz: 0, hx: 0.135, hz: 0.52 },
        hero: cut,
        near: cut,
        far: cut,
      },
    ],
    dressingEntries: [],
  };
  const camera = new PerspectiveCamera(45, 16 / 9, 0.1, 100);
  camera.position.set(0, 2.5, 10);
  camera.lookAt(0, 0.9, 0);
  camera.updateMatrixWorld();
  const policy = new DistrictOcclusion(
    parts as unknown as PolicyArgs[0],
    {} as PolicyArgs[1],
    () => {},
    () => {},
  );
  policy.update(
    { camera } as Parameters<DistrictOcclusion['update']>[0],
    true,
    { x: 0, y: 0.7, z: 0 },
    new Box3(new Vector3(-0.55, 0, -0.55), new Vector3(0.55, 1.9, 0.55)),
  );
  expect(fence.userData.occluder).toBe(true);
  expect(distantFence.userData.occluder).toBe(false);
  expect([...policy.cutPlacements]).toEqual([fence]);
  // A nearby structural span behind the subject must not qualify by proximity.
  const behind = new Object3D();
  behind.position.set(0, 0, -4);
  const behindBatch = { ...parts.lodBatches[0], refs: [behind] };
  const behindPolicy = new DistrictOcclusion(
    { ...parts, lodBatches: [behindBatch] } as unknown as PolicyArgs[0],
    {} as PolicyArgs[1],
    () => {},
    () => {},
  );
  behindPolicy.update(
    { camera } as Parameters<DistrictOcclusion['update']>[0],
    true,
    { x: 0, y: 0.7, z: 0 },
    new Box3(new Vector3(-0.55, 0, -0.55), new Vector3(0.55, 1.9, 0.55)),
  );
  expect(behind.userData.occluder).not.toBe(true);
  // A long span passing beside and behind still does not cross any camera-to-subject ray.
  behindBatch.foot = { cx: 0, cz: 0, hx: 20, hz: 0.52 };
  behind.position.x = 0;
  const longBehindPolicy = new DistrictOcclusion(
    { ...parts, lodBatches: [behindBatch] } as unknown as PolicyArgs[0],
    {} as PolicyArgs[1],
    () => {},
    () => {},
  );
  longBehindPolicy.update(
    { camera } as Parameters<DistrictOcclusion['update']>[0],
    true,
    { x: 0, y: 0.7, z: 0 },
    new Box3(new Vector3(-0.55, 0, -0.55), new Vector3(0.55, 1.9, 0.55)),
  );
  expect(behind.userData.occluder).not.toBe(true);
  return { parts, camera, fence };
}

test('narrow barriers, static hulls and buildings keep the foreground cut', () => {
  const { parts, camera, fence } = checkForegroundSpans();
  // District-batched vehicle hulls use the same on-foot veto as physical/scripted cars.
  const hull = {
    ...parts.lodBatches[0],
    id: 'veh.military-truck',
    refs: [fence],
    height: 3,
    half: 5,
    foot: { cx: 0, cz: 0, hx: 2, hz: 1 },
  };
  const vehiclePolicy = new DistrictOcclusion(
    { ...parts, lodBatches: [hull] } as unknown as PolicyArgs[0],
    {} as PolicyArgs[1],
    () => {},
    () => {},
  );
  const vehicleView = { camera } as Parameters<DistrictOcclusion['update']>[0],
    subject = new Box3(new Vector3(-0.55, 0, -0.55), new Vector3(0.55, 1.9, 0.55));
  vehiclePolicy.update(vehicleView, true, { x: 0, y: 0.7, z: 0 }, subject, true);
  expect(vehiclePolicy.courierOccluded).toBe(true);
  vehiclePolicy.update(vehicleView, true, { x: 0, y: 0.7, z: 0 }, subject, false);
  expect(vehiclePolicy.courierOccluded).toBe(false);
  expect(fence.userData.occluder).toBe(true); // rider/driver retains the placement cut

  // An open raised gun platform keeps the bounded cut, never the enclosing-prop
  // lens cut that erases its entire supporting deck beside the courier.
  const platform = { ...hull, id: 'kit.dispersal-platform', height: 4.165, foot: { cx: 0, cz: 0, hx: 5, hz: 4 } };
  const platformPolicy = new DistrictOcclusion(
    { ...parts, lodBatches: [platform] } as unknown as PolicyArgs[0],
    {} as PolicyArgs[1],
    () => {},
    () => {},
  );
  platformPolicy.update(vehicleView, true, { x: 0, y: 0.7, z: 0 }, subject);
  expect(fence.userData.occluder).toBe(true);
  expect(platformPolicy.courierTucked).toBe(false);
  expect(fence.userData.deckSurface).toBe(true);
  expect(platformPolicy.seeThroughAudit().lensPlacements).toEqual([]);

  // The shop should open only when it stands between the lens and the courier on the terrace.
  const shop = new Object3D();
  const cafe = { ...platform, id: 'bld.cafe-corner', refs: [shop], foot: { cx: 0, cz: 0, hx: 3.7, hz: 9.36 } };
  const cafePolicy = new DistrictOcclusion(
    { ...parts, lodBatches: [cafe] } as unknown as PolicyArgs[0],
    {} as PolicyArgs[1],
    () => {},
    () => {},
  );
  for (const side of [1, -1]) {
    const eye = camera.clone();
    eye.position.set(side * 10, 3, 0);
    eye.lookAt(2.5, 0.7, 0);
    eye.updateMatrixWorld();
    cafePolicy.update({ camera: eye } as typeof vehicleView, true, { x: 2.5, y: 0.7, z: 0 });
    expect(!!shop.userData.occluder).toBe(side < 0);
    expect(cafePolicy.cutPlacements.has(shop)).toBe(side < 0);
  }
});

test('layout cutaway outlines: no vehicle, wreck, prop or dynamic prop placement draws a foundation', () => {
  let checked = 0;
  const vehicleParts = new Map<string, ReturnType<typeof destructionParts>>();
  for (const level of levelIds) {
    const layouts = preparePresetLayouts(
      level,
      compositions[level].districts.map(
        d => JSON.parse(readFileSync(`public/assets/layouts/${d.id}.layout.json`, 'utf8')) as DistrictLayout,
      ),
    );
    for (const layout of layouts) {
      const staticCuts = new Set<Object3D>(),
        propCuts = new Set<Object3D>(),
        vehicleCuts = new Set<Object3D>(),
        items: { entityId: number; assetId: string }[] = [],
        navWalls = new Map<number, unknown>(),
        destructionObjects: unknown[] = [];
      let entityId = 1;
      for (const p of layout.placements) {
        const category = assetCategory(p.assetId);
        expect(category, `${level} ${layout.district} ${p.id} ${p.assetId}`).toBeDefined();
        if (category === 'building') continue;
        const ref = new Object3D();
        ref.position.set(p.position[0], p.position[1], p.position[2]);
        ref.userData = { placementId: `${layout.district}/${p.id}`, occluder: true };
        staticCuts.add(ref);
        checked++;
        if (category === 'prop') {
          const propRef = new Object3D(),
            id = entityId++;
          propRef.position.copy(ref.position);
          propRef.userData = {
            placementId: ref.userData.placementId,
            occluder: true,
            propEnabled: true,
            propEntityId: id,
          };
          items.push({ entityId: id, assetId: p.assetId });
          const hx = (p.visualAabb.max[0] - p.visualAabb.min[0]) / 2,
            hy = (p.visualAabb.max[1] - p.visualAabb.min[1]) / 2,
            hz = (p.visualAabb.max[2] - p.visualAabb.min[2]) / 2,
            x = (p.visualAabb.min[0] + p.visualAabb.max[0]) / 2,
            y = (p.visualAabb.min[1] + p.visualAabb.max[1]) / 2,
            z = (p.visualAabb.min[2] + p.visualAabb.max[2]) / 2;
          navWalls.set(id, { x, y, z, halfX: hx, halfY: hy, halfZ: hz, navFootprint: { x, z, halfX: hx, halfZ: hz, yaw: p.yaw } });
          propCuts.add(propRef);
        } else if (category === 'vehicle' && worldAssets[p.assetId]) {
          const shellRef = new Object3D();
          shellRef.position.copy(ref.position);
          shellRef.userData = { placementId: ref.userData.placementId, occluder: true, destructed: true };
          vehicleCuts.add(shellRef);
          let parts = vehicleParts.get(p.assetId);
          if (!parts) {
            parts = destructionParts({ assetId: p.assetId, destruction: { class: 'vehicle' } });
            vehicleParts.set(p.assetId, parts);
          }
          destructionObjects.push({
            id: ref.userData.placementId,
            placement: p,
            parts,
            home: { p: [p.position[0], p.position[1], p.position[2]] },
            present: true,
            state: { revision: 1, hp: parts.map(part => part.hp), collapsed: false },
          });
        }
      }
      const district = {
        composition: { timeOfDay: 'morning' },
        pavingHeight: () => 0,
        districts: [{ id: layout.district, origin: [0, 0], decay: { placements: layout.placements, colliders: layout.colliders } }],
      };
      const outline = new CutawayWalls(district as unknown as DistrictWorld);
      const world = {
        entities: { get: () => ({ transform: { y: 0.7 } }) },
        systems: {
          props: { items, navWalls },
          destruction: { objects: destructionObjects },
        },
      } as unknown as SimWorld;
      try {
        outline.update(world, staticCuts, new Set(), true);
        expect(outline.visible, `${level} ${layout.district}: vehicle/prop placements produced a foundation outline`).toBe(false);
        outline.update(world, propCuts, new Set(), true);
        expect(outline.visible, `${level} ${layout.district}: dynamic props produced a foundation outline`).toBe(false);
        outline.update(world, vehicleCuts, new Set(), true);
        expect(outline.visible, `${level} ${layout.district}: damaged vehicle shells produced a foundation outline`).toBe(false);
      } finally {
        outline.dispose();
      }
    }
  }
  expect(checked).toBeGreaterThan(0);
});

test('static placement batches reuse their graph', () => {
  const lighting = new Lighting(new Scene()),
    shading = new Materials(lighting),
    material = shading.fromVertexColors('joint');
  const root = new Group(),
    geometries = addHighwayRailJoints(root, material);
  const a = new InstancedGroup(root, [new Object3D()]),
    b = new InstancedGroup(root, [new Object3D()]);
  const postGeometry = new BoxGeometry(0.16, 1.05, 0.16),
    points: [number, number, number][] = [
      [-129, 0.525, 3],
      [-128, 0.525, 3],
      [-127, 0.525, 3],
      [128, 0.525, -3],
    ];
  const posts = batchPerimeterPosts(points, postGeometry, shading.get('woodWarm'));
  try {
    expect(a.children).toHaveLength(2);
    a.children.forEach((child, index) => {
      const mesh = child as InstancedMesh,
        other = b.children[index] as InstancedMesh;
      expect(mesh.userData.staticInstanceAttributes).toBe(true);
      expect(mesh.isInstancedMesh).toBe(false);
      expect(mesh.material).toBe(other.material);
      expect(mesh.geometry.getAttribute('_placement0')).toBeDefined();
      expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
      expect(mesh.geometry.index!.count).toBe(geometries[index].index!.count);
      expect(mesh.geometry.hasAttribute('color')).toBe(true);
    });
    expect(posts.map(mesh => mesh.count)).toEqual([1, 2, 1]);
    expect(new Set(posts.map(mesh => mesh.material)).size).toBe(1);
    let index = 0;
    for (const mesh of posts) {
      expect(mesh.userData.staticInstanceAttributes).toBe(true);
      expect(mesh.castShadow).toBe(false);
      expect(mesh.receiveShadow).toBe(true);
      expect(mesh.geometry.index!.array).toBe(postGeometry.index!.array);
      const placement = mesh.geometry.getAttribute('_placement3');
      for (let i = 0; i < mesh.count; i++)
        expect([placement.getX(i), placement.getY(i), placement.getZ(i)]).toEqual(points[index++].map(Math.fround));
      expect(Array.from(mesh.instanceColor!.array)).toEqual(Array(mesh.count * 3).fill(1));
    }
    expect(posts[0].geometry.getAttribute('_placement0')).not.toBe(posts[1].geometry.getAttribute('_placement0'));
  } finally {
    a.dispose();
    b.dispose();
    for (const mesh of posts) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    postGeometry.dispose();
    for (const geometry of geometries) geometry.dispose();
    shading.dispose();
    lighting.dispose();
  }
});

/** Invalid lantern transforms poison the whole ramp's bounds, hiding its road and rails while collision remains. */
async function checkHighwayModels(): Promise<void> {
  const lighting = new Lighting(new Scene()),
    shading = new Materials(lighting);
  try {
    for (const lod of ['', '.lod1', '.lod2']) {
      const file = `public/assets/models/kit.highway-onramp${lod}.glb`,
        bytes = readFileSync(file);
      const { scene } = await new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
      scene.updateMatrixWorld(true);
      scene.traverse(node => {
        if (node instanceof Mesh)
          expect(node.matrixWorld.elements.every(Number.isFinite), `${file}: ${node.name} has a finite world transform`).toBe(true);
      });
      scene.userData.assetId = 'kit.highway-onramp';
      const batch = staticBatch(scene, true, shading),
        box = new Box3().setFromObject(batch);
      expect(
        [...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite),
        `${file}: production batching preserves finite culling bounds`,
      ).toBe(true);
      expect(box.getSize(new Vector3()).x).toBeGreaterThan(28);
      expect(box.getSize(new Vector3()).y).toBeGreaterThan(9);
      batch.traverse(node => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
        }
      });
      scene.traverse(node => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
        }
      });
    }
  } finally {
    shading.dispose();
    lighting.dispose();
  }
}

test('a cane follows the offset of a scanned palm and still touches the ground', () => {
  const props = new RoutineProps();
  const wrist = new Matrix4().makeTranslation(0, 0.95, 0);
  const position = new Matrix4();
  const palm = new Float32Array([0, -0.23, 0.03, 0.08, -0.03, 0.13]);
  props.begin();
  props.held('cane', wrist, 7, palm, 0.08, false, 0);
  const mesh = props.children.find(child => (child as InstancedMesh).count === 1) as InstancedMesh;
  mesh.getMatrixAt(0, position);
  const handle = new Vector3(0.035, -0.045, 0.025).applyMatrix4(position);
  expect(handle.x).toBeCloseTo(0.08, 4);
  expect(handle.z).toBeCloseTo(0.08, 4);
  expect(Math.abs(handle.y - 0.82)).toBeLessThan(0.01);
  expect(mesh.geometry.boundingBox!.clone().applyMatrix4(position).min.y).toBeCloseTo(0, 5);
  props.dispose();
});

test('a held cane reaches the floor across rig scales without moving its fitted grip', () => {
  const props = new RoutineProps(),
    matrix = new Matrix4();
  for (const scale of [0.8, 1, 1.3])
    for (const floor of [0, 0.13]) {
      const hand = new Matrix4().makeScale(scale, scale, scale).setPosition(0.2, floor + 0.8 * scale, 0.3);
      props.begin();
      props.held('cane', hand, 7, undefined, 0.07, false, floor);
      const mesh = props.children.find(child => (child as InstancedMesh).count === 1) as InstancedMesh;
      mesh.getMatrixAt(0, matrix);
      expect(mesh.geometry.boundingBox!.clone().applyMatrix4(matrix).min.y).toBeCloseTo(floor, 5);
      const grip = hand.clone().multiply(new Matrix4().makeTranslation(0.07 - 0.014, 0, 0));
      for (const axis of [12, 13, 14]) expect(matrix.elements[axis]).toBeCloseTo(grip.elements[axis], 6);
    }
  // l4-weapon-litter: a shot's muzzle solve (CivilianCrowd.shotMuzzle) places guns outside begin()..finish(). Those solves must never
  // draw: when the frame's begin() was skipped they piled up at every shot as floor litter (677 rifles at the L4 line-1 restore).
  const drawn = () => props.children.reduce((n, child) => n + (child as InstancedMesh).count, 0);
  props.begin();
  props.held('cane', new Matrix4(), 7);
  const frame = props.counts();
  for (let shot = 0; shot < 300; shot++) props.held('cane', new Matrix4().makeRotationY(shot * 0.1).setPosition(shot, 0.8, 0), 8 + shot);
  props.restore(frame);
  expect(drawn()).toBe(1);
  // The same restore re-numbers entities: an interaction object built for one entity (a medkit) must not be reused for another (an
  // l4-wall slot) under the same id. The foreign object threw every frame before the NPC view, so props never began a frame.
  expect(interactionOwner({ archetype: 'pickup.medkit', pickup: { kind: 'medkit' } } as EntitySnapshot)).not.toBe(
    interactionOwner({ archetype: 'device.barricade', barricade: { slot: { groupId: 'l4-wall' } } } as EntitySnapshot),
  );
  props.dispose();
});

test('authored aftermath and skinned infected headwear survives variation and accepts explicit accessories', async () => {
  const shaded = vi.fn<(...args: Parameters<Materials['shaded']>) => MeshLambertNodeMaterial>(() => new MeshLambertNodeMaterial());
  const accessories = new CrowdAccessories({ shaded } as unknown as Materials);
  accessories.ids.splice(0, accessories.ids.length, 'acc.placeholder-hair');
  const poses = new CrowdPosePalette({ parts: ['head'], frames: 1, duration: 1, matrices: new Float32Array(new Matrix4().elements) }, 2);
  try {
    await accessories.init();
    accessories.begin();
    const person = {
      id: 100,
      faction: 'civilian',
      archetype: 'civilian.cashier',
      appearance: { entityId: 100, asset: 'npc.person.aftermath', accessories: ['acc.placeholder-hair'], tint: '#888888' },
    } as unknown as EntitySnapshot;
    accessories.place(person, 'lod0', poses, 0, [0, 1], new Matrix4());
    accessories.place({ ...person, id: 101, faction: 'infected' }, 'lod0', poses, 0, [0, 1], new Matrix4());
    accessories.finish();
    const mesh = accessories.children.find(m => (m as InstancedMesh).count === 2) as InstancedMesh;
    const threat = mesh.geometry.getAttribute('_crowdThreat') as InstancedBufferAttribute;
    expect(threat, 'separate headwear must inherit the underground body highlight limit').toBeDefined();
    expect([threat.getX(0), threat.getX(1)]).toEqual([0, 1]);
    expect(threat.updateRanges).toEqual([{ start: 0, count: 2 }]);
    expect(accessories.snapshot().every(s => s.layout.webgpu && s.layout.webgl2)).toBe(true);
    expect(shaded).toHaveBeenCalled();
    for (const args of shaded.mock.calls) {
      expect(args).toHaveLength(3);
      expect(args[2]?.emissiveOnly).toBeTruthy();
      expect(args[2]?.threat).toBeTruthy();
    }
  } finally {
    accessories.dispose();
    poses.texture.dispose();
  }
  for (let id = 1; id <= 32; id++) {
    const entity = {
      id,
      archetype: 'civilian.cashier',
      appearance: { entityId: id, asset: 'npc.person.aftermath', accessories: [], tint: '#888888' },
    } as unknown as EntitySnapshot;
    expect(resolveCrowdAppearance(entity, ['acc.test']).accessory, `authored headwear, entity ${id}`).toBeNull();
    entity.appearance!.accessories = ['acc.test'];
    expect(resolveCrowdAppearance(entity, ['acc.test']).accessory).toBe('acc.test');
    for (const model of [
      'inf.common-worker',
      'inf.jogger',
      'inf.cashier',
      'inf.delivery-driver',
      'inf.suburban-mom',
      'inf.bbq-dad',
      'inf.bathrobe-neighbor',
    ]) {
      const native = { id, archetype: 'infected.runner', infected: { variant: model } } as unknown as EntitySnapshot;
      expect(resolveCrowdAppearance(native, ['acc.test']).accessory, model).toBeNull();
      native.appearance = { entityId: id, asset: model, accessories: ['acc.test'], tint: '#888888' } as EntitySnapshot['appearance'];
      expect(resolveCrowdAppearance(native, ['acc.test']).accessory, model).toBe('acc.test');
    }
  }
  const coarse = new BufferGeometry(),
    head = characterNodes.indexOf('head');
  coarse.setAttribute('position', new BufferAttribute(new Float32Array([-0.15, 0, -0.2, 0.15, 0.3, 0.2, 0.2, 0.24, 0, 0.2, 0.05, 0]), 3));
  coarse.setAttribute('_parts', new BufferAttribute(new Float32Array([head, -1, 0, 0, head, -1, 0, 0, head, 0, 2, 0, head, 0, 0, 0]), 4));
  coarse.userData.crowdBinds = characterNodes.flatMap(() => new Matrix4().toArray());
  const brow = skinnedBrow(coarse)!;
  expect(brow.width).toBeCloseTo(0.4);
  expect(brow.depth).toBeCloseTo(0.3);
  coarse.userData.crowdAtlas = true;
  markCrowdAppearance(coarse);
  expect(coarse.getAttribute('_parts').getY(3)).toBe(0); // authored lower-face/beard surface is never hair
  expect(coarse.getAttribute('_parts').getW(3)).toBe(0);
  coarse.dispose();
});

test('crowd registration retains converted textured variants with their own model identity', () => {
  const native = new Set(['inf.runner']),
    aliases = new Map<string, string>();
  const variant = { id: 'inf.outfit', status: 'integrated', category: 'infected' } as const;
  expect(isCrowdVariant(variant, native)).toBe(false);
  expect(isCrowdVariant({ ...variant, textureMode: 'baseColor' }, native)).toBe(false);
  expect(isCrowdVariant({ ...variant, textureMode: 'baseColor', crowdSkin: true }, native)).toBe(true);
  expect(isCrowdVariant({ ...variant, id: 'inf.runner', crowdSkin: true }, native)).toBe(false);
  expect(registerCrowdModel(aliases, { id: variant.id, asset: variant.id })).toBe(variant.id);
  expect(aliases.get(variant.id)).toBe(variant.id);

  const bodies = Array.from(
    { length: 5 },
    (_, i) =>
      ({
        id: i + 2,
        transform: { x: 1 + i * 0.1, y: 0, z: 0 },
        health: { current: 100, max: 100 },
        infected: { hidden: false },
      }) as unknown as EntitySnapshot,
  );
  expect(crowdSurroundsCourier({ x: 0, z: 0 }, bodies)).toBe(true);
  // L4 t13681: bulky bodies already cover her before five centres enter 3 m.
  const l4Overlap = bodies.map((body, i) => ({ ...body, transform: { ...body.transform, x: [2.69, 2.78, 2.99, 3.7, 4.08][i] } }));
  expect(crowdSurroundsCourier({ x: 0, z: 0 }, l4Overlap)).toBe(false);
  expect(crowdSurroundsCourier({ x: 0, z: 0 }, l4Overlap, 4.5)).toBe(true);

  expect(crowdSurroundsCourier({ x: 0, z: 0 }, bodies.slice(0, 4))).toBe(false);
  expect(
    crowdSurroundsCourier(
      { x: 0, z: 0 },
      bodies.map(body => ({ ...body, transform: { ...body.transform, x: 4 } })),
    ),
  ).toBe(false);
  expect(
    crowdSurroundsCourier(
      { x: 0, z: 0 },
      bodies.map(body => ({ ...body, health: { current: 0, max: 100 } })),
    ),
  ).toBe(false);
});

test('crowd weapons preserve the authored grip, rotate +X barrel into +Z, and own their geometry', () => {
  const root = new Group(),
    grip = new Object3D(),
    muzzle = new Object3D();
  grip.name = 'grip';
  grip.position.set(-0.2, 0.1, 0.03);
  muzzle.name = 'muzzle';
  muzzle.position.set(0.7, 0.1, 0.03);
  const source = new BoxGeometry(0.9, 0.03, 0.03),
    mesh = new Mesh(source, new MeshBasicMaterial({ color: '#804020' }));
  root.add(mesh, grip, muzzle);
  const original = source.getAttribute('position').array.slice();
  const result = crowdWeaponGeometry(root, 0.65);
  expect(result.muzzle.x).toBeCloseTo(0);
  expect(result.muzzle.y).toBeCloseTo(0);
  expect(result.muzzle.z).toBeCloseTo(0.585);
  expect(Object.keys(result.geometry.attributes)).toEqual(['position', 'normal', 'color']);
  expect(result.geometry.groups).toHaveLength(0);
  expect(source.getAttribute('position').array).toEqual(original);
  for (const [id, hold] of Object.entries(crowdGunHolds))
    expect(hold.support).toEqual([
      -longGunHolds[crowdWeaponAssets[id as keyof typeof crowdWeaponAssets]].support[2],
      longGunHolds[crowdWeaponAssets[id as keyof typeof crowdWeaponAssets]].support[1],
      longGunHolds[crowdWeaponAssets[id as keyof typeof crowdWeaponAssets]].support[0],
    ]);
  result.geometry.dispose();
  source.dispose();
  mesh.material.dispose();
});

test('GPU limits: crowd layouts bind matrix columns or instanceMatrix (never both); frozen corpse pages stay within buffer headroom', () => {
  const geometry = new BufferGeometry();
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['color', 3],
    ['_parts', 4],
    ['_dogCream', 3],
  ] as const)
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(size * 3), size));
  const instance = new InstancedInterleavedBuffer(new Float32Array(8), 8, 1);
  geometry.setAttribute('_state', new InterleavedBufferAttribute(instance, 4, 0));
  geometry.setAttribute('_variant', new InterleavedBufferAttribute(instance, 4, 4));
  const columns = new InstancedInterleavedBuffer(new Float32Array(16), 16, 1);
  for (let c = 0; c < 4; c++) geometry.setAttribute(`_crowd${c}`, new InterleavedBufferAttribute(columns, 4, c * 4));
  const layout = crowdVertexLayout(geometry, new InstancedBufferAttribute(new Float32Array(16), 16));
  expect(layout).toEqual({ buffers: 7, locations: 11, webgpu: true, webgl2: true });

  const baked = bakeInfected(createSkinnedCrowdFixture(), [], false);
  packCrowdParts(baked.geometry);
  const pool = new StaticCorpses(),
    material = new MeshLambertNodeMaterial();
  pool.prepare('plain', baked.geometry, material, baked.clip, deathFrame());
  for (const id of [1, 2])
    pool.place(
      { id } as EntitySnapshot,
      'plain',
      baked.geometry,
      material,
      baked.clip,
      deathFrame(),
      new Matrix4(),
      new Color(1, 1, 1),
      [0, 0, 0],
    );
  const page = pool.children[0] as InstancedMesh,
    pageLayout = crowdVertexLayout(page.geometry, page.instanceMatrix);
  const surface = ['position', 'normal', 'color', '_parts'].map(name => page.geometry.getAttribute(name) as InterleavedBufferAttribute);
  expect(surface.every(a => a.isInterleavedBufferAttribute && a.data === surface[0].data)).toBe(true);
  expect(pageLayout.buffers + 1).toBeLessThanOrEqual(CROWD.buffers); // + placement colour
  expect(pageLayout.locations + 1).toBeLessThanOrEqual(CROWD.attributes);
  pool.dispose();
  baked.geometry.dispose();
  material.dispose();
});

test('textured corpse draws bind their surface and upload placements added after warm-up', () => {
  const baked = bakeInfected(createSkinnedCrowdFixture());
  packCrowdParts(baked.geometry);
  const lighting = new Lighting(new Scene()),
    shading = new Materials(lighting);
  const crowd = new CrowdView({ scenario: 'L1', entities: { restoreEpoch: 0 } } as unknown as SimWorld, false, shading);
  const pool = crowd.children.find(o => o instanceof StaticCorpses) as StaticCorpses;
  const material = shading.shaded(vec3(0.5)),
    bind = vi.fn();
  const surface = { bind, textures: [] };
  crowdSurfaceBindings.set(baked.geometry, surface);
  try {
    pool.prepare('runner', baked.geometry, material, baked.clip, deathFrame());
    const page = pool.children[0] as InstancedMesh;
    expect(crowdSurfaceBindings.get(page.geometry)).toBe(surface);
    const upload = () => (page.onBeforeRender as () => void).call(page);
    upload();
    bind.mockClear();
    pool.place(
      { id: 1 } as EntitySnapshot,
      'runner',
      baked.geometry,
      material,
      baked.clip,
      deathFrame(),
      new Matrix4().makeTranslation(3, 0, 5),
      new Color('white'),
      [0, 0, 0],
    );
    upload();
    const placement = page.geometry.getAttribute('_placement0') as InterleavedBufferAttribute;
    expect(placement.data.version).toBe(page.instanceMatrix.version);
    expect(placement.data.array[12]).toBe(3);
    expect(placement.data.array[14]).toBe(5);
    expect(bind).toHaveBeenCalledOnce();
    const frozenMaterial = page.material,
      frozenGeometry = page.geometry;
    const restored = { id: 1 } as EntitySnapshot;
    pool.begin(id => (id === 1 ? restored : undefined));
    expect(pool.snapshot().instances).toBe(0);
    pool.place(
      restored,
      'runner',
      baked.geometry,
      material,
      baked.clip,
      deathFrame(),
      new Matrix4().makeTranslation(3, 0, 5),
      new Color('white'),
      [0, 0, 0],
    );
    expect(pool.children[0]).toBe(page);
    expect(page.material).toBe(frozenMaterial);
    expect(page.geometry).toBe(frozenGeometry);
    upload();
    expect(bind).toHaveBeenCalledTimes(2);
    const disposed = vi.fn();
    frozenGeometry.addEventListener('dispose', disposed);
    for (const clear of [() => crowd.setGoreEnabled(false), () => crowd.setGoreEnabled(true), () => crowd.clearGore()]) {
      clear();
      expect(pool.snapshot().instances).toBe(0);
      expect(page.count).toBe(0);
      expect(page.visible).toBe(false);
      pool.place(restored, 'runner', baked.geometry, material, baked.clip, deathFrame(), new Matrix4(), new Color('white'), [0, 0, 0]);
      expect(pool.children[0]).toBe(page);
      expect(page.material).toBe(frozenMaterial);
      expect(page.geometry).toBe(frozenGeometry);
      expect(disposed).not.toHaveBeenCalled();
    }
  } finally {
    crowd.dispose();
    baked.geometry.dispose();
    shading.dispose();
    lighting.dispose();
  }
});

test('the shipped flamingo keeps its animated feather pivots through the prebuilt atlas path', checkFlamingoWingRig, 60_000);

test('crowd picking works at fractional instance positions', checkFractionalCrowdPicking, 60_000);

test('every humanoid Alpha look ships the authored move set and each type maps to its own clip', checkAlphaMoveSet, 60_000);

test(
  'ordinary infected attacks persist through render-only recovery; one-tick gun reactions stay visible',
  checkOrdinaryInfectedPresentation,
  60_000,
);

test('retargeted in-place action clips stay finite, rigid and skinned', checkFiniteActionClips, 60_000);

test('skinned crowd: four-influence packing, joint·bind⁻¹ atlas rows, and corpse freezing with the shader blend', async () => {
  const pose = (x: number, angle: number) =>
    new Matrix4().compose(new Vector3(x, 1, 0), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle), new Vector3(1, 1, 1));
  const { dominant, skin } = packSkin([3, 7, 12, 0], [0.2, 0.5, 0.3, 0], 1);
  expect(dominant[0]).toBe(7);
  expect(skin[0] % 32).toBe(12);
  expect(Math.floor(skin[0] / 32) % 32).toBe(3);
  expect(1 - skin[1] - skin[2] - skin[3]).toBeCloseTo(0.5);
  const rest = [pose(0, 0), pose(0.5, 0.3)],
    frame = [pose(0.1, 0.2), pose(0.7, -0.4)];
  const binds = restInverses(rest.map(m => ({ matrixWorld: m })));
  const rows = new Float32Array(32);
  frame.forEach((m, i) => m.toArray(rows, i * 16));
  const gpu = new Float32Array(32);
  premultiplyRow(rows, gpu, binds, 0, 2);
  const local = new Vector3(0.1, 0.2, 0.3),
    world = local.clone().applyMatrix4(rest[1]);
  expect(world.applyMatrix4(new Matrix4().fromArray(gpu, 16)).distanceTo(local.applyMatrix4(frame[1]))).toBeLessThan(1e-5);
  const clip = { parts: ['a', 'b'], frames: 1, duration: 1, matrices: rows, binds };
  const out = skinnedVertexMatrix(
    clip,
    0,
    new BufferAttribute(new Float32Array([0, 0, 0, 0]), 4),
    new BufferAttribute(new Float32Array([1, 0.25, 0, 0]), 4),
    0,
    new Float32Array(16),
  );
  const a = new Matrix4().multiplyMatrices(frame[0], rest[0].clone().invert()),
    b = new Matrix4().multiplyMatrices(frame[1], rest[1].clone().invert());
  expect([...out].map(v => +v.toFixed(5))).toEqual(a.toArray().map((v, i) => +(v * 0.75 + b.elements[i] * 0.25).toFixed(5)));
  // A frozen accessory uses one head influence in bind space, including nonidentity binds.
  const triangle = (part: number, points: Vector3[]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(points.flatMap(p => p.toArray())), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(9).fill(0.5), 3));
    geometry.setAttribute('_parts', new BufferAttribute(new Float32Array([part, -4, 0, 0, part, -4, 0, 0, part, -4, 0, 0]), 4));
    geometry.setAttribute('_skin', new BufferAttribute(new Float32Array(12), 4));
    return geometry;
  };
  const localPoints = [new Vector3(0, 0.1, 0), new Vector3(0.2, 0.1, 0), new Vector3(0, 0.3, 0.1)];
  const body = triangle(0, localPoints),
    accessory = triangle(
      1,
      localPoints.map(p => p.clone().applyMatrix4(rest[1])),
    );
  const composite = body.clone();
  composite.userData = { corpseBody: body, corpseAccessory: accessory };
  const pool = new StaticCorpses(),
    material = new MeshLambertNodeMaterial();
  pool.prepare('attachment', composite, material, clip, 0);
  pool.place({ id: 7 } as EntitySnapshot, 'attachment', composite, material, clip, 0, new Matrix4(), new Color('white'), [0, 0, 0]);
  const positions = (pool.children[0] as InstancedMesh).geometry.getAttribute('position');
  for (let i = 0; i < 3; i++)
    expect(
      new Vector3().fromBufferAttribute(positions, positions.count - 3 + i).distanceTo(localPoints[i].clone().applyMatrix4(frame[1])),
    ).toBeLessThan(1e-5);
  pool.dispose();
  material.dispose();
  composite.dispose();
  body.dispose();
  accessory.dispose();
});

/** The worker fits the figure and sends it on: the renderer gets the same poses and measurements and leaves them alone. */
function expectSameAfterTransfer(model: string, raw: Buffer): void {
  const prepared = fitFigure(decodeCivilianBake(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), model);
  const received = decodeCivilianBake(encodeCivilianBake(prepared).buffer as ArrayBuffer);
  expect(received.clip).toEqual(prepared.clip);
  // The measurements travel as JSON, which has no negative zero.
  expect(received.geometry.userData).toEqual(JSON.parse(JSON.stringify(prepared.geometry.userData)));
  expect(received.cupHands).toEqual(prepared.cupHands);
  const { clip } = received;
  expect(fitFigure(received, model).clip).toBe(clip);
  // What production ships: packed poses, still within a fifth of a millimetre.
  const shipped = decodeCivilianBake(encodeCivilianBake(prepared, true).buffer as ArrayBuffer);
  let worst = 0;
  for (let i = 0; i < clip.matrices.length; i++) worst = Math.max(worst, Math.abs(shipped.clip.matrices[i] - clip.matrices[i]));
  expect(worst, `${model}: shipped poses`).toBeLessThan(2e-4);
  shipped.geometry.dispose();
  prepared.geometry.dispose();
  received.geometry.dispose();
}

/** As drawn: head and trunk both rest on the road, along it, and no part stands up higher than the big head is thick. */
function expectFlatDeaths(model: string, { clip, geometry }: ReturnType<typeof fitFigure>): void {
  const box = (row: number, names: readonly string[]) => {
    const drawn = row < 0 ? geometry : posedGeometry(geometry, clip, row, [], false),
      { position, _parts } = drawn.attributes;
    const joints = names.map(name => clip.parts.indexOf(name)),
      size = new Box3(),
      point = new Vector3();
    for (let i = 0; i < position.count; i++)
      if (joints.includes(_parts.getX(i)) && _parts.getZ(i) <= 1.5 && _parts.getW(i) < 1024) size.expandByPoint(point.fromBufferAttribute(position, i));
    return size;
  };
  const headSize = box(-1, ['head']).getSize(new Vector3()),
    thickness = Math.max(headSize.x, headSize.y, headSize.z),
    rest = (name: string) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds!, clip.parts.indexOf(name) * 16).invert());
  const spine = rest('hip').distanceTo(rest('head'));
  for (const death of ['death-back', 'death-side', 'death-crumple'] as const) {
    const row = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1,
      label = `${model} ${death}`;
    const joint = (name: string) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.matrices, (row * clip.parts.length + clip.parts.indexOf(name)) * 16));
    for (const part of ['head', 'torso']) {
      expect(box(row, [part]).min.y, `${label}: ${part} on the road`).toBeLessThan(0.03);
      expect(box(row, [part]).min.y, `${label}: ${part} not in the road`).toBeGreaterThan(-0.02);
    }
    expect(box(row, clip.parts).max.y, `${label}: lying`).toBeLessThan(1.1 * thickness);
    expect(box(row, ['torso', 'hip']).max.y, `${label}: trunk`).toBeLessThan(0.8 * thickness);
    const line = joint('head').sub(joint('hip'));
    expect(Math.abs(line.y), `${label}: level spine`).toBeLessThan(0.2 * spine);
    expect(Math.hypot(line.x, line.z), `${label}: stretched spine`).toBeGreaterThan(0.9 * spine);
  }
}

test('death poses: delivered humanoid death clips end lying on the floor without stretched skin; animals and crawlers keep their fall; repair is idempotent', () => {
  // r2-corpse (G-14, L4-17): delivered humanoid death clips end lying on the floor; animals and crawlers keep their fall; repair is idempotent.
  const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
  const delivered = (model: string, packed = true) => {
    const bytes = gunzipSync(readFileSync(`public${deliveries[`${model}:lod0:infected`]}`));
    const bake = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    if (packed) packCrowdParts(bake.geometry);
    return bake;
  };
  const lying = (bake: ReturnType<typeof delivered>, death: (typeof infectedClips)[number]) => {
    const g = bake.geometry,
      p = g.getAttribute('position'),
      parts = g.getAttribute('_parts'),
      skin = g.getAttribute('_skin'),
      P = bake.clip.parts.length;
    const offset = (infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1) * P * 16,
      pose = new Float32Array(P * 16),
      m = new Float32Array(16);
    premultiplyRow(bake.clip.matrices, pose, bake.clip.binds!, offset, P, 0);
    let min = Infinity,
      max = -Infinity;
    for (let i = 0; i < p.count; i++) {
      if (parts.getZ(i) > 1.5 || parts.getW(i) >= 1024) continue;
      skinnedVertexMatrix(bake.clip, offset, parts, skin, i, m, pose);
      const y = m[1] * p.getX(i) + m[5] * p.getY(i) + m[9] * p.getZ(i) + m[13];
      min = Math.min(min, y);
      max = Math.max(max, y);
    }
    return { min, max };
  };
  const worker = delivered('inf.common-worker'),
    tallBefore = lying(worker, 'death-back').max;
  expect(repairDeathPoses(worker.clip, worker.geometry)).toBe(true);
  for (const death of ['death-back', 'death-side', 'death-crumple'] as const) expect(Math.abs(lying(worker, death).min)).toBeLessThan(0.02);
  expect(lying(worker, 'death-back').max).toBeLessThan(tallBefore);
  for (const model of ['inf.common-worker', 'inf.cashier']) {
    const fitted = fitFigure(delivered(model, false), model);
    expectFlatDeaths(model, fitted);
    fitted.geometry.dispose();
  }
  // r3-corpse: no skin triangle edge of a visible part stretches past 2x its bind length (limbs keep close to their rest relation to the body).
  const stretch = (bake: ReturnType<typeof delivered>, death: (typeof infectedClips)[number]) => {
    const g = bake.geometry,
      p = g.getAttribute('position'),
      parts = g.getAttribute('_parts'),
      skin = g.getAttribute('_skin'),
      index = g.index!,
      P = bake.clip.parts.length;
    const offset = (infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1) * P * 16,
      pose = new Float32Array(P * 16),
      m = new Float32Array(16),
      at: number[][] = [];
    premultiplyRow(bake.clip.matrices, pose, bake.clip.binds!, offset, P, 0);
    for (let i = 0; i < p.count; i++) {
      skinnedVertexMatrix(bake.clip, offset, parts, skin, i, m, pose);
      at.push([
        m[0] * p.getX(i) + m[4] * p.getY(i) + m[8] * p.getZ(i) + m[12],
        m[1] * p.getX(i) + m[5] * p.getY(i) + m[9] * p.getZ(i) + m[13],
        m[2] * p.getX(i) + m[6] * p.getY(i) + m[10] * p.getZ(i) + m[14],
      ]);
    }
    let worst = 0;
    for (let t = 0; t < index.count; t += 3)
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ]) {
        const i = index.getX(t + a),
          j = index.getX(t + b);
        if ([i, j].some(v => parts.getZ(v) > 1.5 || parts.getW(v) >= 1024)) continue;
        const rest = Math.hypot(p.getX(i) - p.getX(j), p.getY(i) - p.getY(j), p.getZ(i) - p.getZ(j));
        if (rest < 0.04) continue;
        worst = Math.max(worst, Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1], at[i][2] - at[j][2]) / rest);
      }
    return worst;
  };
  for (const model of ['inf.common-worker', 'inf.cashier', 'inf.delivery-driver']) {
    const bake = model === 'inf.common-worker' ? worker : delivered(model);
    repairDeathPoses(bake.clip, bake.geometry);
    for (const death of ['death-back', 'death-side', 'death-crumple'] as const) expect(stretch(bake, death)).toBeLessThan(2);
  }
  const alpha = delivered('inf.alpha');
  expect(repairDeathPoses(alpha.clip, alpha.geometry, { prone: true })).toBe(true);
  const settled = Array.from(alpha.clip.matrices);
  repairDeathPoses(alpha.clip, alpha.geometry, { prone: true });
  expect(Array.from(alpha.clip.matrices)).toEqual(settled);
  for (const death of ['death-back', 'death-side', 'death-crumple'] as const) expect(lying(alpha, death).max).toBeLessThan(1.5);
  for (const model of ['inf.dog', 'inf.crawler']) {
    const bake = delivered(model),
      before = Array.from(bake.clip.matrices);
    expect(repairDeathPoses(bake.clip, bake.geometry)).toBe(false);
    expect(Array.from(bake.clip.matrices)).toEqual(before);
  }
  for (const model of ['inf.common-worker', 'inf.alpha', 'npc.civilian-man-b']) {
    const raw = gunzipSync(readFileSync(`public${deliveries[`${model}:lod0${model.startsWith('npc.') ? '' : ':infected'}`]}`));
    expectSameAfterTransfer(model, raw);
  }
});

test('corpse layout: L8 flight deaths keep separate ground footprints across all four flights', () => {
  // L8 flight deaths retain separate ground footprints across all four flights.
  const records = new Map<number, EntitySnapshot>();
  const world = {
    scenario: 'L8',
    systems: {
      districts: { districts: [], supportBelow: () => 0 },
      infected: {
        nav: {
          clear: () => true,
          move: (p: { x: number; z: number }, dx: number, dz: number) => {
            p.x += dx;
            p.z += dz;
          },
        },
      },
    },
    entities: {
      revision: 0,
      get: (id: number) => records.get(id),
      *iterate() {
        yield* records.values();
      },
    },
    districts: { districts: [], supportBelow: () => 0 },
    infected: {
      nav: {
        clear: () => true,
        move: (p: { x: number; z: number }, dx: number, dz: number) => {
          p.x += dx;
          p.z += dz;
        },
      },
    },
  } as unknown as SimWorld;
  const layout = new CorpseLayout(world);
  layout.beginFrame(Infinity);
  const birds = Array.from(
    { length: 26 },
    (_, index) =>
      ({
        id: 2000 + index,
        archetype: 'infected.flamingo',
        health: { current: 0 },
        transform: { x: 0, y: 3.1, z: 0, yaw: 0 },
        combat: { radius: 0.3 },
        corpse: true,
      }) as unknown as EntitySnapshot,
  );
  for (const bird of birds) {
    records.set(bird.id, bird);
    const pose = layout.place(bird);
    expect('ax' in pose).toBe(true);
    if ('ax' in pose) expect(pose.y, 'flight height is discarded for the frozen corpse').toBeCloseTo(0);
  }
  const placements = [...layout.bodies.values()];
  expect(placements).toHaveLength(birds.length);
  expect(layout.audit().heapPairs, 'no flamingo corpse footprints overlap or form vertical layers').toBe(0);
  for (let i = 0; i < placements.length; i++)
    for (let j = i + 1; j < placements.length; j++) {
      expect(
        Math.hypot(placements[i].x - placements[j].x, placements[i].z - placements[j].z),
        'corpse centers remain separated',
      ).toBeGreaterThan(0.6);
    }
});

test('corpse pages: bodies persist past the old cap, bounds stay conservative, culling restores identity/pose/tint, normals survive vec4 padding', () => {
  // Raised kerbs, planters and steps must support the whole flat body. A root
  // on one side of an edge must not leave the torso buried on the other side.
  for (const stepHeight of [0.13, 0.35, 0.6])
    for (const doorway of [false, true]) {
      const floor = (_x: number, z: number) => (z > 0 ? stepHeight : 0);
      const world = {
        scenario: 'L1',
        systems: {
          districts: { districts: [], supportBelow: floor },
          infected: {
            nav: {
              clear: () => !doorway,
              move: (p: { x: number; z: number }, dx: number, dz: number) => {
                p.x += dx;
                p.z += dz;
              },
            },
          },
        },
        entities: { revision: 0, get: () => undefined, *iterate() {} },
        districts: { districts: [], supportBelow: floor },
        infected: {
          nav: {
            clear: () => !doorway,
            move: (p: { x: number; z: number }, dx: number, dz: number) => {
              p.x += dx;
              p.z += dz;
            },
          },
        },
      } as unknown as SimWorld;
      const body = {
        id: 900,
        health: { current: 0 },
        transform: { x: 0, y: 0.7 + stepHeight, z: 0.05, yaw: 0 },
        combat: { radius: 0.35 },
      } as EntitySnapshot;
      const pose = new CorpseLayout(world).place(body);
      expect('ax' in pose).toBe(true);
      if ('ax' in pose) {
        const low = Math.min(pose.az, pose.bz) - pose.radius,
          high = Math.max(pose.az, pose.bz) + pose.radius;
        expect(floor(0, low), `step ${stepHeight}: body straddles the edge`).toBe(floor(0, high));
        expect(pose.y).toBe(floor(pose.x, pose.z));
      }
    }
  // Zebra at the L8 paddock fence: the fallen head reaches 1.37 m from
  // the root, so a humanoid radius can leave the visible body through bars.
  const fenceWorld = {
    scenario: 'L8',
    systems: {
      districts: { districts: [], supportBelow: () => 0 },
      infected: {
        nav: {
          clear: (x: number, _z: number, radius: number) => x - radius > 38.025,
          move: (p: { x: number; z: number }, dx: number, dz: number) => {
            p.x += dx;
            p.z += dz;
          },
        },
      },
    },
    entities: { revision: 0, get: () => undefined, *iterate() {} },
    districts: { districts: [], supportBelow: () => 0 },
    infected: {
      nav: {
        clear: (x: number, _z: number, radius: number) => x - radius > 38.025,
        move: (p: { x: number; z: number }, dx: number, dz: number) => {
          p.x += dx;
          p.z += dz;
        },
      },
    },
  } as unknown as SimWorld;
  const zebra = {
    id: 426,
    archetype: 'infected.zebra',
    health: { current: 0 },
    transform: { x: 39.179444, y: 0.73, z: 32, yaw: 0 },
    combat: { radius: 0.45 },
  } as EntitySnapshot;
  const zebraPose = new CorpseLayout(fenceWorld).place(zebra);
  expect('radius' in zebraPose).toBe(true);
  if ('radius' in zebraPose) expect(zebraPose.x - 1.37).toBeGreaterThan(38.025);
  // If surrounding solids admit no slide at all, the last-resort flat pose
  // still needs to clear the raised part of its footprint.
  const pinnedWorld = {
    scenario: 'L1',
    systems: {
      districts: { districts: [], supportBelow: (_x: number, z: number) => (z > 0 ? 0.35 : 0) },
      infected: { nav: { clear: () => true, move: () => {} } },
    },
    entities: { revision: 0, get: () => undefined, *iterate() {} },
    districts: { districts: [], supportBelow: (_x: number, z: number) => (z > 0 ? 0.35 : 0) },
    infected: { nav: { clear: () => true, move: () => {} } },
  } as unknown as SimWorld;
  const pinnedBody = {
    id: 901,
    health: { current: 0 },
    transform: { x: 0, y: 0.7, z: -0.05, yaw: 0 },
    combat: { radius: 0.35 },
  } as EntitySnapshot;
  expect(new CorpseLayout(pinnedWorld).place(pinnedBody).y).toBe(0.35);
  // A rocket can launch a body while its ground pose is still deferred.
  // Readiness must drain that entry without waiting for a paused flight to land.
  const airborne = { ...pinnedBody, id: 902, transform: { ...pinnedBody.transform } };
  const flightWorld = { ...pinnedWorld, entities: { revision: 0, get: () => airborne, *iterate() {} } } as unknown as SimWorld;
  const flightLayout = new CorpseLayout(flightWorld);
  flightLayout.beginFrame(0);
  flightLayout.place(airborne);
  airborne.corpseThrown = true;
  airborne.corpseBlast = { delay: 0, x: 1, y: 2, z: 1 };
  const placeFlight = flightLayout.place.bind(flightLayout);
  let flightCalls = 0;
  flightLayout.place = (...args) => {
    if (++flightCalls > 2) throw new Error('airborne deferred pose never drains');
    return placeFlight(...args);
  };
  flightLayout.settleAll();
  expect(flightCalls).toBe(1);
  airborne.corpseBlast = undefined;
  // A legacy flight or unloaded support can return an airborne pose from the
  // search itself, rather than the active-blast shortcut above.
  airborne.transform.y = 2;
  flightLayout.beginFrame(0);
  placeFlight(airborne);
  flightCalls = 0;
  flightLayout.settleAll();
  expect(flightCalls).toBe(1);
  airborne.transform.y = 0.7;
  flightLayout.beginFrame(Infinity);
  expect('ax' in flightLayout.place(airborne)).toBe(true);
  // A body resting on another must fall when a blast removes that support.
  const lower = { ...pinnedBody, id: 910, transform: { x: 0, y: 0.7, z: 0, yaw: 0 } };
  const upper = { ...pinnedBody, id: 911, transform: { ...lower.transform } };
  const top = { ...pinnedBody, id: 912, transform: { ...lower.transform } };
  const supportBodies = new Map([
    [lower.id, lower],
    [upper.id, upper],
    [top.id, top],
  ]);
  const supportWorld = {
    ...pinnedWorld,
    systems: { ...pinnedWorld.systems, districts: { districts: [], supportBelow: () => 0 } },
    districts: { districts: [], supportBelow: () => 0 },
    entities: { revision: 0, get: (id: number) => supportBodies.get(id), *iterate() {} },
  } as unknown as SimWorld;
  const supportLayout = new CorpseLayout(supportWorld);
  supportLayout.beginFrame(Infinity);
  supportLayout.place(lower);
  expect(supportLayout.place(upper).y).toBeCloseTo(0.22);
  expect(supportLayout.place(top).y).toBeCloseTo(0.44);
  // Suspend a search on the old support before it gets thrown away.
  upper.transform.x = 0.1;
  let searchClock = 0;
  const searchNow = vi.spyOn(performance, 'now').mockImplementation(() => searchClock++);
  try {
    supportLayout.beginFrame(0.5);
    supportLayout.place(upper);
  } finally {
    searchNow.mockRestore();
  }
  lower.corpseThrown = true;
  lower.corpseBlast = { delay: 0, x: 0, y: 2, z: 0 };
  supportLayout.beginFrame(Infinity);
  supportLayout.place(lower);
  expect(supportLayout.place(upper).y).toBe(0);
  expect(supportLayout.place(top).y).toBeCloseTo(0.22);
  upper.transform.x = 10;
  supportLayout.place(upper);
  expect(supportLayout.place(top).y).toBe(0);
  expect(supportLayout.audit().count).toBe(2);
  const baked = bakeInfected(createSkinnedCrowdFixture());
  packCrowdParts(baked.geometry);
  const pool = new StaticCorpses(),
    material = new MeshLambertNodeMaterial(),
    records = new Map<number, EntitySnapshot>();
  try {
    for (let id = 1; id <= 260; id++) {
      const e = { id, corpse: true } as EntitySnapshot;
      records.set(id, e);
      pool.place(
        e,
        'runner',
        baked.geometry,
        material,
        baked.clip,
        deathFrame(),
        new Matrix4().makeTranslation(id * 0.01, 0, 0),
        new Color('white'),
        [0, 0, 0],
      );
    }
    pool.begin(id => records.get(id));
    expect(pool.snapshot().instances).toBe(260);
    for (const child of pool.children) {
      const mesh = child as InstancedMesh,
        local = mesh.geometry.boundingSphere!,
        matrix = new Matrix4();
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix);
        expect(mesh.boundingSphere!.center.distanceTo(local.center.clone().applyMatrix4(matrix)) + local.radius).toBeLessThanOrEqual(
          mesh.boundingSphere!.radius + 1e-5,
        );
      }
    }
    // A prewarmed record may already belong to a different actor by the next frame.
    const reused = records.get(1)!;
    records.delete(1);
    Object.assign(reused, { id: 999, corpse: false });
    pool.begin(id => id === reused.id ? reused : records.get(id));
    expect(pool.snapshot().instances).toBe(259);
    expect(pool.drawn().some(body => body.id === reused.id)).toBe(false);
    const warmedPages = [...pool.children];
    for (let restore = 0; restore < 3; restore++) {
      for (const [id, e] of records) records.set(id, { ...e });
      pool.begin(id => records.get(id));
      for (const [id, e] of records)
        pool.place(
          e,
          'runner',
          baked.geometry,
          material,
          baked.clip,
          deathFrame(),
          new Matrix4().makeTranslation(id * 0.01, 0, 0),
          new Color('white'),
          [0, 0, 0],
        );
      expect(pool.snapshot().instances).toBe(259);
      expect(pool.children).toEqual(warmedPages);
    }
  } finally {
    pool.dispose();
  }

  const culled = new StaticCorpses(),
    live = new Map<number, EntitySnapshot>();
  const add = (id: number, x: number, tint: string) => {
    const e = { id, corpse: true, transform: { x, y: 0.7, z: 0 } } as EntitySnapshot;
    live.set(id, e);
    culled.place(e, 'runner', baked.geometry, material, baked.clip, 0, new Matrix4().makeTranslation(x, 0, 0), new Color(tint), [
      id / 10,
      0,
      0,
    ]);
  };
  add(2, 9.5, '#3070b0');
  add(1, 0, '#e03020');
  const page = culled.children[0] as InstancedMesh,
    initial = culled.drawn().sort((p, q) => p.id - q.id);
  const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 30),
    frustum = new Frustum();
  const aim = (x: number) => {
    camera.position.set(x, 10, 0);
    camera.lookAt(x, 0, 0);
    camera.updateMatrixWorld(true);
    frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    culled.begin(id => live.get(id));
    culled.cull?.(frustum);
    (page.onAfterRender as () => void)();
  };
  try {
    aim(0);
    expect(page.count).toBe(1);
    expect(culled.snapshot().instances).toBe(2);
    expect(page.geometry.getAttribute('_variant').getX(0) % 2).toBeCloseTo(new Color('#e03020').r);
    aim(9.5);
    expect(
      culled
        .snapshot()
        .figures.filter(f => f.drawn)
        .map(f => f.id),
    ).toEqual([2]);
    expect(page.geometry.getAttribute('_variant').getX(0) % 2).toBeCloseTo(new Color('#3070b0').r);
    expect(culled.drawn().sort((p, q) => p.id - q.id)).toEqual(initial);
  } finally {
    culled.dispose();
  }

  const source = baked.geometry.getAttribute('normal'),
    padded = new Float32Array(source.count * 4);
  for (let i = 0; i < source.count; i++) {
    padded[i * 4] = source.getX(i);
    padded[i * 4 + 1] = source.getY(i);
    padded[i * 4 + 2] = source.getZ(i);
  }
  const paddedGeometry = baked.geometry.clone();
  paddedGeometry.setAttribute('normal', new BufferAttribute(padded, 4));
  const expected = new Float32Array(source.count * 3),
    matrix = new Matrix4(),
    point = new Vector3(),
    parts = baked.geometry.getAttribute('_parts');
  for (let i = 0; i < source.count; i++) {
    matrix.fromArray(baked.clip.matrices, parts.getX(i) * 16);
    point
      .set(source.getX(i), source.getY(i), source.getZ(i))
      .transformDirection(matrix)
      .toArray(expected, i * 3);
  }
  const frozen = new StaticCorpses();
  try {
    frozen.place(
      { id: 1 } as EntitySnapshot,
      'runner',
      paddedGeometry,
      material,
      baked.clip,
      0,
      new Matrix4(),
      new Color('white'),
      [0, 0, 0],
    );
    const normal = (frozen.children[0] as InstancedMesh).geometry.getAttribute('normal');
    expect(normal.itemSize).toBe(3);
    expect(Float32Array.from({ length: normal.count * 3 }, (_, i) => normal.getComponent(Math.floor(i / 3), i % 3))).toEqual(expected);
  } finally {
    frozen.dispose();
    baked.geometry.dispose();
    paddedGeometry.dispose();
    material.dispose();
  }
});

test('LOD selection: authored distance bands with hysteresis; game-camera-size crowd figures never take the far silhouette', () => {
  expect([0, 7, 9, 25].map(d => pickLod(d))).toEqual(['lod0', 'lod0', 'lod1', 'lod2']);
  expect(pickLod(9, 'lod0')).toBe('lod0');
  expect(pickLod(10.5, 'lod0')).toBe('lod1');
  expect(pickLod(7, 'lod1')).toBe('lod1');
  expect(pickLod(5.5, 'lod1')).toBe('lod0');
  expect(pickLod(120, 'lod0')).toBe('lod2');
  expect(pickLod(4, 'lod2')).toBe('lod0');
  expect(corpseLod(7.9)).toBe('lod1');
  expect(corpseLod(9, 'lod1')).toBe('lod1');
  expect(corpseLod(10, 'lod1')).toBe('lod2');
  expect(crowdLod(89, 'lod1')).toBe('lod1');
  expect(crowdLod(87, 'lod1')).toBe('lod2');
  expect(crowdLod(103, 'lod2')).toBe('lod2');
  for (const pixels of [105, 160, 300])
    for (const previous of [undefined, 'lod1', 'lod2'] as const) expect(crowdLod(pixels, previous)).toBe('lod1');
  expect(propLod(129)).toBe('lod0');
  expect(propLod(111, 'lod0')).toBe('lod1');
  expect(propLod(145, 'lod1')).toBe('lod0');
  // Per-id view caches: a restore epoch clears them; an owner key makes a reused id with another owner miss.
  let epoch = 0;
  const dropped: number[] = [];
  const cache = new EntityCache<string>(
    () => epoch,
    (_, id) => dropped.push(id),
  );
  cache.set(7, 'medkit', 'pickup.medkit').set(8, 'car');
  expect(cache.get(7, 'pickup.medkit')).toBe('medkit');
  expect(cache.get(7, 'l4-wall')).toBeUndefined();
  expect(dropped).toEqual([7]);
  expect(cache.get(8)).toBe('car');
  epoch++;
  expect(cache.has(8)).toBe(false);
  expect(dropped).toEqual([7, 8]);
  // A set over a value held for another owner releases it; the same owner (or the caller's delete/clear) does not.
  cache.set(9, 'gate', 'l6.service-gate').set(9, 'gate-2', 'l6.service-gate');
  expect(dropped).toEqual([7, 8]);
  cache.set(9, 'crate', 'prop.crates');
  expect(dropped).toEqual([7, 8, 9]);
  // delete and clear first apply a pending epoch: the stale values are released, not silently forgotten.
  cache.set(10, 'wreck');
  epoch++;
  cache.delete(9);
  expect(dropped).toEqual([7, 8, 9, 9, 10]);
  cache.set(11, 'bus');
  epoch++;
  cache.clear();
  expect(dropped).toEqual([7, 8, 9, 9, 10, 11]);
});

test('materials: palette program keys match Three through weather and node changes; uniforms share a render group per material only', () => {
  // A paused redraw must retire a dead source's warning without advancing FX
  // time, while retaining live attacks and a bloater's real death countdown.
  const source = {
    health: { current: 0 },
    transform: { x: 0, z: 0 },
    infected: { state: 'dead', attackId: 7, special: 'charge', until: 30, specialAttack: { stage: 'telegraph' } },
  } as EntitySnapshot;
  const world = {
    tick: 20,
    entities: { get: (id: number) => (id === 2 ? source : undefined) },
    systems: { infected: { active: [] } },
  } as unknown as SimWorld;
  const tells = new Map<number, { sourceId: number; slot: number; kind: string }>();
  const fx = Object.assign(Object.create(Vfx.prototype) as object, {
    world,
    tells,
    time: 0,
    enabled: true,
    featherVeil: null,
    obstruction: { remainingTicks: 0, opacity: 0 },
    telegraphs: { remove: vi.fn() },
    specialStateListeners: [],
    effect: vi.fn(),
  }) as unknown as Vfx;
  Object.assign(fx, {
    services: { telegraphs: new VfxTelegraphs(fx as unknown as VfxState, { effect: fx.effect.bind(fx) } as VfxServices) },
  });
  tells.set(7, { sourceId: 2, slot: 0, kind: 'charge' });
  fx.updateSpecialState();
  expect(tells.size).toBe(0);
  expect(fx.time).toBe(0);
  source.health.current = 1;
  source.infected!.state = 'attack';
  tells.set(7, { sourceId: 2, slot: 0, kind: 'charge' });
  fx.updateSpecialState();
  expect(tells.size).toBe(1);
  source.health.current = 0;
  source.infected!.state = 'dead';
  source.infected!.special = 'explode';
  tells.set(7, { sourceId: 2, slot: 0, kind: 'bloated' });
  fx.updateSpecialState();
  expect(tells.size).toBe(1);
  world.tick = 31;
  fx.updateSpecialState();
  expect(tells.size).toBe(0);
  const lighting = new Lighting(new Scene()),
    materials = new Materials(lighting);
  try {
    const material = materials.get('sidewalk'),
      reference = MeshLambertNodeMaterial.prototype.customProgramCacheKey;
    const check = () => expect(material.customProgramCacheKey()).toBe(reference.call(material));
    check();
    material.fade.value = 0.3;
    check();
    material.setWeatherMode(weatherMaterialFlags.fog | weatherMaterialFlags.wet);
    check();
    material.positionNode = vec3(1, 2, 3);
    check();
    material.positionNode = null;
    check();
    Object.defineProperty(material, 'extraNode', { value: float(0.5), configurable: true });
    check();
    const copy = material.frozenCopy();
    expect(copy.customProgramCacheKey()).toBe(reference.call(copy));
    copy.dispose();
    const first = materials.get('asphalt'),
      second = materials.get('grass'),
      group = first.fade.groupNode;
    expect(group.shared).toBe(true);
    expect(group.updateType).toBe('render');
    for (const node of [first.emissivePower, first.hitFlash, first.figureRim]) expect(node.groupNode).toBe(group);
    expect(second.fade.groupNode).not.toBe(group);
    first.fade.value = 0.2;
    expect(second.fade.value).toBe(1);
    // Q-227/Q-228: L10 lamps keep the same light list and shadow filters through promotion.
    // r27-l9apc: so does L9, where the APC headlight dying at the durability floor rebuilt ~110 programs (5.4 s frame).
    for (const preset of ['moonlit-crossing', 'night-run'] as const) {
      lighting.set(preset);
      const filters = [lighting.sun.shadow, lighting.spot.shadow].map(
        shadow => (shadow as typeof shadow & { filterNode: unknown }).filterNode,
      );
      expect(filters.every(Boolean)).toBe(true);
      for (const spot of [false, true, false])
        lighting.withShadowSource(spot, () => {
          expect(lighting.sun.visible && lighting.spot.visible).toBe(true);
          expect(lighting.sun.shadow.autoUpdate).toBe(!spot);
          expect(lighting.spot.shadow.autoUpdate).toBe(spot);
          expect(lighting.sun.shadow.intensity).toBe(Number(!spot));
          expect(lighting.spot.shadow.intensity).toBe(Number(spot));
          expect(
            [lighting.sun.shadow, lighting.spot.shadow].map(shadow => (shadow as typeof shadow & { filterNode: unknown }).filterNode),
          ).toEqual(filters);
        });
    }
    lighting.set('night');
    lighting.field.strength.value = 1;
    const focus = { x: 4, y: 0, z: -2 };
    lighting.setHeroLight(
      {
        x: 0,
        z: 0,
        id: 'moving-headlight',
        y: 5,
        radius: 6,
        aimX: 0,
        aimZ: 0,
        stretch: 1,
        r: 1,
        g: 1,
        b: 1,
        flicker: 0,
        strobe: false,
        seed: 0,
        on: true,
        hero: true,
      },
      focus,
      3,
    );
    expect(lighting.spot.target.position.toArray()).toEqual([focus.x, focus.y, focus.z]);
    expect(lighting.spot.angle).toBeCloseTo(Math.atan2(6, Math.hypot(4, 5, 2)));
    expect(lighting.spot.distance).toBeGreaterThan(10);
    const moving = {
      x: 1,
      z: 0,
      id: 'moving-headlight',
      y: 5,
      radius: 6,
      aimX: 0,
      aimZ: 0,
      stretch: 1,
      r: 1,
      g: 1,
      b: 1,
      flicker: 0 as const,
      strobe: false,
      seed: 0,
      on: true,
      hero: true,
    };
    lighting.setHeroLight(moving, focus, 3.3);
    expect(lighting.spot.position.x).toBeCloseTo(1);
    expect(lighting.getState().promotionChanges).toBe(1);
    // A brighter overlapping lamp replaces a weaker one while still inside its
    // pool. Fade through zero before changing direction: only one map refreshes.
    const brighter = { ...moving, id: 'brighter', x: 8, z: -4, r: 8, g: 8, b: 8 };
    lighting.setHeroLight(moving, focus, 10);
    for (const [time, fade] of [
      [10, 1],
      [10.5, 0.5],
      [11, 0],
      [11.5, 0.5],
      [12, 1],
    ]) {
      lighting.setHeroLight(brighter, focus, time);
      expect(lighting.getState().heroLight).toBe('brighter');
      expect(lighting.spot.shadow.intensity).toBeCloseTo(fade);
      expect(Number(lighting.sun.shadow.autoUpdate) + Number(lighting.spot.shadow.autoUpdate)).toBe(1);
      if (time < 11) expect(lighting.spot.position.x).toBe(1);
    }
    expect(lighting.spot.position.x).toBe(8);
    expect(lighting.getState().promotionChanges).toBe(2);
    lighting.setHeroLight(null, focus, 14);
    lighting.setHeroLight(null, focus, 16);
    expect(lighting.sun.shadow.intensity).toBe(1);
    expect(lighting.spot.shadow.intensity).toBe(0);
    expect(lighting.sun.shadow.autoUpdate).toBe(true);
    expect(lighting.getState().fieldShadow).toBe(0);
    // Moon/local handoffs and power loss share the same promotion cooldown.
    lighting.setHeroLight(brighter, focus, 17.9);
    expect(lighting.getState().heroLight).toBeNull();
    lighting.setHeroLight(brighter, focus, 18);
    lighting.setHeroLight(brighter, focus, 20);
    expect(lighting.spot.shadow.intensity).toBe(1);
    const changes = lighting.getState().promotionChanges;
    brighter.on = false;
    lighting.setHeroLight(moving, focus, 20.5);
    expect(lighting.getState().promotionChanges).toBe(changes);
    expect(lighting.spot.shadow.intensity, 'a lamp that went out takes its shadows along within a second').toBeCloseTo(0.5);
    lighting.setHeroLight(moving, focus, 21.5);
    expect(lighting.spot.shadow.intensity).toBe(0);
    lighting.setHeroLight(moving, focus, 22);
    expect(lighting.getState().promotionChanges).toBe(changes + 1);
    // Subway headlamps keep their forward target; the low underground tier
    // still has no spot shadow, while outdoor L6 practicals retain theirs.
    lighting.set('subway');
    lighting.setQuality('low');
    const headlamp = { ...moving, id: 'headlamp', x: focus.x, z: focus.z, y: 1, aimX: 6 };
    lighting.setHeroLight(headlamp, focus, 0);
    expect(lighting.spot.target.position.x).toBe(focus.x + 6);
    expect(lighting.spot.shadow.intensity).toBe(0);
    lighting.set('city-night');
    lighting.setHeroLight(moving, focus, 0);
    expect(lighting.spot.shadow.intensity).toBe(1);
    const field = new LightField();
    try {
      field.strength.value = 1;
      field.push(moving);
      expect(field.heroAt(focus.x, focus.z)).toBe(moving);
      const drivingHeadlight = {
        ...moving,
        id: 'vehicle-3-light:headL',
        drivenHeadlight: true,
        x: 0,
        z: 0,
        aimX: 6,
        radius: 3,
        stretch: 3,
      };
      field.push(drivingHeadlight);
      expect(field.heroStrength(drivingHeadlight, 15, 0)).toBe(0);
      expect(field.heroAt(15, 0)).toBe(drivingHeadlight);
      drivingHeadlight.on = false;
      expect(field.heroAt(15, 0)).toBeNull();
      drivingHeadlight.on = true;
      const beam = { ...moving, x: 0, z: 0, aimX: 6, radius: 3, stretch: 3 };
      expect(field.heroStrength(beam, 0, 0)).toBeGreaterThan(0.02);
      expect(field.heroStrength({ ...beam, stretch: 1 }, 0, 0)).toBe(0);
      const blocked = {
        ...moving,
        visibility: [
          [moving.x, moving.z],
          ...Array.from({ length: 65 }, (_, i) => [
            moving.x + Math.cos((i / 64) * Math.PI * 2),
            moving.z + Math.sin((i / 64) * Math.PI * 2),
          ]),
        ] as [number, number][],
      };
      expect(field.heroStrength(blocked, focus.x, focus.z)).toBe(0);
      const terrace = { x: focus.x + 0.25, z: focus.z, groundY: 3.6 };
      const fire = field.addTransient(terrace, '#ffbb55', 10, 4, 10, true);
      const pool = field.heroAt(focus.x, focus.z);
      expect(pool?.id).toMatch(/^transient-/);
      lighting.setHeroLight(pool, focus, 2);
      lighting.setHeroLight(pool, focus, 6);
      expect(lighting.spot.position.y).toBeGreaterThan(terrace.groundY);
      expect(lighting.spot.target.position.toArray()).toEqual([terrace.x, terrace.groundY, terrace.z]);
      fire.remove();
      expect(field.heroAt(focus.x, focus.z)).toBe(moving);
    } finally {
      field.dispose();
    }
  } finally {
    materials.dispose();
    lighting.dispose();
  }
});

// QA 2026-12-31: the gorilla yard went from bright to dark with hard stripes within 0.3 s, four times in 25 s.
test('no lamp that takes over the shadows changes the light within a second, and none is back within three', () => {
  const lighting = new Lighting(new Scene());
  const lamp = (id: string, x: number): FieldLight => ({ x, z: 0, id, y: 3, radius: 9, aimX: 0, aimZ: 0, stretch: 1, r: 1, g: 1, b: 1, flicker: 0, strobe: false, seed: 0, on: true, hero: true });
  const lamps = [lamp('west', -6), lamp('east', 6)];
  try {
    lighting.set('night');
    lighting.field.strength.value = 1;
    lighting.field.setStatic(lamps);
    let shown = '',
      shownAt = -10,
      before = [0, 0],
      changes = 0;
    for (let tick = 0; tick < 60 * 60; tick++) {
      const time = tick / 60,
        focus = { x: 9 * Math.sin(time * 1.7), y: 0, z: 0 };
      if (tick === 1800) lamps[0].on = false;
      if (tick === 2100) lamps[0].on = true;
      lighting.setHeroLight(lighting.field.heroAt(focus.x, focus.z), focus, time);
      const now = [lighting.sun.shadow.intensity, lighting.spot.shadow.intensity];
      if (tick) for (const i of [0, 1]) expect(Math.abs(now[i] - before[i])).toBeLessThan(1.01 / 60);
      before = now;
      const source = lighting.spot.shadow.intensity > 0 ? String(lighting.spot.position.x) : shown;
      if (source === shown) continue;
      expect(time - shownAt).toBeGreaterThan(3);
      shown = source;
      shownAt = time;
      changes++;
    }
    expect(changes).toBeGreaterThan(3);
  } finally {
    lighting.dispose();
  }
});

// l4-hitch (PO 12-17 "Game is hanging"): L4 raises clear-afternoon's practical field to night strength after the line break;
// each sun/spot handoff swapped the light list and rebuilt ~100 programs (200-470 ms frames on WebGPU, up to 1.8 s on WebGL2).
test('promoted practicals never change the light list: stable presets keep it, others freeze it after the first promotion', () => {
  const lighting = new Lighting(new Scene());
  const lights = () => [lighting.sun.visible, lighting.spot.visible];
  const lamp: FieldLight = { x: 0, z: 0, id: 'fire', y: 3, radius: 6, aimX: 0, aimZ: 0, stretch: 1, r: 1, g: 1, b: 1, flicker: 0, strobe: false, seed: 0, on: true, hero: true };
  const focus = { x: 1, y: 0, z: 1 };
  try {
    for (const preset of ['clear-afternoon', 'night', 'morning'] as const) {
      lighting.set(preset);
      lighting.field.strength.value = 0.5;
      const stable = preset !== 'morning';
      const before = lights();
      if (stable) expect(before).toEqual([true, true]);
      let time = 1;
      for (const light of [lamp, null, lamp, null]) {
        lighting.setHeroLight(light, focus, time);
        lighting.setHeroLight(light, focus, (time += 2));
        time += 2;
        expect(lights()).toEqual([true, true]);
        expect(lighting.getState().stableLights).toBe(true);
        // Only one shadow map refreshes and the handed-back source carries no light.
        expect(Number(lighting.sun.shadow.autoUpdate) + Number(lighting.spot.shadow.autoUpdate)).toBe(1);
        if (!light) expect(lighting.spot.intensity).toBe(0);
      }
      if (!stable) expect(before).toEqual([true, false]);
    }
  } finally {
    lighting.dispose();
  }
});

test('warm pipelines wait for program linking before drawing', checkWarmPipelineDraws, 60_000);

test('texture route: lossless 256-byte-aligned float uploads; cold WebGPU atlases map, warm ones reuse Three, ranges write rows', async () => {
  let bytes = new ArrayBuffer(0);
  const buffer = { getMappedRange: () => bytes, unmap: vi.fn(), destroy: vi.fn() };
  const command = {},
    encoder = { copyBufferToTexture: vi.fn(), finish: () => command };
  const gpu = {
    createBuffer: vi.fn(({ size }: { size: number }) => {
      bytes = new ArrayBuffer(size);
      return buffer;
    }),
    createCommandEncoder: vi.fn(() => encoder),
    queue: { submit: vi.fn() },
  };
  const width = 76,
    backing = Float32Array.from({ length: width * 8 + 4 }, (_, i) => i * 0.12345),
    pixels = backing.subarray(4);
  uploadFloatTexture(gpu, {}, pixels, width, 2);
  const stride = Math.ceil((width * 16) / 256) * 256,
    source = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    mapped = new Uint8Array(bytes);
  for (let row = 0; row < 2; row++)
    expect(mapped.slice(row * stride, row * stride + width * 16)).toEqual(source.slice(row * width * 16, (row + 1) * width * 16));
  expect(buffer.unmap.mock.invocationCallOrder[0]).toBeLessThan(encoder.copyBufferToTexture.mock.invocationCallOrder[0]);

  gpu.queue.submit.mockClear();
  const original = vi.fn(),
    write = vi.fn(),
    data = { texture: {}, glTextureType: 0, glFormat: 0, glType: 0 };
  const backend = {
    ...gpu,
    device: { ...gpu, queue: { ...gpu.queue, writeTexture: write } } as FloatUploadDevice,
    get: () => data,
    updateTexture: original,
  };
  const texture = new DataTexture(new Float32Array(128), 4, 8, RGBAFormat, FloatType);
  installTextureRanges(backend);
  backend.updateTexture(texture, {});
  expect(original).not.toHaveBeenCalled();
  expect(gpu.queue.submit).toHaveBeenCalledOnce();
  backend.updateTexture(texture, {});
  expect(original).toHaveBeenCalledOnce();
  texture.addUpdateRange(96, 32);
  backend.updateTexture(texture, {});
  expect(write).toHaveBeenCalledOnce();
  texture.dispose();
});

test('switching equal-version colour and pose textures refreshes the GPU binding, including cloned render bindings', () => {
  const a = new DataTexture(),
    b = new DataTexture();
  a.needsUpdate = b.needsUpdate = true;
  expect(a.version).toBe(b.version);
  let value = b;
  const binding = {
    isSampledTexture: true,
    texture: a,
    generation: a.version as number | undefined,
    update() {
      const changed = this.texture !== value;
      this.texture = value;
      return changed;
    },
  };
  const manager = { _createBindings: vi.fn() };
  installTextureBindingIdentity(manager);
  manager._createBindings([{ bindings: [binding] }]);
  expect(binding.update()).toBe(true);
  expect(binding.generation).toBeUndefined();
  binding.generation = b.version;
  expect(binding.update()).toBe(false);
  expect(binding.generation).toBe(b.version);
  const clone = { ...binding };
  manager._createBindings([{ bindings: [clone] }]);
  value = a;
  expect(clone.update()).toBe(true);
  expect(clone.generation).toBeUndefined();
  expect(binding.texture).toBe(b);
  expect(binding.generation).toBe(b.version);
  a.dispose();
  b.dispose();
});

/** The node phases of one draw, in the order of Three's Renderer. TextureNode.setup clears updateType while it builds. */
function drawNodes(frame: NodeFrame, object: Mesh, nodes: TextureNode[]): void {
  frame.object = object;
  for (const node of nodes) node.updateType = NodeUpdateType.NONE;
  for (const node of nodes) if (node.updateBeforeType !== NodeUpdateType.NONE) frame.updateBeforeNode(node);
  frame.object = object;
  for (const node of nodes) if (node.updateType !== NodeUpdateType.NONE) frame.updateNode(node);
}
function checkCivilianShaderBindings(): void {
  const shading = new Materials(new Lighting(new Scene())),
    pose = new DataTexture(),
    a = new DataTexture(),
    b = new DataTexture();
  const one = civilianMaterial(shading, false, pose, { bindRow: 0, atlas: a });
  const fitted = civilianMaterial(shading, false, pose, { bindRow: 0, atlas: a, sculpted: true });
  const secondFitted = civilianMaterial(shading, false, pose, { bindRow: 0, atlas: b, sculpted: true });
  expect(fitted.material).not.toBe(one.material);
  expect(fitted.material.customProgramCacheKey()).toBe(secondFitted.material.customProgramCacheKey());
  fitted.release();
  secondFitted.release();
  const same = civilianMaterial(shading, false, pose, { bindRow: 0, atlas: a });
  const other = civilianMaterial(shading, false, pose, { bindRow: 0, atlas: b });
  expect(one.material).toBe(same.material);
  expect(one.material).not.toBe(other.material);
  expect(one.material.customProgramCacheKey()).toBe(same.material.customProgramCacheKey());
  expect(one.material.customProgramCacheKey()).toBe(other.material.customProgramCacheKey());
  const nightMaterial = one.material as PaletteMaterial;
  expect(nightMaterial.figureFill.value, 'human civilians retain a restrained night figure fill').toBe(2);
  expect(nightMaterial.figureFillNeutral.value).toBe(1);
  const flipped = b.clone();
  flipped.flipY = !b.flipY;
  const differentLayout = civilianMaterial(shading, false, pose, { bindRow: 0, atlas: flipped });
  expect(differentLayout.material.customProgramCacheKey()).not.toBe(one.material.customProgramCacheKey());
  const filtered = pose.clone();
  filtered.minFilter = filtered.magFilter = LinearFilter;
  const filteredPose = civilianMaterial(shading, false, filtered, { bindRow: 0, atlas: a });
  expect(filteredPose.material.customProgramCacheKey()).not.toBe(one.material.customProgramCacheKey());
  filteredPose.release();
  filtered.dispose();
  const atlas = crowdTextureForDraw(new TextureNode(a)),
    poses = crowdTextureForDraw(new TextureNode(pose), true);
  const first = new Mesh(new BoxGeometry(), one.material),
    second = new Mesh(new BoxGeometry(), other.material);
  const otherPose = new DataTexture();
  crowdSurfaceBindings.set(first.geometry, { bind() {}, textures: [a], pose });
  crowdSurfaceBindings.set(second.geometry, { bind() {}, textures: [b], pose: otherPose });
  const baked = bakeInfected(createSkinnedCrowdFixture());
  packCrowdParts(baked.geometry);
  const bodyA = baked.geometry,
    bodyB = baked.geometry.clone(),
    pools = [new StaticCorpses(), new StaticCorpses()];
  crowdSurfaceBindings.set(bodyA, { bind() {}, textures: [a], pose });
  crowdSurfaceBindings.set(bodyB, { bind() {}, textures: [b], pose: otherPose });
  const corpseA = pools[0].prepare('a', bodyA, one.material, baked.clip, deathFrame());
  const corpseB = pools[1].prepare('b', bodyB, other.material, baked.clip, deathFrame());
  const frozenA = corpseA.material as PaletteMaterial,
    frozenB = corpseB.material as PaletteMaterial;
  expect(frozenA).not.toBe(frozenB);
  expect(frozenA.outputNode).not.toBe(one.material.outputNode);
  for (const mode of [0, 1, 0]) {
    frozenA.setWeatherMode(mode);
    frozenB.setWeatherMode(mode);
    expect(frozenA.outputNode).toBe(frozenB.outputNode);
    expect(frozenA.customProgramCacheKey()).toBe(frozenB.customProgramCacheKey());
  }
  const otherFrozen = (differentLayout.material as PaletteMaterial).frozenCopy(true);
  expect(otherFrozen.outputNode).not.toBe(frozenA.outputNode);
  otherFrozen.dispose();
  const frame = new NodeFrame();
  for (const object of [first, second, corpseA, corpseB, corpseA]) {
    drawNodes(frame, object, [atlas, poses]);
    const usesA = object === first || object === corpseA;
    expect(atlas.value).toBe(usesA ? a : b);
    expect(poses.value).toBe(usesA ? pose : otherPose);
  }
  // The first lit draw of a frame renders the shadow maps between its own two phases. Their last figure must not leave
  // its poses behind: a figure without a row in them is not drawn at all.
  const shadows = new TextureNode(a);
  shadows.updateBeforeType = NodeUpdateType.RENDER;
  const shadowMap = vi.fn(() => {
    drawNodes(new NodeFrame(), second, [atlas, poses]);
    return undefined;
  });
  shadows.updateBefore = shadowMap;
  frame.renderId = 1;
  drawNodes(frame, first, [atlas, poses, shadows]);
  expect(shadowMap).toHaveBeenCalledOnce();
  expect(atlas.value).toBe(a);
  expect(poses.value).toBe(pose);
  pools.forEach(pool => pool.dispose());
  bodyA.dispose();
  bodyB.dispose();
  first.geometry.dispose();
  second.geometry.dispose();
  const disposed = vi.fn();
  one.material.addEventListener('dispose', disposed);
  one.release();
  expect(disposed).not.toHaveBeenCalled();
  same.release();
  expect(disposed).toHaveBeenCalledOnce();
  other.release();
  differentLayout.release();
  shading.dispose();
  for (const texture of [pose, otherPose, a, b, flipped]) texture.dispose();
}

// Soldiers and armed civilians in L3/L4 share the courier's real gun contracts.
test('civilian materials share one program per shading key', checkCivilianShaderBindings, 60_000);

test('crowd long guns use asset grip/muzzle sockets and the courier support-hand offsets', async () => {
  const props = new RoutineProps();
  let release!: () => void;
  const downloaded = new Promise<void>(resolve => {
    release = resolve;
  });
  const loadAsset = vi.fn(async (id: string) => {
    await downloaded;
    const model = new Group();
    model.name = id;
    const material = new MeshLambertNodeMaterial({ color: '#789abc' });
    model.add(new Mesh(new BoxGeometry(0.8, 0.1, 0.05), material));
    const grip = new Object3D();
    grip.name = 'grip';
    grip.position.set(-0.2, -0.1, 0);
    model.add(grip);
    const muzzle = new Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.4, 0, 0);
    model.add(muzzle);
    return model;
  });
  const loading = props.init({ loadAsset });
  expect(loadAsset.mock.calls).toHaveLength(5);
  release();
  await loading;
  for (const [prop, asset] of [
    ['rifle', 'wpn.assault-rifle'],
    ['hmg', 'wpn.machine-gun'],
    ['hunting-rifle', 'wpn.hunting-rifle'],
    ['shotgun', 'wpn.shotgun'],
  ]) {
    const hold = longGunHolds[asset],
      crowd = crowdGunHolds[prop];
    expect(crowd.support).toEqual([-hold.support[2], hold.support[1], hold.support[0]]);
    props.begin();
    props.held(
      prop === 'hmg' ? 'rifle' : (prop as 'rifle' | 'hunting-rifle' | 'shotgun'),
      new Matrix4().makeTranslation(2, 3, 4),
      7,
      undefined,
      0.07,
      prop === 'hmg',
    );
    const muzzle = props.muzzles.get(7)!;
    expect(muzzle.x).toBeCloseTo(2);
    expect(muzzle.y).toBeCloseTo(3 + 0.1 * hold.scale);
    expect(muzzle.z).toBeCloseTo(4 + 0.6 * hold.scale);
    expect(props.guns[0].geometry.getAttribute('color').getY(0)).toBeGreaterThan(0);
    expect(props.guns[0].geometry.boundingBox!.max.z).toBeCloseTo(0.6 * hold.scale);
  }
  props.dispose();
});

function checkCourierLocator(): void {
  const camera = { x: 0, y: 5, z: 10 },
    courier = { x: 0, y: 0.7, z: 0 };
  const blocker = {
    id: 2,
    archetype: 'infected.alpha',
    infected: {},
    health: { current: 100 },
    transform: { x: 0, y: 0.7, z: 2 },
  } as unknown as EntitySnapshot;
  expect(bodiesOccludeCourier(camera, courier, [blocker])).toBe(true);
  expect(bodiesOccludeCourier(camera, courier, [{ ...blocker, transform: { ...blocker.transform, x: 6 } }])).toBe(false);
  expect(bodiesOccludeCourier(camera, courier, [{ ...blocker, transform: { ...blocker.transform, z: -6 } }])).toBe(false);
  expect(bodiesOccludeCourier(camera, courier, [{ ...blocker, hidden: true }])).toBe(false);
  expect(bodiesOccludeCourier(camera, courier, [{ ...blocker, health: { current: 0, max: 100 } }])).toBe(false);

  expect(courierPinWanted(true, true, true, true)).toBe(true);
  expect(courierPinWanted(true, true, true, false)).toBe(false); // calm frame
  expect(courierPinWanted(false, true, true, true)).toBe(false); // riding
  expect(courierPinWanted(true, false, true, true)).toBe(false); // hidden
  expect(courierPinWanted(true, true, false, true)).toBe(false); // story shot
  const mega = {
    id: 4,
    infected: { pursuit: true },
    hidden: false,
    health: { current: 100 },
    transform: { x: 0, y: 4.65, z: 5 },
  } as unknown as EntitySnapshot;
  expect(megaOccludesCourier({ x: 0, y: 10, z: 10 }, { x: 0, y: 0.7, z: 0 }, [mega])).toBe(true);
  mega.transform.x = 6;
  expect(megaOccludesCourier({ x: 0, y: 10, z: 10 }, { x: 0, y: 0.7, z: 0 }, [mega])).toBe(false);
  mega.transform.x = 0;
  mega.transform.z = -4;
  expect(megaOccludesCourier({ x: 0, y: 10, z: 10 }, { x: 0, y: 0.7, z: 0 }, [mega])).toBe(false);
}

test('vehicle telegraphs expire on their simulation deadline and can be cancelled', () => {
  const source = { vehicle: {}, health: { current: 1 }, transform: { x: 0, z: 0 } } as EntitySnapshot;
  const world = { tick: 100, entities: { get: () => source } } as unknown as SimWorld;
  const tells = new Map<number, { sourceId: number; slot: number; kind: string; endTick: number }>();
  const remove = vi.fn();
  const state = { world, tells, telegraphs: { remove } } as unknown as VfxState;
  const telegraphs = new VfxTelegraphs(state, {} as VfxServices);
  tells.set(1, { sourceId: 7, slot: 2, kind: 'charge', endTick: 190 });
  world.tick = 189; telegraphs.retireTells();
  expect(tells.has(1)).toBe(true);
  world.tick = 190; telegraphs.retireTells();
  expect(tells.has(1)).toBe(false);
  tells.set(2, { sourceId: 7, slot: 3, kind: 'charge', endTick: 280 });
  telegraphs.cancelFrom(7);
  expect(tells.has(2)).toBe(false);
  expect(remove).toHaveBeenCalledTimes(2);
});

test('crowd background batch budget limits only planned requests', async () => {
  for (const [budget, expected] of [[0, []], [1, ['lod0']], [3, ['lod0', 'lod1', 'lod2']], [Infinity, ['lod0', 'lod1', 'lod2', 'lod1']]] as const) {
    const requestBatch = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
    const level = { presentation: { config: { crowd: { backgroundBatchBudget: budget } } } };
    const crowd = Object.assign(Object.create(CrowdView.prototype) as object, {
      world: { scenario: 'L7', level, systems: { missions: {} } }, streaming: false, disposed: false,
      plannedLods: new Map([['a', ['lod0', 'lod1']], ['b', ['lod2', 'lod1']]]),
      definitions: new Map([['a', { id: 'a' }], ['b', { id: 'b' }]]), requestBatch,
    }) as unknown as CrowdView;
    crowd.startStreaming();
    await (crowd as unknown as { streamingReady: Promise<void> }).streamingReady;
    expect(requestBatch.mock.calls.map(([, lod]) => lod)).toEqual(expected);
  }
});

test('survivor hero budget counts distinct models without limiting ordinary model loads', () => {
  const people = ['npc.a', 'npc.a', 'npc.b', 'npc.c'].map(model => ({ civilian: { model, survivor: {} } }));
  for (const [budget, expected] of [[0, []], [1, ['npc.a']], [2, ['npc.a', 'npc.b']], [Infinity, ['npc.a', 'npc.b', 'npc.c']]] as const) {
    const loadHero = vi.fn(), loadModel = vi.fn();
    const level = { presentation: { config: { crowd: { survivorHeroModelBudget: budget } } } };
    const crowd = Object.assign(Object.create(CivilianCrowd.prototype) as object, {
      world: { level, entities: { iterate: () => people } }, known: new Set(), loadHero, loadModel,
    }) as unknown as { discover(): void };
    crowd.discover();
    expect([...new Set(loadHero.mock.calls.map(([model]) => model))]).toEqual(expected);
    expect(loadModel).toHaveBeenCalledTimes(4);
  }
});

test('low merged shadow budget limits casters and restores their authored settings on high', () => {
  for (const [budget, expected] of [[0, 0], [1, 1], [2, 2], [Infinity, 3]] as const) {
    const meshes = [true, false, true, true].map(castShadow => ({ castShadow, userData: {} }));
    const level = { presentation: { config: { district: { lowMergedShadowBudget: budget } } } };
    const district = Object.assign(Object.create(DistrictView.prototype) as object, {
      world: { level }, low: false, parts: {}, grass: [], foliage: { setQuality: () => {} }, batches: [], mergedLayout: meshes,
    }) as unknown as DistrictView;
    district.setQuality('low');
    expect(meshes.filter(mesh => mesh.castShadow)).toHaveLength(expected);
    district.setQuality('high');
    expect(meshes.map(mesh => mesh.castShadow)).toEqual([true, false, true, true]);
  }
});

test('level-selected held props override routine props but not story props', () => {
  const preferred = new Map<number, 'rifle'>([[7, 'rifle']]);
  const state = { model: 'npc.civilian-man-a', props: { preferred }, world: { entities: { get: () => ({ transform: { x: 0, z: 0 } }) } } };
  const routine = new CivilianRoutine(state as unknown as ConstructorParameters<typeof CivilianRoutine>[0],
    {} as ConstructorParameters<typeof CivilianRoutine>[1]);
  const person = { id: 7, appearance: { handProp: 'coffee' } }, civilian = { state: 'calm', ally: { gun: true, weapon: 'rifle' } };
  const activity = { activity: undefined, performing: false, noticingSeated: false }, clip = { clip: 'idle' };
  const transform = { presented: { x: 0, z: 0 }, frame: 0 };
  const args = [person, civilian, false, activity, clip, transform] as unknown as Parameters<CivilianRoutine['pose']['personProp']>;
  expect(routine.pose.personProp(...args).handProp).toBe('rifle');
  preferred.clear();
  expect(routine.pose.personProp(...args).handProp).toBe('coffee');
  preferred.set(7, 'rifle');
  Object.assign(civilian, { story: { prop: 'phone' } });
  expect(routine.pose.personProp(...args).handProp).toBe('phone');
});

test('conversation routes around level-supplied obstacles', () => {
  const obstacles = new Map<number, readonly { x: number; z: number }[]>();
  const state = { props: { conversationObstacles: obstacles }, conversationPositions: new Map(),
    world: { tick: 60, entities: { get: () => ({ transform: { x: 0, z: 0 } }) },
      systems: { infected: { nav: { clear: () => true, visible: () => true } } } } };
  const routine = new CivilianRoutine(state as unknown as ConstructorParameters<typeof CivilianRoutine>[0],
    {} as ConstructorParameters<typeof CivilianRoutine>[1]);
  const person = { id: 7, transform: { x: 10, z: 0, yaw: 0 } }, cues = { speaking: true, joining: false };
  const step = () => routine.conversationStep(person as never, cues as never,
    { conversation: { x: 10, z: 0, tick: 0, distance: 0, speed: 0, yaw: 0 } });
  expect(step().conversation!.z).toBe(0);
  obstacles.set(7, [{ x: 3, z: 0 }]);
  expect(step().conversation!.z).toBeGreaterThan(0);
});

test('conversation gestures supply both clip and gaze weight for the selected speaker', () => {
  const gestures = new Map<number, { clip: 'npc-gesture'; yaw: number; weight: number }>();
  const state = { props: { talkGestures: gestures }, world: { tick: 100 } };
  const routine = new CivilianRoutine(state as unknown as ConstructorParameters<typeof CivilianRoutine>[0],
    {} as ConstructorParameters<typeof CivilianRoutine>[1]);
  const person = { id: 7, transform: { x: 0, z: 0 }, motion: { speed: 0, moving: false } };
  const civilian = { state: 'calm', knockedUntil: 0, entered: 0 }, cues = { speaking: true, bubbleLine: false, holdsStoryClip: false };
  const args = [person, civilian, cues, { conversationSpeed: 0 }, { workSpeed: 0 }] as unknown as Parameters<CivilianRoutine['personActivity']>;
  expect(routine.personActivity(...args).gesture).toBeUndefined();
  gestures.set(7, { clip: 'npc-gesture', yaw: 0, weight: 0.4 });
  expect(routine.personActivity(...args)).toMatchObject({ conversationClip: 'npc-gesture', gesture: { yaw: 0, weight: 0.4 } });
});

test('submitted conversation participants join only while calm', () => {
  const participants = new Set<number>([7]);
  const state = { props: { conversationParticipants: participants }, world: { level: null, tick: 0, systems: { missions: null } } };
  const routine = new CivilianRoutine(state as unknown as ConstructorParameters<typeof CivilianRoutine>[0],
    {} as ConstructorParameters<typeof CivilianRoutine>[1]);
  const person = { id: 7 } as EntitySnapshot;
  expect(routine.personCues(person, { state: 'calm' } as EntitySnapshot['civilian']).joining).toBe(true);
  expect(routine.personCues(person, { state: 'flee' } as EntitySnapshot['civilian']).joining).toBe(false);
  participants.clear();
  expect(routine.personCues(person, { state: 'calm' } as EntitySnapshot['civilian']).joining).toBe(false);
});

test('submitted spoken story clips retain their animation and start tick', () => {
  const spokenStoryClips = new Map<number, { clip: 'npc-give'; start: number }>([[7, { clip: 'npc-give', start: 17 }]]);
  const state = { props: { spokenStoryClips }, world: { tick: 100,
    level: { presentation: { story: { speaking: () => true } } }, systems: { missions: { state: { subtitle: { until: 200 } } } } } };
  const routine = new CivilianRoutine(state as unknown as ConstructorParameters<typeof CivilianRoutine>[0],
    {} as ConstructorParameters<typeof CivilianRoutine>[1]);
  const person = { id: 7, transform: { x: 0, z: 0 }, motion: { speed: 0, moving: false } } as EntitySnapshot;
  const civilian = { state: 'calm', knockedUntil: 0, entered: 0 } as EntitySnapshot['civilian'];
  const cues = routine.personCues(person, civilian);
  expect(cues).toMatchObject({ holdsStoryClip: true, speaking: false });
  const activity = routine.personActivity(person as Parameters<CivilianRoutine['personActivity']>[0], civilian!, cues,
    { conversationSpeed: 0 } as Parameters<CivilianRoutine['personActivity']>[3], { workSpeed: 0 } as Parameters<CivilianRoutine['personActivity']>[4]);
  expect(activity).toMatchObject({ storyClip: 'npc-give', storyStart: 17, talking: false });
  spokenStoryClips.clear();
  expect(routine.personCues(person, civilian)).toMatchObject({ holdsStoryClip: false, speaking: true });
});

test('off-screen conversation participants start at the first clear submitted point', () => {
  const starts = new Map([[7, [{ x: 2, z: 0 }, { x: 3, z: 1 }]]]);
  const state = { props: { conversationStarts: starts }, conversationPositions: new Map(), visibility: { visible: () => false },
    world: { tick: 20, systems: { infected: { nav: { clear: (x: number) => x !== 2 } } }, entities: { get: () => ({}) } } };
  const routine = new CivilianRoutine(state as unknown as ConstructorParameters<typeof CivilianRoutine>[0],
    {} as ConstructorParameters<typeof CivilianRoutine>[1]);
  const person = { id: 7, transform: { x: 20, z: 0, yaw: 0 } } as EntitySnapshot;
  const cues = { speaking: false, joining: true } as Parameters<CivilianRoutine['conversationStart']>[2];
  const result = routine.conversationStart(person, { state: 'calm' } as EntitySnapshot['civilian'], cues);
  expect(result.conversation).toMatchObject({ x: 3, z: 1, tick: 20 });
});

test('staged actor motion repeats while respecting obstructions and conversations', () => {
  const person = { id: 7, transform: { x: 10, y: 0.7, z: 5, yaw: 0.3 } } as EntitySnapshot;
  const first = workMotion(person, 0), next = workMotion(person, 18 * 60);
  expect(next).toMatchObject({ x: first.x, z: first.z, yaw: first.yaw, speed: first.speed });
  expect(next.distance - first.distance).toBeCloseTo(2);
  let clear = true;
  const state = { props: { stagedMotions: new Map([[person.id, first]]) },
    world: { systems: { infected: { nav: { visible: () => clear } } } } };
  const routine = new CivilianRoutine(state as unknown as ConstructorParameters<typeof CivilianRoutine>[0],
    {} as ConstructorParameters<typeof CivilianRoutine>[1]);
  const c = { state: 'calm' } as EntitySnapshot['civilian'], cues = {} as Parameters<CivilianRoutine['workSpot']>[2];
  const noConversation = { conversation: undefined } as Parameters<CivilianRoutine['workSpot']>[3];
  expect(routine.workSpot(person, c, cues, noConversation)).toMatchObject({ workClear: true, workSpeed: first.speed, drawTransform: { x: first.x } });
  clear = false;
  expect(routine.workSpot(person, c, cues, noConversation)).toMatchObject({ workClear: false, drawTransform: person.transform });
  clear = true;
  const conversation = { conversation: { x: 2, z: 3 } } as Parameters<CivilianRoutine['workSpot']>[3];
  expect(routine.workSpot(person, c, cues, conversation)).toMatchObject({ workClear: false, drawTransform: { x: 2, z: 3 } });
});

test('submitted idle clips override idle story poses without interrupting dialogue or movement', () => {
  const idleClips = new Map<number, 'npc-hug'>([[7, 'npc-hug']]);
  const state = { props: { idleClips }, world: { level: null } };
  const routine = new CivilianRoutine(state as unknown as ConstructorParameters<typeof CivilianRoutine>[0],
    {} as ConstructorParameters<typeof CivilianRoutine>[1]);
  const person = { id: 7 }, civilian = { state: 'calm' }, activity = {
    down: false, rising: false, speed: 0, performing: false, storyClip: 'npc-gesture', talking: false, conversationClip: null,
  };
  const args = [person, civilian, {}, {}, { workClear: false }, activity] as unknown as Parameters<CivilianRoutine['personClip']>;
  expect(routine.personClip(...args).clip).toBe('npc-hug');
  activity.talking = true;
  expect(routine.personClip(...args).clip).toBe('npc-gesture');
  activity.talking = false; activity.speed = 1; Object.assign(activity, { walkClip: 'npc-walk' });
  expect(routine.personClip(...args).clip).toBe('npc-walk');
});

test('crowd membership refresh cadence honors revisions and finite frame budgets', () => {
  for (const [interval, expected] of [[1, 4], [2, 2], [Infinity, 1]] as const) {
    const discover = vi.fn(), entities = { revision: 0, get: () => undefined, iterate: () => [] };
    const level = { presentation: { config: { crowd: { castRefreshFrames: interval } } } };
    const crowd = Object.assign(Object.create(CivilianCrowd.prototype) as object, {
      world: { level, entities, tick: 0 }, figureRevision: -1, framesSinceFigureRefresh: 0, conversationPositions: new Map(),
      footwork: { begin: () => {} }, visibility: { begin: () => {} }, budgetNear: () => {}, discover, selectHeroes: () => {},
      props: { begin: () => {}, finish: () => {}, aiming: new Map() }, figures: new Map(), batches: [], low: false,
    }) as unknown as CivilianCrowd;
    for (let frame = 0; frame < 4; frame++) crowd.update();
    expect(discover).toHaveBeenCalledTimes(expected);
    entities.revision++;
    crowd.update();
    expect(discover).toHaveBeenCalledTimes(expected + 1);
  }
});

test('low off-screen muzzle budget limits solves without suppressing visible shooters', () => {
  for (const [budget, expected] of [[0, 0], [1, 1], [2, 2], [Infinity, 3]] as const) {
    let visible = false;
    const entity = { transform: { x: 0, y: 1, z: 0 }, civilian: { model: 'npc.civilian-man-a' } };
    const level = { presentation: { config: { crowd: { lowOffscreenMuzzleBudget: budget } } } };
    const crowd = Object.assign(Object.create(CivilianCrowd.prototype) as object, {
      world: { level, entities: { get: () => entity } }, low: true, offscreenMuzzleSolves: 0,
      visibility: { visible: () => visible }, aimGun: () => {}, batches: [],
      props: { counts: () => ({}), restore: () => {} }, muzzle: () => new Vector3(),
    }) as unknown as CivilianCrowd;
    const draws = Array.from({ length: 3 }, () => crowd.shotMuzzle(7, { x: 1, z: 0 }));
    expect(draws.filter(Boolean)).toHaveLength(expected);
    visible = true;
    expect(crowd.shotMuzzle(7, { x: 1, z: 0 })).not.toBeNull();
  }
});

test('solo warm-up limits corpse pages per layout while retaining other batches', () => {
  const geometry = new BoxGeometry(), first = new MeshBasicMaterial(), second = new MeshBasicMaterial();
  const materials = [first, first, first, second, second, first];
  const saved = materials.map((material, index) => {
    const object = new InstancedMesh(geometry, material, 1);
    object.name = index === 5 ? 'other' : `corpses:${index}`;
    object.userData.preRenderSolo = true;
    return { object, visible: true, culled: false, castShadow: false };
  });
  const renderer = { selectedBackend: 'webgl' } as unknown as Renderer;
  for (const [budget, expected] of [[0, 1], [1, 3], [2, 5], [Infinity, 6]] as const)
    expect(preRenderInternals.soloLeaves(renderer, saved, budget)).toHaveLength(expected);
  expect(preRenderInternals.soloLeaves({ selectedBackend: 'webgpu' } as unknown as Renderer, saved, Infinity)).toHaveLength(0);
  geometry.dispose(); first.dispose(); second.dispose();
});

test('crowd bake pacing preserves the baked geometry and clips', async () => {
  const original = bakeInfected(createSkinnedCrowdFixture(), [], false, ['idle']);
  let pauses = 0;
  const paced = await bakeInfectedAsync(async () => { pauses++; }, 0, createSkinnedCrowdFixture(), [], false, ['idle']);
  const unbounded = await bakeInfectedAsync(async () => { throw new Error('unbounded bake should not yield'); }, Infinity,
    createSkinnedCrowdFixture(), [], false, ['idle']);
  expect(pauses).toBeGreaterThan(0);
  for (const result of [paced, unbounded]) {
    expect(result.clip).toEqual(original.clip);
    expect(result.geometry.getAttribute('position').array).toEqual(original.geometry.getAttribute('position').array);
    result.geometry.dispose();
  }
  original.geometry.dispose();
});

// The infected elephant vanished in L8 (2026-12-24): it stood still, its cadence was 0, and 0 / 0 stayed in the gait phase.
test('a gait phase stays a number when a figure stops and walks on', () => {
  const cadences: Record<string, (speed: number) => number | undefined> = {
    elephant: speed => elephantCadence(speed),
    'healthy elephant': speed => elephantCadence(speed, true),
    lion: lionCadence,
    gorilla: gallopCadence,
    mega: heavyCadence,
    alpha: alphaCadence,
    none: () => undefined,
  };
  for (const [name, cadence] of Object.entries(cadences))
    for (const clip of ['walk', 'shamble', 'corgi-trot', 'corgi-gallop', 'infected-run', 'infected-lurch']) {
      const gait = new GaitPhase();
      let distance = 0;
      for (const speed of [0, 0, 0.02, 1.66, 4.28, 0, 0.87, 6]) {
        distance += speed / 60;
        const phase = gait.sample(1, distance, clip, 1, speed, cadence(speed));
        expect(phase >= 0 && phase < 1, `${name} ${clip} at ${speed} m/s: ${phase}`).toBe(true);
      }
    }
});
