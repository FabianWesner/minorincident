import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { l7DepartureOf } from '../services';
import { isFollower } from '../../../render/HealthBars';

class DepartureLighting implements LevelView {
  constructor(private readonly host: LevelViewHost) {
    const districts = host.districts();
    if (districts?.world.level?.id === 'L7')
      districts.occlusion.setTerrainHeight(Math.max(0, ...districts.world.districts.flatMap(d => [
        ...d.layout.surfaces.map(surface => surface.height ?? 0),
        ...d.decay.colliders.filter(collider => collider.walkable).map(collider => collider.aabb.max[1]),
      ])));
  }
  update(): void {
    const followers = [];
    for (const entity of this.host.world.entities.iterate()) if (isFollower(entity)) followers.push(entity.id);
    this.host.healthBars()?.setUnoccludedEntities(followers);
  }
  scenery(): void {
    this.host.districts()?.northgate(false);
  }
  fieldLights(): void {
    const lighting = this.host.lighting(), focus = this.host.view.focus;
    if (lighting) lighting.field.groundHeight.value = this.host.world.systems.districts?.groundHeight(focus.x, focus.z) ?? 0;
  }
  lightRig(): void {
    const lighting = this.host.lighting();
    if (lighting) lighting.backdropHaze.value = l7DepartureOf(this.host.world)?.cinematic ? 1 : 0;
  }
  dispose(): void { this.host.healthBars()?.setUnoccludedEntities([]); this.host.districts()?.occlusion.setTerrainHeight(0); }
}

export const levelSevenViews: LevelViews = {
  create: (host, stage) => stage === 'actors' && host.world.scenario === 'L7' ? [new DepartureLighting(host)] : [],
};
