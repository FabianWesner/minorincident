"""glance_score.py SOLUTION.txt 3,7,12,..: the numbers a judge called infected against the solution of glance_hard.sh. Two mistakes, never one sum:
healthy taken for infected (the player would shoot an innocent), infected taken for healthy (the player is surprised). Aim for each: 1 in 20 by day, 1 in 10 at night, and none with the face in view: whoever sees a face has to know.
Hands are only told, not judged: the arms hang at the sides, a hand is in view in nearly every picture from behind too, and the rule would then allow no mistake at all."""
import json, sys
S = [json.loads(l) for l in open(sys.argv[1]) if l.startswith('{')]; said = {int(x) for x in sys.argv[2].replace(',', ' ').split()}; bad = said - {x['n'] for x in S}; fail = 0
if bad: raise SystemExit(f'no such picture: {sorted(bad)}')
for ill, name in ((0, 'healthy taken for infected'), (1, 'infected taken for healthy')):
    for l, aim in (('Day', 20), ('Night', 10)):
        A = [x for x in S if x['ill'] == ill and x['light'] == l]; W = [x for x in A if (x['n'] in said) != ill]; seen = [x for x in W if x['face']]; ok = len(W) * aim <= len(A) and not seen; fail += not ok
        print('ok  ' if ok else 'BAD ', f"{name}, {l.lower()}: {len(W)} of {len(A)} (aim 1 in {aim}); with the face in view {len(seen)} of {sum(x['face'] for x in A)} (aim none), with a hand in view {sum(x['hand'] for x in W)} of {sum(x['hand'] for x in A)} (only told)", *(f"\n       {x['n']} {x['who']}, {'back' if x['back'] else 'front'}, {x['model']} model" for x in W))
sys.exit(fail > 0)
