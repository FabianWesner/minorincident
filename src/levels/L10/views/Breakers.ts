import { Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { relay } from './plant';
import { finale, tripBreaker } from '../data/finale';
import type { LevelView, LevelViewHost } from '../../../render/levelView';

/** The three authored arena breaker boxes: relay cabinets with a live/dark lamp and the reset prompt while one is down. */
export class Breakers implements LevelView {
  private readonly cabinet = relay();
  private readonly led = new SphereGeometry(0.06, 8, 6);
  private readonly live = new MeshBasicNodeMaterial({ color: '#58ffe0', toneMapped: false });
  private readonly dead = new MeshBasicNodeMaterial({ color: '#ff3322', toneMapped: false });
  private readonly models = new Map<number, { root: Group; lamp: Mesh }>();
  constructor(private readonly host: LevelViewHost) {}
  private modelsFor(): { id: number; entity: import('../../../sim/world/types').EntitySnapshot; object: Group; lamp: Mesh }[] {
    const world = this.host.world,
      mission = world.systems.missions,
      out: { id: number; entity: import('../../../sim/world/types').EntitySnapshot; object: Group; lamp: Mesh }[] = [];
    if (!mission || !this.host.materials) return out;
    for (let i = 0; i < finale.breakers.length; i++) {
      const id = mission.state.actors[`arena-breaker-${i}`],
        entity = id === undefined ? undefined : world.entities.get(id);
      if (!entity) continue;
      let model = this.models.get(id);
      if (!model) {
        const root = new Group(),
          body = new Mesh(this.cabinet, this.host.materials.fromVertexColors('compound:relay')),
          lamp = new Mesh(this.led, this.live);
        body.castShadow = body.receiveShadow = true;
        lamp.position.y = 1.55;
        lamp.scale.setScalar(2.4);
        root.add(body, lamp);
        model = { root, lamp };
        this.models.set(id, model);
      }
      out.push({ id, entity, object: model.root, lamp: model.lamp });
    }
    return out;
  }
  prewarm(): void {
    this.scenery();
  }
  scenery(): void {
    const world = this.host.world,
      mission = world.systems.missions,
      active = mission?.state.counters['active-breaker'] ?? 0,
      seed = world.seed;
    for (const { id, entity, object, lamp } of this.modelsFor()) {
      const target = this.host.interactions()?.entityObject(entity);
      if (target && object.parent !== target) {
        for (const child of [...target.children]) child.removeFromParent();
        target.add(object);
      }
      let box = -1;
      for (let i = 0; i < finale.breakers.length; i++)
        if (mission?.state.actors[`arena-breaker-${i}`] === id) box = i;
      const down = active > 0 && tripBreaker(seed, active - 1) === box;
      lamp.material = down ? this.dead : this.live;
    }
  }
  update(): void {
    const world = this.host.world,
      mission = world.systems.missions,
      player = world.entities.get(1);
    if (!mission || !player) return;
    const active = mission.state.counters['active-breaker'] ?? 0,
      box = active > 0 ? tripBreaker(world.seed, active - 1) : -1;
    for (const { id } of this.modelsFor()) {
      const entity = world.entities.get(id);
      if (!entity) continue;
      const isActive = active > 0 && mission.state.actors[`arena-breaker-${box}`] === id;
      this.host.interactions()?.presentInteraction(id, {
        ring: isActive && Math.hypot(player.transform.x - entity.transform.x, player.transform.z - entity.transform.z) <= 16,
        caption: isActive ? 'Hold E: reset the breaker' : '',
      });
    }
    this.scenery();
  }
  dispose(): void {
    for (const { root } of this.models.values()) root.removeFromParent();
    this.models.clear();
    this.cabinet.dispose();
    this.led.dispose();
    this.live.dispose();
    this.dead.dispose();
  }
}
