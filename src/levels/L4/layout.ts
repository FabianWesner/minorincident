import { moveFairhavenCellar } from '../../content/fairhavenCellar';
import { freestanding, moveOffSolids } from '../../content/districts/placementClearance';
import { l4, l4Anchors, l4CollapseGroups, l4Edges, l4Line } from './data';
import { l4Dressing } from '../../content/districts/fairhaven/camp';
export { l4Dressing, type L4Dressing, type L4DressingKind } from '../../content/districts/fairhaven/camp';
import { l4BreachSides, l4BreachSite, l4Breaches } from './perimeter';
import type { DistrictLayout, Placement } from '../../content/districts/types';
import { dAtan2, dCos, dSin, dHypot } from '../../core/deterministicMath';

const H = Math.PI / 2;

/**
 * The Alphas (PO 10-13: "add more alphas. The current one has zero chance."), in spawn order: when (seconds after the turn), from which
 * street mouth or door (`at`, or an `l4Edges` id), and their job (src/levels/L4/L4Collapse.ts): `line` goes for the standing soldiers of
 * the line that holds now, `west` / `north` / `south` charge through that authored E26 slot first (the north and south ones wait for the
 * gun-nest beat), `armor` waits for the armour beat. `high`: high tier only (the low tier has four). No actor is spawned by the layout.
 */
export const l4AlphaEmergence: readonly {
  anchor: string;
  edgeId?: string;
  at?: readonly [number, number];
  job: 'line' | 'west' | 'north' | 'south' | 'armor';
  afterTurnS: number;
  high?: boolean;
}[] = [
  // PO 2026-11-30 (L4 initial fight -33 %): 5 high / 4 low; the second line-1 Alpha (nw), the south-west line Alpha and the second armour
  // Alpha (ne) are gone; the west slot, both gun-nest Alphas, the east line Alpha (high) and the armour-beat Alpha remain.
  // Both approaches start around the southwest corner. Farther north the west
  // block traps the first Alpha, and the eastern approach crosses the army's fire.
  // Q-192: start the announced wall attack during the alarm; the first minute no longer has an internal tent wave.
  { anchor: 'l4-alpha-west-slot', at: [-47, 37], job: 'west', afterTurnS: 6 },
  // The two gun-nest Alphas (south, north), staggered, then one more at the nests line (high tier only).
  { anchor: 'l4-alpha-south', at: [-47, 37], job: 'south', afterTurnS: 84 },
  { anchor: 'l4-alpha-north', edgeId: 'north', job: 'north', afterTurnS: 92 },
  { anchor: 'l4-alpha-east', edgeId: 'east', job: 'line', afterTurnS: 100 },
  // The armour beat: the northwest alley reaches the fallen north line before the
  // deadline; the west street left it on the approach during the armour push.
  { anchor: 'l4-alpha-west', edgeId: 'nw-alley', job: 'armor', afterTurnS: 138 },
];

/**
 * Three existing pallets with clear ground on both sides. Systems resolve the named endpoints into E26 slots and own HP,
 * blockers and broken visuals; placementId identifies the intact static pallet they replace (never leave both blockers).
 * Indices address the existing north, west and south l4Line runs, preserving the reception and convoy dressing.
 */
export const l4BreakableLine = (
  [
    ['north', 6],
    ['west', 13],
    ['south', 20],
  ] as const
).map(([side, index]) => {
  const pallet = l4Line[index];
  const dressingIndex = l4Dressing.findIndex(d => d.kind === 'sandbag' && d.x === pallet.x && d.z === pallet.z);
  const id = `l4-line-${side}`;
  return {
    id,
    lineIndex: index,
    placementId: `l4-sandbag-${dressingIndex}`,
    emergenceAnchor: `l4-alpha-${side}`,
    anchors: { center: `${id}-center`, a: `${id}-a`, b: `${id}-b`, inside: `${id}-inside`, outside: `${id}-outside` },
  };
});

/**
 * L4 copy of the D-FAIR layout: authored L4 anchors (the cellar anchors come from the layout's own cellar and door placements)
 * and the clean army/city dressing. Feeds collision, navigation and rendering alike (the same pattern as the L2/L3 layout copies).
 */
