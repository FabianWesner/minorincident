/** What the HUD says about the gates and the way out. Nobody speaks these, so they are not in the table of the spoken lines. */
export const gateLines = {
  'l6-gate-wait': 'Waiting for the group…',
  'l6-gate-blocked': 'Clear the gateway so it can shut!',
  'l6-gate-buckling': 'The gate is buckling. They are coming through!',
  'l6-gate-broken': 'They broke through the gate. Keep moving!',
  'l6-survivors-safe': 'The survivors are safe.',
} as const;

/** Level 6's subtitle lines by stable line id (registered into the shared table with the package). */
export const levelSixDialogue: Record<string, string> = {
  'L6.briefing':
    'Lakeshore shelter, under the street. Rest, share water, and let the medic dress the injured. Power is out. Walk to the flashlight ahead. Press F to switch it on or off. Marcus, who runs the shelter, watches the sealed stair.',
};
