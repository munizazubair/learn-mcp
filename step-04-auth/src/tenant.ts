import type { AuthInfo } from "@modelcontextprotocol/server";

// Who a request acts for: the signed-in user, the company (tenant) they chose
// when they connected the connector, and the role they hold in that company.
// The company and user come from the verified access token. The role is looked
// up in the membership table on every request, so a demotion takes effect on
// the very next call instead of when a token expires.
export interface Tenant {
  userId: string;
  orgId: string;
  role: string;
}

// The organization plugin stores a company's people in `member`, one row per
// user per company. Quoted identifiers keep the plugin's camelCase column
// names intact in SQLite.
const FIRST_MEMBERSHIP_SQL =
  'SELECT "organizationId" FROM member WHERE "userId" = ? ORDER BY "createdAt" ASC LIMIT 1';

const ROLE_SQL =
  'SELECT "role" FROM member WHERE "organizationId" = ? AND "userId" = ? LIMIT 1';

// Used when a token is issued (sign-in and refresh): the token carries the
// company the user acts for, so no tool ever has to ask the model for it.
export async function firstMembership(
  db: D1Database,
  userId: string,
): Promise<{ orgId: string } | null> {
  const row = await db
    .prepare(FIRST_MEMBERSHIP_SQL)
    .bind(userId)
    .first<{ organizationId: string }>();
  return row ? { orgId: row.organizationId } : null;
}

// Used on every request to /mcp. The token says which user and company it is
// for; this re-reads the membership row so the role is current. A missing row
// means the user was removed (or the company was deleted), and the request is
// refused rather than served with stale authority.
export async function resolveTenant(
  db: D1Database,
  claims: { sub?: unknown; org_id?: unknown },
): Promise<Tenant | null> {
  const userId = typeof claims.sub === "string" ? claims.sub : null;
  const orgId = typeof claims.org_id === "string" ? claims.org_id : null;
  if (!userId || !orgId) return null;

  const row = await db
    .prepare(ROLE_SQL)
    .bind(orgId, userId)
    .first<{ role: string }>();
  if (!row) return null;

  return { userId, orgId, role: row.role };
}

// The people in one company, for the admin-only list tool. Joined to `user`
// for the name and email the sign-up kept there. The WHERE clause is the
// company the caller's token names, so this query cannot read across tenants
// even if a tool passed the wrong ID.
const MEMBERS_SQL = `
  SELECT m."userId" AS id, u."name" AS name, u."email" AS email,
         m."role" AS role, m."createdAt" AS "createdAt"
  FROM "member" m
  JOIN "user" u ON u."id" = m."userId"
  WHERE m."organizationId" = ?
  ORDER BY m."createdAt" ASC
  LIMIT 50`;

export interface CompanyMember {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

export async function listCompanyMembers(
  db: D1Database,
  orgId: string,
): Promise<CompanyMember[]> {
  const result = await db.prepare(MEMBERS_SQL).bind(orgId).all<CompanyMember>();
  return result.results;
}

// The tenant is handed to the MCP SDK as part of the verified auth info, so
// every tool, resource and prompt handler can read it from its context without
// the model ever supplying an ID.
export function tenantFromAuthInfo(
  authInfo: AuthInfo | undefined,
): Tenant | null {
  const props = authInfo?.extra?.props;
  if (!props || typeof props !== "object") return null;
  const { userId, orgId, role } = props as Partial<Tenant>;
  if (
    typeof userId !== "string" ||
    typeof orgId !== "string" ||
    typeof role !== "string"
  ) {
    return null;
  }
  return { userId, orgId, role };
}
