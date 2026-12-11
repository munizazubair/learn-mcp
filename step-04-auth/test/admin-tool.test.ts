import type {
  CallToolResult,
  RegisteredTool,
  ServerContext,
} from "@modelcontextprotocol/server";
import { McpServer } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { registerTools } from "../src/tools";
import type { Tenant } from "../src/tenant";

const ORG = "org-test-admin";
const ADMIN_ID = "user-test-admin";
const MEMBER_ID = "user-test-member";

// list_company_members reads three of the auth schema's tables. The full
// generated schema lives in migrations/0001_auth_schema.sql; these are the
// columns that query touches, created here so the test does not depend on the
// runner having applied the migration. `IF NOT EXISTS` keeps it re-runnable.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS "user" (
     "id" text not null primary key, "name" text not null, "email" text not null unique,
     "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null)`,
  `CREATE TABLE IF NOT EXISTS "organization" (
     "id" text not null primary key, "name" text not null, "slug" text not null unique,
     "logo" text, "createdAt" date not null, "metadata" text)`,
  `CREATE TABLE IF NOT EXISTS "member" (
     "id" text not null primary key,
     "organizationId" text not null references "organization" ("id") on delete cascade,
     "userId" text not null references "user" ("id") on delete cascade,
     "role" text not null, "createdAt" date not null)`,
];

// One company with an admin and a member, rebuilt from scratch so the
// assertions below cannot be disturbed by data left over from an earlier run.
async function seedCompany(): Promise<void> {
  for (const statement of SCHEMA) {
    await env.DB.prepare(statement).run();
  }
  await env.DB.prepare('DELETE FROM "member" WHERE "organizationId" = ?')
    .bind(ORG)
    .run();
  await env.DB.prepare('DELETE FROM "organization" WHERE "id" = ?').bind(ORG).run();
  await env.DB.prepare('DELETE FROM "user" WHERE "id" IN (?, ?)')
    .bind(ADMIN_ID, MEMBER_ID)
    .run();

  const insertUser = env.DB.prepare(
    'INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, 1, ?, ?)',
  );
  await insertUser
    .bind(ADMIN_ID, "Ana Admin", "ana@example.com", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z")
    .run();
  await insertUser
    .bind(MEMBER_ID, "Mel Member", "mel@example.com", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z")
    .run();
  await env.DB.prepare(
    'INSERT INTO "organization" ("id", "name", "slug", "createdAt") VALUES (?, ?, ?, ?)',
  )
    .bind(ORG, "Acme", "acme-test-admin", "2026-01-01T00:00:00.000Z")
    .run();

  const insertMember = env.DB.prepare(
    'INSERT INTO "member" ("id", "organizationId", "userId", "role", "createdAt") VALUES (?, ?, ?, ?, ?)',
  );
  await insertMember
    .bind("member-test-admin", ORG, ADMIN_ID, "admin", "2026-01-01T00:00:00.000Z")
    .run();
  await insertMember
    .bind("member-test-member", ORG, MEMBER_ID, "member", "2026-01-02T00:00:00.000Z")
    .run();
}

// The tenant as index.ts builds it from a verified access token, handed to
// the tool through the SDK's own context shape.
function ctxFor(tenant: Tenant | null): ServerContext {
  return {
    http: {
      authInfo: {
        token: "test-token",
        clientId: "test-client",
        scopes: ["notes:read", "notes:write"],
        resource: new URL("http://localhost/mcp"),
        ...(tenant ? { extra: { props: tenant } } : {}),
      },
    },
    // Only `http.authInfo` is read by these handlers; the rest of the
    // per-request context (request id, signal, notify) is the SDK's to fill.
  } as unknown as ServerContext;
}

// `RegisteredTool.handler` is a union of the two callback shapes the SDK
// accepts. Every tool registered here takes (args, ctx), so the cast picks
// that one and keeps the call sites readable.
type Handler = (args: unknown, ctx: ServerContext) => Promise<CallToolResult>;
function call(
  tool: RegisteredTool | undefined,
  args: unknown,
  ctx: ServerContext,
): Promise<CallToolResult> {
  if (!tool) throw new Error("the tool was not registered");
  return (tool.handler as unknown as Handler)(args, ctx);
}

function textOf(result: CallToolResult): string {
  return result.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("\n");
}

describe("list_company_members", () => {
  const tools = registerTools(
    new McpServer({ name: "step-04-test", version: "0.0.0" }),
  );

  beforeAll(async () => {
    await seedCompany();
  });

  it("refuses a member with a 403 that names their role", async () => {
    const result = await call(
      tools.list_company_members,
      {},
      ctxFor({ userId: MEMBER_ID, orgId: ORG, role: "member" }),
    );

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("403 Forbidden");
    expect(textOf(result)).toContain("your role in this company is member");
    expect(result.structuredContent).toBeUndefined();
  });

  it("returns the company's people to an admin, oldest join first", async () => {
    const result = await call(
      tools.list_company_members,
      {},
      ctxFor({ userId: ADMIN_ID, orgId: ORG, role: "admin" }),
    );

    expect(result.isError).toBeUndefined();
    const members = (result.structuredContent as {
      members: Array<{ id: string; role: string; createdAt: string }>;
    }).members;
    expect(members.map((member) => member.id)).toEqual([ADMIN_ID, MEMBER_ID]);
    expect(members.find((member) => member.id === ADMIN_ID)?.role).toBe("admin");
    expect(members.find((member) => member.id === MEMBER_ID)?.role).toBe("member");
    // The output schema advertises a string here, so D1 must give one back.
    expect(typeof members[0]?.createdAt).toBe("string");
    expect(textOf(result)).toContain("Ana Admin <ana@example.com>: admin");
  });

  it("refuses a call that carries no verified user", async () => {
    const result = await call(tools.list_company_members, {}, ctxFor(null));

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("without a verified user");
    expect(result.structuredContent).toBeUndefined();
  });
});
