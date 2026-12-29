// Asset contract: every shipped GLB (all levels, all LODs) passes the one validator in tools/assets/validate.ts.
// Validator rejection cases and atlas identity details are shared across every figure build.
import { Document } from '@gltf-transform/core';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assetIO } from '../../tools/assets/io';
import { vehicles } from '../../src/data/vehicles';
import { cloneDocument } from '@gltf-transform/functions';
import { expect, test } from 'vitest';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { catalog } from '../../src/data/actions/catalog';
import type { AssetDef } from '../../src/assets/types';
import { variantPath } from '../../src/assets/types';
import { validateAssets, validateDocument } from '../../tools/assets/validate';
import { extractLights } from '../../tools/assets/lights';
import { optimizeDocument } from '../../tools/assets/optimize';
import { bindEmitter } from '../../tools/assets/e25-emitter-repair';
import { PNG } from 'pngjs';
import { adoptStandingBind } from '../../tools/assets/skin-crowd-standing';
import { classifyCrowdAtlas } from '../../tools/assets/skin-crowd-regions';
import { paintCrowdShirt, paintCrowdWraps } from '../../tools/assets/skin-crowd-wraps';
import { crowdRegion } from '../../src/render/characters/crowdRegionData';
import { Group, Matrix4, Object3D, Quaternion, Ray, Triangle, Vector3 } from 'three';
import { retargetClip } from '../../src/render/characters/clips';

function fixture(): { doc: Document; def: AssetDef } {
  const doc = new Document(),
    buffer = doc.createBuffer();
  const pos = doc
    .createAccessor()
    .setType('VEC3')
    .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 1]))
    .setBuffer(buffer);
  const material = doc.createMaterial('pal_survivorRed');
  const mesh = doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', pos).setMaterial(material));
  const body = doc.createNode('body').setMesh(mesh),
    front = doc.createNode('front').setTranslation([1, 0, 0]);
  doc.getRoot().setDefaultScene(doc.createScene().addChild(body).addChild(front));
  const def: AssetDef = {
    id: 'prop.test',
    category: 'prop',
    status: 'modeled',
    tier: 'side',
    glb: 'test.glb',
    dimensions: { x: 1, y: 1, z: 1, tolerance: 0.05 },
    forward: '+X',
    frontNodes: ['front'],
    requiredNodes: ['body'],
    animatedNodes: ['body'],
    sockets: ['front'],
    budget: { triangles: 2, materials: 2, fileKB: 1 },
  } as AssetDef;
  return { doc, def };
}

