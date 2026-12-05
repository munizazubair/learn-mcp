// DELIBERATELY BAD — never register this, and never copy it into src/.
// It exists only to be compared with the good tools in src/tools.ts;
// tool-design-comparison.md walks through what is wrong with it.
//
// The point of the file: this tool would still *work* if the model happened
// to call it. Its flaw is that the model rarely calls it correctly, because
// everything that guides the choice — name, description, schema, annotations
// — is missing or wrong.
import type { McpServer } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { z } from "zod";

export function registerBadTool(server: McpServer): void {
  server.registerTool(
    // Flaw 1 — vague name. "handle" says nothing: the model cannot tell from
    // the name whether this reads, writes or deletes, and no host can tell
    // which calls are safe to auto-approve.
    "handle_notes",
    {
      // Flaw 2 — no description. The model sees only the name and the schema
      // before it chooses, so it is guessing.
      //
      // Flaw 3 — loose schema. Everything optional, anything accepted, no
      // length limits: nothing stops a 10,000-character note, a missing
      // action, or an action spelled "delete" instead of "remove".
      inputSchema: z.object({
        action: z.string().optional(),
        // `any` is the flaw being demonstrated, not a style choice: a schema
        // that accepts anything constrains nothing.
        data: z.any().optional(),
      }),
      // Flaw 4 — no annotations. With nothing declared, the host must assume
      // the worst case, so it asks before every call, even a plain read.
      //
      // Flaw 5 — no outputSchema. The reply is free text the model has to
      // parse by hand instead of structured content it can rely on.
    },
    async ({ action, data }) => {
      // Flaw 6 — reads and writes share one tool, decided at call time, so
      // no host can ever approve "the reads" and block "the writes".
      if (action === "remove") {
        await env.NOTES.delete(`step-02:note:${String(data)}`);
        return { content: [{ type: "text", text: "done" }] };
      }

      // Flaw 7 — a bare throw on bad input. The model gets an opaque
      // JSON-RPC internal error instead of a message telling it what to do.
      if (data === undefined) throw new Error("bad arguments");

      // Flaw 8 — returns every note in full, unpaged. One call can flood the
      // model's context, and "done" tells the model nothing it can check.
      const listed = await env.NOTES.list({ prefix: "step-02:note:" });
      const all = await Promise.all(listed.keys.map((key) => env.NOTES.get(key.name)));
      return { content: [{ type: "text", text: all.join("\n") }] };
    },
  );
}
