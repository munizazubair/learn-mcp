# Step 04: OAuth & Auth with Better Auth

## Live /mcp URL
https://learn-mcp-step-04.munizazubairkhan.workers.dev/mcp

This step put the notes server behind sign-in: OAuth with Better Auth, users and sessions in Cloudflare D1, every user belonging to a company (tenant) with a role, per-user notes in Workers KV, and an admin-only `list_company_members` tool.

## Prompts completed

| Prompt | What was built |
|--------|----------------|
| **2** | Better Auth config (email + password, 10-minute access tokens via `accessTokenExpiresIn: 600` plus refresh tokens through `offline_access`, scopes `openid profile email offline_access notes:read notes:write`, `creatorRole: "admin"`, D1 via `better-auth-cloudflare`, rate limit `window: 10 max: 100` on database storage, origin-derived `baseURL`, CIMD + DCR fallback, JWT `disableSettingJwtHeader: true`) |
| **3** | D1 database `learn-mcp-step-04-auth` (uuid `908eb3e6-812e-4bad-834d-c514a99cca0b`), KV namespace `MY_NOTES` (`8d811b02683644a69edc34d9ea8d0bbd`), fresh `BETTER_AUTH_SECRET` in `.dev.vars` |
| **4** | API research, dependencies (`better-auth@1.7.29`, `@better-auth/mcp@1.7.29`, `@better-auth/cimd@1.7.29`, `better-auth-cloudflare@0.4.1`), source files (`src/cimd.ts`, `src/auth.config.ts`, `src/auth.ts`, `src/auth.cli.ts`, `src/tenant.ts`, `src/pages.ts`, `src/index.ts`, plus `notes.ts`, `notify.ts`, `prompts.ts`, `resources.ts`, `tools.ts`), schema generation & migration (`migrations/0001_auth_schema.sql`, 16 tables), token claims (`org_id`, `sub`, `aud`, `scope`, `exp = iat + 600`) |
| **5** | Chat explanation of every `auth.config.ts` / `auth.ts` option; registration mechanism: **both Claude and ChatGPT use CIMD** — Claude takes the CIMD path when the AS metadata advertises `client_id_metadata_document_supported: true` and `"none"` in `token_endpoint_auth_methods_supported` (both true here), otherwise it falls back to DCR |
| **6** | Per-user notes (`org:<orgId>:user:<userId>:note:<id>`), admin-only `list_company_members` tool, 4 test files (`test/tenant-isolation.test.ts`, `test/admin-tool.test.ts`, `test/auth-challenge.test.ts`, `test/cimd-security.test.ts`) — **11 tests** |
| **7** | Security review (token validation, redirect URIs, secret handling, CORS, CIMD fetcher redirect/304 behaviour — see `test/cimd-security.test.ts`); checklists for signing in from **Claude.ai**, **Claude Desktop**, and **ChatGPT** (CIMD tip, deployed-vs-local behaviour) |

## What was built

- **Routes** (`src/index.ts`): `/`, `/sign-in` and `/consent` are our own pages; `/api/auth/*` and `/.well-known/*` (authorization-server metadata, protected-resource metadata, JWKS) go to Better Auth; everything under `/mcp` goes through `requireMcpAuth`, which answers a missing token with a 401 pointing at the protected-resource metadata URL, then resolves the tenant before any tool runs.
- **5 MCP tools** (`src/tools.ts`): `list_notes`, `get_note`, `create_note`, `delete_note`, and the admin-only `list_company_members` (a member gets a refusal naming their own role). One notes resource (`note://…`) and one prompt are also registered.
- **Tenant model** (`src/tenant.ts`): the token carries `sub` and `org_id`; the role is re-read from the `member` table on **every** request, so a demotion takes effect on the next call, not when the token expires. A user removed from their company gets a 403 before any tool runs.
- **Per-user notes** (`src/notes.ts`): every KV key is `org:<orgId>:user:<userId>:note:<noteId>`, so another user's note ID simply does not exist under your prefix — a foreign ID and a missing ID are the same answer on purpose.
- **Personal company on first sign-in** (`src/auth.config.ts`): a `user.create.after` hook creates an organization (`<name>'s company`) and makes the new user its `admin`.
- **D1 schema** (`migrations/0001_auth_schema.sql`): 16 tables — `user`, `session`, `account`, `verification`, `jwks`, `organization`, `member`, `invitation`, the OAuth tables (`oauthClient`, `oauthResource`, `oauthClientResource`, `oauthRefreshToken`, `oauthAccessToken`, `oauthConsent`, `oauthClientAssertion`) and `rateLimit`. Auth data only; business data moves to Neon from step 5.

