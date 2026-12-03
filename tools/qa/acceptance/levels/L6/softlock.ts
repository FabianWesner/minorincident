/** Owns the level's read-only softlock invariants and browser evidence projection. */
import type { SoftlockFactory } from '../../../../playtest/softlock-policy';
export const createSoftlock: SoftlockFactory = () => {
  return {
    level: 'L6',
    invariant() {
      return false;
    },
    sample({ m }, row) {
      if (m.state.l6) {
        const s = m.state.l6,
          anchor = m.state.marker ? m.def.anchors[m.state.marker] : undefined;
        row.l6 = {
          phase: s.phase,
          marker: m.state.marker,
          anchor: anchor && { x: anchor.x, z: anchor.z },
          strayed: s.strayed,
          wait: s.waitFor?.kind,
        };
      }
    },
  };
};
