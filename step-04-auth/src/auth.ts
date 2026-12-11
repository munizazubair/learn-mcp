import { betterAuth } from "better-auth";
import { withCloudflare } from "better-auth-cloudflare";
import { authConfig } from "./auth.config";
import { firstMembership } from "./tenant";

// A Better Auth instance is configuration plus a database binding; it holds no
// request data. It does need to know the origin it issues tokens for, so there
// is one instance per origin: production normally has exactly one, while
// `wrangler dev` (localhost:8787) and tests get their own. The outer WeakMap
// key is the D1 binding, which keeps test databases apart; the inner map is
// keyed by origin because the base URL is baked into the issuer and the OAuth
// endpoints.
//
// `betterAuth` returns a type parameterized by the exact options object it was
// given (its plugin tuple), so the cache uses the general shape that
// `requireMcpAuth` accepts instead of one instance's precise type.
type AuthInstance = ReturnType<typeof betterAuth>;

const instances = new WeakMap<D1Database, Map<string, AuthInstance>>();

export function getAuth(env: Env, origin: string): AuthInstance {
  let byOrigin = instances.get(env.DB);
  if (!byOrigin) {
    byOrigin = new Map<string, AuthInstance>();
    instances.set(env.DB, byOrigin);
  }

  const cached = byOrigin.get(origin);
  if (cached) return cached;

  const auth = betterAuth({
    // The origin the browser connected to. On Cloudflare, `request.url` is the
    // public URL, so this is the workers.dev host in production and localhost
    // under `wrangler dev`; no separate BETTER_AUTH_URL can drift out of sync.
    baseURL: origin,
    // Signs sessions and the OAuth requests that pass between our pages and
    // the auth endpoints. A per-environment secret from `wrangler secret put`.
    secret: env.BETTER_AUTH_SECRET,
    ...withCloudflare(
      {
        // The D1 binding Better Auth stores users, sessions and clients in.
        // `d1Native` hands Better Auth the binding itself and lets its built-in
        // D1 dialect query it, with no Drizzle schema to keep in step.
        d1Native: env.DB,
        // Read the client's IP from Cloudflare's headers so sessions and rate
        // limits can tell clients apart. The Cloudflare plugin insists on a
        // `cf` source even when geolocation is off, so give it an empty one.
        autoDetectIpAddress: true,
        cf: () => null,
        // We do not store the visitor's city or country; `cf: () => null`
        // would make tracking pointless, and this step collects no such data.
        geolocationTracking: false,
      },
      authConfig({
        baseURL: origin,
        membershipFor: (userId) => firstMembership(env.DB, userId),
      }),
    ),
    // See the note on AuthInstance: the cache stores the general shape.
  }) as unknown as AuthInstance;

  byOrigin.set(origin, auth);
  return auth;
}
