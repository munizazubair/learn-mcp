import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// The MCP endpoint as the Worker serves it: POST JSON-RPC, get an SSE reply
// with one `data:` line carrying the JSON-RPC result.
const MCP_URL = "http://localhost/mcp";

interface CallResult {
  isError?: boolean;
  content: Array<{ type: string; text: string }>;
  structuredContent: Record<string, unknown>;
}

async function callTool(
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<CallResult> {
  const response = await exports.default.fetch(MCP_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      // The service-binding fetch does not derive a Host header, and the
      // handler's localhost Host check rejects requests without one.
      host: "localhost",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  expect(response.status).toBe(200);

  // Streamable HTTP replies are SSE: the JSON-RPC message is on the data: line.
  const body = await response.text();
  const dataLine = body
    .split("\n")
    .find((line) => line.startsWith("data: "));
  expect(dataLine).toBeDefined();

  const message = JSON.parse(dataLine!.slice("data: ".length)) as {
    result: CallResult;
  };
  return message.result;
}

describe("create_note under concurrency", () => {
  it("saves each of 20 concurrent notes and echoes its own text", async () => {
    // Distinct, zero-padded texts so no text is a substring of another:
    // a leak would show up in either the text or the structured content.
    // Each response must carry the text it was called with, so the check
    // relies only on the response (never on reading KV back, which could
    // lag).
    const texts = Array.from(
      { length: 20 },
      (_, i) => `Note about customer ${String(i + 1).padStart(2, "0")}`,
    );

    const results = await Promise.all(
      texts.map((text, i) => callTool(i + 1, "create_note", { text })),
    );

    const ids = new Set<string>();
    results.forEach((result, i) => {
      expect(result.isError).toBeUndefined();
      expect(result.structuredContent.text).toBe(texts[i]);
      expect(result.content[0].text).toContain(texts[i]);
      ids.add(result.structuredContent.id as string);
    });

    // 20 saves must be 20 distinct notes, not 20 writes to one key.
    expect(ids.size).toBe(texts.length);
  });
});
