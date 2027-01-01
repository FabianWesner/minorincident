// Any GLB becomes a figure: loaded, stood on the ground facing +Z, posed, and dressed in the film materials by material name.
import {
  AnimationMixer, Box3, Color, FileLoader, Group, LoopRepeat, Matrix4, Mesh, Object3D, Quaternion, SkinnedMesh, SRGBColorSpace, TextureLoader, Vector3,
  RepeatWrapping, Texture, type AnimationClip, type ImageBitmapLoader, type MeshStandardMaterial,
} from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { attribute, float } from 'three/tsl';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { wholeBrows } from './brows';
import { balls, holes, lidEdge, prepare, restPositions, type Ball } from './prepare';
import type { Area } from './crowd';
import { type Fitted, fittedOf } from '../filmpack/fitted';
import { identity as contentHash, read, remember } from '../filmpack/cache';
import { pack, packable, packSheet } from '../filmpack/pictures';
import { describe } from './rest';
import { preparationPool } from './preparationPool';
import { pixar } from './root';
import { classed, classOf, crowdMaterial, filmMaterial, type Maps, type Shared, type SurfaceClass } from './surfaces';

export type Figure = {
  digest?: string;
  root: Group;
  /** Turns the figure; the model inside keeps its own axes. */
  stage: Group;
  meshes: Mesh[];
  clips: AnimationClip[];
  height: number;
  triangles: number;
  bone(name: string): Object3D | undefined;
  report: Record<string, unknown>;
  eyes: Ball[];
  /** The light of its burning eyes; a light version takes it from the whole figure. */
  glow?: Color;
  /** The colours its pictures show, by area. */
  areas?: Partial<Record<Area, string>>;
  model: Object3D;
  albedo?: Texture;
  /** What was worked out when it was packed. */
  fitted?: Fitted;
};
/** Pictures that many figures share lie here once: `<sheet>_color.webp`, `<sheet>_orm.webp`, `<sheet>_normal.webp`. */
export const shelf = { at: `/file${pixar}/shared/` };
/** The finest grain of cloth, one tile for every packed figure. */
let fleck: Promise<Texture | undefined> | undefined;
const sheets = new Map<string, Promise<Texture[]>>();
/** The pictures of a sheet, read the way the loader reads those inside a GLB, so that they look the same. */
function sheet(name: string, { parser }: GLTF, small: boolean) {
  const key = name + (small ? ' packed' : '');
  let s = sheets.get(key);
  if (!s) {
    const hashes: (string | undefined)[] = [];
    const images = ['color', 'orm', 'normal'].map(async (kind, i) => {
      const url = `${shelf.at}${name}_${kind}.webp`;
      const loader = (parser as unknown as { textureLoader: ImageBitmapLoader | TextureLoader }).textureLoader;
      const image = async () => {
        if (!small || shelf.at !== '/film/' || typeof createImageBitmap === 'undefined') return loader.loadAsync(url);
        const data = await new FileLoader().setResponseType('arraybuffer').loadAsync(url) as ArrayBuffer;
        hashes[i] = await contentHash(data);
        // Same options as ImageBitmapLoader, including transparent hair tips.
        return createImageBitmap(new Blob([data], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      };
      const got = await image(), t = got instanceof Texture ? got : new Texture(got);
      t.name = `${name}_${kind}`;
      t.flipY = false;
      t.wrapS = t.wrapT = RepeatWrapping;
      if (kind === 'color') t.colorSpace = SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    });
    s = Promise.all(images).then<Texture[]>(all => small ? packSheet(all, 1024, hashes) : all);
    sheets.set(key, s);
    s.catch(() => sheets.delete(key));
  }
  return s;
}
const positions = preparationPool(() => new Worker(new URL('./rest.worker.ts', import.meta.url), {type:'module'}), 1);
let decoding = false;
export async function loadFigure(url: string, albedoUrl?: string, pause?:()=>Promise<unknown>): Promise<Figure> {
  if ((pause || /^\/(film|light)\//.test(url)) && !decoding && typeof Worker !== 'undefined') {
    decoding = true;
    MeshoptDecoder.useWorkers(2);
  }
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let hash: Promise<string | undefined> | undefined;
  if (/^\/(film|light)\//.test(url)) {
    const parse = loader.parse.bind(loader);
    loader.parse = (...args) => {
      if (args[0] instanceof ArrayBuffer) hash = contentHash(args[0]);
      parse(...args);
    };
  }
  const gltf = await loader.loadAsync(url);
  const digest = await hash;
  if (pause) await pause();
  const model = gltf.scene,
    stage = new Group(),
    root = new Group();
  const meshes: Mesh[] = [];
  model.traverse(o => {
    if (!(o instanceof Mesh)) return;
    // Wound caps of the game's models stay hidden until a limb is lost.
    if (/^stump|joint_section/.test(o.name) || /^stump/.test(o.parent?.name ?? '')) o.visible = false;
    else meshes.push(o);
    o.frustumCulled = false;
  });
  const small = packable(model);
  if (small) {
    fleck ??= new TextureLoader().loadAsync(shelf.at + 'grain.webp').then(t => Object.assign(t, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, flipY: false, anisotropy: 4 }), () => void console.warn('grain.webp is missing on the shelf: cloth looks smoother from very near'));
  }
  // The sheet is read and packed at the same time as its own pictures.
  const own = small ? pack(model, digest) : undefined;
  const restKey = digest && digest + '/rest';
  const geometry = restKey ? read<Float32Array[]>(restKey) : undefined;
  own?.catch(() => {});
  // A material may name a sheet instead of bringing pictures; its own pictures win.
  for (const m of new Set(meshes.map(m => m.material as MeshStandardMaterial))) {
    const name = (m.userData as Extras).sheet;
    if (!name || m.map) continue;
    [m.map, m.aoMap, m.normalMap] = await sheet(name, gltf, small);
    m.roughnessMap = m.metalnessMap = m.aoMap;
  }
  if (small) {
    await own;
    model.userData.fleck = await fleck;
  }
  // The game's own models look along +X and say so with a node; the new ones look along +Z.
  const front = model.getObjectByName('front');
  if (front && Math.abs(front.position.x) > Math.abs(front.position.z)) model.rotation.y = -Math.PI / 2;
  stage.add(model);
  root.add(stage);
  root.updateMatrixWorld(true);
  const box = new Box3(),
    v = new Vector3(),
    identity = new Matrix4();
  const cached = await geometry;
  const prepared = cached ?? (restKey && typeof Worker !== 'undefined' && meshes.every(m => (m as SkinnedMesh).isSkinnedMesh)
    ? await positions<Float32Array[]>(describe(meshes)) : undefined);
  for (const [i, m] of meshes.entries()) {
    if (pause) await pause();
    const rest = prepared?.[i] ?? restPositions(m, identity);
    for (let i = 0; i < rest.length; i += 3) box.expandByPoint(v.fromArray(rest, i));
    m.userData.rest = rest;
  }
  if (restKey && !cached) {
    const data = meshes.map(m => m.userData.rest as Float32Array);
    void remember(restKey, data, data.reduce((n, a) => n + a.byteLength, 1024));
  }
  const fitted = fittedOf(model);
  if (fitted) { box.max.y = fitted.height; box.min.y = fitted.lowest; }
  let albedo: Texture | undefined;
  if (albedoUrl) {
    albedo = await new TextureLoader().loadAsync(albedoUrl);
    albedo.flipY = false;
    albedo.colorSpace = SRGBColorSpace;
    albedo.anisotropy = 8;
  }
  if (url.includes('courier')) {
    const { arrangeOutfit } = await import('../../src/render/characters/wardrobe');
    for (const m of meshes) if (m.name === 'skin_body') arrangeOutfit(m as never);
  }
  const triangles = meshes.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
  return {
    root, stage, meshes, model, albedo, fitted, digest,
    clips: gltf.animations,
    height: box.max.y,
    areas: (model.userData.figure as { areas?: Figure['areas'] } | undefined)?.areas,
    triangles,
    eyes: [],
    bone: name => model.getObjectByName(name),
    report: {
      triangles, height: +box.max.y.toFixed(3), lowest: +box.min.y.toFixed(3),
      materials: meshes.map(m => ({ mesh: m.name, material: (m.material as MeshStandardMaterial).name, triangles: (m.geometry.index?.count ?? 0) / 3 })),
      clips: gltf.animations.map(c => c.name),
      morphs: [...new Set(meshes.flatMap(m => Object.keys(m.morphTargetDictionary ?? {})))],
      missingJoints: 'root hip torso spine chest neck head clavicleL armL foreArmL handL legL shinL footL toeL'.split(' ').filter(n => !model.getObjectByName(n)),
    },
  };
}
/** `rough`: factor on the painted roughness, may exceed 1. On the eye's material: `veins` and `cloud` (0 to 1) a sick eye, `glow` light from inside the iris, `white` tint of the eyeball, `splay` how far each eye looks outwards (radians). */
type Extras = { weaves?: string; highlight?: string; irisColor?: string; iris?: number; pupil?: number; glow?: number; white?: string; splay?: number; knit?: number; silk?: number; rough?: number; veins?: number; cloud?: number; sheet?: string };
/** Film materials by class. `kinds` overrides the class of a mesh (experiment 1 derives them from the painted colours). */
/** `far`: a file with few triangles for figures that are small in the picture. */
export function dress(f: Figure, shared: Shared, crowd = false, far = false) {
  const identity = new Matrix4(),
    rest = new Map(f.meshes.map(m => [m, m.userData.rest as Float32Array]));
  const kindOf = (m: Mesh) => (m.userData.kind as SurfaceClass) ?? classOf((m.material as MeshStandardMaterial).name);
  f.eyes = f.fitted?.eyes ?? f.meshes.filter(m => /^(eye|emissive)$/.test(kindOf(m))).flatMap(m => balls(rest.get(m)!)).filter(b => !!b) as Ball[];
  if (!crowd && !f.fitted) for (const m of f.meshes) if (/^(eye|emissive)$/.test(kindOf(m)) && m.geometry.index) {
    const open = holes(rest.get(m)!, m.geometry.index.array);
if (Math.max(...open) > 0.5) console.warn(`EYEBALL NOT CLOSED: mesh "${m.name}" has a hole ${open.map(w => w.toFixed(2)).join(' and ')} radii wide. Its middle is guessed wrong and the iris will slide: export a whole ball.`);
  }
  const skins = f.meshes.filter(m => kindOf(m) === 'skin').map(m => rest.get(m)!);
  const lids = f.fitted?.lids ?? (f.eyes.length === 2 ? f.eyes.map(b => lidEdge(b, skins)) : []);
  const burning = f.meshes.map(m => m.material as MeshStandardMaterial).find(o => classOf(o.name) === 'emissive' || (o.userData as Extras).glow);
  const shed = far ? f.glow : burning && (classOf(burning.name) === 'emissive' ? burning.emissive.clone().multiplyScalar(0.5) : new Color((burning.userData as Extras).irisColor ?? '#c01010').multiplyScalar(((burning.userData as Extras).glow ?? 0) * 2));
  f.glow = shed;
  const q = new URLSearchParams(location.search);
  const hasEye = f.meshes.some(m => kindOf(m) === 'eye');
  const made = new Map<string, ReturnType<typeof filmMaterial>>();
  const face = f.meshes.find(m => m.name === 'face');
  for (const m of f.meshes) if (m.name === 'whiskers' && face && f.eyes[0] && !far) wholeBrows(m, face, f.eyes[0].centre.y);
  /** Wounds look the same on everybody: one material, one shader, however many are cut. */
  const forever = (shared.kept ??= new Map());
  for (const m of f.meshes) {
    const kind = kindOf(m),
      old = m.material as MeshStandardMaterial;
    // The eye's shader contains the cornea.
    if (kind === 'cornea' && hasEye) {
      m.visible = false;
      continue;
    }
    prepare(m, identity, rest.get(m)!, kind, f.eyes, ((m.material as MeshStandardMaterial).userData as Extras).splay, far, !!f.fitted);
    if (crowd) classed(m.geometry, kind);
    const extras = old.userData as Extras;
    const maps: Maps & Record<string, unknown> = {
      far: far ? 1 : 0, grain: !!m.geometry.attributes.tangent && kind !== 'eye' && kind !== 'emissive',
      fleck: (f.model as Figure['model'] | undefined)?.userData.fleck, // blood and other loose things have no model
      map: old.map ?? f.albedo, normalMap: old.normalMap, ormMap: old.roughnessMap,
      // The game's models carry their colour twice, as a picture and per vertex.
      color: (!f.albedo && old.color?.clone()) || new Color(1, 1, 1),
      vertexColors: !f.albedo && !!m.geometry.attributes.color,
      // glTF's default of 1 means that nobody chose.
      rough: !old.roughnessMap && old.roughness < 1 ? old.roughness : undefined,
      balls: f.eyes, shed, lids: lids.every(l => l) ? (lids as Vector3[]) : undefined, weaves: q.get('weaves') ?? extras.weaves, round: (q.get('eyes') ?? extras.highlight ?? (kind === 'emissive' ? undefined : 'round')) === 'round',
      area: m.geometry.attributes._surface ? () => attribute('_surface', 'vec2').x.add(0.5).div(16).floor().mod(16) : /^(skin|hair)$/.test(kind) || old.userData.everybody ? () => float(kind === 'hair' ? 2 : 1) : undefined,
      cutout: old.alphaTest || undefined, knit: extras.knit, silk: extras.silk, roughen: extras.rough, veins: extras.veins, cloud: extras.cloud, paintBump: m.userData.paintBump, glow: m.userData.glow, paintNode: m.userData.paintNode, locks: !!(m.geometry.attributes._flow ?? m.geometry.attributes._FLOW),
      iris: extras.iris, pupil: extras.pupil, irisColor: extras.irisColor && new Color(extras.irisColor), eyeGlow: extras.glow, eyeWhite: extras.white ? new Color(extras.white) : undefined,
    };
    if (kind === 'emissive') maps.color = old.emissive && old.emissive.getHex() ? old.emissive.clone() : new Color(1, 0.05, 0.02);
    const key = [kind, old.uuid, maps.vertexColors, maps.paintBump, maps.glow, maps.locks].join();
    const from = old.userData.everybody && !crowd ? forever : made;
    let material = from.get(key);
    if (!material) from.set(key, (material = crowd ? crowdMaterial(maps, shared) : filmMaterial(kind === 'cornea' ? 'eye' : kind, maps, shared)));
    m.userData.original ??= old;
    m.material = material;
    if (maps.cutout) m.renderOrder = 1; // solid hair first: it hides most of the cut-out rim before that is shaded
  }
}
type GameClips = typeof import('./gameClips');
let game: Promise<GameClips> | undefined;
/**
 * `bind`, a clip in the GLB, or one of the game's own clips retargeted by the game's code; `name@seconds` holds a moment.
 * Returns the player: call it with seconds.
 */
export async function pose(f: Figure, spec: string): Promise<(t: number) => void> {
  const [name] = spec.split('@');
  if (!name || name === 'bind') return () => {};
  const own = f.clips.find(c => c.name === name);
  let clip = own,
    target: Object3D = f.model;
  if (!clip) {
    const g = await (game ??= import('./gameClips'));
    ({ clip, target } = g.gameClip(f, name));
  }
  const mixer = new AnimationMixer(target);
  mixer.clipAction(clip!).setLoop(LoopRepeat, Infinity).play();
  return t => {
    mixer.setTime(t);
    f.root.updateMatrixWorld(true);
  };
}
/** Relax an A-pose: arms down to about 12 degrees off the body, a slight bend, the head a little turned. */
export function relax(f: Figure) {
  const q = new Quaternion(), p = new Quaternion(), a = new Vector3(), b = new Vector3(), want = new Vector3();
  const turn = (bone: Object3D, delta: Quaternion) => {
    bone.parent!.getWorldQuaternion(p);
    bone.quaternion.premultiply(p.clone().invert().multiply(delta).multiply(p));
    f.root.updateMatrixWorld(true);
  };
  for (const [side, s] of [['L', 1], ['R', -1]] as const) {
    const arm = f.bone('arm' + side), fore = f.bone('foreArm' + side), hand = f.bone('hand' + side);
    if (!arm || !fore || !hand) continue;
    const aim = (from: Object3D, to: Object3D, dir: Vector3) => {
      from.getWorldPosition(a);
      to.getWorldPosition(b).sub(a).normalize();
      turn(from, q.setFromUnitVectors(b, dir.normalize()));
    };
    aim(arm, fore, want.set(0.24 * s, -1, side === 'L' ? 0.02 : -0.06));
    aim(fore, hand, want.set(0.12 * s, -1, side === 'L' ? 0.32 : 0.14));
  }
  const head = f.bone('head'), chest = f.bone('chest');
  if (chest) turn(chest, q.setFromAxisAngle(want.set(0, 1, 0), 0.06));
  if (head) turn(head, q.setFromAxisAngle(want.set(0.3, 1, 0.25).normalize(), -0.12));
}
export { SkinnedMesh };
