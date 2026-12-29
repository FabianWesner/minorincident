import { expect, test } from 'vitest';
import type { Object3D, Quaternion, Vector3 } from 'three';
import { GroundContacts } from '../../src/render/characters/GroundContacts';
import { createSurvivorPlaceholder } from '../../src/render/characters/placeholder';
import { disposeCharacter, resolveRig } from '../../src/render/characters/rig';

test('a cheap gait retains its touchdown heading while the body turns through the end of swing and phase wrap', () => {
  const model = createSurvivorPlaceholder('female');
  const rig = resolveRig(model);
  const rest = new Map<Object3D, { position: Vector3; quaternion: Quaternion }>();
  model.traverse(node => rest.set(node, { position: node.position.clone(), quaternion: node.quaternion.clone() }));
  const contacts = new GroundContacts(rig, true);
  const sample = (phase: number, heading: number) => {
    for (const [node, pose] of rest) {
      node.position.copy(pose.position);
      node.quaternion.copy(pose.quaternion);
    }
    model.rotation.y = -heading;
    model.updateMatrixWorld(true);
    contacts.update(phase, 0.3, 0, 1, 0.55);
    const contact = contacts.contact(0)!;
    return { yaw: contact.yaw, x: contact.target.x, z: contact.target.z };
  };
  try {
    sample(0.4, 0);
    sample(0.65, 0.05);
    sample(0.85, 0.1);
    const landed = sample(0.94, 0.15);
    for (const [phase, heading] of [[0.96, 0.2], [0.98, 0.25], [0.995, 0.3], [0.01, 0.31]]) {
      const contact = sample(phase, heading);
      expect(contact.yaw).toBeCloseTo(landed.yaw, 10);
      expect(contact.x).toBeCloseTo(landed.x, 10);
      expect(contact.z).toBeCloseTo(landed.z, 10);
    }
  } finally {
    disposeCharacter(model);
  }
});
