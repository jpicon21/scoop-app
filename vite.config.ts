import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { tanstackRouter } from '@tanstack/router-plugin/vite';

export default defineConfig({
  plugins: [
    // Must come before react(): generates src/routeTree.gen.ts from src/routes/.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    // Runs worker/worker.ts (API + cron) inside the Vite dev server with a local D1.
    // The browser tests (E2E=1) use their own, empty local database.
    cloudflare(process.env.E2E ? { persistState: { path: '.wrangler/e2e' } } : {}),
  ],
});
