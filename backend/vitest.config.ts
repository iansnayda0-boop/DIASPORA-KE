import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./tests/setup.ts'],
    // FFmpeg-backed status video tests start a real encoder process.
    testTimeout: 60_000,
  },
});
