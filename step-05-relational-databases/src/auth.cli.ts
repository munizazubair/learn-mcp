// This file exists only for Better Auth's schema generator:
//
//   npx auth@1.7.29 generate --config src/auth.cli.ts --yes --output migrations/0001_auth_schema.sql
//
// The generator runs in Node and refuses the Worker's D1 binding, so here we
// hand it an in-memory SQLite database instead. Every other option (plugins,
// hooks, rate limiting) comes from src/auth.config.ts, so the tables it writes
// are exactly the ones the deployed Worker expects. Nothing here is bundled
// into the Worker or deployed. Applying the generated file to D1 goes through
// Wrangler, because D1 migrations never run through the Better Auth CLI:
//
//   npx wrangler d1 migrations apply learn-mcp-step-05-auth --local
//
// src/auth.ts is deliberately not importable by the CLI: it exports the
// getAuth(env, origin) factory rather than an `auth` instance, which is why
// `npx auth migrate` reports that it cannot read the auth config.
import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { authConfig } from "./auth.config";

const baseURL = "http://localhost:8787";

export const auth = betterAuth({
  baseURL,
  // Never used to sign anything: the generator only reads the plugin schemas.
  secret: "schema-generation-only-not-a-real-secret",
  // Better Auth's CLI recognizes a Node SQLite connection and runs the whole
  // schema diff against it. The cast is for TypeScript only: the generator's
  // database option is typed for the Worker's binding.
  database: new DatabaseSync(":memory:") as never,
  ...authConfig({
    baseURL,
    // No user exists while the schema is generated, so this never runs.
    membershipFor: async () => null,
  }),
});