## Technology versions (verified against `package.json` and `wrangler.jsonc`)

- TypeScript 7.0.2 · Better Auth 1.7.29 (`better-auth`, `@better-auth/mcp`, `@better-auth/cimd`, `@better-auth/kysely-adapter`) · `better-auth-cloudflare` 0.4.1
- `@modelcontextprotocol/server` 2.4.0 · `agents` 0.34.1 · Zod 4.6.7
- Vitest ^5.1.2 · `@cloudflare/vitest-plugin` ^1.10.3 · Wrangler 4.171.0 · `@types/node` 26.6.11 · Kysely 0.29.9
- Worker `learn-mcp-step-04`, `compatibility_date` 2026-12-06

## Tests

`npm test` runs the four suites below in the Workers runtime through `@cloudflare/vitest-plugin`. Counts from source (11 `it(…)` blocks across 4 files):

| File | Tests | What it checks |
|------|------:|----------------|
| `test/auth-challenge.test.ts` | 1 | `POST /mcp` without a token answers 401 with the protected-resource metadata URL |
| `test/tenant-isolation.test.ts` | 1 | One user's note never appears in another user's reads or deletes |
| `test/cimd-security.test.ts` | 6 | CIMD URL allowlist (claude.ai and chatgpt.com allowed; plain `http://` and any other host rejected) and the fetch contract (`redirect: "manual"`, caller rejects 301/302/303/307/308 and accepts 304) |
| `test/admin-tool.test.ts` | 3 | `list_company_members` refuses a member with a 403 naming their role, returns the company's people to an admin, and refuses a call with no verified user |
| **Total** | **11** | |

`npm run typecheck` (`wrangler types && tsc`) **passes** — verified 2026-12-11 with Wrangler 4.171.0.

`npm test` cannot complete on this Windows machine: the Cloudflare vitest pool fails at startup with `spawn UNKNOWN` for all 4 test files, because Device Guard blocks `workerd.exe` (the same restriction found in step 05). Run the suite in WSL or CI; the 11-test counts above come from the source files, not from a local run.

## Checklist (from `step-04-auth/README.md` – Submission checklist)

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-04-auth/` and pushed to your fork *(the folder is still untracked locally — commit and push it in GitHub Desktop)*
- [x] No secrets are committed (`.dev.vars.example` only) — `.dev.vars` and `.env` exist locally but are not tracked
- [x] The server is deployed to your own Cloudflare account and the `/mcp` URL works — verified: an unauthenticated request returns `401 Unauthorized`, i.e. the auth challenge is live
- [x] It works in **claude.ai** or **Claude Desktop** — `claude2.png` and `claude7.png` show tool calls succeeding there
- [x] It works in **ChatGPT** (custom MCP server) — `chatgpt1.png`–`chatgpt3.png` show tool calls succeeding against the deployed `/mcp` URL
- [ ] Project defence recorded (up to five minutes: it works, one tool end to end, one tenant-isolation decision, one change you made; see [SUBMITTING.md](../SUBMITTING.md#10-defend-your-project)) — add its link here when recorded
- [x] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private) — 12 PNGs present: `chatgpt.png`, `chatgpt1.png`–`chatgpt3.png`, `claude.png`, `claude1.png`–`claude7.png`, documented below
- [x] NOTES.md starts with this step's live `/mcp` URL (line 1 above)
- [x] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** the file ends with three lines in my own words — **Learning**, **Challenges**, **Next steps** (at the bottom of this file)
- [ ] Tagged `step-04-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL

