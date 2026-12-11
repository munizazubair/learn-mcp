import { env } from "cloudflare:workers";
import type { Tenant } from "./tenant";

// The notes store, shared by every primitive that touches a note. The tools
// call it and the resources read through it, so all three paths return the
// same data.
export interface Note {
  id: string;
  text: string;
  createdAt: string;
}

// Isolation is built into the key rather than checked after the read: the
// company and the user are part of it, so a note lives in exactly one
// person's namespace. Another user's ID simply does not exist under your
// prefix, which makes a foreign note look identical to a missing one — there
// is no owner column to compare and no branch that could forget to.
export const tenantPrefix = (tenant: Tenant): string =>
  `org:${tenant.orgId}:user:${tenant.userId}:note:`;

export const noteKey = (tenant: Tenant, id: string): string =>
  `${tenantPrefix(tenant)}${id}`;

export async function readNote(
  tenant: Tenant,
  id: string,
): Promise<Note | null> {
  const raw = await env.MY_NOTES.get(noteKey(tenant, id));
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as Note;
  } catch {
    return null; // a corrupt row behaves like a missing one: recoverable
  }
}

// The newest page of this one person's notes, skipping corrupt rows. The
// prefix is the whole filter: KV can only ever return keys under it. KV lists
// keys in chunks, so we ask for a few more than we need and let a corrupt row
// shrink the page rather than silently drop a good note.
export async function listNotes(
  tenant: Tenant,
  limit: number,
): Promise<Note[]> {
  const prefix = tenantPrefix(tenant);
  const listed = await env.MY_NOTES.list({ prefix, limit: limit + 5 });
  const notes: Note[] = [];
  for (const key of listed.keys) {
    if (notes.length >= limit) break;
    const note = await readNote(tenant, key.name.slice(prefix.length));
    if (note === null) continue;
    notes.push(note);
  }
  return notes;
}

// Writing and deleting go through the same key builder as reading, so no path
// can reach another tenant's data by building a key by hand.
export async function putNote(tenant: Tenant, note: Note): Promise<void> {
  await env.MY_NOTES.put(noteKey(tenant, note.id), JSON.stringify(note));
}

export async function deleteNote(tenant: Tenant, id: string): Promise<void> {
  await env.MY_NOTES.delete(noteKey(tenant, id));
}
