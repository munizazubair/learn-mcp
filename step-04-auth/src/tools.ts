import type { McpServer, RegisteredTool, ServerContext } from "@modelcontextprotocol/server";
// `env` is the Worker's bindings for this deployment (KV and D1). It is fixed
// per deploy, never per request, so reading it at module scope keeps the
// handler shared while no request data enters module state.
import { env } from "cloudflare:workers";
import { z } from "zod";
import {
  deleteNote,
  listNotes,
  putNote,
  readNote,
  type Note,
} from "./notes";
import { resourcesListChanged } from "./notify";
import { listCompanyMembers, tenantFromAuthInfo, type Tenant } from "./tenant";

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

// A fresh ID per note: sortable by creation time and safe to generate
// without coordination (the step never writes twice in one call).
function newNoteId(): string {
  return `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
}

// The shape of a refusal the model can read and act on. A tool result has no
// HTTP status, so a refusal is an error result whose text says what happened
// and what to do instead.
type Failure = {
  isError: true;
  content: Array<{ type: "text"; text: string }>;
};

function failure(text: string): Failure {
  return { isError: true, content: [{ type: "text", text }] };
}

// KV can fail for reasons the model cannot fix (quota, a restart, the
// network). Every handler catches that throw and returns this instead, so the
// model gets a message it can report and retry rather than an opaque
// JSON-RPC internal error. Input validation and not-found cases never reach
// here: the SDK and the handlers answer those first.
function kvFailure(tool: string, error: unknown): Failure {
  const detail = error instanceof Error ? error.message : String(error);
  return failure(
    `Could not reach the notes store in ${tool}: ${detail}. Try again in a moment.`,
  );
}

// The same rule for D1: a failed directory query is reported in the result,
// not thrown as an internal error.
function dbFailure(tool: string, error: unknown): Failure {
  const detail = error instanceof Error ? error.message : String(error);
  return failure(
    `Could not read the company directory in ${tool}: ${detail}. Try again in a moment.`,
  );
}

// The tenant travels with the verified access token: index.ts resolves it
// once per request and puts it in `authInfo.extra.props`. Reading it from the
// context — instead of taking a user or company ID from the model — is what
// makes every call act for one person. A handler that cannot find it refuses
// to act for nobody.
function tenantOf(ctx: ServerContext): Tenant | null {
  return tenantFromAuthInfo(ctx.http?.authInfo);
}

function noTenantFailure(tool: string): Failure {
  return failure(
    `This ${tool} call arrived without a verified user, so nothing was done. Reconnect the connector and try again.`,
  );
}

// Registered inside the per-request factory: every request gets its own
// McpServer with its own tools, so nothing request-related lives in module
// scope. The KV binding itself is shared, which is fine — it is storage,
// not request state.
//
// The registered tools are returned so a test can call a handler directly
// with a tenant it builds itself; nothing else needs the map.
export function registerTools(server: McpServer): Record<string, RegisteredTool> {
  const tools: Record<string, RegisteredTool> = {};

  tools.list_notes = server.registerTool(
    "list_notes",
    {
      // `title` is the human-readable label a host shows in its permission
      // UI; the skill lists it with the hints as a hard requirement.
      title: "List account notes",
      description:
        "List your account notes as short previews (ID, first line, date). Use it to find a note's ID or to see what notes exist. For one note's full text, use get_note.",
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
          .describe("Your notes, newest first."),
        count: z.number().describe("How many notes were returned."),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ limit }, ctx) => {
      const tenant = tenantOf(ctx);
      if (!tenant) return noTenantFailure("list_notes");
      try {
        const notes = await listNotes(tenant, limit);
        return {
          content: [
            {
              type: "text",
              text:
                notes.length === 0
                  ? "No notes yet. Use create_note to add the first one."
                  : `${notes.length} note(s):\n${notes
                      .map((n) => `- ${n.id}: ${n.text.slice(0, 80)}`)
                      .join("\n")}`,
            },
          ],
          structuredContent: {
            notes: notes.map((n) => ({
              id: n.id,
              preview: n.text.slice(0, 80),
              createdAt: n.createdAt,
            })),
            count: notes.length,
          },
        };
      } catch (error) {
        return kvFailure("list_notes", error);
      }
    },
  );

  tools.get_note = server.registerTool(
    "get_note",
    {
      title: "Read one account note",
      description:
        "Read one of your account notes in full by its ID. Use it when you already know the ID from list_notes or create_note; to find an ID first, use list_notes.",
      inputSchema: z.object({ id: noteId }),
      outputSchema: z.object({
        id: z.string(),
        text: z.string(),
        createdAt: z.string(),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ id }, ctx) => {
      const tenant = tenantOf(ctx);
      if (!tenant) return noTenantFailure("get_note");
      try {
        // Another person's note ID is not in this tenant's keyspace, so it
        // comes back as "no note" — a foreign ID and a missing ID are the
        // same answer on purpose.
        const note = await readNote(tenant, id);
        if (note === null) {
          return failure(
            `No note with ID "${id}". Use list_notes to see the notes that exist.`,
          );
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

  tools.create_note = server.registerTool(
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
    async ({ text }, ctx) => {
      const tenant = tenantOf(ctx);
      if (!tenant) return noTenantFailure("create_note");
      try {
        const note: Note = {
          id: newNoteId(),
          text,
          createdAt: new Date().toISOString(),
        };
        await putNote(tenant, note);
        // The note list changed: tell clients holding a subscriptions/listen
        // stream open on this handler (a no-op when none is).
        resourcesListChanged();
        return {
          content: [{ type: "text", text: `Saved note ${note.id}: ${text}` }],
          structuredContent: note,
        };
      } catch (error) {
        return kvFailure("create_note", error);
      }
    },
  );

  tools.delete_note = server.registerTool(
    "delete_note",
    {
      title: "Delete an account note",
      description:
        "Permanently delete one of your account notes by its ID. Use it only when the user clearly asks to remove a note. This cannot be undone; to read notes first, use list_notes.",
      inputSchema: z.object({ id: noteId }),
      outputSchema: z.object({
        id: z.string(),
        deleted: z.boolean(),
      }),
      annotations: destructiveAnnotations,
    },
    async ({ id }, ctx) => {
      const tenant = tenantOf(ctx);
      if (!tenant) return noTenantFailure("delete_note");
      try {
        const note = await readNote(tenant, id);
        if (note === null) {
          return failure(
            `No note with ID "${id}", so nothing was deleted. Use list_notes to see the notes that exist.`,
          );
        }
        await deleteNote(tenant, id);
        // The note list changed here too, for the same reason as create_note.
        resourcesListChanged();
        return {
          content: [{ type: "text", text: `Deleted note ${id}.` }],
          structuredContent: { id, deleted: true },
        };
      } catch (error) {
        return kvFailure("delete_note", error);
      }
    },
  );

  tools.list_company_members = server.registerTool(
    "list_company_members",
    {
      title: "List company members",
      description:
        "List the people in your company with the role each one holds (admin or member), oldest join first. Admins only — a member is refused with a message naming their own role. Use it to see who can change settings or who joined recently.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        members: z
          .array(
            z.object({
              id: z.string(),
              name: z.string(),
              email: z.string(),
              role: z.string(),
              createdAt: z.string(),
            }),
          )
          .describe("The company's people, oldest join first."),
        count: z.number().describe("How many members were returned."),
      }),
      annotations: readOnlyAnnotations,
    },
    async (_args, ctx) => {
      const tenant = tenantOf(ctx);
      if (!tenant) return noTenantFailure("list_company_members");

      // The role is the one resolved from the membership table for *this*
      // request, so a member demoted a second ago is refused on this call
      // instead of when their token expires.
      if (tenant.role !== "admin") {
        return failure(
          `403 Forbidden: list_company_members is limited to admins of your company, and your role in this company is ${tenant.role}.`,
        );
      }

      try {
        const members = await listCompanyMembers(env.DB, tenant.orgId);
        return {
          content: [
            {
              type: "text",
              text:
                members.length === 0
                  ? "Your company has no members yet."
                  : `${members.length} member(s):\n${members
                      .map((m) => `- ${m.name} <${m.email}>: ${m.role}`)
                      .join("\n")}`,
            },
          ],
          structuredContent: { members, count: members.length },
        };
      } catch (error) {
        return dbFailure("list_company_members", error);
      }
    },
  );

  return tools;
}
