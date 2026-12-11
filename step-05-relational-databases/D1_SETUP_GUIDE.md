# Step 05 — D1 Database Setup Guide

## 1. Purpose

Step 05 uses Cloudflare D1 for Better Auth data, including authentication-related records.

PostgreSQL on Neon is used separately for relational business data.

This guide documents the existing D1 and Hyperdrive configuration. **The D1 database has already been created and configured. Do not create another database unless you intentionally want a separate environment.**

## 2. Current Configuration

The current `wrangler.jsonc` contains:

| Setting | Configured value |
|---|---|
| Worker name | `learn-mcp-step-05` |
| D1 binding | `DB` |
| D1 database name | `learn-mcp-step-05-auth` |
| D1 database ID | `1a930791-270b-4262-a430-452cb257aa05` |
| D1 migrations directory | `migrations` |
| Hyperdrive binding | `HYPERDRIVE` |
| Compatibility flag | `nodejs_compat` |

The Hyperdrive configuration ID is:

```text
81eeb2c390fb4c66b57538e1b848baed
```

These are existing configuration values, not placeholders.

## 3. Verify the Existing D1 Database

From the Step 05 project directory, run:

```bash
npx wrangler d1 info learn-mcp-step-05-auth
```

To list configured D1 databases:

```bash
npx wrangler d1 list
```

To inspect the local configuration:

```bash
cat wrangler.jsonc
```

Do not run `wrangler d1 create` when the existing database is already configured.

## 4. D1 Migration

The D1 migration file is:

```text
migrations/0001_auth_schema.sql
```

The Wrangler configuration points to the `migrations` directory.

To inspect migration status:

```bash
npx wrangler d1 migrations list learn-mcp-step-05-auth
```

Apply pending D1 migrations to the remote database only when intentionally preparing that environment:

```bash
npx wrangler d1 migrations apply learn-mcp-step-05-auth --remote
```

Do not apply migrations to production without first confirming the target environment and reviewing the pending changes.

## 5. Hyperdrive and PostgreSQL

The project uses:

- **D1:** Better Auth authentication data.
- **Neon PostgreSQL:** Relational business data.
- **Hyperdrive:** Cloudflare connection binding for PostgreSQL.

The Worker configuration already declares the `HYPERDRIVE` binding.

### Runtime connection priority in `src/db.ts`

The application checks Hyperdrive first:

```typescript
if (env.HYPERDRIVE) {
  connectionString = env.HYPERDRIVE.connectionString;
} else if (env.DATABASE_URL) {
  connectionString = env.DATABASE_URL;
}
```

Therefore:

1. `HYPERDRIVE` — primary connection when configured.
2. `DATABASE_URL` — fallback when Hyperdrive is unavailable.

This is the actual runtime priority. It should not be confused with the migration runner's connection behavior.

## 6. DATABASE_URL and the Migration Runner

The migration runner is:

```text
src/scripts/run-migrations.js
```

It uses `DATABASE_URL` to connect directly to Neon PostgreSQL.

It does not use the Worker runtime's Hyperdrive fallback.

For local development, the project keeps its connection configuration in `.dev.vars`.

Example structure:

```env
DATABASE_URL=your-neon-postgresql-connection-string
```

Keep the real connection string private. Never commit `.dev.vars` to Git or share its contents publicly.

The migration runner also has a development database safety guard. Follow its explicit development opt-in requirement before applying migrations.

### Production DATABASE_URL secret

A production `DATABASE_URL` secret is not automatically required just because the migration runner uses it locally.

The Worker has a configured Hyperdrive binding. Only configure a production `DATABASE_URL` secret if you intentionally need the direct-connection fallback and have reviewed the security and deployment implications.

Do not use a development database URL as a production secret.

## 7. Final Architecture

```text
Cloudflare Worker
       |
       +---- D1 binding: DB
       |         |
       |         +---- Better Auth data
       |
       +---- Hyperdrive binding: HYPERDRIVE
                 |
                 +---- Neon PostgreSQL
                           |
                           +---- categories
                           +---- customers
                           +---- products
                           +---- orders
                           +---- order_items
                           +---- notes
```

The local migration runner connects directly to Neon using `DATABASE_URL`.

## 8. Important Safety Notes

- Do not recreate the existing D1 database unnecessarily.
- Do not replace the existing D1 database ID with a placeholder.
- Do not change the Hyperdrive ID without a deliberate configuration change.
- Keep `.dev.vars` private and excluded from Git.
- Do not expose PostgreSQL credentials in documentation.
- Verify the target environment before running remote migrations.
- D1 authentication data and Neon business data serve different purposes.

---

*Last updated: December 11, 2026*  
*Step 05 — Relational Databases MCP Application*