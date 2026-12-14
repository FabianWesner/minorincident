import { streetSurvey } from './streetSurvey';
import { terraceTrim } from './commerceWalls';
import type { DistrictArt } from '../../../render/districtArt';

/** Signs occupy the outside corners of the two residential blocks. */
export const corridorArt: DistrictArt = {
  bakedLayout: streetSurvey,
  dressing: terraceTrim,
  streetNames(x, z) {
    const cross = x < -85 ? 'Station Rd' : x < 0 ? 'Elm Cross' : x < 87 ? 'Pine Cross' : 'On-ramp Rd';
    return [z < 0 ? 'Grove Blvd' : 'Oak Ave', cross];
  },
  // Small patches between the back fences and along the verge. The shared
  // planter rejects paving and follows the height of the actual lawn.
  groundCover: [
    // Riparian grass, motor pool verge and the rough beyond the depot.
    [-165.2, -162.6, -32, -9, 34],
    [-165.3, -162.2, 9, 32, 36],
    [-160, -126, -45, -35, 53],
    [-160, -127, 35, 45, 46],
    [133, 201, -44, -33, 52],
    [204, 208, -42, -26, 24],
    [135, 204, 26, 43, 59],
    [204, 208, 13, 35, 32],
    [131, 171, -32, -14, 53],
    [131, 162, 13, 31, 39],
    [171, 209, 20, 33, 48],
    [213, 246, 16, 44, 66],
    [213, 246, -44, -15, 66],
    [-116, -94, 22.58, 23.48, 24],
    [-87, -59, 22.63, 23.48, 28],
    [-53, -20, 22.56, 23.48, 30],
    [-10, 36, 22.6, 23.48, 38],
    [45, 82, 22.54, 23.48, 32],
    [89, 123, 22.6, 23.48, 30],
    [-116, -93, 32.62, 33.6, 24],
    [-86, -60, 32.56, 33.62, 28],
    [-51, -19, 32.56, 33.62, 29],
    [-12, 36, 32.56, 33.62, 40],
    [45, 82, 32.56, 33.62, 33],
    [90, 124, 32.56, 33.62, 28],
  ],
};
