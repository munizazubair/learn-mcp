import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { registerTools } from "./tools";

// The factory runs on every request and builds a fresh server, so no request
// state can leak between calls (anything shared lives only in this module's
// constants, which never hold request data).
function createServer() {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "0.1.0",
  });

  registerTools(server);
  return server;
}

// The handler is created once at module level because it holds no request
// data; it only routes each request to a server built by the factory.
const handler = createMcpHandler(createServer);

export default {
  fetch(request, env, ctx) {
    // The handler serves the MCP endpoint at /mcp (its default route).
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler;
