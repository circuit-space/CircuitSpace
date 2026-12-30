import { defineConfig } from 'vitest/config'

// Security rules run against the Firestore emulator: npm run test:rules
export default defineConfig({ test: { globals: true, environment: 'node', include: ['src/cloud/__tests__/*.rules.ts'], testTimeout: 15000, hookTimeout: 30000 } })
