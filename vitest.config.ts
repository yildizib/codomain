import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "tests/**/*.test.ts",
      "apps/**/*.test.ts",
      "apps/**/*.test.tsx",
      "packages/**/*.test.ts",
      "modules/**/*.test.ts",
    ],
    coverage: {
      include: [
        "apps/*/{app,src}/**/*.{ts,tsx}",
        "{modules,packages}/*/src/**/*.ts",
        "contracts/src/**/*.ts",
      ],
      exclude: ["**/*.test.*", "**/*.d.ts", "contracts/src/generated/**"],
      reporter: ["text", "lcov"],
    },
  },
});
