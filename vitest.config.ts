// Unit tests (tests/). Kept apart from vite.config.ts so they run without the app's Vite plugins
// (no Worker runtime or route generation needed to test plain functions).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
});
