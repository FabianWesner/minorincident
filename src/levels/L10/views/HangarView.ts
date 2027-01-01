import { Group } from 'three';
import { FilmScene } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { feetOffset } from '../../../render/View';
import { insideCureHangar } from '../data/story';
import { HangarScene, hangarSeconds, heldSize, smilesAt } from './hangarScene';

/** Films the conversation in the hangar while it goes on in the game. A key ends both. */
export class HangarView implements LevelView {
  /** The cure on its way from hand to hand. */
  readonly object = new Group();
  private readonly scene: FilmScene;
  private play?: HangarScene;
  private cast: number[] = [];
  constructor(private readonly host: LevelViewHost) {
    this.scene = new FilmScene(host);
    this.object.name = 'Research hangar • the cure';
    this.object.visible = false;
  }
  camera(): void {
    const { world, view } = this.host,
      state = world.systems.missions?.state,
      her = world.entities.get(1);
    const someone = (role: string) => {
      const e = world.entities.get(state?.actors[`hangar-${role}`] ?? 0);
      return e && e.health.current > 0 && !e.infected && !e.hidden ? e : undefined;
    };
    const voss = someone('voss');
    if (
      !state ||
      !her ||
      !voss ||
      state.phase !== 'playing' ||
      state.steps.research?.status !== 'active' ||
      state.states['hangar-dialogue-done'] ||
      !(state.counters['hangar-line'] || state.counters['hangar-line-ticks']) ||
      !insideCureHangar(her.transform)
    )
      return this.stop();
    if (!this.scene.due('hangar')) return;
    if (!this.scene.running || !this.play) {
      const ruiz = someone('ruiz'),
        sam = someone('sam');
      this.cast = [1, voss.id, ruiz?.id, sam?.id].filter(id => id !== undefined);
      this.play = new HangarScene(
        { her: 1, voss: voss.id, ruiz: ruiz?.id, sam: sam?.id },
        { ruiz: { ...(ruiz ?? voss).transform }, sam: { ...(sam ?? voss).transform } },
        her.transform.y - feetOffset,
      );
      this.scene.shots.players = new Set(this.cast);
    }
    const t = hangarSeconds(state.counters['hangar-line'], state.counters['hangar-line-ticks']);
    this.scene.shots.reaction = t >= smilesAt ? t - smilesAt + 0.4 : undefined;
    if (this.scene.play('hangar', t, this.play.cuts) === undefined) return this.stop();
    const parts = new Map(this.play.roles(t, world.tick - Math.round(t * 60)));
    for (const id of this.cast) this.scene.stage.play(id, parts.get(id));
    this.carry(this.play.carried(t));
    if (state.subtitle) view.filmLine.say({ text: state.subtitle.text, at: world.tick, until: world.tick + 1 }, world.tick);
  }
  private carry(at: ReturnType<HangarScene['carried']>): void {
    if (at && !this.object.children.length) {
      // The one she will wear on her back. A film figure plays her, so her own model with all that hangs on it is out of the lens.
      const cure = this.host.character()?.getObjectByName('backpack-story-prop')?.clone();
      if (cure) {
        cure.position.set(0, 0, 0);
        cure.scale.multiplyScalar(heldSize);
        cure.visible = true;
        cure.traverse(part => part.layers.set(0));
        this.object.add(cure);
      }
    }
    this.object.visible = !!at;
    if (!at) return;
    this.object.position.set(at[0], at[1], at[2]);
    this.object.rotation.y = at[3];
  }
  private stop(): void {
    this.object.visible = false;
    if (this.scene.running) this.scene.stop();
    if (this.scene.skipped) this.host.view.filmLine.skip();
    if (this.play) this.host.view.filmLine.clear();
    this.play = undefined;
  }
  dispose(): void {
    this.stop();
  }
}