## Screenshots

### ChatGPT

#### `chatgpt.png` — ChatGPT's consent screen

The browser is on our own `/consent` page (`…workers.dev/consent?response_type=code&redirect_uri=https%3A%2F%2Fchatgpt.com%2…`): **"Approve the connection" — chatgpt.com is asking to:** `openid`, `email`, `offline_access`, `notes:read`, `notes:write`, with an **Approve** button. This is ChatGPT completing the sign-in flow against the deployed server (it identifies itself through its Client ID Metadata Document at `https://chatgpt.com/oauth/client.json`).

#### `chatgpt1.png` — `list_notes` in ChatGPT

Prompt: *"Stockroom step 4 Please call the tool list_notes for me."* → "Worked for 4s", green **Tool executed successfully**, *"Your `list_notes` tool returned 1 note."* — Note 1: ID `mxeywzs4-7bba40c1`, Preview `my professional note`, Created December 8, 2026. ChatGPT offers to call `get_note` for the full text; the next prompt *"Please call the tool list_company_members."* is visible at the bottom.

#### `chatgpt2.png` — `list_company_members` in ChatGPT

Prompt: *"Please call the tool list_company_members."* → "Worked for 9s", **Tool executed successfully**, *"Your `list_company_members` tool returned 1 company member."* — a Field/Details table with Name *Muniza Zubair*, Role **Admin**, Member ID `hy8Se5aHat31xixVMWr6zph85ny04frY`, Joined December 8, 2026; then **Total company members: 1** and *"You are listed as the company admin."* The admin path of the role check, working end to end.

#### `chatgpt3.png` — member table continued + `create_note` started

