/** Owns the level's checkpoint storage format and entry-beat timing for playtest segments. */
import { ordinarySnapshot, type SnapshotPolicy } from '../snapshotPolicy';
import { l8Of } from '../../../../../src/levels/L8/access';
export const snapshotPolicy: SnapshotPolicy = {
  ...ordinarySnapshot,
  defer: (_world, id) => id.startsWith('arena-'),
  ready(world, id) {
    const m = world.systems.missions!,
      arena = l8Of(m)?.state.arenas.find(a => `arena-${a.id}` === id);
    if (!arena) return true;
    return (
      m.state.phase === 'playing' &&
      arena.ids.every(n => {
        const e = world.entities.get(n);
        return !e?.emerging && (arena.openingAttack === undefined || e?.infected?.specialAttack?.attackId !== arena.openingAttack);
      })
    );
  },
};
