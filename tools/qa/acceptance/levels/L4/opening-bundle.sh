#!/bin/sh
# L4 opening lane check (one small runner job, PO 12-16 runner rule): the L4 contact test and the L4 threat audit.
# Fingerprints/determinism are re-recorded by the orchestrator's merge batch.
echo "=== vitest"; npx vitest run tests/engine/l4-contact.test.ts --maxWorkers=2 2>&1 | grep -E "✓|×|FAIL|Test Files|Tests |AssertionError|expected" | head -60
echo "=== threat"; npm run -s qa:threat -- --levels L4 2>&1 | tail -60
