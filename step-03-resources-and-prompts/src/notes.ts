import { env } from "cloudflare:workers";

// The notes store, shared by every primitive that touches a note. The tools
// call it and the resources read through it, so all three paths return the
// same data. Keys are namespaced by step so this step's data can never
// collide with another deployment's.
export interface Note {
  id: string;
  text: string;
  createdAt: string;
}

export const NOTE_PREFIX = "step-03:note:";

export const noteKey = (id: string) => `${NOTE_PREFIX}${id}`;

export async function readNote(id: string): Promise<Note | null> {
  const raw = await env.NOTES.get(noteKey(id));
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as Note;
  } catch {
    return null; // a corrupt row behaves like a missing one: recoverable
  }
}

// The newest page of notes, skipping corrupt rows. KV lists keys in chunks;
// we ask for a few more than we need so a corrupt row can't silently shrink
// the page below `limit`.
export async function listNotes(limit: number): Promise<Note[]> {
  const listed = await env.NOTES.list({ prefix: NOTE_PREFIX, limit: limit + 5 });
  const notes: Note[] = [];
  for (const key of listed.keys) {
    if (notes.length >= limit) break;
    const note = await readNote(key.name.slice(NOTE_PREFIX.length));
    if (note === null) continue;
    notes.push(note);
  }
  return notes;
}
