import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts', 'registry/**/*.test.ts', 'memory/**/*.test.ts', 'functiongemma/**/*.test.ts', 'agents/**/*.test.ts'],
    testTimeout: 20000,
    hookTimeout: 20000
  }
});
