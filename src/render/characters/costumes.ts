export type Costume = 'courier' | 'polo' | 'hoodie' | 'dress' | 'jogger' | 'elder' | 'lab' | 'guard' | 'fire' | 'clerk';

export const costumes: Record<string, [Costume, boolean]> = {
  'npc.civilian-man-a': ['polo', false],
  'npc.civilian-man-b': ['hoodie', false],
  'npc.civilian-woman-a': ['dress', true],
  'npc.civilian-woman-b': ['jogger', true],
  'npc.civilian-elderly': ['elder', false],
  'npc.depot-clerk': ['clerk', true],
  'npc.lab-tech-a': ['lab', false],
  'npc.lab-tech-b': ['lab', true],
  'npc.lab-guard': ['guard', false],
  'npc.firefighter-alive': ['fire', false],
};

export const campaignCostumes: typeof costumes = {
  ...costumes,
  'npc.civilian-adult-f': ['dress', true],
  'npc.civilian-adult-m': ['polo', false],
  'npc.civilian-kid': ['polo', false],
  'npc.civilian-man-a.aftermath': ['polo', false],
  'npc.civilian-man-b.aftermath': ['hoodie', false],
  'npc.civilian-woman-b.aftermath': ['jogger', true],
  'npc.dale.aftermath': ['jogger', false],
  'npc.marcus.aftermath': ['polo', false],
  'npc.mia.aftermath': ['dress', true],
  'npc.mr-okafor.aftermath': ['elder', false],
  'npc.rosa.aftermath': ['polo', true],
  'npc.sam.aftermath': ['polo', false],
  'npc.national-guard': ['polo', false],
  'npc.police-officer': ['polo', false],
  'npc.shelter-survivor.bandaged': ['polo', false],
  'npc.shelter-survivor.lying': ['polo', false],
  'npc.shelter-survivor.sitting': ['polo', false],
};

export const carriageByCostume: Record<string, 'ready' | 'young' | 'protectL' | 'protectR'> = {
  'npc.national-guard': 'ready',
  'npc.police-officer': 'ready',
  'npc.lab-guard': 'ready',
  'npc.firefighter-alive': 'ready',
  'npc.civilian-kid': 'young',
  'npc.brother': 'young',
  'npc.civilian-man-a.aftermath': 'protectR',
  'npc.civilian-man-b.aftermath': 'protectL',
  'npc.civilian-woman-b.aftermath': 'protectL',
  'npc.dale.aftermath': 'protectL',
  'npc.marcus.aftermath': 'protectL',
  'npc.mia.aftermath': 'protectL',
  'npc.mr-okafor.aftermath': 'protectR',
  'npc.rosa.aftermath': 'protectR',
  'npc.sam.aftermath': 'protectR',
  'npc.shelter-survivor.bandaged': 'protectR',
};
