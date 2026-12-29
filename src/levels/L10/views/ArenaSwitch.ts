import { Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { relay } from './plant';
import type { LevelView, LevelViewHost } from '../../../render/levelView';

/** The one-use arena switch, its status lamp and its interaction presentation. */
export class ArenaSwitch implements LevelView {
  private readonly cabinet = relay();
  private readonly led = new SphereGeometry(0.06, 8, 6);
  private readonly red = new MeshBasicNodeMaterial({ color: '#ff3322', toneMapped: false });
  private readonly armed = new MeshBasicNodeMaterial({ color: '#7dfff0', toneMapped: false });
  private readonly dark = new MeshBasicNodeMaterial({ color: '#2a2f3a' });
  private readonly model = new Group();
  private readonly lamp = new Mesh(this.led, this.red);
  constructor(private readonly host: LevelViewHost) {
    const materials = host.materials;
    if (!materials) return;
    const body = new Mesh(this.cabinet, materials.fromVertexColors('compound:relay'));
    body.castShadow = body.receiveShadow = true;
    this.lamp.name = 'switch-lamp';
    this.lamp.scale.setScalar(2.6);
    this.lamp.position.y = 1.5;
    this.model.add(body, this.lamp);
  }
  update(): void {
    const world = this.host.world,
      mission = world.systems.missions;
    const id = mission?.state.actors['arena-gate-switch'];
    const entity = id === undefined ? undefined : world.entities.get(id),
      player = world.entities.get(1);
    if (!mission || !entity) return;
    const ring =
      mission.state.phase === 'playing' &&
      !!player &&
      !entity.interactable?.completed &&
      !!mission.state.states['cure-installed'] &&
      !mission.state.states['cure-released'] &&
      Math.hypot(player.transform.x - entity.transform.x, player.transform.z - entity.transform.z) <= 16;
    this.host.interactions()?.presentInteraction(entity.id, {
      ring,
      caption: 'Press E: electrify the gate, then lure the Mega through it (one use)',
    });
  }
  prewarm(): void {
    this.scenery();
  }
  scenery(): void {
    const world = this.host.world,
      mission = world.systems.missions;
    const id = mission?.state.actors['arena-gate-switch'];
    const entity = id === undefined ? undefined : world.entities.get(id);
    if (!mission || !entity) return;
    const object = this.host.interactions()?.entityObject(entity);
    if (!object) return;
    if (this.model.parent !== object) {
      for (const child of [...object.children]) child.removeFromParent();
      object.add(this.model);
    }
    if (mission.def.anchors['cure-console'] && mission.state.states['arena-equipped'])
      this.lamp.material = mission.state.states['gate-spent'] ? this.dark : entity.interactable?.completed ? this.armed : this.red;
  }
  dispose(): void {
    this.model.removeFromParent();
    this.cabinet.dispose();
    this.led.dispose();
    this.red.dispose();
    this.armed.dispose();
    this.dark.dispose();
  }
}
