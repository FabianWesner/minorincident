import { expect, test, vi } from 'vitest';
import { InstancedMesh, MeshLambertNodeMaterial, Scene, type Node, type NodeMaterial } from 'three/webgpu';
import { normalWorld } from 'three/tsl';
import { L8Gates } from '../../../src/levels/L8/views/L8Gates';
import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import { seeThroughKeep } from '../../../src/render/SeeThrough';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

/** The mask of a lit material is built before its light. Asking for the lit normal there draws the whole surface black. */
function asksForLitNormal(mask: Node) {
  let found = false;
  mask.traverse(node => (found ||= node === normalWorld));
  return found;
}

test('the keeper gates are cut open over her without losing their light', () => {
  vi.stubGlobal('__QA_HOOKS__', true);
  const light = new Lighting(new Scene()),
    materials = new Materials(light);
  const gates = new L8Gates({ systems: {}, tick: 0 } as unknown as SimWorld, materials);
  const material = (gates.children[0] as InstancedMesh).material as NodeMaterial;
  expect(material).toBeInstanceOf(MeshLambertNodeMaterial);
  expect(material.maskNode).toBeTruthy();
  expect(asksForLitNormal(seeThroughKeep() as Node)).toBe(true);
  expect(asksForLitNormal(material.maskNode as Node)).toBe(false);
  materials.dispose();
  light.dispose();
  vi.unstubAllGlobals();
});
