import { defineConfig } from "vitest/config";

export default defineConfig({
  define: { __FP_TEST__: "true" },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/unit/setup.ts"],
  },
});
