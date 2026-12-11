
import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: {
        configPath: "./wrangler.jsonc",
      },
    }),
  ],
  test: {
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: [
      "test/**/*.test.ts",
      "test/**/*.spec.ts",
    ],
    exclude: ["**/e2e/**"],
  },
});
