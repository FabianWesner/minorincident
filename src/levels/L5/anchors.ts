/** Mission and camera anchor names for the damaged Fairhaven district. */
type P = readonly [number, number];

/** Named world points authored into the L5 layout copy (the cellar anchors come from the layout's own cellar placement). */
export const l5Anchors: Record<string, P> = {
  // Replaced from the actual shared entry door by levelFiveLayouts.
  'l5-out': [66.4, 41.74],
  'l5-plaza': [-17, 3],
  'l5-metro-foot': [38.1854, -50.6],
  'photo-l5-basement-exit': [66.4, 41.74],
  'photo-l5-sign-of-life': [-45, 42.4],
  'photo-l5-group-of-five': [10, -39],
  'photo-l5-metro-shelter': [40.7854, -60.4],
  'photo-l5-metro-doors': [37.7854, -48.5],
};
