import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      // Tests run the real Worker in the Workers runtime, using the same
      // wrangler.jsonc as `wrangler dev` and `wrangler deploy`.
      wrangler: { configPath: "./wrangler.jsonc" },
    }),
  ],
});
