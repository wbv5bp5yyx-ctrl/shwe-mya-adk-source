#!/usr/bin/env bash
set -euo pipefail
rm -rf .test-dist
tsc -p tsconfig.test.json
printf '{"type":"commonjs"}\n' > .test-dist/package.json
node tests/adapters.test.cjs
node scripts/test-invoice-module.js
node scripts/test-worker-invoice-e2e.js
node scripts/test-apps-script-safety.js
node scripts/test-worker-image-safety.js
rm -rf .test-dist
