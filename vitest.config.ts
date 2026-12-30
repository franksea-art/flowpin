import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 20_000,
    setupFiles: ['test/setup.ts'],
    // Tests don't open the canvas in a browser and don't pick up the project the agent ran them from.
    env: { FLOWPIN_NO_OPEN: '1', CLAUDE_PROJECT_DIR: '' },
  },
})
