import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { bindNotifier } from "./notify";
import { registerPrompts } from "./prompts";
import { registerResources } from "./resources";
import { registerTools } from "./tools";

// The factory runs on every request and builds a fresh server, so no request
// state can leak between calls (anything shared lives only in this module's
// constants, which never hold request data).
function createServer() {
  const server = new McpServer({
    name: "learn-mcp-step-03",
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

export default {
  fetch(request, env, ctx) {
    // The handler serves the MCP endpoint at /mcp (its default route).
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler;
