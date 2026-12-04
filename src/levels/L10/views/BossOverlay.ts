import { l10PursuitOf } from '../services';
import { Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { worldFlag } from '../../../sim/level/worldFlags';
import { l10Of } from '../access';

/** The finale's pursuit boss health-bar timing and exposed weak spot. */
export class BossOverlay implements LevelView {
  private readonly weakSpot = new Mesh(
    new SphereGeometry(0.42, 12, 8),
    new MeshBasicNodeMaterial({ color: 0xff5a2a, toneMapped: false, fog: false, depthTest: false, transparent: true, opacity: 0.9 }),
  );
  constructor(private readonly host: LevelViewHost) {
    this.weakSpot.name = 'boss-weak-spot';
    this.weakSpot.visible = false;
    this.weakSpot.renderOrder = 95;
  }
  update(): void {
    const bars = this.host.healthBars(), world = this.host.world;
    if (!bars) return;
    if (this.weakSpot.parent !== bars) bars.add(this.weakSpot);
    const excluded: number[] = [];
    if (l10Of(world.systems.missions) && !world.systems.missions?.state.states['cure-installed'])
      for (const entity of world.entities.iterate()) if (entity.infected?.pursuit) excluded.push(entity.id);
    bars.setMandatoryExclusions(excluded);
    const mega = l10Of(world.systems.missions) ? l10PursuitOf(world)?.entity() : undefined;
    this.weakSpot.visible = !!mega && mega.health.current > 0 && !mega.hidden && !mega.infected?.hidden &&
      worldFlag(world, 'bossVulnerable') &&
      (!!mega.levelActor?.l10Finale?.armourBroken || (mega.infected?.megaWeakTicks ?? 0) > 0 || mega.infected?.megaPhase === 3);
    if (mega && this.weakSpot.visible) {
      const p = mega.transform;
      this.weakSpot.position.set(p.x - Math.cos(p.yaw) * 0.55, p.y + 1.05, p.z + Math.sin(p.yaw) * 0.55);
      this.weakSpot.scale.setScalar(0.9 + 0.15 * Math.sin(world.tick / 6));
    }
  }
  dispose(): void {
    this.host.healthBars()?.setMandatoryExclusions([]);
    this.weakSpot.removeFromParent();
    this.weakSpot.geometry.dispose();
    this.weakSpot.material.dispose();
  }
}
