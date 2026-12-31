type Person = { id: number; transform: { x: number; z: number } };
type Choice = { person: Person; file: string; tone: number };

/** Decisions are made once, on admission. Keep the people, not a snapshot of
 * their positions, so later arrivals see the group where it is now. */
export class Neighbours {
  private readonly chosen = new Map<number, Choice>();

  choose(person: Person, file: string, alternatives: string[], colours: number) {
    const old = this.chosen.get(person.id);
    if (old) return old;
    const scores = new Map<string, number>();
    const tones = new Map<string, number[]>();
    for (const other of this.chosen.values()) {
      if (other.file !== file && !alternatives.includes(other.file)) continue;
      const dx = person.transform.x - other.person.transform.x;
      const dz = person.transform.z - other.person.transform.z;
      const d = dx * dx + dz * dz;
      if (d > 100) continue;
      const weight = 1 / (1 + d);
      scores.set(other.file, (scores.get(other.file) ?? 0) + weight);
      const used = tones.get(other.file) ?? new Array<number>(colours * 2).fill(0);
      used[other.tone % colours] += weight;
      used[colours + hair(other.tone, colours)] += weight;
      tones.set(other.file, used);
    }
    for (const candidate of alternatives) {
      if ((scores.get(candidate) ?? 0) < (scores.get(file) ?? 0)) file = candidate;
    }
    const used = tones.get(file);
    let tone = person.id % colours;
    if (used) {
      for (let i = 1; i < colours; i++) {
        const candidate = (person.id + i) % colours;
        if (used[candidate] < used[tone]) tone = candidate;
      }
    }
    // A group can outnumber the shirts. Pair the next shirt with a
    // different hair and accessory colour when its first match is near.
    if (used) {
      let best = Infinity;
      const shirt = tone;
      for (let i = 0; i < colours; i++) {
        const candidate = shirt + ((person.id + i) % colours) * colours;
        const score = used[colours + hair(candidate, colours)];
        if (score < best) {
          best = score;
          tone = candidate;
        }
      }
    }
    const choice = { person, file, tone };
    this.chosen.set(person.id, choice);
    return choice;
  }
}

export const hair = (tone: number, colours: number) => (tone * 7 + 3 + Math.floor(tone / colours)) % colours;
