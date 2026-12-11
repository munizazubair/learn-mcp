import { requireMcpAuth } from "@better-auth/mcp";
import { type AuthInfo, McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { getAuth } from "./auth";
import { bindNotifier } from "./notify";
import { consentPage, homePage, notFound, signInPage } from "./pages";
import { registerPrompts } from "./prompts";
import { registerResources } from "./resources";
import { registerTools } from "./tools";
import { resolveTenant, type Tenant } from "./tenant";

// The factory runs on every request and builds a fresh server, so no request
// state can leak between calls (anything shared lives only in this module's
// constants, which never hold request data).
function createServer() {
  const server = new McpServer({
    name: "learn-mcp-step-04",
    version: "0.1.0",
  });

  registerTools(server);
  registerResources(server);
  registerPrompts(server);
  return server;
}

// The handler is created once at module level because it holds no request
// data; it only routes each request to a server built by the factory.
const handler = createMcpHandler(createServer);

// The tools fire list-changed notifications through the handler's notify
// controls: the handler owns the subscriptions/listen bus, the tools run in
// per-request servers. This binding happens at module init, before any
// request, and is the same fixed value for every request.
bindNotifier(handler.notify);

// What the MCP SDK calls "auth info": the verified token plus, in `extra.props`,
// the tenant the request acts for. Tool, resource and prompt handlers read it
// from `ctx.http.authInfo`, so the model never supplies a user or company ID.
function authInfoFor(
  request: Request,
  claims: { azp?: unknown; scope?: unknown; exp?: unknown },
  tenant: Tenant,
  resource: URL,
): AuthInfo {
  const header = request.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(header)?.[1] ?? "";
  return {
    token,
    clientId: typeof claims.azp === "string" ? claims.azp : "unknown",
    scopes: typeof claims.scope === "string" ? claims.scope.split(" ") : [],
    expiresAt: typeof claims.exp === "number" ? claims.exp : undefined,
    resource,
    extra: { props: tenant },
  };
}

// A valid token whose user has been removed from their company is refused
// before any tool runs. Reconnecting gets a fresh token (or fails at sign-in if
// they no longer belong anywhere).
function noTenantResponse(): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message:
          "Your account is no longer a member of a company on this server. Reconnect the connector and sign in again.",
      },
      id: null,
    }),
    {
      status: 403,
      headers: { "content-type": "application/json" },
    },
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/") return homePage();
    if (url.pathname === "/sign-in") return signInPage(url);
    if (url.pathname === "/consent") return consentPage(url);

    // Better Auth owns sign-in, sign-up, the OAuth endpoints and every
    // discovery document (`/.well-known/oauth-authorization-server`,
    // `/.well-known/oauth-protected-resource`, `/.well-known/jwks.json`, ...).
    if (
      url.pathname.startsWith("/api/auth/") ||
      url.pathname.startsWith("/.well-known/")
    ) {
      return getAuth(env, url.origin).handler(request);
    }

    if (url.pathname !== "/mcp") return notFound();

    // Everything under /mcp needs a valid access token for this exact resource.
    // Without one the client gets the 401 and RFC 9728 metadata URL that start
    // its OAuth flow; a token for another server is refused because the
    // audience does not match.
    const auth = getAuth(env, url.origin);
    const protectedHandler = requireMcpAuth(
      auth,
      async (verifiedRequest, claims) => {
        const tenant = await resolveTenant(env.DB, claims);
        if (!tenant) return noTenantResponse();
        return handler.fetch(verifiedRequest, {
          authInfo: authInfoFor(
            verifiedRequest,
            claims,
            tenant,
            new URL(`${url.origin}/mcp`),
          ),
        });
      },
      {
        resource: `${url.origin}/mcp`,
        // Advertise the scopes a client should ask for in the 401 challenge.
        // The scopes themselves are enforced per tool from step 16 on.
        challengeScopes: ["notes:read", "notes:write"],
      },
    );

    return protectedHandler(request);
  },
} satisfies ExportedHandler<Env>;
