import { BoxGeometry, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import type { LevelView, LevelViewHost } from '../../../render/levelView';

/** The one-use arena switch, its status lamp and its interaction presentation. */
export class ArenaSwitch implements LevelView {
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly led = new SphereGeometry(0.06, 8, 6);
  private readonly red = new MeshBasicNodeMaterial({ color: '#ff3322', toneMapped: false });
  private readonly armed = new MeshBasicNodeMaterial({ color: '#7dfff0', toneMapped: false });
  private readonly dark = new MeshBasicNodeMaterial({ color: '#2a2f3a' });
  private readonly model = new Group();
  private readonly lamp = new Mesh(this.led, this.red);
  constructor(private readonly host: LevelViewHost) {
    const materials = host.materials;
    if (!materials) return;
    const body = new Mesh(this.box, materials.get('uiDark'));
    body.scale.set(0.7, 1.15, 0.6);
    body.position.y = 0.575;
    body.castShadow = true;
    const cap = new Mesh(this.box, materials.get('schoolBusYellow'));
    cap.scale.set(0.8, 0.16, 0.7);
    cap.position.y = 1.23;
    const plate = new Mesh(this.box, materials.get('schoolBusYellow'));
    plate.scale.set(0.5, 0.32, 0.04);
    plate.position.set(0, 0.7, -0.32);
    this.lamp.name = 'switch-lamp';
    this.lamp.scale.setScalar(2.6);
    this.lamp.position.y = 1.5;
    this.model.add(body, cap, plate, this.lamp);
  }
  update(): void {
    const world = this.host.world, mission = world.systems.missions;
    const id = mission?.state.actors['arena-gate-switch'];
    const entity = id === undefined ? undefined : world.entities.get(id), player = world.entities.get(1);
    if (!mission || !entity) return;
    const ring = mission.state.phase === 'playing' && !!player && !entity.interactable?.completed &&
      !!mission.state.states['cure-installed'] && !mission.state.states['cure-released'] &&
      Math.hypot(player.transform.x - entity.transform.x, player.transform.z - entity.transform.z) <= 16;
    this.host.interactions()?.presentInteraction(entity.id, {
      ring, caption: 'Press E: electrify the gate, then lure the Mega through it (one use)',
    });
  }
  prewarm(): void { this.scenery(); }
  scenery(): void {
    const world = this.host.world, mission = world.systems.missions;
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
    this.box.dispose();
    this.led.dispose();
    this.red.dispose();
    this.armed.dispose();
    this.dark.dispose();
  }
}
