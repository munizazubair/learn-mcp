import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { env } from "cloudflare:workers";
import {
  type Tenant,
  tenantFromAuthInfo,
} from "./tenant";
import { createPgClient } from "./db";
import type { Client } from "pg";
import seedDemoSql from "../db/seeds/seed_demo.sql";

export function registerTools(server: McpServer): void {
  // ============================================================
  // Tool 1: describe_schema (PRESERVED EXACTLY AS-IS)
  // ============================================================
  server.registerTool("describe_schema", {
    title: "Describe Database Schema",
    description: "Get the database schema structure.",
    inputSchema: z.object({}),
    outputSchema: z.object({ tables: z.array(z.object({ name: z.string() })) }),
  }, async (_, ctx) => {
    const tenant = tenantFromAuthInfo(ctx.http?.authInfo);
    if (!tenant) {
  return {
  isError: true,
  content: [{ type: "text", text: "No user" }],
};
}

    // Request-scoped variable: accessible in both try and catch.
    let currentStage = "initialization";
    let client: Client | undefined;

    try {
      currentStage = "createPgClient";
      console.log(`[TOOL] createPgClient starts ${new Date().toISOString()}`);

      client = await createPgClient(env, tenant.orgId);

      currentStage = "information_schema query";
      console.log(
        `[TOOL] Before information_schema query ${new Date().toISOString()}`,
      );

      const result = await client.query(
`SELECT table_name
   FROM information_schema.tables
 WHERE table_schema = 'staging'
 AND table_type = 'BASE TABLE'
 ORDER BY table_name`,
      );

      console.log(
        `[TOOL] After information_schema query ${new Date().toISOString()}`,
      );

    currentStage = "prepare response";

const tableList = result.rows.map(r => r.table_name).join(", ");
const tableResponse = `Tables: ${tableList}`;
const tables = result.rows.map((r) => ({ name: r.table_name }));
      console.log(
        `[TOOL] Before returning MCP response ${new Date().toISOString()}`,
      );

      return {
isError: false,
structuredContent: { tables },
content: [{ type: "text", text: tableResponse }],
};

    } catch (e) {
      const errorName = e instanceof Error ? e.name : "UnknownError";
      const errorMessage = e instanceof Error ? e.message : String(e);
      console.error(
      `[TOOL] Error ${currentStage} ${new Date().toISOString()}: ${errorName}: ${errorMessage}`,
      );

      return {
 isError: true,
content: [{
   type: "text",
   text: "Database operation failed. Check server diagnostics.",
 }],
};
    } finally {
      if (client) {
        await client.end();
      }
        }
  });

  // ============================================================
  // Tool 2: answer_business_question
  // ============================================================
  server.registerTool("answer_business_question", {
    title: "Answer Business Question",
    description: "Ask a business question using the database.",
    inputSchema: z.object({ question: z.string() }),
    outputSchema: z.object({ result: z.string() }),
  }, async ({ question }, ctx) => {
    const tenant = tenantFromAuthInfo(ctx.http?.authInfo);
    if (!tenant) {
  return {
    isError: true,
    content: [{ type: "text", text: "No user" }],
  };
}
let client: Client | undefined;
    try {
      client = await createPgClient(env, tenant.orgId);

      let sql = "";
      let params: any[] = [];

      // Normalize question for matching
      const q = question.toLowerCase().trim();
      const asksTopProducts =
  /\bproducts?\b/.test(q) &&
  /(revenue|sales|generate|highest|top)/.test(q);

const asksTopCustomers =
  /\bcustomers?\b/.test(q) &&
  /(spend|spent|spending|highest|top)/.test(q);

if (asksTopProducts && asksTopCustomers) {
  const productResult = await client.query(
    `SELECT p.name AS product_name,
            SUM(oi.quantity * oi.unit_price) AS total_revenue
     FROM staging.order_items oi
     JOIN staging.products p
       ON oi.org_id = p.org_id
      AND oi.product_id = p.product_id
     WHERE oi.org_id = $1
     GROUP BY p.name
     ORDER BY total_revenue DESC
     LIMIT 5`,
    [tenant.orgId],
  );

  const customerResult = await client.query(
    `SELECT c.name AS customer_name,
            SUM(oi.quantity * oi.unit_price) AS total_spent
     FROM staging.orders o
     JOIN staging.order_items oi
       ON o.org_id = oi.org_id
      AND o.order_id = oi.order_id
     JOIN staging.customers c
       ON o.org_id = c.org_id
      AND o.customer_id = c.customer_id
     WHERE o.org_id = $1
     GROUP BY c.name
     ORDER BY total_spent DESC
     LIMIT 5`,
    [tenant.orgId],
  );

  const productText = productResult.rows
    .map((r: any) => `${r.product_name}: $${r.total_revenue}`)
    .join("; ");

  const customerText = customerResult.rows
    .map((r: any) => `${r.customer_name}: $${r.total_spent}`)
    .join("; ");

  const combinedText =
    `Top 5 products by revenue: ${productText || "No results found."}\n` +
    `Top 5 customers by spending: ${customerText || "No results found."}`;

  return {
    isError: false,
    structuredContent: { result: combinedText },
    content: [{ type: "text", text: combinedText }],
  };
}

      if (q.includes("top product") || q.includes("top products")) {
        sql = `SELECT p.name AS product_name,
                      SUM(oi.quantity * oi.unit_price) AS total_revenue
               FROM staging.order_items oi
               JOIN staging.products p ON oi.org_id = p.org_id AND oi.product_id = p.product_id
               WHERE oi.org_id = $1
               GROUP BY p.name
               ORDER BY total_revenue DESC
               LIMIT 5`;
        params = [tenant.orgId];
      } else if (q.includes("top customer") || q.includes("top customers")) {
        sql = `SELECT c.name AS customer_name,
                      SUM(oi.quantity * oi.unit_price) AS total_spent
               FROM staging.orders o
               JOIN staging.order_items oi ON o.org_id = oi.org_id AND o.order_id = oi.order_id
               JOIN staging.customers c ON o.org_id = c.org_id AND o.customer_id = c.customer_id
               WHERE o.org_id = $1
               GROUP BY c.name
               ORDER BY total_spent DESC
               LIMIT 5`;
        params = [tenant.orgId];
      } else if (q.includes("total sales") || q.includes("total revenue")) {
        sql = `SELECT SUM(oi.quantity * oi.unit_price) AS total_revenue
               FROM staging.order_items oi
               WHERE oi.org_id = $1`;
        params = [tenant.orgId];
      } else if (q.includes("sales by category")) {
        sql = `SELECT c.name AS category_name,
                      SUM(oi.quantity * oi.unit_price) AS category_revenue
               FROM staging.order_items oi
               JOIN staging.products p ON oi.org_id = p.org_id AND oi.product_id = p.product_id
               JOIN staging.categories c ON p.org_id = c.org_id AND p.category_id = c.category_id
               WHERE oi.org_id = $1
               GROUP BY c.name
               ORDER BY category_revenue DESC`;
        params = [tenant.orgId];
      } else if (q.includes("average order value")) {
        sql = `SELECT AVG(order_total) AS avg_order_value
               FROM (SELECT SUM(oi.quantity * oi.unit_price) AS order_total
                     FROM staging.order_items oi
                     JOIN staging.orders o ON oi.org_id = o.org_id AND oi.order_id = o.order_id
                     WHERE oi.org_id = $1
                     GROUP BY o.order_id) AS subquery`;
        params = [tenant.orgId];
      } else if (q.includes("top cities")) {
        sql = `SELECT c.city,
                      SUM(oi.quantity * oi.unit_price) AS city_revenue
               FROM staging.orders o
               JOIN staging.order_items oi ON o.org_id = oi.org_id AND o.order_id = oi.order_id
               JOIN staging.customers c ON o.org_id = c.org_id AND o.customer_id = c.customer_id
               WHERE o.org_id = $1
               GROUP BY c.city
               ORDER BY city_revenue DESC`;
        params = [tenant.orgId];
      } else {
  return {
    isError: false,
    structuredContent: {
      result: "Unsupported question. Try asking about top products, top customers, total revenue, sales by category, average order value, or top cities.",
    },
    content: [{
      type: "text",
      text: "Unsupported question. Try asking about top products, top customers, total revenue, sales by category, average order value, or top cities.",
    }],
  };
}

      const result = await client.query(sql, params);

      // Format result based on query type
      let text = "";
      if (result.rows.length > 0) {
        if (q.includes("top product") || q.includes("top products")) {
          const topProducts = result.rows.map((r: any) => `${r.product_name}: $${r.total_revenue}`).join("; ");
          text = `Top 5 products by revenue: ${topProducts}`;
        } else if (q.includes("top customer") || q.includes("top customers")) {
          const topCustomers = result.rows.map((r: any) => `${r.customer_name}: $${r.total_spent}`).join("; ");
          text = `Top 5 customers by spending: ${topCustomers}`;
        } else if (q.includes("total sales") || q.includes("total revenue")) {
          text = `Total revenue: $${result.rows[0].total_revenue}`;
        } else if (q.includes("average order value")) {
          text = `Average order value: $${result.rows[0].avg_order_value}`;
        } else if (q.includes("top cities")) {
          const cityData = result.rows.map((r: any) => `${r.city}: $${r.city_revenue}`).join("; ");
          text = `Revenue by city: ${cityData}`;
        } else {
          text = `Result: ${JSON.stringify(result.rows)}`;
        }
      } else {
        text = "No results found.";
      }

      return {
  isError: false,
  structuredContent: { result: text },
  content: [{ type: "text", text }],
};
    } catch (e) {
      const errorName = e instanceof Error ? e.name : "UnknownError";
      console.error(`[TOOL] Error: ${errorName}: ${e instanceof Error ? e.message : String(e)}`);
      return {
isError: true,
content: [{ type: "text", text: "Database operation failed. Check server diagnostics." }],
};
    } finally {
      if (client) {
        await client.end();
      }
    }
  });

  // ============================================================
  // Tool 3: compare_designs
  // ============================================================
  server.registerTool("compare_designs", {
    title: "Compare Designs",
    description: "Compare flat versus normalized database designs for an e-commerce system.",
    inputSchema: z.object({ question: z.string() }),
    outputSchema: z.object({ comparison: z.string() }),
  }, async ({ question }, ctx) => {
    const tenant = tenantFromAuthInfo(ctx.http?.authInfo);
    if (!tenant) {
  return {
    isError: true,
    content: [{ type: "text", text: "No user" }],
  };
}

    try {

      const q = question.toLowerCase().trim();

      let comparison = "";

      if (q.includes("flat vs normalized") || q.includes("compare designs")) {
       

        comparison = `
          FLAT DESIGN (conceptual single-table example):
          - Single table contains all e-commerce fields (order_id, product_id, customer_name, customer_email, customer_city, product_name, product_category, product_price, order_date, quantity, org_id)
          - Data redundancy: customer information (name, email, city) repeated for every order/product combination
          - Update anomalies: changing a customer's name or email requires updating every row referencing that customer
          - No referential integrity: no foreign key constraints between orders, customers, or products
          - Insert anomalies: cannot record a customer without an associated order
          - Storage inefficient: same customer data stored multiple times

          NORMALIZED DESIGN (5 tables from migrations 001-005):
          - customers(org_id, customer_id): 1 row per customer, PK (org_id, customer_id)
            * name, email, city stored once per customer
            * Tenant validation: CHECK constraint on org_id; this is not PostgreSQL Row-Level Security (RLS).
          - categories(org_id, category_id): 1 row per category, PK (org_id, category_id)
          - products(org_id, product_id): 1 row per product with current price, PK (org_id, product_id)
            * FK to categories, UNIQUE product name per org
          - orders(org_id, order_id): 1 row per order, PK (org_id, order_id)
            * FK to customers, order_date, CHECK (order_date <= now())
          - order_items(org_id, order_id, product_id): 1 row per product per order, PK (org_id, order_id, product_id)
            * quantity, unit_price (historical price at time of sale)
            * FK to products and orders, with ON DELETE CASCADE/RESTRICT

          Benefits of normalized design:
          - No data redundancy: customer info stored in exactly one row
          - Update stability: change customer name in one place, all orders reference the same row
          - Referential integrity: foreign keys enforce valid customer/product/order relationships
          - Efficient analysis: complex business questions answered with simple JOIN queries
          - Historical accuracy: unit_price on order_items preserves the purchase price even if catalog price changes
          - Delete integrity: ON DELETE CASCADE removes order items when an order is removed

          Query comparison:
          - Flat: "SELECT customer_name, SUM(quantity * product_price)
FROM flat_sales_example
GROUP BY customer_name" - scans redundant data
          - Normalized: "SELECT c.name, SUM(oi.quantity * oi.unit_price) FROM orders o JOIN order_items oi ON oi.org_id = o.org_id AND o.order_id = oi.order_id JOIN customers c ON o.org_id = c.org_id AND o.customer_id = c.customer_id GROUP BY c.name" - efficient, one row per customer
          - The normalized design makes common business questions efficient and eliminates data anomalies

         
        `;
      } else {
        comparison = `Question: "${question}". This tool compares flat spreadsheet designs with normalized relational database designs. The flat design stores all data in a conceptual single table, leading to data redundancy and update anomalies. The normalized design (migrations 001-005) splits data into 5 tables (customers, categories, products, orders, order_items) with proper foreign keys and tenant-validation CHECK constraints (not PostgreSQL Row-Level Security), eliminating redundancy and enabling efficient analysis. Key 3NF compliance: no non-key attribute depends on another non-key attribute, every fact is stored in the table that describes it, and org_id is included in composite primary and foreign keys to support tenant-scoped relationships.`;
      }

      return {
  isError: false,
  structuredContent: { comparison },
  content: [{ type: "text", text: comparison }],
};
    } catch (e) {
      const errorName = e instanceof Error ? e.name : "UnknownError";
      console.error(`[TOOL] Error: ${errorName}: ${e instanceof Error ? e.message : String(e)}`);
      return {
isError: true,
content: [{ type: "text", text: "Database operation failed. Check server diagnostics." }],
};
    }
  });

  // ============================================================
  // Tool 4: list_notes
  // ============================================================
  server.registerTool("list_notes", {
    title: "List account notes",
    description: "List your account notes.",
    inputSchema: z.object({ limit: z.number().min(1).max(50).default(10) }),
    outputSchema: z.object({ notes: z.array(z.object({ id: z.string() })), count: z.number() }),
  }, async ({ limit }, ctx) => {
    const tenant = tenantFromAuthInfo(ctx.http?.authInfo);
    if (!tenant) {
  return {
  isError: true,
  content: [{ type: "text", text: "No user" }],
};
}
let client: Client | undefined;
    try {
      client = await createPgClient(env, tenant.orgId);

      const result = await client.query(
  `SELECT id
   FROM staging.notes
   WHERE org_id = $1
   ORDER BY created_at DESC
   LIMIT $2`,
  [tenant.orgId, limit]
);

      if (result.rows.length === 0) {
        return {
isError: false,
content: [{ type: "text", text: "No notes yet" }],
structuredContent: { notes: [], count: 0 },
};
      }

      return {
isError: false,
content: [{ type: "text", text: result.rows.length + " note(s)" }],
structuredContent: {
notes: result.rows.map(r => ({ id: r.id })),
count: result.rows.length,
},
      };
    } catch (e) {
      const errorName = e instanceof Error ? e.name : "UnknownError";
      console.error(
        `[TOOL] Error: ${errorName}: ${e instanceof Error ? e.message : String(e)}`,
      );
      return {
        isError: true,
        content: [{
          type: "text",
          text: "Database operation failed. Check server diagnostics.",
        }],
      };
    } finally {
      if (client) {
        await client.end();
      }
    }
  });
    // ============================================================
  // Tool 5: seed_demo_data
  // Admin-only, tenant-scoped demo data seeding
  // ============================================================

  server.registerTool(
    "seed_demo_data",
    {
      title: "Seed Demo Data",
      description:
        "Insert demo categories, products, customers, orders, and order items into the authenticated organization's database. Admin role required.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        seeded: z.boolean(),
        message: z.string(),
      }),
    },
    async (_, ctx) => {
      const tenant = tenantFromAuthInfo(ctx.http?.authInfo);

      if (!tenant) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Authentication required.",
            },
          ],
        };
      }

      if (tenant.role !== "admin") {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Permission denied. Only organization admins can seed demo data.",
            },
          ],
        };
      }

      let client: Client | undefined;

      try {
        console.log(
          `[SEED] Starting demo seed for organization ${tenant.orgId}`,
        );

        client = await createPgClient(env, tenant.orgId);

        await client.query("BEGIN");

        await client.query(seedDemoSql);

        await client.query("COMMIT");

        console.log(
          `[SEED] Demo data successfully inserted for organization ${tenant.orgId}`,
        );

        return {
          isError: false,
          structuredContent: {
            seeded: true,
            message: "Demo data successfully seeded for your organization.",
          },
          content: [
            {
              type: "text",
              text: "Demo data successfully seeded.",
            },
          ],
        };
      } catch (e) {
        if (client) {
          try {
            await client.query("ROLLBACK");
          } catch (rollbackError) {
            console.error("[SEED] Rollback failed:", rollbackError);
          }
        }

        console.error(
          "[SEED] Demo seeding failed:",
          e instanceof Error ? e.message : String(e),
        );

        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Demo seeding failed. The transaction was rolled back. Check server diagnostics.",
            },
          ],
        };
      } finally {
        if (client) {
          await client.end().catch(() => {});
        }
      }
    },
  );
}