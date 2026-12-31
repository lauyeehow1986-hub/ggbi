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
      "@ggbi/migrator": path.resolve(__dirname, "packages/ggbi-migrator/src/index.ts"),
      "@ggbi/finance": path.resolve(__dirname, "packages/ggbi-finance/src/index.ts"),
      "@ggbi/omics": path.resolve(__dirname, "packages/ggbi-omics/src/index.ts"),
      "@ggbi/reliability": path.resolve(__dirname, "packages/ggbi-reliability/src/index.ts"),
      "@ggbi/network": path.resolve(__dirname, "packages/ggbi-network/src/index.ts"),
      "@ggbi/mlops": path.resolve(__dirname, "packages/ggbi-mlops/src/index.ts"),
      "@ggbi/survey-econ": path.resolve(__dirname, "packages/ggbi-survey-econ/src/index.ts"),
      "@ggbi/esg-ops": path.resolve(__dirname, "packages/ggbi-esg-ops/src/index.ts")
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
