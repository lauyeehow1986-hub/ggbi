import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@ggbi/core": path.resolve(__dirname, "packages/ggbi-core/src/index.ts"),
      "@ggbi/repel": path.resolve(__dirname, "packages/ggbi-repel/src/index.ts"),
      "@ggbi/stats": path.resolve(__dirname, "packages/ggbi-stats/src/index.ts"),
      "@ggbi/clinical": path.resolve(__dirname, "packages/ggbi-clinical/src/index.ts"),
      "@ggbi/spc": path.resolve(__dirname, "packages/ggbi-spc/src/index.ts"),
      "@ggbi/analytics": path.resolve(__dirname, "packages/ggbi-analytics/src/index.ts"),
      "@ggbi/migrator": path.resolve(__dirname, "packages/ggbi-migrator/src/index.ts")
    }
  },
  test: {
    include: [
      "packages/*/tests/**/*.test.ts",
      "visuals/*/tests/**/*.test.ts"
    ],
    environment: "node"
  }
});
