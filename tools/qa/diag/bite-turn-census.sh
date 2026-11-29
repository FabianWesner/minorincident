#!/bin/sh
# Usage: TIER=low|high sh tools/qa/diag/bite-turn-census.sh L1 L2 ...   (bot + passive, seed 1, 600 s cap)
for L in "$@"; do
  for P in bot passive; do
    node --import tsx/esm tools/qa/diag/bite-turn-census.ts "$L" "$P" 1 600 "${TIER:-low}" 2>&1 | tail -3
  done
done
