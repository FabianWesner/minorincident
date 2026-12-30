/** Where the hands of somebody forcing a door are: metres ahead of the feet, heaving to and fro, and above the ground. The bar and the body both follow it. */
export const pryReach = (tick: number, start: number) => 0.45 + 0.1 * Math.sin(((tick - start) / 60 / 0.9) * Math.PI * 2);
export const pryHeight = 1.02;
