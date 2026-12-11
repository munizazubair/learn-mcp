import { beforeEach, describe, expect, it, vi } from "vitest";

// Shared state for the database mock.
const mockState = vi.hoisted(() => ({
  queries: [] as Array<{ sql: string; params?: unknown[] }>,
  results: [] as Array<{ rows: Array<Record<string, unknown>> }>,
  queryError: null as Error | null,
  endCalls: 0,
}));

// Mock database before importing the application tools.
vi.mock("../src/db", () => ({
  createPgClient: async (_env: unknown, _orgId: string) => ({
    query: async (sql: string, params?: unknown[]) => {
      mockState.queries.push({ sql, params });

      if (mockState.queryError) {
        throw mockState.queryError;
      }

      return mockState.results.shift() ?? { rows: [] };
    },

    end: async () => {
      mockState.endCalls++;
    },
  }),
}));

import { registerTools } from "../src/tools";

type RegisteredTool = {
  config: any;
  handler: (args: any, ctx: any) => Promise<any>;
};

const authContext = (
  orgId = "org-1",
  role = "admin",
  userId = "user-1",
) => ({
  http: {
    authInfo: {
      extra: {
        props: { userId, orgId, role },
      },
    },
  },
});

const noAuthContext = {
  http: {
    authInfo: undefined,
  },
};

function createRegisteredTools() {
  const tools = new Map<string, RegisteredTool>();

  const server = {
    registerTool(
      name: string,
      config: any,
      handler: RegisteredTool["handler"],
    ) {
      tools.set(name, { config, handler });
    },
  };

  registerTools(server as any);
  return tools;
}

let tools: Map<string, RegisteredTool>;

function getTool(name: string) {
  const tool = tools.get(name);
  expect(tool, `Tool "${name}" should be registered`).toBeDefined();
  return tool!;
}

beforeEach(() => {
  mockState.queries = [];
  mockState.results = [];
  mockState.queryError = null;
  mockState.endCalls = 0;

  tools = createRegisteredTools();
});

// ============================================================
// Tool registration
// ============================================================

describe("MCP tool registration", () => {
  it("registers all five expected tools", () => {
    expect([...tools.keys()].sort()).toEqual([
      "answer_business_question",
      "compare_designs",
      "describe_schema",
      "list_notes",
      "seed_demo_data",
    ]);
  });

  it("provides input schemas for registered tools", () => {
    for (const tool of tools.values()) {
      expect(tool.config.inputSchema).toBeDefined();
    }
  });
});

// ============================================================
// describe_schema
// ============================================================

describe("describe_schema", () => {
  it("returns table names from the staging schema", async () => {
    mockState.results.push({
      rows: [
        { table_name: "categories" },
        { table_name: "customers" },
        { table_name: "notes" },
        { table_name: "order_items" },
        { table_name: "orders" },
        { table_name: "products" },
      ],
    });

    const result = await getTool("describe_schema").handler(
      {},
      authContext(),
    );

    expect(result.isError).toBe(false);
    expect(result.structuredContent.tables).toHaveLength(6);
    expect(result.structuredContent.tables).toContainEqual({
      name: "customers",
    });

    expect(mockState.queries[0].sql).toContain(
      "information_schema.tables",
    );
    expect(mockState.queries[0].sql).toContain(
      "table_schema = 'staging'",
    );
    expect(mockState.endCalls).toBe(1);
  });

  it("rejects requests without authentication", async () => {
    const result = await getTool("describe_schema").handler(
      {},
      noAuthContext,
    );

    expect(result.isError).toBe(true);
    expect(mockState.queries).toHaveLength(0);
  });

  it("handles database errors", async () => {
    mockState.queryError = new Error("database unavailable");

    const result = await getTool("describe_schema").handler(
      {},
      authContext(),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      "Database operation failed",
    );
    expect(mockState.endCalls).toBe(1);
  });
});

// ============================================================
// answer_business_question
// ============================================================

describe("answer_business_question", () => {
  it("returns top products and customers", async () => {
    mockState.results.push(
      {
        rows: [
          { product_name: "Laptop", total_revenue: "999.99" },
          { product_name: "Monitor", total_revenue: "299.99" },
        ],
      },
      {
        rows: [
          { customer_name: "Alice Johnson", total_spent: "1369.95" },
          { customer_name: "Bob Smith", total_spent: "116.66" },
        ],
      },
    );

    const result = await getTool(
      "answer_business_question",
    ).handler(
      {
        question:
          "Which products generate the highest revenue and who are the top customers by spending?",
      },
      authContext("org-1"),
    );

    expect(result.isError).toBe(false);
    expect(result.structuredContent.result).toContain("Laptop");
    expect(result.structuredContent.result).toContain(
      "Alice Johnson",
    );

    expect(mockState.queries).toHaveLength(2);

    for (const query of mockState.queries) {
      expect(query.sql).toContain("WHERE");
      expect(query.params).toContain("org-1");
    }

    expect(mockState.endCalls).toBe(1);
  });

  it("returns an unsupported-question message for unknown questions", async () => {
    const result = await getTool(
      "answer_business_question",
    ).handler(
      { question: "Tell me about employee birthdays" },
      authContext(),
    );

    expect(result.isError).toBe(false);
    expect(result.structuredContent.result).toContain(
      "Unsupported question",
    );
    expect(mockState.queries).toHaveLength(0);
  });

  it("rejects requests without authentication", async () => {
    const result = await getTool(
      "answer_business_question",
    ).handler(
      { question: "top products by revenue" },
      noAuthContext,
    );

    expect(result.isError).toBe(true);
    expect(mockState.queries).toHaveLength(0);
  });

  it("handles database errors", async () => {
    mockState.queryError = new Error("connection refused");

    const result = await getTool(
      "answer_business_question",
    ).handler(
      { question: "top products by revenue" },
      authContext(),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      "Database operation failed",
    );
  });
});

