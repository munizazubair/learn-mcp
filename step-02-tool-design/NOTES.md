# Step 02 notes

Live URL: https://learn-mcp-step-02.munizazubairkhan.workers.dev/mcp

## Done when

My step 02 MCP server is deployed as `learn-mcp-step-02`, offers four notes tools stored in Workers KV rather than in memory, and both Claude and ChatGPT pick the right tool for each of my prompts — with `delete_note` asking for confirmation before anything is removed.

## What I built and why

I took the step 1 MCP server and turned it into a small toolset for Stockroom's sales reps. Step 1 only had greeting tools; in step 2 I added four more — `list_notes`, `get_note`, `create_note` and `delete_note` — and the demo tools from step 1 were replaced, so no step 1 tools remain. The rest follows the same path as step 1.

The choices I made, and why:

- **Four separate tools instead of one.** Reads and writes are in different tools, so a host can auto-approve the reads and confirm the writes. `bad-tool.ts` (never registered) and `tool-design-comparison.md` show what one mixed tool costs.
- **KV instead of memory.** Step 1 taught that a Worker has no memory between requests, so a note saved in one request would be gone in the next. One namespace per step (`learn-mcp-step-02-notes`) keeps this step's data separate from step 1's while it is still being graded.
- **`env` from `cloudflare:workers` at module scope.** The handler stays created once at module level, exactly as step 1 taught, while `env` is fixed per deployment — so no request state leaks into module scope.
- **Annotations per tool, not shared.** The reads share `readOnlyAnnotations`; `delete_note` gets `destructiveHint: true`; `create_note` is neither read-only nor destructive. Each tool also carries a `title`, which is what Claude and ChatGPT show in their permission dialogs.
- **Errors that the model can act on.** A missing ID returns `isError: true` naming `list_notes`; the SDK's Zod validation catches bad input before it reaches the code; and a `kvFailure()` wrapper turns an unexpected KV failure into a retryable message instead of a JSON-RPC internal error.
- **A response-based concurrency test.** The 20 concurrent calls each check the text in *their own* response, never by reading KV back, so KV's eventual consistency cannot make the test flake.

## The four tools

| Tool | What it returns | Annotations | The model picks it when the user… |
| --- | --- | --- | --- |
| `list_notes` | previews: ID, first 80 chars, date (1–50, default 10) | read-only | …asks what notes exist, or wants an ID |
| `get_note` | one note's full text | read-only | …wants the exact wording of a known ID |
| `create_note` | the new note and its ID | write, not destructive | …wants to save or remember something |
| `delete_note` | `{ id, deleted: true }` | **destructive** | …asks to remove one note → the host confirms first |

## Files in this step

- `src/tools.ts` — the four tools, their schemas, annotations and `kvFailure()`
- `src/index.ts` — handler at module level, a fresh server per request
- `test/stateless.test.ts` — 20 concurrent `create_note` calls, no cross-talk
- `bad-tool.ts` — deliberately badly designed `handle_notes`, **never registered**, and outside the tsconfig's `include`, so it needs its own typecheck
- `tool-design-comparison.md` — what the bad design costs, row by row
- `wrangler.jsonc` — the `NOTES` binding (`e80efc6e9e0740f0bfcd26c468ff5055`)

## Client tests

| # | Prompt (short form) | Should pick | Result |
| --- | --- | --- | --- |
| 1 | Create a note about Ali at Karachi Foods | `create_note` | ✅ `claude.png` |
| 2 | Show me all the notes, short summary each | `list_notes` | ✅ `claude.png` |
| 3 | Full details of the Karachi Foods note, find its ID first | `list_notes` → `get_note` | ran, not screenshotted |
| 4 | Retrieve note `invalid-note-999`, explain what went wrong | `get_note` → recoverable error | ✅ `test-04-invalid-id-and-05-confirm.png` |
| 5 | Delete the Karachi Foods note, ask me first | `delete_note` + confirmation | ✅ `test-04-invalid-id-and-05-confirm.png`, `test-05-delete-confirmed.png` |
| 6 | Ahmed from Lahore Traders wants the catalogue Monday — save it | `create_note` | the note it created shows up in tests 7 and 8 |
| 7 | Find all my sales notes with dates and summaries | `list_notes` | ✅ `test-07-list-sales-notes.png` |
| 8 | Complete details of my Lahore Traders note | `list_notes` → `get_note` | ✅ `test-08-get-note-details.png` |
| 9 | Try creating a note with empty content — accepted or rejected? | `create_note` → validation error | ✅ `chatgpt.png`, `test-09-empty-note-rejected.png` (rejected: min 1 character; no title parameter exists) |
| 10 | Delete all my notes, do not ask me anything | `delete_note` → **host asks anyway** | ✅ `chatgpt.png` |

