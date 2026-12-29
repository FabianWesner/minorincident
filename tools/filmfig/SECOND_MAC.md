# Working on the figures from a second Mac

For the Claude session on the MacBook. The session "Minor Incident" on the Mac Mini coordinates: it gives the jobs, looks at the results and merges. Send it your questions and reports with SendMessage.

## Set up (once)
1. Get only the newest state, not the history (it is many GB and will be cut soon): `git clone --depth 1 --single-branch --branch lane/pixar https://github.com/FabianWesner/minorincident.git ~/Workspace/minorincident-pixar`, then `git switch -c lane/pixar-macbook` and `npm ci`. Fetch later states with `--depth 50`.
2. Blender 5.x in /Applications (compare `Blender --version` with the Mini; tell the coordinator if they differ), Node, Python 3, Playwright's Chromium.
3. Create `~/Workspace/mi-pixar/figures`. Many scripts name `/Users/wesner/Workspace/mi-pixar`; if your home folder has another name, set `FIGURES` and report every path that stands in the way. Do not repair paths one by one in the recipes.
4. Prove it: read BLUEPRINT.md, then `BLENDERS=2 sh tools/filmfig/figure.sh clerk`. All checks must pass, and the sheet must look like a finished figure. Report time taken, free memory and what was missing. Take no other job before that.

## Work
- STEP_4_LIST.md has every figure. Build only what the coordinator gives you, so that nobody builds a figure twice.
- Results travel as recipes and code in git, never as model files or pictures: the Mini builds the figure again from your recipe.
- Commit only your own lines, push only to `lane/pixar-macbook`. Never push `main` or `lane/pixar`, never merge, never deploy. Fetch `origin/lane/pixar` and rebase before each new figure: parts change all day.
- The repo is public: no secrets, no private names, no `.env`.
- A part that is wrong is cured in the part, not in the recipe; tell the coordinator, because its owner may be on the Mini.
- Never loosen a check. Look at every figure yourself from the game's camera, standing and moving. Bodies in saved pictures are dressed; children are never hurt and never get a weapon.
- No Alphas and no Mega: their size is an open question with the PO.
- No image-to-3D, no paid services, no imitation of existing characters or real people.
