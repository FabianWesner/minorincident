/**
 * Whom the game's own crowd still draws, because his film figure is not loaded. In every picture somebody is drawn by the one or
 * by the other, never by both and never by nobody. While a film shot runs he keeps his body until the next cut.
 */
export class Understudies {
  private now = new Set<number>();
  private last = new Set<number>();
  /** The picture has cut since people last changed bodies. */
  private cut = false;
  /** Before every picture: `shot` is that of a film scene. */
  see(shot?: { readonly cut: boolean }) {
    this.cut ||= !shot || shot.cut;
  }
  /** Everybody in reach is asked about anew. */
  begin() {
    [this.last, this.now] = [this.now, this.last];
    this.now.clear();
  }
  /** Whether the film figure may come on. `loaded`: it is there. */
  gives(id: number, loaded: boolean, acting = false): boolean {
    // A scripted action can span reaction shots and the cut back to play.
    if (loaded && (!this.last.has(id) || (this.cut && !acting))) return true;
    this.now.add(id);
    return false;
  }
  /** It may, but its turn comes with a later picture. */
  waits(id: number) {
    if (this.last.has(id)) this.now.add(id);
  }
  end() {
    this.cut = false;
  }
  /** Newly on, so his model of the game has to be there. */
  *fresh() {
    for (const id of this.now) if (!this.last.has(id)) yield id;
  }
  /** He was drawn by the crowd a moment ago. */
  had(id: number) {
    return this.now.has(id) || this.last.has(id);
  }
  plays(id: number) {
    return this.now.has(id);
  }
}
