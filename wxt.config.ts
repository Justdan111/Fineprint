import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

// Test builds (`pnpm build:test`) expose CHECK_NOW without jitter, minute-level alarms
// and a TEST_HOOK message, so Playwright can drive alarms and read notifications.
const isTestBuild = process.env.FP_TEST === "1";

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-react"],
  // Explicit imports keep every file readable without knowing WXT's auto-import list.
  imports: false,
  manifest: {
    name: "Fineprint: Terms & Conditions Watchdog",
    short_name: "Fineprint",
    description:
      "Reads terms, privacy policies and EULAs before you accept them, flags the clauses that can hurt you later, and watches them for changes.",
    permissions: [
      "storage",
      "unlimitedStorage",
      "sidePanel",
      "offscreen",
      "scripting",
      "tabs",
      "alarms",
      "notifications",
    ],
    host_permissions: ["<all_urls>"],
    action: { default_title: "Fineprint: review the terms on this page" },
    icons: {
      16: "icons/icon16.png",
      32: "icons/icon32.png",
      48: "icons/icon48.png",
      128: "icons/icon128.png",
    },
  },
  vite: () => ({
    plugins: [tailwindcss()],
    define: { __FP_TEST__: JSON.stringify(isTestBuild) },
    // FP_SOURCEMAP=1 is for scripts/size-report.ts (bundle attribution), never shipped.
    build: { sourcemap: process.env.FP_SOURCEMAP === "1" },
  }),
});
