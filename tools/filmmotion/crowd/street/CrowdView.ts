// The game's crowd draws whom the film has no figure for; the others stand here as film figures.
import { CrowdView as Live } from '../../../../src/render/CrowdView';
import { Matrix4, Vector3 } from 'three/webgpu';
import { CivilianBatch } from '../../../../src/render/npc/civilian/CivilianBatch';
import { CivilianCrowd } from '../../../../src/render/npc/CivilianCrowd';
import type { Lighting } from '../../../../src/render/Lighting';
import type { View } from '../../../../src/render/View';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { usesCivilianBody } from '../../../../src/render/crowdModels';
import { Film } from './film';
import { castOf, looksOf } from './appear';
import { casting, film as figures } from './given';
import { filmed } from './who';

type Draws = { drawFigure(e: EntitySnapshot, ...rest: unknown[]): void };
const at = new Matrix4();
const film = () => (globalThis as { film?: Film }).film;
const inner = Live.prototype as unknown as Draws, own = inner.drawFigure;
inner.drawFigure = function (this: Draws, e, ...rest) { if (!filmed(e)) own.call(this, e, ...rest); else if (film()?.understudies.plays(e.id)) own.call(this, film()!.staged(e), ...rest); };
// Townspeople as well stand where the scene has them.
type Person = { drawPerson(e: EntitySnapshot, ...rest: unknown[]): number | undefined };
const batch = CivilianBatch.prototype as unknown as Person, townsperson = batch.drawPerson;
batch.drawPerson = function (this: Person, e, ...rest) { return townsperson.call(this, film()?.understudies.plays(e.id) ? film()!.staged(e) : e, ...rest); };

// The flash of a shot belongs at the muzzle that is drawn.
const muzzle = CivilianCrowd.prototype.shotMuzzle;
CivilianCrowd.prototype.shotMuzzle = function (id, direction) {
  const o = film()?.all.get(id), up = o?.d.figure.hold;
  // Not yet at the shoulder. Whoever aims already has the barrel where the last picture showed it.
  if (o?.armed && up && up.up < 1) film()!.fires(id);
  // The gunner remains armed while both hands are on a vehicle step. A shot can arrive before the gun is drawn again.
  return o?.armed && !o.out && o.d.figure.weapon ? new Vector3(...(o.d.figure.muzzle as [number, number, number])) : muzzle.call(this, id, direction);
};

// The things people hold are drawn with those of the crowd, which empties and fills that list every picture.
const fill = CivilianCrowd.prototype.update;
CivilianCrowd.prototype.update = function (...all) {
  fill.apply(this, all);
  film()?.things(this.props);
};

export class CrowdView extends Live {
  private readonly film = new Film(this.world, this, (this.shading as unknown as { lighting: Lighting }).lighting);
  protected override replacedAsset(asset: string) {
    const pair = casting?.strict && casting.table?.[asset];
    if (!pair || !asset.startsWith('inf.')) return false;
    return !!this.film.chosen?.has(pair.file) && (!pair.turned || this.film.chosen.has(pair.turned));
  }
  override async init(view?: View) {
    // The game's own crowd has put down whom it can draw before it first waits for a file.
    const old = super.init(view), { definitions } = this as unknown as { definitions: Map<string, { asset: string }> }, table = casting?.strict ? casting.table : undefined;
    await Promise.all([old, this.film.load(table && castOf(looksOf(this.world, definitions, table), table, figures))]);
  }
  override update(view?: View, alpha = 1) {
    const a = performance.now();
    if (view) this.film.admit(view, alpha);
    this.understudy();
    super.update(view, alpha);
    this.film.cost.old += performance.now() - a;
    this.flashes();
    if (view) this.film.update(view, alpha);
    this.spots();
  }
  /** The old model is asked for as soon as somebody needs it, not when he is first seen. */
  private understudy() {
    for (const id of this.film.understudies.fresh()) {
      const e = this.world.entities.get(id), def = e?.infected && !usesCivilianBody(e) ? this.definitions.get(this.figureKey(e)) : undefined;
      if (def) void this.requestBatch(def, 'lod1');
    }
  }
  /** Whom a hit lights up just now, as bright and as long as the game says. Townspeople who turned have never lit up there, nor do they here. */
  private flashes() {
    const { all, crowd: { flashes } } = this.film;
    if (!flashes) return;
    flashes.clear();
    for (const [id, f] of this.feedback) {
      const o = all.get(id), much = o && !usesCivilianBody(o.e) ? this.flashStrength(o.e, f) : 0;
      if (o && o.d.row >= 0 && much > 0 && much < 1) flashes.set(o.d.row, Math.round(much * 100));
    }
  }
  /** The soft dark spot the game puts under each infected (its townspeople and heroine have theirs from ContactShadows, here as there): under the drawn hips, until the body has come to rest. */
  private spots() {
    const { shadows } = this, room = shadows.instanceMatrix.count;
    let n = shadows.count;
    for (const { d: { figure: f }, e, out } of this.film.all.values()) {
      if (out || n >= room || e.faction !== 'infected' || (f.dead && f.body.asleep)) continue;
      const [x, , z] = f.skin.hip;
      shadows.setMatrixAt(n++, at.makeTranslation(x, this.shadowHeight(x, z), z));
    }
    if (n === shadows.count) return;
    shadows.count = n;
    shadows.visible = true;
    shadows.instanceMatrix.clearUpdateRanges();
    shadows.instanceMatrix.addUpdateRange(0, n * 16);
    shadows.instanceMatrix.needsUpdate = true;
  }
  override dispose() { this.film.dispose(); super.dispose(); }
}