test('crowd atlas cleanup preserves enclosed eye paint and its authored alpha class', () => {
  for (const garments of [false, true]) {
    const doc = new Document(),
      buffer = doc.createBuffer(),
      png = new PNG({ width: 128, height: 128 });
    for (let i = 0; i < png.data.length; i += 4) png.data.set([224, 168, 124, 255], i);
    for (let y = 56; y < 64; y++) for (let x = 56; x < 64; x++) png.data.set([244, 244, 238, 255], (y * 128 + x) * 4);
    for (let y = 59; y < 61; y++) for (let x = 59; x < 61; x++) png.data.set([35, 31, 29, 255], (y * 128 + x) * 4);
    const attribute = (values: number[], type: 'VEC2' | 'VEC3' | 'SCALAR') =>
      doc.createAccessor().setBuffer(buffer).setType(type).setArray(new Float32Array(values));
    const material = doc.createMaterial().setBaseColorTexture(
      doc
        .createTexture()
        .setImage(new Uint8Array(PNG.sync.write(png)))
        .setMimeType('image/png'),
    );
    const prim = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute('POSITION', attribute([1, 0, -1, 1, 1, -1, 1, 1, 1, 1, 0, 1], 'VEC3'))
      .setAttribute('TEXCOORD_0', attribute([0, 0, 0, 1, 0.75, 1, 0.75, 0], 'VEC2'))
      .setAttribute('_CROWD_PART', attribute([0, 0, 0, 0], 'SCALAR'))
      .setAttribute('_CROWD_REGION', attribute([1, 1, 1, 1], 'SCALAR'))
      .setIndices(
        doc
          .createAccessor()
          .setBuffer(buffer)
          .setType('SCALAR')
          .setArray(new Uint16Array([0, 1, 2, 0, 2, 3])),
      );
    const scene = doc.createScene(),
      head = doc.createNode('head');
    scene.addChild(head);
    scene.addChild(doc.createNode('skin_body').setSkin(doc.createSkin().addJoint(head)).setMesh(doc.createMesh().addPrimitive(prim)));
    scene.addChild(
      doc
        .createNode('skin_eyes')
        .setMesh(doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', attribute([1, 0.8, 0], 'VEC3')))),
    );
    const graphic = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute('POSITION', attribute([0, 0, 0, 0, 1, 0, 0, 0, 1], 'VEC3'))
      .setAttribute('TEXCOORD_0', attribute([0.85, 0.2, 0.95, 0.2, 0.85, 0.4], 'VEC2'));
    scene.addChild(doc.createNode('shared_atlas_graphic').setMesh(doc.createMesh().addPrimitive(graphic)));
    classifyCrowdAtlas(doc, garments);
    const result = PNG.sync.read(Buffer.from(material.getBaseColorTexture()!.getImage()!));
    for (const [x, y, rgb] of [
      [60, 60, [35, 31, 29]],
      [57, 57, [244, 244, 238]],
    ] as const) {
      const offset = (y * 128 + x) * 4;
      expect([...result.data.subarray(offset, offset + 3)], `eye RGB, garments=${garments}`).toEqual(rgb);
      expect(result.data[offset + 3], `eye class, garments=${garments}`).toBe(Math.round(((crowdRegion.authored + 1) * 255) / 7));
    }
    const graphicPixel = (38 * 128 + 115) * 4;
    expect([...result.data.subarray(graphicPixel, graphicPixel + 4)], 'shared prop paint must not inherit skin gutters').toEqual([
      224,
      168,
      124,
      Math.round(((crowdRegion.authored + 1) * 255) / 7),
    ]);
    const dressed = cloneDocument(doc),
      before = PNG.sync.read(Buffer.from(dressed.getRoot().listTextures()[0].getImage()!));
    // A second head island sits beside the crown UVs but represents the lower
    // face. Padding may fill the gap; it must never paint this other surface.
    const dressedPrim = dressed
      .getRoot()
      .listNodes()
      .find(n => n.getName() === 'skin_body')!
      .getMesh()!
      .listPrimitives()[0];
    for (const [name, tail] of Object.entries({
      POSITION: [1, 0.1, -1, 1, 0.2, -1, 1, 0.2, 1],
      TEXCOORD_0: [0.75, 0.8, 0.79, 0.8, 0.75, 0.88],
      _CROWD_PART: [0, 0, 0],
      _CROWD_REGION: [1, 1, 1],
    })) {
      const a = dressedPrim.getAttribute(name)!;
      a.setArray(new Float32Array([...a.getArray()!, ...tail]));
    }
    dressedPrim.getIndices()!.setArray(new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6]));
    paintCrowdWraps(dressed, [{ joint: 'head', colour: '#b6aa93' }]);
    const cloth = PNG.sync.read(Buffer.from(dressed.getRoot().listTextures()[0].getImage()!));
    const at = (x: number, y: number) => (y * 128 + x) * 4;
    expect([...cloth.data.subarray(at(97, 107), at(97, 107) + 4)], 'dressing must not extrapolate across the UV island edge').toEqual([
      ...before.data.subarray(at(97, 107), at(97, 107) + 4),
    ]);
    expect([...cloth.data.subarray(at(60, 60), at(60, 60) + 4)], 'dressing leaves eye paint intact').toEqual([
      ...before.data.subarray(at(60, 60), at(60, 60) + 4),
    ]);
    expect(cloth.data[at(32, 107) + 3], 'cloth keeps authored albedo rather than skin tint').toBe(
      Math.round(((crowdRegion.authored + 1) * 255) / 7),
    );
    expect(cloth.data[at(32, 107)], 'matte cloth stays below near-white albedo').toBeGreaterThan(150);
    expect(cloth.data[at(32, 107)]).toBeLessThan(195);
    expect(cloth.data[at(32, 120) + 3], 'head dressing covers the crown instead of outlining a dark hair mass').toBe(
      Math.round(((crowdRegion.authored + 1) * 255) / 7),
    );
    expect(
      [...cloth.data.subarray(at(32, 120), at(32, 120) + 3)],
      'crown gauze has broad matte paint, not repeating limb contour rings',
    ).toEqual([...cloth.data.subarray(at(32, 107), at(32, 107) + 3)]);
    const rig = new Group(),
      headJoint = new Object3D();
    headJoint.name = 'head';
    rig.add(headJoint);
    const plain = retargetClip(rig, 'npc-cower').tracks.find(t => t.name === 'head.quaternion')!;
    const fitted = rig.clone();
    fitted.getObjectByName('head')!.userData.cowerHeadLift = 0.95;
    const lifted = retargetClip(fitted, 'npc-cower').tracks.find(t => t.name === 'head.quaternion')!;
    for (let i = 0; i < plain.values.length; i += 4)
      expect(
        new Quaternion().fromArray(plain.values, i).angleTo(new Quaternion().fromArray(lifted.values, i)),
        'authored head fit survives every cower frame',
      ).toBeCloseTo(0.95, 5);
    // L6 review found that bright authored garment paint wrapped a Uint8 red
    // channel past 255 and made lime-green patches. Exercise the shared derivation.
    const shirt = cloneDocument(doc),
      atlas = new PNG({ width: 128, height: 128 });
    for (let i = 0; i < atlas.data.length; i += 4) atlas.data.set([80, 130, 165, 255], i);
    shirt
      .getRoot()
      .listTextures()[0]
      .setImage(new Uint8Array(PNG.sync.write(atlas)));
    shirt
      .getRoot()
      .listNodes()
      .find(n => n.getName() === 'head')!
      .setName('torso');
    shirt
      .getRoot()
      .listNodes()
      .find(n => n.getName() === 'skin_body')!
      .getMesh()!
      .listPrimitives()[0]
      .getAttribute('_CROWD_REGION')!
      .setArray(new Float32Array(4));
    expect(paintCrowdShirt(shirt, '#f2b630')).toBeGreaterThan(64);
    const painted = PNG.sync.read(Buffer.from(shirt.getRoot().listTextures()[0].getImage()!));
    const [red, green, blue] = painted.data.subarray((32 * 128 + 32) * 4, (32 * 128 + 32) * 4 + 3);
    expect(red, 'yellow garment red channel must saturate instead of overflowing').toBeGreaterThan(200);
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
  }
});

