import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../src/index";

// Prompt 5's contract: a call with no token must not reach a tool, and the
// 401 it gets back has to carry the metadata URL that starts the client's
// OAuth flow. Without that header a client has no way to discover how to
// sign in, and connecting a fresh server silently fails.
describe("POST /mcp without a token", () => {
  it("answers 401 with the protected-resource metadata URL", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      }),
      env,
    );

    expect(response.status).toBe(401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain("Bearer");
    expect(challenge).toContain("/.well-known/oauth-protected-resource/mcp");
    // The scopes a client should ask for, so it asks for them once.
    expect(challenge).toContain("notes:read");
    expect(challenge).toContain("notes:write");
  });
});
