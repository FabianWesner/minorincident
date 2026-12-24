// A negative shoulder inset hangs the arms further out: a wide trunk then clears a raised arm.
// `rushing` replaces `upright` in the fast gaits, where a deep hunch would be taken for a fall.
// `hang` (rad) lets the arms of a wide-boned heavy hang down and forward instead of standing off.
// `bent` (rad) folds the elbows further, on the weight side and on the other: forearms carried in front of a big belly.
// Side carrying the weight, resting cant, and the amount of arm drag.
type Strike = 'reach' | 'swipe' | 'brace' | 'shield' | 'crawl' | 'low' | 'scream' | 'authored';
type Carriage = Record<
  string,
  [side: number, cant: number, drag: number, strike: Strike, fit?: { shoulderInset: number; upright: number; rushing?: number; slight?: true; hang?: number; bent?: readonly [lead: number, other: number] }]
>;
const carriage: Carriage = {
  'inf.common-worker': [1, 0.19, 0.91, 'reach'],
  'inf.jogger': [-1, 0.09, 0.54, 'reach'],
  'inf.suburban-mom': [-1, 0.22, 0.73, 'reach'],
  'inf.delivery-driver': [1, 0.14, 0.63, 'reach'],
  'inf.cashier': [-1, 0.16, 0.84, 'reach'],
  'inf.bbq-dad': [1, 0.085, 0.67, 'reach', { shoulderInset: -0.045, upright: -0.12, rushing: -0.08 }],
  'inf.bathrobe-neighbor': [-1, 0.2, 1, 'reach', { shoulderInset: 0, upright: -0.62, rushing: -0.34 }],
};

export const streetInfected = new Set(Object.keys(carriage));
const workers: Carriage = {
  'inf.firefighter': [1, 0.13, 0.43, 'swipe'],
  'inf.hazmat': [-1, 0.19, 0.39, 'swipe'],
  'inf.riot-cop': [1, 0.075, 0.29, 'shield'],
  'inf.nurse': [-1, 0.298, 0.88, 'reach'],
  'inf.screamer': [1, 0.072, 1.04, 'scream'],
  'inf.bloated': [1, 0.208, 0.63, 'brace', { shoulderInset: -0.13, upright: 0, bent: [0.55, 0.22] }],
  'inf.armored-football': [-1, 0.091, 0.54, 'brace'],
  'inf.brute': [1, 0.153, 0.5, 'low', { shoulderInset: -0.04, upright: -0.08, hang: 0.34 }],
  'inf.butcher': [1, 0.089, 0.37, 'low', { shoulderInset: -0.04, upright: -0.17 }],
  'inf.crawler': [-1, 0.175, 0.44, 'crawl'],
  'inf.alpha': [1, 0.185, 0.88, 'authored'],
  'inf.alpha-worker': [-1, 0.107, 0.63, 'authored'],
  'inf.alpha-fire': [1, 0.091, 0.54, 'authored', { shoulderInset: 0.065, upright: -0.1 }],
  'inf.alpha-hoodie': [-1, 0.159, 0.94, 'authored', { shoulderInset: 0.145, upright: 0.08, slight: true }],
  'inf.alpha-suit': [1, 0.22, 0.71, 'authored'],
  'inf.mega-alpha': [-1, 0.099, 0.78, 'low'],
  'inf.mega-alpha-ember': [1, 0.13, 0.82, 'low'],
  'inf.mega-alpha-ashen': [-1, 0.161, 0.94, 'low'],
};
export const specialInfected = new Set(Object.keys(workers));

// Residents who turn inherit a reaching gait on their original civilian skeleton.
const turned: Carriage[string] = [-1, 0.175, 0.81, 'reach'];
export function carriageOf(model: string) {
  return model.startsWith('npc.') ? turned : (carriage[model] ?? workers[model]);
}
