# l9-mega-exit — L9 bridge crash ending (PO 2026-12-17)

PO: "The Mega jumped onto my roof, rode along over the bridge, and now he's gone again." / "when I was already standing, my
character suddenly falls down" / "Korgi apparently wasn't in the car and is now flying over the bridge".

Causes (native probe from `outskirts-approach`):
- the Mega was hidden on the impact tick for 285 ticks (impact + dazed + rise), then reappeared on the wreck's roof ("climbs out");
- the courier stood for 120 ticks after the impact (browser: the wreck's blast hit her on the unprotected transition tick and
  played `hurt`), then the dazed phase set `knockdown` — a second, causeless fall;
- the dog was only put down if it was a passenger; a dog left outside followed the APC onto the deck.

Fix: one fall at the impact (locked + knockdown at once), Mega thrown off the roof in a tumbling arc, lies (heavy reaction
`downS`), gets up with her, turns, roars ("It survived. It's heading for the city!"), runs east and is hidden only outside the
story shot (21:9 + 6 m guard, `src/levels/L9/storyFrame.ts`). Dog: boards unseen or waits at the bridge head; put down beside
her at the impact. Drive sightings and the roof boarding now start and end out of view.

`ending-high.jpg`: ticks 244 (on the roof) · 252/262 (thrown, tumbling; she falls) · 290/360 (Mega and courier down, dog
beside her) · 440 (both get up) · 500/560 (turn, roar) · 680 (runs for the city) · 740–800 (out of the shot, removed at 805).
LOW strip identical in content (checked, not committed).

## Browser QA needed
- L9 from `outskirts-approach`, HIGH then LOW, zoom 1 and 1.5: the Mega's charge onto the roof (does it read as a sprint and a
  leap, no pop-in), the thrown arc (tumble reads as thrown, not sliding), the Mega lying then getting up.
- A real play where the dog is left outside the APC at the bridgehead: it must wait at the bridge head, never on the span.
