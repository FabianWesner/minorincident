#!/bin/sh
# Smoke: the @smoke specs on the QA build, then the @public-smoke spec on the public production build.
# Both share the one smoke wall-time budget owned by test-budget.mjs.
# SMOKE_PUBLIC_DIST=<dir>: reuse an existing public build (npm run gate builds it once) instead of building it again.
set -eu
npm run build:qa
# Allow constrained lanes to reserve a single browser.
sh tools/e2e-lock.sh npx playwright test --project=chromium --grep @smoke --workers="${SMOKE_WORKERS:-2}"
if [ -n "${SMOKE_PUBLIC_DIST:-}" ]; then
  public_dist=$SMOKE_PUBLIC_DIST
  node tools/qa/assert-public-build.mjs "$public_dist"
else
  npm run build
  public_dist=dist
fi
E2E_PUBLIC_BUILD=1 E2E_DIST="$public_dist" sh tools/e2e-lock.sh npx playwright test --project=chromium --grep @public-smoke --workers=1
