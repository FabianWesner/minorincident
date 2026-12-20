import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { RoutineProps } from '../../../src/render/npc/RoutineProps';
import { WaterFlow } from '../../../src/render/npc/WaterFlow';

test('watering starts at the tilted rose including the hand offset and ends with the pour', () => {
  const props = new RoutineProps();
  const arc = props.children.find(child => child instanceof WaterFlow)!;
  try {
    props.begin();
    const wrist = new Matrix4().makeRotationZ(-0.88).setPosition(3, 1.4, 4);
    props.held('watering-can', wrist, 42, undefined, 0.095);
    props.pour(42, { x: 3.65, z: 4.2 }, { x: 3, y: 0.7, z: 4, yaw: 0 }, 3);
    props.finish();
    const tip = new Vector3(0.354 + 0.095 - 0.025, -0.114, 0).applyMatrix4(wrist);
    expect(props.spouts.get(42)?.distanceTo(tip)).toBeLessThan(0.001);
    expect(arc.visible).toBe(true);
    const segment = new Matrix4();
    arc.getMatrixAt(0, segment);
    expect(new Vector3().setFromMatrixPosition(segment).distanceTo(tip)).toBeLessThan(0.05);
    props.begin();
    props.finish();
    expect(arc.visible).toBe(false);
  } finally {
    props.dispose();
  }
});
