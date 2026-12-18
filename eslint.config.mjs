import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { plugin as shadcn } from "@shadcn/lint";
import designSystem from "./design-system.lint.json" with { type: "json" };

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Design-system rules (see DESIGN.md). Enforced on app code built from components/ui.
    // components/ui defines its own variants. The public TV and admin use the same contracts.
    files: ["app/admin/**/*.{ts,tsx}", "app/(site)/**/*.{ts,tsx}", "components/sections/AiUsage*.tsx"],
    plugins: { shadcn },
    settings: designSystem.settings,
    rules: designSystem.rules,
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Cloudflare build output:
    ".open-next/**",
    ".wrangler/**",
  ]),
]);

export default eslintConfig;
