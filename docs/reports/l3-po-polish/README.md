# l3-po-polish (PO 2026-11-30)
A) "After a few seconds this policman spawns out of nothiung": render-only briefing walk in src/render/npc/CivilianCrowd.ts started the sergeant (squad officer 30) 3 m beside the courier when his post was off-screen. Now he starts at his real post and walks in (A-before / A-after sheets, HIGH).
B) "...I'm staying here and waiting a few seconds and nothing happens": the 15 s evacuation beat (L3.evac1-3 radio at +1/+6/+11.5 s, officers and nearby civilians walk to the two EVAC buses and board, HUD countdown) from the killed lane's WIP patch. Frames B-after (+2/+8/+14 s). Countdown/finish unchanged; no L3 counts touched.
qa:accept L3 --skip-browser: only fresh FAIL is L3-06 (already FAIL on main).
