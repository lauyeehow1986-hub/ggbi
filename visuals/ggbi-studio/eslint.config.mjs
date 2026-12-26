import powerbiVisualsConfigs from "eslint-plugin-powerbi-visuals";

export default [
  powerbiVisualsConfigs.configs.recommended,
  {
    files: ["src/**/*.ts"],
    rules: {
      "prefer-const": "error"
    }
  },
  {
    ignores: ["node_modules/**", "dist/**", ".vscode/**", ".tmp/**"]
  }
];
