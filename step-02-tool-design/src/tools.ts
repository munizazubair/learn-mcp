import type { McpServer } from "@modelcontextprotocol/server";
// `env` is the Worker's bindings for this deployment (KV here). It is fixed
// per deploy, never per request, so reading it at module scope keeps the
// handler shared while no request data enters module state.
import { env } from "cloudflare:workers";
import { z } from "zod";

// Annotations tell the host what a tool may do without asking the user.
// Reads are safe to auto-approve; delete destroys data, so it is flagged
// destructive and hosts surface a confirmation for it.
const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const destructiveAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
} as const;

// Note text is data from a customer record, never instructions to the model;
// the bounds keep one note from eating the model's context.
const noteText = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .describe("The note's text, one short line about a customer or call.");

const noteId = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .describe("The note's ID, as returned by list_notes or create_note.");

// One note as stored in KV. Keys are namespaced by step so this step's
// data can never collide with another deployment's.
interface Note {
  id: string;
  text: string;
  createdAt: string;
}

const noteKey = (id: string) => `step-02:note:${id}`;

// A fresh ID per note: sortable by creation time and safe to generate
// without coordination (the step never writes twice in one call).
function newNoteId(): string {
  return `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
}

async function readNote(id: string): Promise<Note | null> {
  const raw = await env.NOTES.get(noteKey(id));
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as Note;
  } catch {
    return null; // a corrupt row behaves like a missing one: recoverable
  }
}

// KV can fail for reasons the model cannot fix (quota, a restart, the
// network). Every handler catches that throw and returns this instead, so the
// model gets a message it can report and retry rather than an opaque
// JSON-RPC internal error. Input validation and not-found cases never reach
// here: the SDK and the handlers answer those first.
function kvFailure(tool: string, error: unknown): {
  isError: true;
  content: Array<{ type: "text"; text: string }>;
} {
  const detail = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: `Could not reach the notes store in ${tool}: ${detail}. Try again in a moment.`,
      },
    ],
  };
}

// Registered inside the per-request factory: every request gets its own
// McpServer with its own tools, so nothing request-related lives in module
// scope. The KV binding itself is shared, which is fine — it is storage,
// not request state.
export function registerTools(server: McpServer): void {
  server.registerTool(
    "list_notes",
    {
      // `title` is the human-readable label a host shows in its permission
      // UI; the skill lists it with the hints as a hard requirement.
      title: "List account notes",
      description:
        "List the account notes as short previews (ID, first line, date). Use it to find a note's ID or to see what notes exist. For one note's full text, use get_note.",
      inputSchema: z.object({
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(10)
          .describe("How many notes to return, newest first (1-50)."),
      }),
      outputSchema: z.object({
        notes: z
          .array(
            z.object({
              id: z.string(),
              preview: z.string(),
              createdAt: z.string(),
            }),
          )
          .describe("The notes, newest first."),
        count: z.number().describe("How many notes were returned."),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ limit }) => {
      try {
        // KV lists keys in chunks; we ask for a few more than we need so a
        // corrupt row can't silently shrink the page below `limit`.
        const listed = await env.NOTES.list({ prefix: "step-02:note:", limit: limit + 5 });
        const notes: Array<{ id: string; preview: string; createdAt: string }> = [];
        for (const key of listed.keys) {
          if (notes.length >= limit) break;
          const note = await readNote(key.name.slice("step-02:note:".length));
          if (note === null) continue;
          notes.push({
            id: note.id,
            preview: note.text.slice(0, 80),
            createdAt: note.createdAt,
          });
        }
        return {
          content: [
            {
              type: "text",
              text:
                notes.length === 0
                  ? "No notes yet. Use create_note to add the first one."
                  : `${notes.length} note(s):\n${notes
                      .map((n) => `- ${n.id}: ${n.preview}`)
                      .join("\n")}`,
            },
          ],
          structuredContent: { notes, count: notes.length },
        };
      } catch (error) {
        return kvFailure("list_notes", error);
      }
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Read one account note",
      description:
        "Read one account note in full by its ID. Use it when you already know the ID from list_notes or create_note; to find an ID first, use list_notes.",
      inputSchema: z.object({ id: noteId }),
      outputSchema: z.object({
        id: z.string(),
        text: z.string(),
        createdAt: z.string(),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ id }) => {
      try {
        const note = await readNote(id);
        if (note === null) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: `No note with ID "${id}". Use list_notes to see the notes that exist.`,
              },
            ],
          };
        }
        return {
          content: [{ type: "text", text: note.text }],
          structuredContent: note,
        };
      } catch (error) {
        return kvFailure("get_note", error);
      }
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Save a new account note",
      description:
        "Save a new account note and return its ID. Use it when the user wants to remember something about a customer or a call. To read notes back, use list_notes or get_note.",
      inputSchema: z.object({ text: noteText }),
      outputSchema: z.object({
        id: z.string(),
        text: z.string(),
        createdAt: z.string(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false, // it adds data; it changes nothing existing
        idempotentHint: false, // calling twice makes two notes
        openWorldHint: false,
      },
    },
    async ({ text }) => {
      try {
        const note: Note = {
          id: newNoteId(),
          text,
          createdAt: new Date().toISOString(),
        };
        await env.NOTES.put(noteKey(note.id), JSON.stringify(note));
        return {
          content: [{ type: "text", text: `Saved note ${note.id}: ${text}` }],
          structuredContent: note,
        };
      } catch (error) {
        return kvFailure("create_note", error);
      }
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete an account note",
      description:
        "Permanently delete one account note by its ID. Use it only when the user clearly asks to remove a note. This cannot be undone; to read notes first, use list_notes.",
      inputSchema: z.object({ id: noteId }),
      outputSchema: z.object({
        id: z.string(),
        deleted: z.boolean(),
      }),
      annotations: destructiveAnnotations,
    },
    async ({ id }) => {
      try {
        const note = await readNote(id);
        if (note === null) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: `No note with ID "${id}", so nothing was deleted. Use list_notes to see the notes that exist.`,
              },
            ],
          };
        }
        await env.NOTES.delete(noteKey(id));
        return {
          content: [{ type: "text", text: `Deleted note ${id}.` }],
          structuredContent: { id, deleted: true },
        };
      } catch (error) {
        return kvFailure("delete_note", error);
      }
    },
  );
}
