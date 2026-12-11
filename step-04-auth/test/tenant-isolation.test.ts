import { describe, expect, it } from "vitest";
import { deleteNote, listNotes, putNote, readNote, tenantPrefix } from "../src/notes";
import type { Tenant } from "../src/tenant";

// Two people in the same company. Isolation lives in the key, so this test
// only has to prove that a key written for one tenant is invisible to the
// other: there is no owner column to compare and no branch that could forget
// to compare it.
const alice: Tenant = { userId: "user-alice", orgId: "org-acme", role: "admin" };
const bob: Tenant = { userId: "user-bob", orgId: "org-acme", role: "member" };

describe("notes are scoped to one person", () => {
  it("keeps one user's note out of another user's reads and deletes", async () => {
    const id = `iso-${crypto.randomUUID()}`;
    await putNote(alice, {
      id,
      text: "Alice's call with Northwind",
      createdAt: new Date().toISOString(),
    });

    // The key carries the company and the user, in that order.
    expect(tenantPrefix(alice)).toBe(
      `org:${alice.orgId}:user:${alice.userId}:note:`,
    );

    // Alice sees her note...
    await expect(readNote(alice, id)).resolves.toMatchObject({
      id,
      text: "Alice's call with Northwind",
    });
    const aliceNotes = await listNotes(alice, 50);
    expect(aliceNotes.map((note) => note.id)).toContain(id);

    // ...Bob does not: the same ID under his prefix is simply a missing key.
    await expect(readNote(bob, id)).resolves.toBeNull();
    const bobNotes = await listNotes(bob, 50);
    expect(bobNotes.map((note) => note.id)).not.toContain(id);

    // Bob "deleting" Alice's note deletes nothing at all.
    await deleteNote(bob, id);
    await expect(readNote(alice, id)).resolves.toMatchObject({ id });

    // Cleaning up under the owner's key does remove it.
    await deleteNote(alice, id);
    await expect(readNote(alice, id)).resolves.toBeNull();
  });
});
