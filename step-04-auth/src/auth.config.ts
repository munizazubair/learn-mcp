import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import type { BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { jwt, organization } from "better-auth/plugins";
import { fetchClientMetadataResource, isMetadataDocumentUrlAllowed } from "./cimd";

// Looks up the company a user acts for. The Worker passes a D1 query; the
// schema generator has no users, so it passes a stub.
export type MembershipLookup = (userId: string) => Promise<{ orgId: string } | null>;

// Everything about Better Auth except the database and the secret, kept in one
// function so the Worker (src/auth.ts) and the schema generator
// (src/auth.cli.ts) cannot drift apart: a plugin added here shows up in both.
//
// `baseURL` is the Worker's public address. Better Auth builds the issuer, the
// OAuth endpoints and the MCP resource identifier from it, and MCP clients
// compare the resource identifier with the exact URL the user typed in, so it
// must be the origin the request arrived on (see src/auth.ts).
export function authConfig({
  baseURL,
  membershipFor,
}: {
  baseURL: string;
  membershipFor: MembershipLookup;
}): BetterAuthOptions {
  const origin = baseURL.replace(/\/+$/, "");
  return {
    // Email and password is the only sign-in method for now. Enterprise
    // clients can add their own identity provider with @better-auth/sso later
    // (the optional last prompt of this step), without changing this.
    emailAndPassword: { enabled: true },

    // Better Auth enables rate limiting only when it thinks it runs in
    // production, and a Worker does not set NODE_ENV, so we switch it on
    // ourselves. The `database` store keeps counts in D1, where every isolate
    // in every location sees them (memory would count per isolate). Better
    // Auth adds a stricter rule of its own for sign-in attempts: 3 per 10s.
    rateLimit: { enabled: true, storage: "database", window: 10, max: 100 },

    // Every user belongs to a company (the tenant) from their first sign-in.
    // The hook runs in the same request as the sign-up, so the new session
    // already knows its company.
    databaseHooks: {
      user: {
        create: {
          after: async (user, ctx) => {
            // A user created outside a request (a script or a migration) has
            // no context to write with; leave those for an administrator.
            if (!ctx) return;
            const now = new Date();
            const company = await ctx.context.adapter.create<{ id: string }>({
              model: "organization",
              data: {
                id: crypto.randomUUID(),
                name: `${user.name || user.email}'s company`,
                // Slugs are unique; a random suffix keeps two companies with
                // the same name from colliding.
                slug: `personal-${crypto.randomUUID().slice(0, 8)}`,
                createdAt: now,
              },
            });
            await ctx.context.adapter.create({
              model: "member",
              data: {
                id: crypto.randomUUID(),
                organizationId: company.id,
                userId: user.id,
                // The person who set the company up runs it. Later steps add
                // invitations, so other members arrive with a lower role.
                role: "admin",
                createdAt: now,
              },
            });
          },
        },
      },
    },

    plugins: [
      // The MCP server's tokens are JWTs signed through this plugin's JSON Web
      // Key Set; that keyset is what /.well-known/jwks.json serves and what
      // step 5 verifies each request's token against.
      // `disableSettingJwtHeader` stops every session response carrying a JWT
      // in a response header that nothing here needs.
      jwt({ disableSettingJwtHeader: true }),

      // Companies, roles and membership. `creatorRole` is the role the plugin
      // gives whoever creates a company through its API; our sign-up hook
      // writes the same role directly, so both paths agree.
      organization({ creatorRole: "admin" }),

      // The OAuth 2.1 authorization server for MCP. It is the OAuth provider
      // plugin configured for a protected resource, so do not add
      // oauthProvider() as well.
      mcp({
        // The one resource tokens are issued for. It must be the exact URL
        // users type into Claude or ChatGPT.
        resource: `${origin}/mcp`,
        // Where the flow sends the browser when it needs a person: our own
        // pages in src/pages.ts.
        loginPage: `${origin}/sign-in`,
        consentPage: `${origin}/consent`,
        // `openid` makes this an OpenID Connect provider too, so clients that
        // want an id_token get one; `offline_access` is what lets them ask for
        // a refresh token. Everything after these is ours.
        scopes: ["openid", "profile", "email", "offline_access", "notes:read", "notes:write"],
        // Ten-minute access tokens: short enough that a lost one is not useful
        // for long, long enough that a working session is not refreshing on
        // every call. The client renews with its rotating refresh token.
        accessTokenExpiresIn: 600,
        // Client ID Metadata Documents are the 2026-07-28 spec's preferred way
        // for a client to identify itself. Dynamic Client Registration stays
        // on as the fallback older clients still use; both need an
        // unauthenticated registration path, because the client has no user
        // session yet when it registers.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        // The company belongs in the token, because every later step scopes its
        // data by the company the user connected with. Reading it here, at
        // token issue and refresh, means no tool ever takes a company ID from
        // the model. If the user is no longer a member of any company, issuing
        // a token fails as an invalid grant, and the client must sign in again.
        customAccessTokenClaims: async ({ user }) => {
          if (!user) return {};
          const membership = await membershipFor(user.id);
          if (!membership) {
            throw new APIError("BAD_REQUEST", {
              error: "invalid_grant",
              error_description: "The user is no longer a member of a company.",
            });
          }
          return { org_id: membership.orgId };
        },
      }),

      // The Client ID Metadata Document half of the registration story. See
      // src/cimd.ts for the fetch rules.
      cimd({
        fetchClientMetadataResource,
        isMetadataDocumentUrlAllowed,
        // The MCP 2026-07-28 profile pins draft-00 of the CIMD spec, which
        // requires `client_name` and `redirect_uris` in the document.
        metadataProfile: "mcp-2026-07-28",
      }),
    ],
  };
}
