import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// The MCP endpoint as the Worker serves it: POST JSON-RPC, get an SSE reply
// with one `data:` line carrying the JSON-RPC result.
const MCP_URL = "http://localhost/mcp";

interface GreetResult {
  isError?: boolean;
  content: Array<{ type: string; text: string }>;
  structuredContent: { greeting: string; name: string };
}

async function callGreet(id: number, name: string): Promise<GreetResult> {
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
      params: { name: "greet", arguments: { name } },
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
    result: GreetResult;
  };
  return message.result;
}

describe("greet under concurrency", () => {
  it("answers each of 20 concurrent calls with its own name", async () => {
    // Distinct, zero-padded names so no name is a substring of another:
    // a leak would show up in either the text or the structured content.
    const names = Array.from(
      { length: 20 },
      (_, i) => `Learner-${String(i + 1).padStart(2, "0")}`,
    );

    const results = await Promise.all(
      names.map((name, i) => callGreet(i + 1, name)),
    );

    results.forEach((result, i) => {
      expect(result.isError).toBeUndefined();
      expect(result.structuredContent.name).toBe(names[i]);
      expect(result.content[0].text).toBe(
        `Hello, ${names[i]}! It's great to meet you.`,
      );
    });
  });
});
