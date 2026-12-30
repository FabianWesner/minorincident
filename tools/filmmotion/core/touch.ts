// One body has another in its hands or teeth: what the attacker's moves tell and the other one's body answers.
//
// The game decides that there is a hit, when, and for how long somebody is held; crowd/street/attacks.ts turns that into a `Touch`, the same
// on the page and in the worker, in the very tick of the hit. The attacker keeps his palms and his mouth on `at` and `hands` while it lasts, and
// these places are taken anew each tick from the skin of the other one as drawn: she may turn, bend or step, he goes with her. Whoever is held
// moves only his own body (Figure.hit, a flinch, a hand that pushes at `by`); nothing here writes into a figure.
export type Touch = {
  /** Who does it, by his number in the game. */
  by: number;
  kind: 'swipe' | 'seize' | 'shove' | 'hammer' | 'bite' | 'swoop' | 'ankle' | 'snap' | 'slam';
  /** The body of the other one that is struck, bitten or held (skeleton.ts, `B`). */
  body: number;
  /** The place on the skin, world, metres. While he holds on it moves with her. */
  at: number[];
  /** Where the push goes, a unit vector: away from him; sideways as well for a swipe, down for blows from above, towards him for a grab. */
  way: number[];
  /** How hard, as speed in m/s that it gives to a body of 60 kg: a swipe 0.7, a shove 1.6, a brute twice that. */
  force: number;
  /** The game's tick of the hit, and the tick at which he lets go: the same one for a blow. */
  from: number; until: number;
  /** Where his left and right palm lie on her, for as long as he holds. */
  hands: (number[] | undefined)[];
};
