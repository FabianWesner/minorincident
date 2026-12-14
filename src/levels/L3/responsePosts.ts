const fixtureY = 0.055;
export const powerLine = { start: 178.43, z: -11.58, interval: 13.72, spans: 2, base: fixtureY };

// Only fixed wrecks. Keep each side-resting body inside the old footprint.
export const onSide = [
  'l3-crashed-59',
  'l3-police-vehicle-14',
  'l3-highway-car',
  'l3-abandoned-87',
  'l3-roadblock-0-2',
  'l3-roadblock-1-0',
  'l3-roadblock-2-2',
  'l3-roadblock-3-0',
].map(id => 'D-CORRIDOR/' + id);
