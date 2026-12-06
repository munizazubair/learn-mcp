# Bad design vs good design: the notes tools

Two versions of the same tools live in this step:

- **`bad-tool.ts`** — one tool, `handle_notes`, that reads and writes, with a vague name, no description, a loose schema, no annotations, no output schema, and errors that throw. It is **never registered**: nothing imports it, so it never reaches the model or the bundle. It exists only to be read next to the good version.
- **`src/tools.ts`** — four tools (`list_notes`, `get_note`, `create_note`, `delete_note`) with precise schemas, descriptions that name when to use them, annotations, output schemas and recoverable errors.

## What differs, and what it costs

| Dimension | `handle_notes` (bad) | The four good tools | What the difference costs |
| --- | --- | --- | --- |
| Name | `handle_notes` — says nothing about what happens | `list_notes`, `get_note`, `create_note`, `delete_note` — the action is the name | The model matches the user's words to the name. "Delete this one" has no match in `handle`, so the tool is skipped or guessed at |
| Description | none | each says what it does, what it returns, and which sibling to use instead | The model reads name + description + schema *before* choosing. With no description it is guessing between reading, writing and deleting |
| Schema | `action: z.string().optional()`, `data: z.any().optional()` | required fields, 1–500 and 1–64 character limits, `.describe()` on every parameter | `z.any()` constrains nothing: a 10,000-character note or a misspelled action is only caught at runtime |
| Read vs write | one tool, decided by `action` at call time | reads and writes are separate tools | No host can approve "the reads" and block "the writes" when both live in one tool |
| Annotations | none, so the host assumes the worst case | read tools `readOnlyHint: true`; `delete_note` `destructiveHint: true` | Reads prompt for permission they don't need, and the host has no positive signal that a call is destructive |
| Output | free text, every note in full | `outputSchema` + `structuredContent`, previews capped at 80 characters | The model must parse text by hand, and one call can flood its context |
| Errors | `throw new Error("bad arguments")` | `isError: true` naming the next step (`Use list_notes…`) | A throw becomes an opaque JSON-RPC internal error; the model cannot recover, only report failure |

## Why the good version gets called correctly more often

**The model chooses without ever running the code.** Before a call, all it has is the name, the description and the schema. `handle_notes` offers one vague word and no description, so the model must infer the action from the user's sentence alone — and when it guesses wrong, the same tool silently deletes instead of listing. The good names *are* the actions, so "show me my notes" and "delete the Karachi Foods note" each land on exactly one tool.

**Near-duplicates need pointing at each other.** `list_notes` and `get_note` could easily be confused, so each description names the other: list is for previews and IDs, get is for full text once you have an ID. The bad tool has no siblings to disambiguate — which is worse, because it must handle every intent at once and cannot say which is which.

**Tight schemas make wrong calls hard to express.** A required, length-bounded `text` and a bounded `limit` are guardrails the model reads and follows. `z.any().optional()` is the absence of guardrails: anything passes validation, so the first signal that an argument was wrong arrives as a thrown error instead of a schema the model could have matched against.

**Annotations decide what the host lets through.** `readOnlyHint` lets a host auto-approve `list_notes` and `get_note`; `destructiveHint: true` makes it confirm `delete_note`. With no annotations the host assumes the worst case for everything — every call prompts — and the model gets no help distinguishing a safe read from an irreversible delete.

**Structured output and recoverable errors keep the loop going.** `structuredContent` gives the model something exact to pass to the next tool, and an error that says "No note with ID … Use list_notes" lets it correct itself in the same conversation. A bare throw ends the turn with an error the model can only relay.

The bad tool is not broken code — if it were called, it would run. That is exactly the trap: a tool that works when called but is rarely called correctly is worse than one that fails loudly, because the wrong call is silent.

> The ten practice questions for this step are in [README.md](README.md#practice-questions); questions 1, 3, 5 and 7 map directly onto the rows of the table above.
