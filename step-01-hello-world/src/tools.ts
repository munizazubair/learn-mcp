import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// Both tools only read information and answer in the reply itself, so they
// never touch data outside this response: safe for the model to call without
// asking the user first.
const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

// Registered inside the per-request factory: every request gets its own
// McpServer with its own tools, so nothing request-related lives in module
// scope.
export function registerTools(server: McpServer): void {
  server.registerTool(
    "greet",
    {
      description:
        "Send a friendly greeting to one person by name. Use it when the user says hello, asks to be greeted, or wants a warm welcome for someone they name.",
      inputSchema: z.object({
        name: z.string().trim().min(1).max(50),
      }),
      outputSchema: z.object({
        greeting: z.string(),
        name: z.string(),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ name }) => {
      const greeting = `Hello, ${name}! It's great to meet you.`;
      return {
        content: [{ type: "text", text: greeting }],
        structuredContent: { greeting, name },
      };
    },
  );

  server.registerTool(
    "get_time",
    {
      description:
        "Get the current date and time. Use it when the user asks what time it is, what today's date is, or the time in a particular city or region. The optional timezone input is an IANA time zone name such as \"Asia/Karachi\" or \"America/New_York\"; when it is omitted, the tool answers in UTC.",
      inputSchema: z.object({
        timezone: z.string().trim().min(1).max(64).optional(),
      }),
      outputSchema: z.object({
        timezone: z.string(),
        localTime: z.string(),
        iso: z.string(),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ timezone }) => {
      const zone = timezone ?? "UTC";
      const now = new Date();
      let localTime: string;
      try {
        localTime = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone,
          dateStyle: "full",
          timeStyle: "long",
        }).format(now);
      } catch {
        // A wrong timezone is a bad argument, not a server fault: report it
        // as a recoverable tool error instead of throwing.
        return {
          content: [
            {
              type: "text",
              text: `"${timezone}" is not a valid IANA time zone. Send an IANA name such as "Asia/Karachi", "America/New_York" or "Europe/London", or omit timezone to use UTC.`,
            },
          ],
          isError: true,
        };
      }
      return {
        content: [{ type: "text", text: `It is ${localTime} in ${zone}.` }],
        structuredContent: {
          timezone: zone,
          localTime,
          iso: now.toISOString(),
        },
      };
    },
  );
}
