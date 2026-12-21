import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig(
  {
    ignores: [
      ".output/**",
      ".wxt/**",
      "node_modules/**",
      "fineprint-prototype/**",
      "test-results/**",
      "playwright-report/**",
      "docs/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      // `onClick={() => save()}` is idiomatic React; the rule still catches void in other positions.
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // Security (§8): model and page text must never be rendered as HTML.
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Never render HTML from model or page text (spec §8).",
        },
        {
          selector: "AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]",
          message: "Build DOM with createElement/textContent instead (spec §8).",
        },
        {
          selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
          message: "Build DOM with createElement/textContent instead (spec §8).",
        },
      ],
    },
  },
  {
    // Test fixtures build throwaway DOM from trusted strings; the §8 ban is about page and model text.
    files: ["tests/**/*.ts"],
    rules: { "no-restricted-syntax": "off" },
  },
  { ...reactHooks.configs.flat.recommended, files: ["src/entrypoints/**/*.{ts,tsx}"] },
);