test('uniform and civilian faces and yellow bare arms share the per-person skin class', () => {
  for (const garments of [false, true]) {
    const doc = new Document(),
      buffer = doc.createBuffer(),
      png = new PNG({ width: 128, height: 128 });
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) png.data.set(x < 64 ? [224, 168, 124, 255] : [247, 221, 147, 255], (y * 128 + x) * 4);
    // Navy gloves and warm gold uniform shoulder patches must not join the skin region.
    for (let y = 16; y < 40; y++)
      for (let x = 88; x < 112; x++) png.data.set(y < 28 ? [30, 40, 70, 255] : [247, 211, 147, 255], (y * 128 + x) * 4);
    for (let y = 70; y < 90; y++) for (let x = 12; x < 24; x++) png.data.set([160, 108, 82, 255], (y * 128 + x) * 4);
    const attribute = (values: number[], type: 'VEC2' | 'VEC3' | 'SCALAR') =>
      doc.createAccessor().setBuffer(buffer).setType(type).setArray(new Float32Array(values));
    const material = doc.createMaterial().setBaseColorTexture(
      doc
        .createTexture()
        .setImage(new Uint8Array(PNG.sync.write(png)))
        .setMimeType('image/png'),
    );
    const prim = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute(
        'POSITION',
        attribute(
          [1, 0, -1, 1, 1, -1, 1, 1, 1, 1, 0, 1, 0, 0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0, 0.9, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0.9, 0.5],
          'VEC3',
        ),
      )
      .setAttribute(
        'TEXCOORD_0',
        attribute(
          [
            0,
            0,
            0,
            1,
            0.5,
            1,
            0.5,
            0,
            0.5,
            0,
            0.5,
            1,
            1,
            1,
            1,
            0,
            88 / 128,
            28 / 128,
            88 / 128,
            40 / 128,
            112 / 128,
            40 / 128,
            112 / 128,
            28 / 128,
          ],
          'VEC2',
        ),
      )
      .setAttribute('_CROWD_PART', attribute([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2], 'SCALAR'))
      .setAttribute('_CROWD_REGION', attribute([1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1], 'SCALAR'))
      .setIndices(
        doc
          .createAccessor()
          .setBuffer(buffer)
          .setType('SCALAR')
          .setArray(new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11])),
      );
    const scene = doc.createScene(),
      head = doc.createNode('head'),
      arm = doc.createNode('foreArmL'),
      shoulder = doc.createNode('armL');
    scene.addChild(head).addChild(arm).addChild(shoulder);
    scene.addChild(
      doc
        .createNode('skin_body')
        .setSkin(doc.createSkin().addJoint(head).addJoint(arm).addJoint(shoulder))
        .setMesh(doc.createMesh().addPrimitive(prim)),
    );
    scene.addChild(
      doc
        .createNode('skin_eyes')
        .setMesh(doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', attribute([1, 0.8, 0], 'VEC3')))),
    );
    const covered = garments ? undefined : cloneDocument(doc),
      named = cloneDocument(doc);
    classifyCrowdAtlas(doc, garments);
    const result = PNG.sync.read(Buffer.from(material.getBaseColorTexture()!.getImage()!));
    const pixel = (x: number, y: number) => [...result.data.subarray((y * 128 + x) * 4, (y * 128 + x) * 4 + 4)];
    const face = pixel(32, 80),
      forearm = pixel(96, 80),
      skinAlpha = Math.round(((crowdRegion.skin + 1) * 255) / 7);
    expect(face[3]).toBe(skinAlpha);
    expect(forearm[3]).toBe(skinAlpha);
    expect(Math.max(...face.slice(0, 3).map((v, c) => Math.abs(v - forearm[c])))).toBeLessThan(20);
    expect(pixel(96, 20)[3]).not.toBe(skinAlpha);
    classifyCrowdAtlas(named, false, false, '#704431');
    const authored = PNG.sync.read(Buffer.from(named.getRoot().listTextures()[0].getImage()!));
    const namedFace = [...authored.data.subarray((80 * 128 + 32) * 4, (80 * 128 + 32) * 4 + 4)];
    const namedArm = [...authored.data.subarray((80 * 128 + 96) * 4, (80 * 128 + 96) * 4 + 4)];
    expect(namedFace[3], 'named complexion stays authored and remains an infection skin mask').toBe(
      Math.round(((crowdRegion.skinMask + 1) * 255) / 7),
    );
    expect(namedFace[0], 'dark named complexion is not normalised to the crowd reference luminance').toBeLessThan(150);
    expect(Math.max(...namedFace.slice(0, 3).map((value, c) => Math.abs(value - namedArm[c])))).toBeLessThan(20);
    if (!garments) expect(pixel(96, 32)[3], 'warm gold shoulder patch').not.toBe(skinAlpha);
    if (covered) {
      // The approved guard rolls his sleeves up: bare forearms, gloved hands, tan camouflage everywhere else.
      const uniform = (limb: string) => {
        const guard = cloneDocument(covered);
        const joint = guard
          .getRoot()
          .listNodes()
          .find(node => node.getName() === 'foreArmL')!;
        joint.setName(limb);
        classifyCrowdAtlas(guard, false, true);
        const fixed = PNG.sync.read(Buffer.from(guard.getRoot().listTextures()[0].getImage()!));
        return (x: number, y: number) => [...fixed.data.subarray((y * 128 + x) * 4, (y * 128 + x) * 4 + 4)];
      };
      for (const side of ['L', 'R']) {
        const fixed = uniform('foreArm' + side);
        expect(fixed(32, 80)[3], 'face still follows the person skin tone').toBe(skinAlpha);
        expect(fixed(16, 80)[3], 'shadowed ear and forehead paint follows the face tone').toBe(skinAlpha);
        expect(fixed(96, 80)[3], 'the bare forearm follows the skin tone').toBe(skinAlpha);
        expect(Math.max(...fixed(32, 80).slice(0, 3).map((v, c) => Math.abs(v - fixed(96, 80)[c])))).toBeLessThan(20);
        expect(fixed(96, 32)[3], 'the rolled sleeve on the upper arm stays cloth').not.toBe(skinAlpha);
        for (const limb of ['arm', 'hand', 'leg', 'shin', 'foot']) {
          const covered = uniform(limb + side);
          expect(covered(96, 80)[3], `${limb}: uniform cloth and gloves are not skin`).not.toBe(skinAlpha);
          expect(covered(96, 80).slice(0, 3), `${limb}: authored paint stays`).toEqual([247, 221, 147]);
        }
      }
    }
  }
});

