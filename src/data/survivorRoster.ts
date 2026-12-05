/**
 * The five named survivors the courier finds and carries through the rest of the campaign: who they are (name, skin, role)
 * and how they follow. Where each one hides is the finding level's own data.
 */

/** Followers (E08 escort follow without a fail state) in every level: 2-5 m behind, run slower than the player and every
 *  infected; wait calls, cover search, reaction time, follower HP and the regrouping grace after a rescue. */
export const survivorFollow = {
  minM: 2,
  maxM: 5,
  runMs: 3.8,
  walkMs: 2.6,
  /** A level column's regroup run and an injured survivor's limp (self defence). */
  columnMs: 2.2,
  limpMs: 1.4,
  waitCallM: 10,
  waitEveryS: 12,
  coverM: 8,
  reactS: 1.2,
  hp: 60,
  rescueGraceS: 10,
};

export interface RosterSurvivor {
  key: 'dale' | 'rosa' | 'okafor' | 'mia' | 'sam';
  name: string;
  /** Aftermath skin in the asset manifest. */
  model: string;
  role: string;
}

/** The shelter's first survivor outside the roster (shelter slot 0, or drawn with the aftermath skin). */
export const shelterLead = { key: 'shelter-0', model: 'npc.marcus.aftermath', name: 'Marcus' } as const;
export const survivorRoster: readonly RosterSurvivor[] = [
  {
    key: 'dale',
    name: 'Dale',
    model: 'npc.dale.aftermath',
    role: 'mechanic',
  },
  {
    key: 'rosa',
    name: 'Rosa',
    model: 'npc.rosa.aftermath',
    role: 'paramedic',
  },
  {
    key: 'okafor',
    name: 'Mr. Okafor',
    model: 'npc.mr-okafor.aftermath',
    role: 'retired teacher',
  },
  {
    key: 'mia',
    name: 'Mia',
    model: 'npc.mia.aftermath',
    role: 'shop clerk',
  },
  {
    key: 'sam',
    name: 'Sam',
    model: 'npc.sam.aftermath',
    role: 'hunter',
  },
];

/** Additional named cast members share the roster's identity shape without joining L5's authored survivor list. */
export const survivorCast: readonly { key: string; name: string; model: string; role: string }[] = [
  ...survivorRoster,
  { key: 'reyes', name: 'Private Reyes', model: 'npc.soldier.aftermath', role: 'soldier' },
];
