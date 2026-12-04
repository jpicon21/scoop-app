#!/bin/sh
# The browser tests' server: a fresh local database with the built-in sample published as the edition (so
# runs are scored and reach the leaderboard), then the production build served by `vite preview`.
set -e
rm -rf .wrangler/e2e
npx wrangler d1 migrations apply scoop-db --local --persist-to .wrangler/e2e
node e2e/seed.mjs > .wrangler/e2e-seed.sql
npx wrangler d1 execute scoop-db --local --persist-to .wrangler/e2e --file .wrangler/e2e-seed.sql
E2E=1 npx vite build
exec env E2E=1 npx vite preview --host 127.0.0.1 --port 4173 --strictPort
