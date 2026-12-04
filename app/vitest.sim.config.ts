import { defineConfig } from 'vitest/config'

// `npm run sim` (VTTER-133): the full-size simulations of rules/fissionbreak.md §10, apart from `npm test` because
// they take minutes. SIM_SCALE=0.1 runs a tenth of each.
export default defineConfig({
  test: {
    include: ['src/**/*.sim.ts'],
    environment: 'node',
    testTimeout: 0,
  },
})
