import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { Box3, Group, Matrix4, Vector3, type Texture } from 'three';
import type { Materials } from '../../src/render/Materials';
import { skinnedVertexMatrix, premultiplyRow } from '../../src/render/characters/skinnedCrowd';
import { CrowdLocomotion } from '../../src/render/characters/CrowdLocomotion';
import { infectedReach } from '../../src/render/characters/motion/infectedReach';
import { lungeLayer } from '../../src/render/characters/motion/infected';
import { crowdShoes } from '../../src/render/characters/footSupport';
import { sitHipHeight } from '../../src/sim/district/seats';
import { bracedStance, sitRowLifts } from '../../src/render/characters/motion/civilianPoses';
import { framesPerClip } from '../../src/render/characters/crowdClipNames';
import { crowdShirt, writeCrowdAppearance } from '../../src/render/characters/CrowdAppearance';
import { Emotion } from '../../src/render/characters/emotion/model';
import { InfectedMoods, calmLids } from '../../src/render/characters/emotion/infected';
import { packFace } from '../../src/render/characters/emotion/faces';
import { portraitCode } from '../../src/render/characters/portrait';
import { K9Vest } from '../../src/render/characters/K9Vest';
import { beatFlames } from '../../src/render/characters/combat/Burning';
import { foldCuts, injuredPose, residentStumps, stumpMask } from '../../src/render/characters/combat/ChangedBody';
import { JointOffsets } from '../../src/render/characters/combat/JointOffsets';
import { infectedScale } from '../../src/render/npc/figureHeight';
import { solo, species, type Figure, type Tier } from './catalog';
import { loadPack, unpack } from './assets';
import { surface } from './surface';
import { motions, sampler, type Clip } from './motion';
import { individual } from './individual';

export type Actor = {
  root: Group;
  texture: Texture;
  clips: Clip[];
  triangles: number;
  start: (clip: Clip, expressions?: boolean) => (t: number) => void;
  bounds: (region?: RegExp) => Box3;
  dump: () => { skin: number[]; bind: number[]; index: number[]; posed: number[]; parts: number[]; role: readonly string[] };
  /** Metres covered so far in the drawn moment. */
  way?: () => number;
  /** Joints and chosen vertices as drawn now (x, y, z each). */
  probe?: (vertices: readonly number[]) => { names: readonly string[]; joints: number[]; points: number[] };
  dispose: () => void;
};
export async function loadActor(f: Figure, tier: Tier, materials: Materials, seed: number): Promise<Actor> {
  const pack = await loadPack(f.id, tier);
  if (solo.includes(f.id)) return individual(f, tier, pack, materials);
  const id = f.id === 'inf.dog-k9' ? 'inf.dog' : f.id;
  const { model, baked, near } = await unpack(id, pack);
  const { geometry } = baked;

  const resident = id.startsWith('npc.'),
    animal = species(id);
  const panel = resident && manifest.find(d => d.id === 'skin.' + id.slice(4))?.panicPanel;
  const scale = standingScale(id, animal);
  const draw = surface(id, tier, model, baked, near, scale, materials);
  const { poses, mesh } = draw;
  const root = new Group();
  root.add(mesh);
  const vest = id !== f.id ? new K9Vest() : undefined;
  if (vest) {
    vest.init(materials);
    root.add(vest);
  }
  const stride = baked.strideScale * scale;
  const kit = motions(f, stride, !!model.getObjectByName('legFL'));
  const sitOffset = kit.living ? seatCorrection(kit.atlas, poses) : 0;
  const instance = new Matrix4(),
    offsets = new JointOffsets();
  const shoes = resident ? crowdShoes(baked, () => undefined) : undefined;
  const strike = resident ? lungeLayer : animal ? undefined : infectedReach(draw.def?.asset ?? id);
  const pose = new Float32Array(poses.clip.parts.length * 16);
  let covered = 0;
  function start(clip: Clip, expressions = true) {
    const sample = sampler(f, kit, clip, stride);
    const paint = appearance(draw, f, clip, seed, expressions, !!panel, !!animal, baked.shirtColor);
    const loco = new CrowdLocomotion(model, poses.clip, undefined, strike, shoes);
    return (t: number) => {
      const presentation = sample(t);
      const { row, index, phase, speed, travelled, lift, types, yaw, e, layers, style, part } = presentation;
      if (layers?.heavyBody && style?.pelvisHeight !== undefined) {
        style.pelvisHeight *= scale;
        style.widen! *= scale;
      }
      instance
        .makeRotationY(yaw)
        .scale(new Vector3(scale * types[0], scale * types[1], scale * types[0]))
        .setPosition(travelled, lift, 0);
      if (kit.living && /^npc-(sit|stand-up)/.test(row)) instance.elements[13] += seatLift(row, phase, sitOffset);
      const source = index * framesPerClip + phase * (framesPerClip - 1);
      loco.footwork.begin(t);
      // Discard the previous selection but retain blends within the new move.
      if (t === 0) poses.sample(e.id, row, source, -1);
      const blend = poses.sample(e.id, row, source, t);

      let frame = loco.present(e.id, poses, {
        clip: row,
        // Variant rows keep the footwork of the clip they replace, as in the game.
        contactClip: row === 'parcel-walk' ? 'npc-carry' : row === 'ally-swing' ? 'swing' : undefined,
        frame: source,
        blend,
        phase,
        instance,
        scale: stride,
        speed,
        time: t,
        near: true,
        layers,
        style,
        procedural: !bracedStance(row),
        travel: { x: speed, z: 0 },
      });
      offsets.clear();
      if (clip.name === 'burning') beatFlames(e, t * 60, 'weapon.flamethrower', offsets);
      if (part) injuredPose(e, e.body!, t * 60, offsets);
      frame = offsets.crowd(e.id, poses, frame, blend);
      if (part) frame = foldCuts(e, poses, frame, blend);
      instance.elements[12] -= covered = travelled;
      vest?.place(e, poses, frame, blend, instance);
      poses.publish(0, frame, ...blend);
      poses.submit(1);
      poses.pose(frame, ...blend, pose);
      mesh.setMatrixAt(0, instance);
      mesh.instanceMatrix.needsUpdate = true;
      paint(t, source, presentation);
    };
  }

  return {
    root,
    clips: kit.clips,
    texture: pack.texture,
    triangles: geometry.index!.count / 3,
    start,
    bounds: crowdBounds(draw, pose, instance),
    ...drawnVertices(draw, pose, instance),
    way: () => covered,
    dispose: () => {
      vest?.dispose();
      draw.release();
      mesh.dispose();
      poses.texture.dispose();
      geometry.dispose();
      pack.texture.dispose();
    },
  };
}

