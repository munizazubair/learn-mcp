import { Client } from "pg";
export async function createPgClient(
  env: Env,
  orgId: string,
): Promise<Client> {
  console.log(`[DB] createPgClient starts ${new Date().toISOString()}`);

  let connectionString: string;

  if (env.HYPERDRIVE) {
    console.log(`[DB] HYPERDRIVE selected ${new Date().toISOString()}`);
    connectionString = env.HYPERDRIVE.connectionString;
  } else if (env.DATABASE_URL) {
    console.log(`[DB] DATABASE_URL selected ${new Date().toISOString()}`);
    connectionString = env.DATABASE_URL;
  } else {
    throw new Error("No DATABASE_URL or HYPERDRIVE binding configured");
  }

  console.log(`[DB] Before new Client ${new Date().toISOString()}`);

  const client = new Client({
    connectionString,
  });

  console.log(`[DB] Client created ${new Date().toISOString()}`);

 client.on("error", (err) => {
  console.error(
    `[DB] Client error: ${err.name}: ${err.message}`,
    err.stack,
  );
});

console.log(`[DB] Before client.connect ${new Date().toISOString()}`);
await client.connect();
console.log(`[DB] After client.connect ${new Date().toISOString()}`);

  console.log(`[DB] Before set_config ${new Date().toISOString()}`);

  await client.query(
  "SELECT set_config('app.tenant_id', $1, false)",
  [orgId],
);

  console.log(`[DB] After set_config ${new Date().toISOString()}`);

  return client;
}
