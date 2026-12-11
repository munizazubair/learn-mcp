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

// Used when a token is issued (sign-in and refresh): the token carries the
// company the user acts for, so no tool ever has to ask the model for it.
export async function firstMembership(
  db: D1Database,
  userId: string,
): Promise<{ orgId: string } | null> {
  const row = await db
    .prepare("SELECT \"organizationId\" FROM member WHERE \"userId\" = ? ORDER BY \"createdAt\" ASC LIMIT 1")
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
    .prepare(
      'SELECT "role" FROM member WHERE "organizationId" = ? AND "userId" = ? LIMIT 1',
    )
    .bind(orgId, userId)
    .first<{ role: string }>();
  if (!row) return null;

  return { userId, orgId, role: row.role };
}

// Extract tenant from the MCP SDK's authInfo context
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