// ============================================================
// compare_designs
// ============================================================

describe("compare_designs", () => {
  it("returns a comparison of flat and normalized designs", async () => {
    const result = await getTool("compare_designs").handler(
      { question: "Compare designs" },
      authContext(),
    );

    expect(result.isError).toBe(false);
    expect(result.structuredContent.comparison).toContain(
      "FLAT DESIGN",
    );
    expect(result.structuredContent.comparison).toContain(
      "NORMALIZED DESIGN",
    );

    // This tool provides a conceptual comparison, not a DB query.
    expect(mockState.queries).toHaveLength(0);
  });

  it("returns an explanation for other comparison questions", async () => {
    const result = await getTool("compare_designs").handler(
      { question: "Explain normalization" },
      authContext(),
    );

    expect(result.isError).toBe(false);
    expect(result.structuredContent.comparison).toContain(
      "normalized relational database designs",
    );
  });

  it("rejects requests without authentication", async () => {
    const result = await getTool("compare_designs").handler(
      { question: "Compare designs" },
      noAuthContext,
    );

    expect(result.isError).toBe(true);
  });
});

// ============================================================
// list_notes
// ============================================================

describe("list_notes", () => {
  it("returns notes for the authenticated organization", async () => {
    mockState.results.push({
      rows: [
        { id: "note-1" },
        { id: "note-2" },
      ],
    });

    const result = await getTool("list_notes").handler(
      { limit: 10 },
      authContext("org-1"),
    );

    expect(result.isError).toBe(false);
    expect(result.structuredContent.count).toBe(2);
    expect(result.structuredContent.notes).toEqual([
      { id: "note-1" },
      { id: "note-2" },
    ]);

    expect(mockState.queries[0].sql).toContain(
      "WHERE org_id = $1",
    );
    expect(mockState.queries[0].sql).toContain(
      "LIMIT $2",
    );
    expect(mockState.queries[0].params).toEqual([
      "org-1",
      10,
    ]);
    expect(mockState.endCalls).toBe(1);
  });

  it("returns an empty result when no notes exist", async () => {
    mockState.results.push({ rows: [] });

    const result = await getTool("list_notes").handler(
      { limit: 10 },
      authContext(),
    );

    expect(result.isError).toBe(false);
    expect(result.structuredContent).toEqual({
      notes: [],
      count: 0,
    });
    expect(result.content[0].text).toContain("No notes yet");
  });

  it("rejects requests without authentication", async () => {
    const result = await getTool("list_notes").handler(
      { limit: 10 },
      noAuthContext,
    );

    expect(result.isError).toBe(true);
    expect(mockState.queries).toHaveLength(0);
  });

  it("uses a parameterized limit", async () => {
    mockState.results.push({ rows: [] });

    await getTool("list_notes").handler(
      { limit: 5 },
      authContext(),
    );

    expect(mockState.queries[0].sql).toContain("LIMIT $2");
    expect(mockState.queries[0].params).toEqual([
      "org-1",
      5,
    ]);
  });

  it("uses the authenticated organization in the query", async () => {
    mockState.results.push({ rows: [] });

    await getTool("list_notes").handler(
      { limit: 5 },
      authContext("org-2"),
    );

    expect(mockState.queries[0].params?.[0]).toBe("org-2");
  });

  it("handles database errors gracefully", async () => {
    mockState.queryError = new Error("connection refused");

    const result = await getTool("list_notes").handler(
      { limit: 10 },
      authContext(),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      "Database operation failed",
    );
    expect(mockState.endCalls).toBe(1);
  });
});

// ============================================================
// seed_demo_data
// ============================================================

describe("seed_demo_data", () => {
  it("rejects unauthenticated requests", async () => {
    const result = await getTool("seed_demo_data").handler(
      {},
      noAuthContext,
    );

    expect(result.isError).toBe(true);
    expect(mockState.queries).toHaveLength(0);
  });

  it("rejects non-admin users", async () => {
    const result = await getTool("seed_demo_data").handler(
      {},
      authContext("org-1", "member"),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      "Permission denied",
    );
    expect(mockState.queries).toHaveLength(0);
  });

  it("seeds demo data for an authenticated admin", async () => {
    const result = await getTool("seed_demo_data").handler(
      {},
      authContext("org-1", "admin"),
    );

    expect(result.isError).toBe(false);
    expect(result.structuredContent.seeded).toBe(true);

    expect(mockState.queries.map((q) => q.sql)).toEqual([
      "BEGIN",
      expect.any(String),
      "COMMIT",
    ]);

    expect(mockState.endCalls).toBe(1);
  });

  it("rolls back when seeding fails", async () => {
    mockState.queryError = new Error("seed failed");

    const result = await getTool("seed_demo_data").handler(
      {},
      authContext("org-1", "admin"),
    );

    expect(result.isError).toBe(true);
    expect(mockState.queries.map((q) => q.sql)).toContain(
      "ROLLBACK",
    );
    expect(mockState.endCalls).toBe(1);
  });
});
