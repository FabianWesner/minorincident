import { EntityCache, type EpochClock } from '../../EntityCache';
import type { FigureTable } from './figureTable';

/** The light bodies come first and draw everybody; the full one follows for whoever stands large in the picture. */
export type Detail = 'light' | 'full';
/** Loads and dresses one file; `dispose` gives its memory back. */
export interface FigureSource<Model> {
  load(file: string, detail: Detail): Promise<Model>;
  dispose(model: Model): void;
}
interface Slot<Model> {
  pending?: Promise<void>;
  /** Stays empty when it failed. */
  model?: Model;
}

/**
 * Decides for each body whether a film figure draws it, and holds the files. Exactly one side draws a body:
 * - nobody changes sides while in view, so neither a late file nor a quality change swaps a person before the player's eyes;
 * - a person who can turn is a film figure only once both files are there, so nobody turns back into an old figure;
 * - a file that cannot be loaded leaves its looks with the crowd.
 */
export class FigureRoster<Model> {
  private readonly slots = new Map<string, Slot<Model>>();
  private readonly drawn: EntityCache<boolean>;
  private disposed = false;

  constructor(
    private readonly table: FigureTable,
    private readonly source: FigureSource<Model>,
    clock: EpochClock,
  ) {
    this.drawn = new EntityCache(clock);
  }

  /** The file that draws this body, or undefined: the crowd does. Call it once a frame for each body, before either side draws. */
  fileOf(id: number, look: string, infected: boolean, inView: boolean): string | undefined {
    const figure = this.table[look];
    if (!figure) return undefined;
    const before = this.drawn.get(id, look);
    if (!before && !(before === false && inView)) this.drawn.set(id, this.ready(look), look);
    if (!this.drawn.get(id, look)) return undefined;
    return infected && figure.turned ? figure.turned : figure.file;
  }

  /** Everything is there to draw this look, whatever happens to the person. */
  ready(look: string): boolean {
    const files = this.filesOf(look);
    return files.length > 0 && files.every(file => !!this.slots.get(key(file, 'light'))?.model);
  }

  /** Starts loading and resolves when it is settled; a failure is told once and never thrown, the crowd has the look then. */
  async request(look: string, detail: Detail = 'light'): Promise<void> {
    await Promise.all(this.filesOf(look).map(file => this.slot(file, detail).pending));
  }

  /** The best body there is for the size it is drawn at. */
  model(file: string, detail: Detail): Model | undefined {
    const light = this.slots.get(key(file, 'light'))?.model;
    return detail === 'light' ? light : (this.slots.get(key(file, 'full'))?.model ?? light);
  }

  /** At the change of a level: files of other looks give their memory back, bodies are decided anew. */
  keep(looks: Iterable<string>): void {
    const wanted = new Set([...looks].flatMap(look => this.filesOf(look)));
    this.drawn.clear();
    for (const [name, slot] of this.slots) {
      if (wanted.has(name.slice(0, name.lastIndexOf(':')))) continue;
      this.slots.delete(name);
      if (slot.model !== undefined) this.source.dispose(slot.model);
    }
  }

  dispose(): void {
    this.keep([]);
    this.disposed = true;
  }

  private filesOf(look: string): string[] {
    const figure = this.table[look];
    if (!figure) return [];
    return figure.turned ? [figure.file, figure.turned] : [figure.file];
  }

  private slot(file: string, detail: Detail): Slot<Model> {
    const name = key(file, detail),
      known = this.slots.get(name);
    if (known) return known;
    const slot: Slot<Model> = {};
    this.slots.set(name, slot);
    slot.pending = this.source.load(file, detail).then(
      model => {
        // Asked for in a level that is gone by now.
        if (this.disposed || this.slots.get(name) !== slot) this.source.dispose(model);
        else slot.model = model;
      },
      (error: unknown) => {
        console.warn(`[figures] ${name} could not be loaded, the crowd draws it: ${String(error)}`);
      },
    );
    return slot;
  }
}
const key = (file: string, detail: Detail) => `${file}:${detail}`;
