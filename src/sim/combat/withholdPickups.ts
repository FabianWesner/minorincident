import type { Combat } from './Combat';
/** Remove withheld grants from the live racks through the ordinary loadout command. */
export function withholdPickups(combat: Combat, ids: string[]): void {
    for (const id of ids) combat.withheld.add(id);
    const st = combat.runner.loadout.state,
      drop = new Set(ids);
    const left = st.LEFT.rack.map(s => s.id).filter(id => !drop.has(id)),
      right = st.RIGHT.rack.map(s => s.id).filter(id => !drop.has(id));
    if (left.length === st.LEFT.rack.length && right.length === st.RIGHT.rack.length) return;
    combat.setLoadout(left.length ? left : ['weapon.fists'], right.length ? right : ['weapon.kick']);
}
