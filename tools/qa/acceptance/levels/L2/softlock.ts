/** Owns the level's read-only softlock invariants and browser evidence projection. */
import type { SoftlockFactory } from '../../../../playtest/softlock-policy';
export const createSoftlock: SoftlockFactory = () => {
  return {
    level: 'L2',
    invariant({ m, p }) {
      return !!(m.state.l2 && p.hidden && !m.state.states.boarded);
    },
    sample({ w, m }, row, invariant) {
      if (m.state.l2) {
        const s = m.state.l2,
          truck = w.entities.get(s.truckId)!;
        row.l2 = {
          phase: s.phase,
          seated: s.seated,
          boarded: m.state.states.boarded,
          rideS: s.rideS,
          rideV: s.rideV,
          departAt: s.departAt,
          arrivedAt: s.arrivedAt,
          invariant,
          props:
            s.phase === 'alarm'
              ? w.systems.props?.items
                  .filter(prop => {
                    const p = prop.collider.translation();
                    return Math.hypot(p.x - truck.transform.x, p.z - truck.transform.z) < 8;
                  })
                  .map(prop => ({
                    id: prop.id,
                    asset: prop.assetId,
                    half: prop.half,
                    home: prop.home,
                    centre: prop.collider.translation(),
                    rotation: prop.collider.rotation(),
                  }))
              : undefined,
        };
      }
    },
  };
};
