import js from "@eslint/js";
import react from "eslint-plugin-react";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.next/**", "**/coverage/**", "**/next-env.d.ts", "**/.cache/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["apps/web/**/*.tsx"],
    plugins: { react },
    settings: { react: { version: "19" } },
    rules: {
      // SECURITY §6.2 / §14: LLM output and user text are never injected as HTML.
      "react/no-danger": "error",
      "react/no-danger-with-children": "error",
    },
  },
);
