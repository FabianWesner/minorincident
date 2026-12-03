/**
 * Level 1 views: the fire station bay shutter that rolls down behind the courier at the end of the level, the lab
 * accident (LabAccidentView) and the L1 music arc director (L1Arc) that the audio service builds for this level.
 */
import { BoxGeometry, Color, Group, Mesh, Vector3 } from 'three/webgpu';
import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { L1ArcDirector } from './L1Arc';
import { LabAccidentView } from './LabAccidentView';
import { onboardingWidget } from './onboardingWidget';
import { completedObjective } from './completedObjective';

/** Close the bay only after the player enters. No ending camera, fade or scripted movement. */
class FireShutter implements LevelView {
  private shutter: Group | null = null;
  private closedAt: number | null = null;
  private framing = false;
  private readonly focus = new Vector3();
  private readonly offset = new Vector3();
  private readonly stop: (() => void) | undefined;
  constructor(private readonly host: LevelViewHost) {
    const ui = host.missionUI();
    this.stop = ui?.onUpdated(({ mission }) => {
      const completed = host.world.level?.id === 'L1' && mission.state.phase === 'playing' ? completedObjective(mission) : undefined;
      if (completed) ui.showCompletedObjective(completed.text);
    });
  }
  camera(): void {
    const { world, view } = this.host;
    const beat = world.level?.id === 'L1' ? world.systems.missions?.state.l1?.beat : undefined;
    if (beat && world.storyLock && !view.spot) {
      this.focus.set(beat.fx, 0.8, beat.fz);
      this.offset.setFromSphericalCoords(13, view.polar, view.azimuth);
      view.cinematic({ position: this.focus.clone().add(this.offset).toArray() as [number, number, number],
        target: this.focus.toArray() as [number, number, number] });
      this.framing = true;
    } else if (this.framing) { this.framing = false; view.follow(); }
  }
  story(): void {
    const { world, materials, scene } = this.host;
    const mission = world.systems.missions,
      door = mission?.def.anchors['fire-bay-door'];
    const closed = mission?.def.id === 'L1' && mission.state.gates['fire-shutter'] === false;
    if (mission?.def.id !== 'L1' || !door || !materials) return;
    if (!this.shutter) {
      const ground = world.systems.districts?.groundHeight(door.x, door.z) ?? 0;
      const group = new Group();
      group.position.set(door.x, ground, door.z);
      // The closing leaf must remain a solid, readable surface in the follow camera's
      // courier reveal. Applying the see-through material here erased it at entry.
      const shutter = new Mesh(new BoxGeometry(3.6, 3.2, 0.12), materials.fromColor('story:shutter', new Color('#b44a3e')));
      const seamMaterial = materials.fromColor('story:shutter-seam', new Color('#682a28'));
      for (let i = 1; i < 8; i++) {
        const seam = new Mesh(new BoxGeometry(3.56, 0.035, 0.015), seamMaterial);
        seam.position.set(0, -1.6 + i * 0.4, -0.067);
        shutter.add(seam);
      }
      shutter.position.y = 3.5;
      shutter.scale.y = 0.001;
      shutter.name = 'bay-shutter';
      shutter.castShadow = true;
      // Face the shutter across the door -> trigger (inward) axis: the bay may open east or north.
      const inside = mission.def.anchors['fire-bay-trigger'];
      if (inside) group.rotation.y = Math.atan2(inside.x - door.x, inside.z - door.z);
      group.add(shutter);
      this.shutter = group;
      scene.add(group);
    }
    if (closed) {
      this.closedAt ??= world.tick;
      const progress = Math.min(1, Math.max(0, (world.tick - this.closedAt) / 60));
      const leaf = this.shutter.children[0];
      leaf.scale.y = Math.max(0.001, progress);
      leaf.position.y = 3.5 - 1.6 * progress;
      this.shutter.visible = true;
    } else {
      this.closedAt = null;
      this.shutter.visible = false;
    }
  }
  dispose(): void {
    this.stop?.();
    if (!this.shutter) return;
    this.shutter.removeFromParent();
    this.shutter.traverse(o => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.shutter = null;
  }
}

export const levelOneViews: LevelViews = {
  hudWidget: onboardingWidget,
  create: (host, stage) => {
    if (stage === 'early') {
      host.postEffect(effect => effect.setDof(true));
      return [{ stage: 'early', update: () => host.setCourierOverlaysVisible(!(host.world.level?.id === 'L1' &&
        host.world.scenario === 'L1' && host.world.systems.missions?.state.gates['fire-shutter'] === false)),
      dispose: () => host.setCourierOverlaysVisible(true) }];
    }
    if (stage !== 'actors') return [];
    return [new FireShutter(host), new LabAccidentView(host)];
  },
  soundArc: (seed, epoch) => new L1ArcDirector(seed, epoch),
};
