/** Voss's research recording (the cure handover), also the caption when the line arrives without text. */
export const cureRecordingText =
  'Dr. Elena Voss: “You’re the courier. The one from the Annex.” “The sample you carried that morning came from here. We sent it to the Annex for testing. The container failed. That’s on us. Not on you.” Courier: “I carried it.” Voss: “Then carry this one.” (She hands over the cure canister.) “It’s airborne. It only kills the infected. The dispersal complex is five hundred metres east. Plug it into the main console, hold it while it charges, and release it.”';

/** Level 10's subtitle lines by stable line id (registered into the shared table with the package). */
export const levelTenDialogue: Record<string, string> = {
  'L10.research': cureRecordingText,
  'L10.crash': 'Get away from the river. Find a way through the farms.',
  'L10.briefing': 'Get away from the river. Find a way through the farms.',
  'L10.mega-roar': 'Courier: “What is that thing?”',
  'L10.mega-identity': 'Sam (radio): “That’s the Mega Alpha. It tracked the sample from the Annex. It won’t stop until it gets to you.”',
  'L10.farmstead': "Sam (radio): “You alive? …Good. Don't stop moving. That thing doesn't sleep.”",
  'L10.finale-0': 'Voss (radio): “Follow the light to the dispersal gate.”',
  'L10.finale-1': 'Sam (radio): “They never came back for them.”',
  // On the shortened bike route the HUD must finish reading these before the rim.
  'L10.finale-2': 'Reyes: “Gate lost! Run!”',
  'L10.finale-3': 'Courier: “Cure’s late.”',
  'L10.finale-4': 'Sam: “Burn the field!”',
  'L10.finale-5': 'Convoy 7: “Both sides!”',
  'L10.finale-6': 'Courier: “It’s not chasing me. It’s herding me.”',
  'L10.finale-7': 'Voss (radio, breaking up): “The road… collapsed… stay on the rim… [static]”',
  'L10.sinkhole-warning': 'Voss: “Road’s caving in!”',
  'L10.finale-8': 'Medic recorder: “Triage is overrun. Seal the tents. Don’t wait.”',
  'L10.finale-9': 'Voss (radio): “I see you. Run!”',
  'L10.hide-gap': "Sam (radio): “It can't fit where you fit. Use that.”",
  'L10.armory': "Sam (radio, breaking up): “…the hangar… they're still there… lights on…”",
  'L10.hangar-handover':
    "Sergeant Ruiz: “Your weapons came off the bridge wreck this morning. Cleaned them. Took the liberty, and one of ours.” Dr. Voss: “Prototype. Burns hot. Don't use it in the corn.” Sam: “I'm coming.” Dr. Voss: “You're bleeding into my floor. You're staying.” Sam: “Go finish your delivery.”",
  'L10.release': 'Dr. Voss (radio): “Release it. Now.”',
  'L10.voss-intro': `Dr. Elena Voss: "You're the courier. The one from the Annex."`,
  'L10.voss-sample': `Voss: "The sample you carried that morning came from here. We sent it to the Annex for testing. The container failed. That's on us. Not on you."`,
  'L10.courier-carried': `Courier: "I carried it."`,
  'L10.voss-cure': `Voss: "Then carry this one."`,
  'L10.epilogue-rosa': `Rosa: "Look, it's over."`,
  'L10.epilogue-sam': 'Sam (radio): "Delivery confirmed. …Show-off."',
  'L10.epilogue-sam.reyes': 'Private Reyes (radio): "Delivery confirmed. …Show-off."',
  'L10.voss-delivery': `Voss: "It's airborne. It doesn't kill them. It brings them back. Whoever is still in there. The dispersal complex is five hundred metres east. Plug it into the main console, hold it while it charges, and release it."`,
  'L10.ruiz': `Sergeant Ruiz: "Your weapons came off the bridge wreck this morning. Cleaned them. Took the liberty, and one of ours."`,
  'L10.voss-prototype': `Voss: "Prototype. Burns hot. Don't use it in the corn."`,
  'L10.sam-coming': `Sam: "I'm coming."`,
  'L10.voss-stay': `Voss: "You're bleeding into my floor. You're staying."`,
  'L10.sam-delivery': `Sam: "Go finish your delivery."`,
  'L10.mega-burst': 'The Mega Alpha bursts through the perimeter wall.',
  'L10.cable-cut': 'Dr. Voss (radio): “It’s at the console — it’s tearing the cure feed!”',
  'L10.twist-bravo': 'Bravo Two: “Lakeshore… we held it. Then it was dark. I was still running.”',
  'L10.twist-ruiz': 'Sergeant Ruiz (radio): “Bravo Two…? We left him at Lakeshore.”',
  'L10.twist-sam': 'Sam (radio): “He held that line with nothing. Look at him now.”',
  'L10.twist-sam.reyes': 'Private Reyes (radio): “He held that line with nothing. Look at him now.”',
  'L10.twist-voss': 'Dr. Voss (radio): “The cure brought him back. Whoever is still in there — he is still a person.”',
};

// A route find she walked past is handed to her with a HUD line (src/sim/missions/guaranteedWeapons.ts, PO 2026-12-17).
Object.assign(levelTenDialogue, {
  'L10.found-barn-machete': 'Grabbed the machete from the crash site.',
  'L10.found-farmhouse-rifle': 'Grabbed the hunting rifle from the farmhouse.',
  'L10.found-shed-molotov': 'Grabbed the molotovs from the shed.',
  'L10.found-workshop-nailgun': 'Grabbed the nail gun from the workshop.',
  'L10.found-guard-tower-rifle': 'Grabbed the assault rifle from the guard tower.',
});

// The script's continuity rule changes the speaker, preserving every spoken line.
for (const id of ['L10.farmstead', 'L10.hide-gap', 'L10.armory', 'L10.sam-coming', 'L10.sam-delivery', 'L10.finale-1', 'L10.finale-4'])
  levelTenDialogue[`${id}.reyes`] = levelTenDialogue[id].replace(/^Sam/, id === 'L10.finale-4' ? 'Reyes' : 'Private Reyes');