test('the asset validator rejects every contract violation, and every production asset passes it', async () => {
  const weaponIcons = Object.values(catalog)
    .filter(def => def.id.startsWith('weapon.'))
    .map(def => def.iconId);
  expect(new Set(weaponIcons).size).toBe(weaponIcons.length);
  for (const id of weaponIcons) {
    const asset = manifest.find(entry => entry.id === id);
    expect(asset?.icon, id).toBeTruthy();
    expect(readFileSync(asset!.icon!, 'utf8'), id).not.toMatch(/<text\b/i);
  }
  const crowdIO = await assetIO(),
    temporary = mkdtempSync(join(tmpdir(), 'crowd-delivery-'));
  try {
    const { doc, def } = fixture(),
      buffer = doc.getRoot().listBuffers()[0];
    def.crowdSkin = true;
    def.textureMode = 'baseColor';
    def.decayVariants = [];
    def.glb = join(temporary, 'body.glb');
    const primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0];
    const owner = doc
      .createAccessor()
      .setType('SCALAR')
      .setArray(new Float32Array([0, 0, 0]))
      .setBuffer(buffer);
    primitive
      .setAttribute('_CROWD_PART', owner)
      .setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(new Uint16Array(12)).setBuffer(buffer))
      .setAttribute(
        'WEIGHTS_0',
        doc
          .createAccessor()
          .setType('VEC4')
          .setArray(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]))
          .setBuffer(buffer),
      );
    await crowdIO.write(def.glb, doc);
    const absentLow = await validateAssets([def]);
    expect(absentLow.flatMap(row => row.errors)).toContain(`missing low GLB ${join(temporary, 'body.low.glb')}`);
    owner.setScalar(2, 1);
    await crowdIO.write(join(temporary, 'body.low.glb'), doc);
    const badOwner = await validateAssets([def]);
    expect(badOwner.find(row => row.id === `${def.id}:lod0:low`)?.errors).toContain('body: semantic owner is not weighted at vertex 2');
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  // Read every runtime crowd LOD/tier/coat. Missing or corrupt files fail the
  // read; semantic checks also cover the appended monkey tail at LOD2.
  for (const def of (manifest as AssetDef[]).filter(asset => asset.crowdSkin)) {
    for (const decay of [undefined, ...def.decayVariants])
      for (const [lod, path] of [def.glb, def.lods?.lod1, def.lods?.lod2].entries()) {
        expect(path, `${def.id}:lod${lod} must be declared`).toBeTruthy();
        for (const low of [false, true]) {
          const file = variantPath(path!.replace(/\.glb$/, low ? '.low.glb' : '.glb'), decay);
          const report = validateDocument(await crowdIO.read(file), def, 0, lod);
          expect(
            report.errors.filter(error => error.includes('semantic owner')),
            file,
          ).toEqual([]);
        }
      }
  }
  // Disabled sockets must not masquerade as authored lights after wreck exports strip their metadata.
  const lightFixture = { nodes: [{ name: 'light:headlight' }], scenes: [{ nodes: [0] }] };
  expect(extractLights(lightFixture).errors).toEqual(['light:headlight: light anchor is missing ss_light']);
  expect(extractLights({ ...lightFixture, nodes: [{ name: 'disabled:headlight' }] }).errors).toEqual([]);
  // A named owner is a valid binding; an anonymous emitter must still be counted.
  const grouped = {
    nodes: [
      { name: 'lamps', children: [1] },
      { mesh: 0 },
      {
        name: 'light:lamp',
        extras: { ss_light: { type: 'point', color: 'light_led_white', intensity: 1, range: 5, emissiveNodes: ['lamps'] } },
      },
    ],
    scenes: [{ nodes: [0, 2] }],
    meshes: [{ primitives: [{ material: 0 }] }],
    materials: [{ name: 'emi_windowGlow' }],
  };
  expect(extractLights(grouped).errors).toEqual([]);
  expect(extractLights(grouped).unreferencedEmissive).toEqual([]);
  expect(extractLights({ ...grouped, nodes: grouped.nodes.slice(0, 2), scenes: [{ nodes: [0] }] }).unreferencedEmissive).toEqual(['node1']);
  expect(
    extractLights({
      ...grouped,
      nodes: [
        { name: 'lamps', children: [1] },
        { mesh: 0, extras: { decorativeEmissive: true } },
      ],
      scenes: [{ nodes: [0] }],
    }).unreferencedEmissive,
  ).toEqual([]);
  const owners = {
    nodes: [
      { name: 'root', children: [1, 2] },
      { name: 'roofLamp', children: [3] },
      { name: 'lightsFront', children: [4] },
      { name: 'roofLens', mesh: 0 },
      { name: 'headLens', mesh: 0 },
    ],
    scenes: [{ nodes: [0] }],
    meshes: [{ primitives: [{ material: 0 }, { material: 1 }] }, { primitives: [{ material: 1 }] }],
    materials: [...grouped.materials, { name: 'pal_uiDark' }],
  };
  const packedOwners = {
    ...owners,
    nodes: [{ name: 'root', children: [1] }, { name: 'lightsFront', children: [2] }, { mesh: 0 }, { mesh: 0 }, { mesh: 1 }],
    scenes: [{ nodes: [0, 3, 4] }],
  };
  expect(bindEmitter(packedOwners, 'roofLens', [owners])).toEqual(['emitter:root:3']);
  const binding = fixture(),
    scene = binding.doc.getRoot().listScenes()[0],
    emitter = binding.doc.getRoot().listNodes()[0];
  emitter.setName('lampLens');
  scene.addChild(binding.doc.createNode('body').addChild(emitter));
  binding.doc.getRoot().listMaterials()[0].setName('emi_windowGlow');
  scene.addChild(
    binding.doc
      .createNode('light:lamp')
      .setExtras({ ss_light: { type: 'point', color: 'light_led_white', intensity: 1, range: 5, emissiveNodes: ['lampLens'] } }),
  );
  await optimizeDocument(binding.doc, binding.def);
  expect(
    binding.doc
      .getRoot()
      .listNodes()
      .some(n => n.getName() === 'lampLens'),
  ).toBe(true);
  expect(validateDocument(binding.doc, { ...binding.def, budget: { ...binding.def.budget, fileKB: Infinity } }, 1024).errors).toEqual([]);
  const lost = fixture(),
    authoredBinding = fixture();
  authoredBinding.doc.getRoot().listScenes()[0].addChild(authoredBinding.doc.createNode('missing'));
  lost.doc
    .getRoot()
    .listScenes()[0]
    .addChild(
      lost.doc
        .createNode('light:lamp')
        .setExtras({ ss_light: { type: 'point', color: 'light_led_white', intensity: 1, range: 5, emissiveNodes: ['missing'] } }),
    );
  expect(validateDocument(lost.doc, lost.def, 1024, 0, authoredBinding.doc).errors).toContain(
    'light:lamp: emissive node missing is missing',
  );
  // A fitted template can carry its uniform scale on a parent rather than the
  // story rig's root. The copied standing reset must not apply that scale twice.
  const template = new Document(),
    parent = template.createNode('assetScale').setScale([1.25, 1.25, 1.25]);
  const root = template
    .createNode('root')
    .setExtras({
      marker: 'retained',
      ss_standingPose: JSON.stringify({ root: { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1.25, 1.25, 1.25] } }),
    });
  template.createScene().addChild(parent);
  parent.addChild(root);
  const bind = root.getWorldMatrix();
  adoptStandingBind(template);
  const reset = JSON.parse(root.getExtras().ss_standingPose as string).root;
  expect(reset.scale).toEqual([1, 1, 1]);
  root.setScale(reset.scale);
  expect(root.getWorldMatrix()).toEqual(bind);
  expect(parent.getScale()).toEqual([1.25, 1.25, 1.25]);
  expect(root.getExtras().marker).toBe('retained');

  const { doc, def } = fixture();
  expect(validateDocument(doc, def, 1024).errors).toEqual([]);
  const cases: [string, (d: Document, a: AssetDef) => void][] = [
    [
      'dimensions.x',
      (_d, a) => {
        a.dimensions.x = 5;
      },
    ],
    [
      'node wheel',
      (_d, a) => {
        a.requiredNodes.push('wheel');
      },
    ],
    [
      'forward front',
      d => {
        d.getRoot().listNodes()[1].setTranslation([-1, 0, 0]);
      },
    ],
    [
      'triangles',
      (_d, a) => {
        a.budget.triangles = 0;
      },
    ],
    [
      'fileKB',
      (_d, a) => {
        a.budget.fileKB = 0;
      },
    ],
    [
      'material: unknown',
      d => {
        d.getRoot().listMaterials()[0].setName('pal_unknown');
      },
    ],
    [
      'non-finite',
      d => {
        d.getRoot()
          .listAccessors()[0]
          .setArray(new Float32Array([NaN, 0, 0, 1, 0, 0, 0, 1, 1]));
      },
    ],
    [
      'missing ss_light',
      d => {
        d.getRoot().listScenes()[0].addChild(d.createNode('light:headlight'));
      },
    ],
    [
      'palette token',
      d => {
        d.getRoot()
          .listScenes()[0]
          .addChild(d.createNode('light:headlight').setExtras({ ss_light: { type: 'point', color: '#ffffff', intensity: 1, range: 5 } }));
      },
    ],
    [
      'outside 0..10',
      d => {
        d.getRoot()
          .listScenes()[0]
          .addChild(
            d.createNode('light:headlight').setExtras({ ss_light: { type: 'point', color: 'light_led_white', intensity: 11, range: 5 } }),
          );
      },
    ],
    [
      'does not reach the ground',
      d => {
        d.getRoot()
          .listScenes()[0]
          .addChild(
            d
              .createNode('light:headlight')
              .setTranslation([0, 10, 0])
              .setExtras({ ss_light: { type: 'spot', color: 'light_led_white', intensity: 1, range: 1, angle: 45 } }),
          );
      },
    ],
    [
      'emissive node missing',
      d => {
        d.getRoot()
          .listScenes()[0]
          .addChild(
            d
              .createNode('light:headlight')
              .setExtras({ ss_light: { type: 'point', color: 'light_led_white', intensity: 1, range: 5, emissiveNodes: ['missing'] } }),
          );
      },
    ],
    [
      'has no light anchor',
      d => {
        d.getRoot().listMaterials()[0].setName('emi_windowGlow');
      },
    ],
    [
      'degenerate',
      d => {
        d.getRoot().listAccessors()[0].setArray(new Float32Array(9));
      },
    ],
  ];
  for (const [error, mutate] of cases) {
    const fresh = fixture();
    mutate(fresh.doc, fresh.def);
    expect(validateDocument(fresh.doc, fresh.def, 1024).errors.join('\n'), error).toContain(error);
  }
  expect(new Set(manifest.map(a => a.id)).size).toBe(manifest.length);
  // Per change: the first shipped asset of every category plus the school bus (door/seat node contract) end to end.
  // The whole inventory (1,262 reports, about 80 s on the Mac and > 5 min on a runner) is in tests/nightly/content-invariants.
  const assets = manifest as AssetDef[],
    categories = [...new Set(assets.map(a => a.category))];
  const sample = [
    ...categories.map(category => assets.find(a => a.category === category && a.lods?.lod1)).filter(a => a !== undefined),
    assets.find(a => a.id === 'veh.school-bus')!,
  ];
  const reports = await validateAssets(sample, true);
  expect(reports.length).toBeGreaterThanOrEqual(sample.length);
  expect(reports.flatMap(r => r.errors.map(e => `${r.id}: ${e}`))).toEqual([]);

  // PO 11-29 "No roof" (P1; 11-08 APC, 11-21, 11-25 L2 fire engine "convertible"): every rideable vehicle covers every seat with
  // an opaque roof at every LOD. A straight-down ray over each seat anchor must hit opaque hull 0.5-1.6 m above the seat; glazing
  // (blend or alpha < 0.5) does not count, a ladder or light bar higher up does not either. The runtime half (no occupant cutaway
  // opens that roof) is tests/shared/render-contracts.test.ts checkSeatedBodyFrame.
  const io = await assetIO(),
    seatPattern = /^(driverSeat|crewSeat\d+|passenger\d+|seat_\d+)$/,
    down = new Vector3(0, -1, 0);
  const uncovered: string[] = [];
  for (const asset of new Set(vehicles.map(v => v.asset))) {
    const def = assets.find(entry => entry.id === asset)!;
    for (const file of [def.glb, def.lods!.lod1!, def.lods!.lod2!]) {
      const doc = await io.read(file),
        nodes = doc.getRoot().listNodes();
      const opaque: Triangle[] = [];
      for (const node of nodes) {
        const mesh = node.getMesh();
        if (!mesh) continue;
        const matrix = new Matrix4().fromArray(node.getWorldMatrix());
        for (const prim of mesh.listPrimitives()) {
          const material = prim.getMaterial();
          if (material && (material.getAlphaMode() === 'BLEND' || material.getBaseColorFactor()[3] < 0.5)) continue;
          const position = prim.getAttribute('POSITION')!,
            index = prim.getIndices()?.getArray(),
            v: number[] = [];
          const corner = (i: number) => new Vector3().fromArray(position.getElement(index ? index[i] : i, v)).applyMatrix4(matrix);
          for (let i = 0; i + 2 < (index ? index.length : position.getCount()); i += 3)
            opaque.push(new Triangle(corner(i), corner(i + 1), corner(i + 2)));
        }
      }
      const seats = nodes.filter(n => seatPattern.test(n.getName()));
      expect(seats.length, `${file}: seat anchors`).toBeGreaterThan(0);
      for (const seat of seats) {
        const p = new Vector3().setFromMatrixPosition(new Matrix4().fromArray(seat.getWorldMatrix())),
          hit = new Vector3();
        const ray = new Ray(new Vector3(p.x, p.y + 1.6, p.z), down);
        if (!opaque.some(t => ray.intersectTriangle(t.a, t.b, t.c, false, hit) && hit.y > p.y + 0.5))
          uncovered.push(`${file} ${seat.getName()}`);
      }
    }
  }
  expect(uncovered, 'seats without an opaque roof above them').toEqual([]);
}, 120_000);
