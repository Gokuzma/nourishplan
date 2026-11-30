import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: {
    __APP_BUILT_AT__: JSON.stringify('2026-01-01T12:00:00.000Z'),
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    css: false,
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      'tests/e2e/**',
      '.claude/worktrees/**',
    ],
  },
})
