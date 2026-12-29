import type { AccentFire } from '../../presentation/levelViewConfig';
import { l2 } from './data';

// The first 6.5 m half span starts at x=88.1. The deck is 3.185 m
// above the bottom of the piers on every delivered tier.
const endOfStreetX = 84.92;
const firstSpanX = 88.1;
export const bridgeApproachM = {
  x: (endOfStreetX + firstSpanX) / 2,
  z: 30.2,
  span: firstSpanX - endOfStreetX,
  carriageway: 5.7,
  shoulder: 0.32,
  deckY: 3.185,
};

// Distant fire line beyond the station fence, along the back of the market
// and behind the houses on the evacuation route. Keep the streets passable.
const vergeM = 1.28;
const buildingM = 1.94;
const smokeLeadS = 3.2;
const daylightRadiance = 0.86;
function fire(x: number, z: number, radius = vergeM, car = false): AccentFire {
  return { x, z, radius, car, radiance: daylightRadiance, preburnS: smokeLeadS };
}
export const rescueFires = [
  fire(-82.5, 35.3),
  fire(-46.01, 26.78, vergeM, true),
  fire(-39.6, 22.84, buildingM),
  fire(-26.1, -8.7),
  fire(-34.27, -37.7),
  fire(...l2.rescue.danger.smoke, buildingM),
  fire(-61.53, -23.23, vergeM, true),
  fire(-70.66, -25.23, vergeM, true),
  { ...fire(-72.08, 10.96, buildingM), radiance: 0.25 },
  fire(-45.5, 36.12, buildingM),
  fire(-25.55, 38.41),
  fire(-10.49, 41.37, buildingM),
  fire(6.78, 41.48, buildingM),
  fire(30.2, 36.3, buildingM),
  fire(58.19, 42.33, buildingM),
  fire(64.07, 42.17, buildingM),
  fire(74.9, 43.11, buildingM),
  fire(73.84, 23.68, buildingM),
  fire(71.78, 35.41),
];
