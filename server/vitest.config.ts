import { defineConfig } from "vitest/config";

// Modules read env at import (src/env.ts). Tests use fixed, harmless values so
// they never depend on a developer's .env or reach a real provider.
export default defineConfig({
  test: {
    env: {
      ADDRESS_HASH_SALT: "test-salt",
      HELIUS_API_KEY: "test",
      PUBLIC_URL: "https://wrap.statem.finance",
      DATABASE_URL: "postgresql://test@localhost:5432/unused",
    },
  },
});