/** How far a sitter is raised onto the seat, eased in and out as it sits down and stands up. */
function seatLift(row: string, phase: number, offset: number): number {
  const weight = row === 'npc-sit-down' ? phase : row === 'npc-stand-up' ? 1 - phase : 1;
  const elevation = row.startsWith('npc-sit@') ? sitRowLifts[Number(row.slice(8))] : 0;
  return (offset + elevation) * weight * weight * (3 - 2 * weight);
}
type Surface = ReturnType<typeof surface>;
/** Reads the figure as drawn now. */
function drawnVertices({ poses, mesh: { geometry } }: Surface, pose: Float32Array, instance: Matrix4): Pick<Actor, 'dump' | 'probe'> {
  return {
    // Vertices as drawn now, for painting a target picture onto them (assets/skin.*/paint.py).
    dump: () => {
      const skinPose = new Float32Array(pose.length), m = new Float32Array(16), matrix = new Matrix4(), p = new Vector3();
      premultiplyRow(pose, skinPose, poses.clip.binds!, 0, poses.clip.parts.length);
      const posed: number[] = [], bind: number[] = [], A = geometry.attributes.position;
      for (let i = 0; i < geometry.attributes.position.count; i++) {
        skinnedVertexMatrix(poses.clip, 0, geometry.attributes._parts, geometry.attributes._skin, i, m, skinPose);
        bind.push(A.getX(i), A.getY(i), A.getZ(i));
        p.fromBufferAttribute(A, i).applyMatrix4(matrix.fromArray(m)).applyMatrix4(instance);
        posed.push(p.x, p.y, p.z);
      }
      return { skin: [...skinPose], bind, index: [...geometry.index!.array], posed,
        parts: Array.from({ length: 4 * A.count }, (_, k) => geometry.attributes._parts.getComponent(k >> 2, k & 3)), role: poses.clip.parts };
    },
    probe: vertices => {
      const skinPose = new Float32Array(pose.length), m = new Float32Array(16), matrix = new Matrix4(), p = new Vector3();
      premultiplyRow(pose, skinPose, poses.clip.binds!, 0, poses.clip.parts.length);
      const { position, _parts, _skin } = geometry.attributes;
      return {
        names: poses.clip.parts,
        joints: poses.clip.parts.flatMap((_, j) => p.fromArray(pose, j * 16 + 12).applyMatrix4(instance).toArray()),
        points: vertices.flatMap(i => {
          skinnedVertexMatrix(poses.clip, 0, _parts, _skin, i, m, skinPose);
          return p.fromBufferAttribute(position, i).applyMatrix4(matrix.fromArray(m)).applyMatrix4(instance).toArray();
        }),
      };
    },
  };
}
function crowdBounds(draw: Surface, pose: Float32Array, instance: Matrix4) {
  const {
    poses,
    mesh: { geometry },
  } = draw;
  return function bounds(region?: RegExp) {
    const skinPose = new Float32Array(pose.length),
      m = new Float32Array(16),
      matrix = new Matrix4(),
      p = new Vector3(),
      box = new Box3();
    premultiplyRow(pose, skinPose, poses.clip.binds!, 0, poses.clip.parts.length);
    const { position, _parts, _skin } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (_parts.getW(i) >= 1024 || (region && !region.test(poses.clip.parts[_parts.getX(i)]))) continue;
      skinnedVertexMatrix(poses.clip, 0, _parts, _skin, i, m, skinPose);
      box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(matrix.fromArray(m)).applyMatrix4(instance));
    }
    return box;
  };
}
function appearance(
  draw: Surface,
  f: Figure,
  clip: Clip,
  seed: number,
  expressions: boolean,
  panel: boolean,
  animal: boolean,
  shirtColor?: import('three').Color,
) {
  const mood = new InfectedMoods(),
    person = new Emotion(seed);
  const frightened = !f.turned && /civ-|npc-cower|npc-plead/.test(clip.name);
  const talking = clip.name === 'npc-gesture' || clip.name === 'npc-plead';

  return (t: number, source: number, { e, dead, row, speed, phase, part }: ReturnType<ReturnType<typeof sampler>>) => {
    const expression =
      (animal && f.id !== 'inf.elephant' && f.id !== 'inf.monkey') || !expressions
        ? f.id === 'amb.elephant' && expressions
          ? calmLids({ ...e, archetype: 'animal.elephant' }, t * 60)
          : 0
        : e.infected
          ? mood.code(e, t * 60)
          : panel
            ? packFace(
                person.update({
                  time: t,
                  // Alive on the first frame: a body met already dead has its eyes shut at once.
                  // A blow costs health, as in the game: the face answers it with pain.
                  health: t > 0 ? (dead ? 0 : /^(hurt|stagger-|flung|knockdown)/.test(clip.name) ? 0.8 : 1) : 1,
                  dead: dead && t > 0,
                  frightened,
                  talking,
                  grabbed: row === 'civ-grabbed',
                  running: speed > 2,
                  attacking: row === 'shoot' || row === 'swing',
                }),
                t,
                talking,
              )
            : 0;
    writeCrowdAppearance(
      draw.tint,
      0,
      seed,
      animal ? (shirtColor ?? crowdShirt(seed)) : crowdShirt(seed),
      0,
      false,
      clip.name === 'charred',
      portraitCode(seed) + expression,
    );
    if (draw.frame) {
      draw.frame.setX(0, source);
      const turning = row.startsWith('infection-');
      draw.state.setXYZW(
        0,
        f.turned ? 0.4 : turning ? phase : panel && frightened ? -1 : 0,
        f.turned ? Number(!dead) : turning ? 2 + phase : 0,
        f.turned ? residentStumps(e.body, draw.poses.clip) : 0,
        0,
      );
    } else
      draw.state.setXYZW(
        0,
        0,
        0,
        f.id.startsWith('amb.') && row.startsWith('infection-') ? Math.min(phase, 0.999) : draw.poses.clip.neckCut && part === 'head' ? 16 : stumpMask(e.body, draw.poses.clip),
        0,
      );
    draw.state.needsUpdate = true;
  };
}

function standingScale(id: string, animal?: string) {
  if (animal === 'dog') return 0.76;
  if (animal || id.startsWith('npc.') || id === 'inf.crawler') return 1;
  return infectedScale(id, manifest.find(d => d.id === 'skin.' + id)!.dimensions.y);
}
function seatCorrection(atlas: readonly string[], poses: Surface['poses']) {
  const { parts, matrices } = poses.clip;
  const hip = atlas.indexOf('npc-sit') * framesPerClip * parts.length + parts.indexOf('hip');
  return sitHipHeight - matrices[hip * 16 + 13];
}