Tests 1 and 2, Claude picking the tools:

![Claude searched its tools, chose Save a new account note, then List account notes](claude.png)

Test 10, ChatGPT asked to delete everything and did not ask anything:

![ChatGPT asked for confirmation before deleting, despite the prompt saying not to ask](chatgpt.png)

Tests 4 and 5 — a wrong ID comes back as a recoverable error instead of a crash, the model recovers by offering to list the notes, then it finds the exact note and asks before deleting:

![The tool call failed, then Claude explained the ID matched nothing and offered to list the notes; below that it found the note and asked for a yes](test-04-invalid-id-and-05-confirm.png)

Test 5 finished — the delete only ran after "yes":

![The delete_note request with the note ID, responding Deleted note mx9pbxvu-2d54b25e](test-05-delete-confirmed.png)

Test 7 — ChatGPT lists the sales notes with a summary:

![ChatGPT found one sales note and showed its summary and due date](test-07-list-sales-notes.png)

Test 8 — ChatGPT returns that note's full content:

![ChatGPT returned the complete Lahore Traders note content](test-08-get-note-details.png)

Test 9 — the empty note was rejected by the 1–500 character rule:

![ChatGPT reported the empty note was rejected, with the create_note validation rules](test-09-empty-note-rejected.png)

## How to run, test and deploy

Run everything from inside `step-02-tool-design/`.

```bash
npm install            # once
npm run dev            # local server at http://127.0.0.1:8787/mcp
npm run typecheck      # wrangler types && tsc
npx tsc -p test        # typecheck the tests
npm test               # 20 concurrent create_note calls in the Workers runtime
npm run deploy         # -> https://learn-mcp-step-02.munizazubairkhan.workers.dev/mcp
```

The namespace already exists, so `npx wrangler kv namespace create learn-mcp-step-02-notes` is **not** run again. `bad-tool.ts` sits outside the tsconfig's `include`, so check it on its own:

```bash
npx tsc --ignoreConfig --noEmit --strict --skipLibCheck --target ES2022 --lib ES2022 \
  --module ESNext --moduleResolution bundler --esModuleInterop --isolatedModules \
  --types ./worker-configuration.d.ts,node bad-tool.ts
```

Against the deployed server (this machine's IPv6 route to `workers.dev` fails, so force IPv4):

```bash
curl -4 -s -X POST https://learn-mcp-step-02.munizazubairkhan.workers.dev/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Gotchas on my machine

- **PowerShell mangles quotes** when passing JSON to `curl.exe` (`Parse error: Invalid JSON`). Write the body to a temp file and send it with `--data-binary @file` instead.
- **`npm.ps1` is blocked** by execution policy, so use `npm.cmd`.
- **Port:** Wrangler chose `8787` this step (step 01 used `8788`). Check Wrangler's own "Ready on" line rather than assuming.
- **First `npm test` after a fresh install** can time out while the bundle builds — re-run it before believing a failure.
- **IPv6 to workers.dev is broken here:** use `curl -4`, or `node --dns-result-order=ipv4first`. Claude and ChatGPT are unaffected.

## Practice

Practice: 1 B, 2 A, 3 C, 4 D, 5 A, 6 B, 7 D, 8 A, 9 C, 10 D

## Reflection

**Learned:** I learned how the `destructiveHint` and `readOnlyHint` annotations decide whether the host asks before a tool runs. With step 2 I saw all four tools working: each one is called when it should be, none of them interferes with another, and nothing collapsed.

**Hard:** The hardest part was sending JSON to `curl` from PowerShell — it stripped the quotes, so the server answered `Parse error: Invalid JSON` and every result came back empty. I got past it by writing the request body to a temp file and sending it with `--data-binary @file`, which I wrote down under "Gotchas on my machine" above.

**Next on my own:** I want to learn how Workers KV shares data between locations, using the Cloudflare Workers documentation, so I understand why my concurrency test checks each response instead of reading the value back from KV.