export function levelFourLayouts(layouts: DistrictLayout[]): DistrictLayout[] {
  return structuredClone(layouts).map(layout => {
    if (layout.district !== 'D-FAIR') return layout;
    moveFairhavenCellar(layout);
    const door = layout.anchors['kessler-cellar-door'],
      inner = layout.anchors['cellar-interior'];
    for (const [name, [x, z]] of Object.entries(l4Anchors)) layout.anchors[name] = { position: [x, 0, z], yaw: 0 };
    for (const [i, [x, z]] of l4CollapseGroups.entries()) layout.anchors[`l4-street-edge-${i}`] = { position: [x, 0, z], yaw: 0 };
    for (const entry of l4AlphaEmergence) {
      const [x, z] = entry.at ?? l4Edges.find(e => e.id === entry.edgeId)!.at;
      layout.anchors[entry.anchor] = { position: [x, 0, z], yaw: -dAtan2(l4.map.centre.z - z, l4.map.centre.x - x) };
    }
    // PO 10-23 breach rings: just inside each breach site of the military wall.
    for (const side of l4BreachSides) {
      const { centre } = l4BreachSite(side),
        o = l4Breaches[side].out;
      // Q-283: keep the whole ring and a walking body clear. The northern
      // gap now faces the triage aisle; its marker stays beyond the tent face.
      const inset = side === 'north' ? 8.2 : side === 'west' ? 4.4 : 2.5;
      layout.anchors[`l4-breach-${side}`] = {
        position: [centre.x - o.x * inset - (side === 'north' ? 0.9 : 0), 0, centre.z - o.z * inset],
        yaw: 0,
      };
    }
    for (const line of l4BreakableLine) {
      const p = l4Line[line.lineIndex],
        yaw = p.yaw === 0 ? 0 : H;
      const inward = p.yaw === 0 ? [0, p.z < 0 ? 1 : -1] : [1, 0];
      const set = (name: string, dx = 0, dz = 0) => {
        layout.anchors[name] = { position: [p.x + dx, 0, p.z + dz], yaw };
      };
      set(line.anchors.center);
      // The existing pallet is 1.4 m along local X; the approach anchors clear its 1.19 m depth plus character radius.
      set(line.anchors.a, -0.7 * dCos(yaw), 0.7 * dSin(yaw));
      set(line.anchors.b, 0.7 * dCos(yaw), -0.7 * dSin(yaw));
      set(line.anchors.inside, 2.4 * inward[0], 2.4 * inward[1]);
      set(line.anchors.outside, -2.4 * inward[0], -2.4 * inward[1]);
    }
    const metro = layout.anchors['metro-entrance'];
    if (metro)
      for (const name of ['photo-l4-metro-entrance-safe', 'pair-metro-entrance'])
        layout.anchors[name] = { position: [metro.position[0], 0, metro.position[2]], yaw: 0 };
    if (door) layout.anchors['l4-cellar-door'] = { position: [...door.position], yaw: l4.cellar.outwardYaw };
    // The cellar yard: the player arrives at the stair foot, the brace socket is on the back wall (model local (-3.1, -0.4), yaw pi/2).
    if (inner) {
      const [cx, , cz] = inner.position;
      layout.anchors['l4-cellar-in'] = { position: [cx + 0.3, 0, cz - 0.5], yaw: 0 };
      // Keep the enlarged ring at zoom 1.5 clear of the cellar's back wall.
      layout.anchors['l4-brace'] = { position: [cx - 0.4, 0, cz + 2.2], yaw: 0 };
    }
    const add = (id: string, assetId: string, x: number, z: number, yaw = 0, scale = 1) => {
      const p: Placement = {
        id,
        assetId,
        position: [x, 0, z],
        yaw,
        scale: [scale, scale, scale],
        minTier: 0,
        maxTier: 5,
        allowRoad: true,
        lightGroup: 'l4',
        visualAabb: { min: [x - 1, 0, z - 1], max: [x + 1, 1.5, z + 1] },
      };
      layout.placements.push(p);
    };
    for (const [i, e] of l4Dressing.entries()) add(`l4-${e.kind}-${i}`, e.assetId, e.x, e.z, e.yaw ?? 0, e.scale ?? 1);
    // The convoy parks along x = -11: the planter (and its flowers) that D-FAIR puts at (-10, -19) sat in the APC's lane.
    layout.colliders = layout.colliders.filter(c => c.id !== 'dressing:planter:22');
    layout.decorations = layout.decorations?.filter(f => dHypot(f.position[0] + 10, f.position[2] + 19) > 1);
    // The low complete-route sample put sprinter 376 behind this bin at
    // (-24, -19.2); its hull pinched the continuous route to the plaza even
    // though the coarse nav grid remained connected. Keep the same dressing
    // on the sidewalk edge, outside that approach lane.
    const binId = 'prop.trash-bin:19',
      bin = layout.placements.find(p => p.id === binId);
    if (bin) {
      const dx = -1.0;
      bin.position = [bin.position[0] + dx, bin.position[1], bin.position[2]];
      bin.visualAabb = {
        min: [bin.visualAabb.min[0] + dx, bin.visualAabb.min[1], bin.visualAabb.min[2]],
        max: [bin.visualAabb.max[0] + dx, bin.visualAabb.max[1], bin.visualAabb.max[2]],
      };
      for (const c of layout.colliders)
        if (c.id === binId || c.id.startsWith(`${binId}/`)) {
          c.aabb.min[0] += dx;
          c.aabb.max[0] += dx;
        }
    }
    const { x, z, half, topM } = l4.opening.sirenMast;
    layout.colliders.push({ id: 'l4-hand-siren', minTier: 0, maxTier: 5, aabb: { min: [x - half, 0, z - half], max: [x + half, topM, z + half] } });
    const s = l4.calm.step,
      [x0, x1, z0, z1] = [s.x - s.halfX, s.x + s.halfX, s.z - s.halfZ, s.z + s.halfZ];
    layout.surfaces.push({ surface: 'wood', height: s.topM, polygon: [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]] });
    layout.lightGroups.push({ id: 'l4', offAt: 5 });
    moveOffSolids(layout, freestanding);
    return layout;
  });
}
