// Migration runner for Step 05 Relational Databases
// Applies SQL migrations in numerical order against a PostgreSQL database.
// Uses the pg Client API with Hyperdrive connection.
//
// Usage: node src/scripts/run-migrations.js <database-url>
//   or: DATABASE_URL=postgresql://... node src/scripts/run-migrations.js
//
// Migration files are discovered from db/migrations/ directory,
// sorted numerically, and executed in order.
//
// Each migration must:
// - Use numbered prefix (001_, 002_, etc.) for sorting
// - Be idempotent (safe to run multiple times)
// - Not contain destructive operations without IF NOT EXISTS / ON CONFLICT
//
import { Client } from "pg";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIGRATIONS_DIR = path.resolve(__dirname, "..", "..", "db", "migrations");

/**
 * Is this a production database?
 * We check the hostname and database name against known production patterns.
 * Never run migrations against production.
 */
function isProductionDatabase(connectionString) {
  try {
    const url = new URL(connectionString);
    const hostname = url.hostname.toLowerCase();
    const pathName = (url.pathname || "").toLowerCase();

    // Known production patterns - add your production hostnames here
    const productionHostnames = [
      "amazonaws.com",
      "supabase.co",
      "railway.app",
      "render.com",
      "fly.io",
      "planetscale.com",
    ];

    // If hostname contains known production patterns, refuse
    for (const prod of productionHostnames) {
      if (hostname.includes(prod)) {
        return true;
      }
    }

    // If the path contains postgres.tech or similar, it's likely production
    if (pathName.includes("postgres.tech")) {
      return true;
    }

    return false;
  } catch {
    // If we can't parse the URL, play it safe
    return true;
  }
}

/**
 * Sort migration files numerically by their prefix.
 * Files without a numeric prefix sort after those with one.
 */
function sortMigrationFiles(files) {
  return files.sort((a, b) => {
    const nameA = path.basename(a, ".sql");
    const nameB = path.basename(b, ".sql");

    const matchA = nameA.match(/^(\d+)_/);
    const matchB = nameB.match(/^(\d+)_/);

    const numA = matchA ? parseInt(matchA[1], 10) : Infinity;
    const numB = matchB ? parseInt(matchB[1], 10) : Infinity;

    if (numA !== numB) return numA - numB;
    return nameA.localeCompare(nameB);
  });
}

export async function runMigrations(databaseUrl) {
  // 1. Validate: refuse production databases

const hostname = new URL(databaseUrl).hostname.toLowerCase();
const isNeon = hostname.endsWith(".neon.tech");

const neonPermissions = {
  "ep-nameless-rice-bdl23vae-pooler.c-8.us-east-2.aws.neon.tech": "ALLOW_NEON_DEV_DATABASE",
  "ep-royal-mud-bdxwzz6h-pooler.c-8.us-east-2.aws.neon.tech": "ALLOW_NEON_STEP05_DATABASE",
};

const permission = neonPermissions[hostname];
const neonAllowed = isNeon && permission &&
  process.env[permission] === "true";

if (isProductionDatabase(databaseUrl) || (isNeon && !neonAllowed)) {
  console.error("ERROR: Database blocked. Exact Neon host and explicit permission required.");
  process.exit(1);
}
  // 2. Load the pg Client and connect
  const client = new Client({
    connectionString: databaseUrl,
  });

  // Attach error listener
  client.on("error", (err) => {
    console.error("PostgreSQL client error:", err);
  });

  try {
    // 3. Connect to the database
    await client.connect();
    console.log("Connected to database successfully");

    // 4. Verify the connected database - check we're not in postgres default
    const dbResult = await client.query(
      "SELECT current_database() AS db, current_user AS user"
    );
    console.log(
      `Database: ${dbResult.rows[0].db}, User: ${dbResult.rows[0].user}`
    );

    // 5. Discover migration files, sorted numerically
    const allFiles = fs.readdirSync(MIGRATIONS_DIR);
    const migrationFiles = sortMigrationFiles(
  allFiles.filter((file) => file.endsWith(".sql"))
);

    console.log(`Found ${migrationFiles.length} migration file(s) in ${MIGRATIONS_DIR}`);

    if (migrationFiles.length === 0) {
      console.log("No migrations found. Nothing to do.");
      await client.end();
      return;
    }

    // 6. Ensure the migration tracking table exists
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version varchar(255) NOT NULL PRIMARY KEY,
        applied_at timestamptz DEFAULT now()
      )
    `);
    console.log("Migration tracking table verified");

    // 7. Execute each migration in order
    for (const file of migrationFiles) {
      const filePath = path.join(MIGRATIONS_DIR, file);
      const migrationName = path.basename(file, ".sql");
      const migrationSql = fs.readFileSync(filePath, "utf-8");

      // Check if migration has already been applied
      const alreadyApplied = await client.query(
        "SELECT version FROM schema_migrations WHERE version = $1",
        [migrationName]
      );

      if (alreadyApplied.rows.length > 0) {
        console.log(`Skipping "${migrationName}" — already applied`);
        continue;
      }

      console.log(`Applying migration: ${migrationName}`);

      // 8. Execute the complete SQL file in one transaction.
      // This preserves PostgreSQL DO $$ ... $$ blocks.
      try {
        await client.query("BEGIN");

        await client.query(migrationSql);

        await client.query(
          "INSERT INTO schema_migrations (version) VALUES ($1)",
          [migrationName]
        );

        await client.query("COMMIT");

        console.log(
          `  ✓ Migration "${migrationName}" applied successfully`
        );
      } catch (err) {
        // Something went wrong outside the statement loop — roll back if in transaction
        try {
          await client.query("ROLLBACK");
        } catch {}
        console.error(
          `✗ Migration "${migrationName}" failed:`,
          err instanceof Error ? err.message : String(err)
        );
        throw err;
      }
    }

    console.log("\nAll migrations completed successfully");

  } catch (err) {
    console.error(
      "Failed to connect to database or apply migrations:",
      err instanceof Error ? err.message : String(err)
    );
    throw err;
  } finally {
    await client.end().catch(() => {});
    console.log("Database connection closed");
  }
}

// If run directly, load DATABASE_URL from environment, CLI, or .dev.vars
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  let databaseUrl =
    process.env.DATABASE_URL || process.argv[2];

  if (!databaseUrl) {
    const devVarsPath = path.resolve(process.cwd(), ".dev.vars");

    if (fs.existsSync(devVarsPath)) {
      const line = fs
        .readFileSync(devVarsPath, "utf-8")
        .split(/\r?\n/)
        .find((entry) => /^\s*DATABASE_URL\s*=/.test(entry));

      if (line) {
        databaseUrl = line.replace(/^\s*DATABASE_URL\s*=\s*/, "").trim();
        if (
          (databaseUrl.startsWith('"') && databaseUrl.endsWith('"')) ||
          (databaseUrl.startsWith("'") && databaseUrl.endsWith("'"))
        ) {
          databaseUrl = databaseUrl.slice(1, -1);
        }
      }
    }
  }

  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL not found in environment, CLI, or .dev.vars");
    process.exit(1);
  }

  runMigrations(databaseUrl).catch((err) => {
    console.error("Fatal error running migrations:", err);
    process.exit(1);
  });
}

export { isProductionDatabase };