The rest of the member table (Email, Role *Admin*, Member ID, Joined) and **Total company members: 1**. Below it the user prompts *"create a note with notes from ChatGPT"* and ChatGPT replies *"Sure! What would you like the note to contain?"* — the `create_note` call is initiated here (the tool's own success result is not captured in these screenshots).

### Claude

#### `claude.png` — Claude's sign-in page

The browser is on `/sign-in?response_type=code&redirect_uri=https%3A%2F%2Fclaude.ai%2…`: **"Sign in to Stockroom"** with the sign-in form (Email, Password) and the **Create an account** form below it. This is Claude's OAuth flow landing on our own page, with `redirect_uri` pointing back at `claude.ai`.

#### `claude1.png` — account creation during Claude's sign-in

The same sign-in page with the **Create an account** form filled in (Name: *Muniza Zubair*, email, password) — the first-run account creation that happens inside the connector's sign-in flow.

#### `claude2.png` — `list_notes` in Claude

Claude conversation *"Calling the list_notes tool"*: prompt *"Please call the tool list_notes for me."* → "Loaded tools, used Stockroom integration", Response `1 note(s): - mxeywzs4-7bba40c1: my professional note`, and Claude's summary *"list_notes now returns one note."*

#### `claude3.png` — Claude's consent screen

The browser is on `/consent?…redirect_uri=https%3A%2F%2Fclaude.ai%2F…`: **"Approve the connection" — claude.ai is asking to:** `notes:read`, `notes:write`, `offline_access`, with an **Approve** button. (Claude asks for three scopes; ChatGPT's screen in `chatgpt.png` shows five, because it also requests `openid` and `email`.)

#### `claude4.png` — Claude's consent screen (second capture)

A second capture of the same claude.ai consent screen (same three scopes, same Approve button).

#### `claude5.png` — Claude's consent screen (third capture)

A third capture of the same claude.ai consent screen.

#### `claude6.png` — Claude's sign-in page (second capture)

A second capture of the "Sign in to Stockroom" page with empty forms (near-duplicate of `claude.png`).

#### `claude7.png` — a fresh account: empty `list_notes`, then `list_company_members`

A different Claude conversation, *"List notes tool request"*: *"Please call the tool list_notes for me"* → *"I called `list_notes`, and it returned no notes. Your Stockroom account has none saved yet. I can add one with `create_note`…"* — the empty-state message. Then *"Please call the tool list_company_members."* → *"`list_company_members` returned one member: Muniza (m95251957@gmail.com), role: admin."* (a different account address than the one in `claude1.png`/`chatgpt2.png`). This one doubles as proof that a fresh account starts empty and that only the caller's own company is listed.

**Not captured in any screenshot:** the raw 401 challenge response, `create_note`'s success result, `get_note`/`delete_note` executions, and a member being refused by `list_company_members` (that refusal is covered by `test/admin-tool.test.ts` instead).

## Practice questions (optional – write your answers, then mark them)

```
**Practice:** 1 B, 2 C, 3 D, 4 A, 5 B, 6 C, 7 A, 8 D, 9 C, 10 A
```

*After checking your answers, come back and replace the blanks with the correct letters, then keep this line in your NOTES.md.*

## Rules to follow (bootcamp-wide – keep these in mind for every step)

- **Never commit secrets.** `BETTER_AUTH_SECRET`, any API tokens, or connection strings must stay in your local `.dev.vars` (git-ignored by the root `.gitignore`). Only `.dev.vars.example` (with placeholder values) is tracked.
- **One step = one Worker.** Each step deploys as `learn-mcp-step-NN`; no shared resources (queues, KV namespaces, D1 databases) between steps.
- **Multi-tenancy:** every business row carries `org_id`; from step 6 on, row-level security is forced on every Neon table (`USING` / `WITH CHECK` with `current_setting('app.tenant_id', true)`). Tools never receive a company or user ID as input — the tenant is resolved once per request from the verified token.
- **Role is read from `member` on every request.** `resolveTenant` queries D1 each time; a demotion takes effect on the very next call, not when the token expires.
- **KV keys are namespaced by tenant.** `org:<orgId>:user:<userId>:note:<noteId>` (this step) — a foreign note ID is indistinguishable from a missing one because the key itself contains the owner.
- **Tests need the Workers runtime.** `workerd` is blocked by Device Guard on this Windows machine, so run `npm test` in WSL or CI (as in `~/step-04-verify` on Ubuntu).
- **No shared state between requests.** The Worker is stateless; any per-request data (tenant, notes, rate-limit counters) comes from D1/KV, not from process memory.
- **Deploy only when asked.** A `wrangler deploy` publishes a public URL; keep production credentials off the machine you build on.
- **Keep the root `README.md` and `SUBMITTING.md` in sync** with the step checklists; never edit those files in a student fork.
- **Commit messages** should be descriptive, e.g. `step-04: implement prompts 2-7 auth + per-user notes`.
- **Tag your finished step:** `step-04-done` (History → Create Tag → Push origin).

**Learning:** Better Auth's config is the whole auth story — the same `authConfig()` feeds the Worker and the schema generator, the role must be re-read from `member` on every request instead of frozen into the token, and building every KV key as `org:<orgId>:user:<userId>:note:<id>` makes tenant isolation a property of the key rather than a check someone could forget.

**Challenges:** The CIMD fetcher's redirect handling took the longest — getting `redirect: "manual"` right and letting Better Auth decide between 304 and a rejected 3xx, with a test for each case — and the tests can't run on this Windows machine because Device Guard blocks `workerd.exe`. I got past it by reading the Better Auth source and the 2026-07-28 MCP spec instead of guessing, splitting the KV key problem into `tenantPrefix()` + `noteKey()` helpers, and running the suite in WSL.

**Next steps:** Prompts 8–9 (security hardening and SSO), then Durable Objects for per-user state — learned on my own from the official docs before building them into the server.
