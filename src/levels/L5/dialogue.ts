import { farCallLines } from './farCalls';

/** Level 5's subtitle lines by stable line id (registered into the shared table with the package). */
export const levelFiveDialogue: Record<string, string> = {
  'L5.briefing': 'Hours later. The war is over, and the city is silent. Somewhere in the ruins, someone must still be alive.',
  'L5.hours': 'Hours later.',
  'L5.search': 'Is anyone still alive?',
  'L5.wait': 'Wait!',
  'L5.accounted': 'That is everyone. The metro station: it has a shutter, and it has a light.',
  'L5.shutter': 'Down the stairs, quick. Behind you, the shutter rolls shut.',
  'L5.twist': 'Below, for the first time in a day, someone breathes out.',
  'L5.cue.dale': 'Someone is banging on metal inside the army truck on the plaza.',
  'L5.cue.rosa': 'Knocking from inside the pharmacy.',
  'L5.cue.okafor': 'A voice, softly praying, from the church.',
  'L5.cue.mia': 'A radio crackles above Harbor Street.',
  'L5.cue.sam': 'A flashlight blinks inside the wrecked bus on Lakeshore Avenue.',
  'L5.found.dale': 'Dale: You… you’re real. Take me with you.',
  'L5.found.rosa': 'Rosa: You’re real. I have not seen anyone in hours. Take me with you.',
  'L5.found.okafor': 'Mr. Okafor: Bless you, child. Please, take me with you.',
  'L5.found.mia': 'Mia: Is it over? Please say it’s over. Take me with you.',
  'L5.found.sam': 'Sam: Thank God. I lost my rifle in the fighting. Take me with you.',
  ...farCallLines,
  // Guaranteed weapons (PO 2026-12-17): the cellar shotgun is handed to her when she leaves the cellar without it.
  'L5.found-shotgun': 'Grabbed the shotgun from the cellar shelf.',
};
