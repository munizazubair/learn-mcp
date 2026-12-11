
# Step 05 — Relational Databases with MCP

## Live /mcp URL
https://learn-mcp-step-05.munizazubairkhan.workers.dev/mcp

## 1. Project Overview

This project demonstrates how relational database concepts can be applied to an e-commerce system and exposed through a Model Context Protocol (MCP) server.

The project covers:

- Relational database design and normalization.
- First Normal Form (1NF), Second Normal Form (2NF), and Third Normal Form (3NF).
- PostgreSQL database integration through Cloudflare Hyperdrive.
- Cloudflare Workers as the MCP server runtime.
- Better Auth authentication with Cloudflare D1.
- Organization-aware database access.
- MCP tools for schema inspection, business questions, design comparisons, notes retrieval, and demo data seeding.
- Connecting and testing the MCP server through ChatGPT and Claude.

**Deployed MCP endpoint:**

https://learn-mcp-step-05.munizazubairkhan.workers.dev/mcp

## 2. Technology Stack

Document the actual versions from `package.json` and project configuration.

The project uses:

- TypeScript (v7.0.2)
- PostgreSQL (Neon serverless)
- Cloudflare Workers
- Cloudflare Hyperdrive
- Cloudflare D1
- Better Auth (v1.7.29)
- MCP SDK (@modelcontextprotocol/server v2.4.0)
- Vitest (v5.1.2)
- Wrangler (v4.171.0)

## 3. Database Normalization

The project demonstrates the transformation of an initially flat sales database into a normalized relational design.

### 3.1 First Normal Form (1NF)

First Normal Form requires:

- Each column to contain atomic values.
- No repeating groups.
- Each record to be uniquely identifiable.

**Migration:** `001_create_flat_sales.sql` and `002_1nf_remove_repeating.sql`

The original flat design (`staging.flat_sales`) stored all e-commerce data in a single table with 13 columns: `order_id`, `order_date`, `customer_id`, `customer_name`, `customer_email`, `customer_city`, `product_id`, `product_name`, `product_category`, `product_price`, `quantity`, `order_total`, `org_id`. The table had a composite primary key `(org_id, order_id, product_id)` and a CHECK constraint enforcing `org_id = current_setting('app.tenant_id', true)` for tenant isolation.

**1NF Violation:** The flat design had a `product_name` column that could contain multiple products in a single cell (e.g., "Widget, Gadget, Thingamajig"). Migration 002 addresses this by:
1. Checking if any rows contain comma-separated product names and raising an exception if found.
2. Adding a CHECK constraint `chk_single_product_name` that enforces `product_name !~ ','` to ensure atomic values going forward.

### 3.2 Second Normal Form (2NF)

Second Normal Form requires:

- The database to satisfy 1NF.
- Non-key attributes to depend on the whole candidate key.
- No partial dependency on a composite key.

**Migration:** `003_2nf_split_partial.sql`

The flat design had three partial dependencies:
- `product_name` → `product_id` (product name depends on product, not on order)
- `customer_city` → `customer_id` (customer details depend on customer, not on order)
- `product_category` → `product_id` (product category depends on product)

Migration 003 resolves these by creating five normalized tables and migrating data from `staging.flat_sales`:

1. **`staging.categories`** — `(category_id, name, org_id)` with PK `(org_id, category_id)`
2. **`staging.customers`** — `(customer_id, name, email, city, org_id)` with PK `(org_id, customer_id)`
3. **`staging.products`** — `(product_id, name, category_id, price, org_id)` with PK `(org_id, product_id)` and FK to `staging.categories`
4. **`staging.orders`** — `(order_id, order_date, customer_id, org_id)` with PK `(org_id, order_id)` and FK to `staging.customers`
5. **`staging.order_items`** — `(order_item_id, org_id, order_id, product_id, quantity, unit_price)` with PK `(org_id, order_id, product_id)` and FKs to `staging.products` and `staging.orders`

After migration, `staging.flat_sales` is dropped. The `unit_price` on `order_items` is intentionally denormalized to preserve the historical sale price even if the catalog price changes.

### 3.3 Third Normal Form (3NF)

Third Normal Form requires:

- The database to satisfy 2NF.
- Non-key attributes to depend directly on the key.
- No transitive dependencies between non-key attributes.

**Migration:** `004_3nf_final_normalized.sql`

Migration 004 adds validation constraints to the five normalized tables (which were already created in 003):

- `staging.customers`: `CHECK (char_length(name) > 0)` and `CHECK (char_length(email) > 0)`
- `staging.categories`: `CHECK (char_length(name) > 0)`
- `staging.products`: `CHECK (char_length(name) > 0)` and `CHECK (price > 0)`
- `staging.orders`: `CHECK (char_length(order_id) > 0)`
- `staging.order_items`: `CHECK (quantity > 0)`, `CHECK (unit_price > 0)`, and `CHECK (char_length(order_item_id) > 0)`

The final design achieves 3NF because:
- No non-key attribute depends on another non-key attribute
- Every fact is stored in the table that describes it
- `org_id` is enforced in every primary key and foreign key for multi-tenant isolation
- All tables use CHECK constraints for tenant validation via `current_setting('app.tenant_id', true)`

## 4. Database Migrations

The project contains SQL migrations under `db/migrations/`.

| Migration | Purpose |
|---|---|
| `001_create_flat_sales.sql` | Initial flat sales structure (1NF starting point) |
| `002_1nf_remove_repeating.sql` | First Normal Form: enforce atomic product names |
| `003_2nf_split_partial.sql` | Second Normal Form: create 5 normalized tables and migrate data |
| `004_3nf_final_normalized.sql` | Third Normal Form: add validation constraints |
| `005_create_notes_table.sql` | Notes table used by the notes functionality |

The migration runner is located at:

`src/scripts/run-migrations.js`

It discovers migration SQL files from `db/migrations/`, sorts them numerically, executes them in order within transactions, and tracks applied migrations in a `schema_migrations` table. The runner includes safety checks to refuse production databases and only allows specific Neon hostnames with explicit permission environment variables.

The Better Auth D1 migration is maintained separately under `migrations/0001_auth_schema.sql`.

## 5. Relational Database Design

The e-commerce database includes the following tables in the `staging` schema:

- `staging.categories` — Product categories
- `staging.customers` — Customer information
- `staging.products` — Product catalog with prices
- `staging.orders` — Customer orders
- `staging.order_items` — Order line items (junction table)
- `staging.notes` — Per-organization notes (supporting `list_notes`)

All tables include `org_id` as part of their primary keys and foreign keys for multi-tenant isolation, with CHECK constraints enforcing `org_id = current_setting('app.tenant_id', true)`.

### Entity Relationship Diagram

```mermaid
erDiagram
    categories {
        text category_id PK
        text name
        text org_id PK
    }
    customers {
        text customer_id PK
        text name
        text email
        text city
        text org_id PK
    }
    products {
        text product_id PK
        text name
        text category_id FK
        numeric price
        text org_id PK, FK
    }
    orders {
        text order_id PK
        timestamptz order_date
        text customer_id FK
        text org_id PK, FK
    }
    order_items {
        text order_item_id
        text order_id PK, FK
        text product_id PK, FK
        integer quantity
        numeric unit_price
        text org_id PK, FK
    }
    notes {
        text id PK
        text text
        timestamptz created_at
        text org_id PK
    }

    categories ||--o{ products : "has (org_id, category_id)"
    customers ||--o{ orders : "places (org_id, customer_id)"
    orders ||--o{ order_items : "contains (org_id, order_id)"
    products ||--o{ order_items : "sold in (org_id, product_id)"
```

**Relationships:** Every foreign key is composite and includes `org_id`, so a relationship can never cross organizations.
- One category can have many products (1:N) — `products(org_id, category_id)` → `categories(org_id, category_id)`
- One customer can place many orders (1:N) — `orders(org_id, customer_id)` → `customers(org_id, customer_id)`
- One order can contain many order items (1:N) — `order_items(org_id, order_id)` → `orders(org_id, order_id)`
- One product can appear in many order items (1:N) — `order_items(org_id, product_id)` → `products(org_id, product_id)`

The `order_items` table is a junction table linking orders and products with a composite primary key `(org_id, order_id, product_id)`. The `unit_price` column on `order_items` is intentionally denormalized to preserve historical sale prices.

## 6. MCP Server Architecture

The MCP server runs on Cloudflare Workers.

PostgreSQL connectivity is provided through Cloudflare Hyperdrive, while Cloudflare D1 is used for Better Auth-related storage.

Important project files:

| File | Responsibility |
|---|---|
| `src/index.ts` | Worker and MCP server entry point with OAuth protection |
| `src/tools.ts` | MCP tool registration and handlers (5 tools) |
| `src/db.ts` | PostgreSQL database access via `createPgClient()` |
| `src/tenant.ts` | Tenant and organization context extraction |
| `src/auth.ts` | Better Auth instance creation with Cloudflare D1 |
| `src/auth.config.ts` | Authentication configuration (plugins, scopes, rate limiting) |
| `src/cimd.ts` | Client ID Metadata Document fetch rules |
| `src/pages.ts` | HTML pages for sign-in and consent flows |
| `wrangler.jsonc` | Cloudflare Worker configuration (Hyperdrive, D1 bindings) |

**Request Flow:**
1. Client sends request to `/mcp` endpoint
2. `requireMcpAuth()` verifies the OAuth token
3. `resolveTenant()` reads membership from D1 to get current role
4. `authInfoFor()` constructs the auth context with tenant info
5. `registerTools()` handlers extract tenant via `tenantFromAuthInfo(ctx.http?.authInfo)`
6. `createPgClient()` connects to PostgreSQL and sets `app.tenant_id` via `set_config()`
7. Queries run with `org_id = $1` parameter for tenant isolation

## 7. Available MCP Tools

The current implementation registers five MCP tools.

### 7.1 `describe_schema`

**Purpose:** Inspects the database schema and returns information about available tables.

**Implementation:** Queries `information_schema.tables` where `table_schema = 'staging'` and `table_type = 'BASE TABLE'`, returning table names sorted alphabetically.

**Input:** None (empty object)

**Output:** `{ tables: Array<{ name: string }> }`

**Example result:** Returns 6 tables: `categories`, `customers`, `notes`, `order_items`, `orders`, `products`

### 7.2 `answer_business_question`

**Purpose:** Answers supported business-level questions using relational database information.

**Implementation:** Uses regex pattern matching to identify the question type, then executes the appropriate parameterized SQL query scoped to the authenticated organization.

**Supported question types:**
- Top products by revenue (LIMIT 5)
- Top customers by spending (LIMIT 5)
- Total revenue
- Sales by category
- Average order value
- Top cities by revenue

**Input:** `{ question: string }`

**Output:** `{ result: string }`

**Example question:** "Which five products generate the highest total revenue, and who are our top five customers by total spending?"

### 7.3 `compare_designs`

**Purpose:** Compares flat and normalized relational database designs.

**Implementation:** Returns a conceptual comparison explaining data redundancy, update anomalies, referential integrity, and query efficiency differences between the flat design (single table) and normalized design (5 tables).

**Input:** `{ question: string }`

**Output:** `{ comparison: string }`

**Note:** This tool returns a static conceptual explanation, not a database query. The comparison covers advantages, disadvantages, and the 3NF compliance points.

### 7.4 `list_notes`

**Purpose:** Retrieves notes belonging to the authenticated organization.

**Implementation:** Queries `staging.notes` with `WHERE org_id = $1 ORDER BY created_at DESC LIMIT $2`, using parameterized limit and organization ID from the authenticated context.

**Input:** `{ limit: number }` (1-50, default 10)

**Output:** `{ notes: Array<{ id: string }>, count: number }`

### 7.5 `seed_demo_data`

**Purpose:** Inserts demonstration data into the database for an authenticated administrator.

**Implementation:**
- Requires authenticated user with `admin` role (checked via `tenant.role !== "admin"`)
- Executes `db/seeds/seed_demo.sql` within a transaction (BEGIN/COMMIT/ROLLBACK)
- Seeds: 4 categories, 10 products, 3 customers, 5 orders, 10 order items
- Uses `ON CONFLICT DO NOTHING` for idempotent operation
- All data scoped to authenticated organization via `current_setting('app.tenant_id', true)`
- Rolls back on any error

**Input:** None (empty object)

**Output:** `{ seeded: boolean, message: string }`

## 8. Authentication and Multi-Tenancy

The project uses Better Auth and Cloudflare D1 for authentication-related functionality.

**Authentication Flow:**
1. User signs in via email/password on `/sign-in` page
2. Better Auth creates a JWT token with custom claims including `org_id`
3. MCP client sends `Authorization: Bearer <token>` header
4. `requireMcpAuth()` verifies token signature and audience
5. `resolveTenant()` reads current membership role from D1
6. Tool handlers extract tenant via `tenantFromAuthInfo(ctx.http?.authInfo)`

**Multi-Tenancy Implementation:**
- Every database table includes `org_id` in primary keys and foreign keys
- CHECK constraints enforce `org_id = current_setting('app.tenant_id', true)` on all tables
- `createPgClient()` sets `app.tenant_id` via `set_config()` before queries
- All queries use `WHERE org_id = $1` with parameterized organization ID
- The organization ID comes from the verified JWT token, never from model input
- Role is re-read from D1 on every request, so demotions take effect immediately

**Important Security Properties:**
- No tool accepts an organization ID as input
- Tenant context flows from verified token → authInfo → tool handlers → SQL parameters
- Admin-only tools check `tenant.role !== "admin"` before execution
- Transaction rollback on any seeding error

## 9. Demo Data and Business Query Verification

Demo data was successfully seeded into the database using the `seed_demo_data` tool.

A business query was executed to identify the highest-revenue products and highest-spending customers.

The returned results included:

**Products by revenue:**

| Rank | Product | Revenue |
|---|---|---:|
| 1 | Laptop | $999.99 |
| 2 | Monitor | $299.99 |
| 3 | Keyboard | $79.99 |
| 4 | Jeans | $45.00 |
| 5 | T-Shirt | $39.98 |

**Customers by total spending:**

| Rank | Customer | Spending |
|---|---|---:|
| 1 | Alice Johnson | $1,369.95 |
| 2 | Bob Smith | $116.66 |
| 3 | Carol Davis | $60.50 |

Three customers were returned in the available demo data (the seed script only creates 3 customers).

**Key findings from the ChatGPT `answer_business_question` screenshots (`chatgpt3.png`, `chatgpt4.png`):**
- Highest product revenue: Laptop ($999.99)
- Highest customer spending: Alice Johnson ($1,369.95)
- Note: "Only three customers were returned by the database, rather than five."

**Key findings from the Claude screenshot (`claude3.png`):**
- "Only three customers came back, not five, so the database probably has just three customers with orders."
- "Alice accounts for about 88% of the total spending shown ($1,369.95 of $1,547.11)."

## 10. Testing and Verification

The project uses Vitest for automated tests.

### Test Results

The test suite (`test/tools.test.ts`) covers:

- **MCP tool registration**: Verifies all 5 tools are registered with input schemas
- **describe_schema**: Tests table listing, authentication rejection, and error handling
- **answer_business_question**: Tests combined product/customer queries, unsupported questions, authentication, and errors
- **compare_designs**: Tests conceptual comparison output for "compare designs" and for other questions, and authentication rejection
- **list_notes**: Tests note retrieval, empty results, authentication rejection, parameterized limits, organization scoping, and error handling
- **seed_demo_data**: Tests unauthenticated rejection, non-admin rejection, successful seeding, and transaction rollback

**Test counts from source:**
- `describe_schema`: 3 tests
- `answer_business_question`: 4 tests
- **compare_designs**: 3 tests
- `list_notes`: 6 tests
- `seed_demo_data`: 4 tests
- **Total**: 20 tests (plus 2 registration tests = 22 tests)

### TypeScript Verification

The following command runs:

`npm run typecheck`

This executes:
1. `wrangler types` (generates type definitions)
2. `tsc` (TypeScript compiler check)

No TypeScript errors were reported.

## 11. Deployment

The MCP server is deployed on Cloudflare Workers.

**Production MCP endpoint:**

https://learn-mcp-step-05.munizazubairkhan.workers.dev/mcp

**Worker configuration (from `wrangler.jsonc`):**
- Worker name: `learn-mcp-step-05`
- Hyperdrive binding: `HYPERDRIVE` (ID: `c3ea7f4dbaca46b8a25661a06ccda16e`)
- D1 binding: `DB` (database: `learn-mcp-step-05-auth`, ID: `1a930791-270b-4262-a430-452cb257aa05`)
- Compatibility date: `2026-12-06`
- KV namespaces: None (empty array)

**Deployment process:**
1. Apply migrations to Neon database via `npm run db:migrate`
2. Set secrets via `wrangler secret put BETTER_AUTH_SECRET` and `wrangler secret put DATABASE_URL`
3. Deploy via `npm run deploy`

## 12. ChatGPT and Claude Integration Screenshots

This section documents the actual MCP connection and tool testing workflows in ChatGPT and Claude.

### 12.1 ChatGPT Screenshots

There are 6 ChatGPT screenshots showing the MCP integration workflow.

---

#### ChatGPT Screenshot 1: Describe Schema

![ChatGPT Describe Schema](chatgpt.png)

**What is shown:** The ChatGPT interface (conversation "Display available tables") showing the `describe_schema` tool execution.

**Action performed:** User prompted ChatGPT with: "Call `describe_schema` with no arguments and display all available tables."

**Tool visible:** `describe_schema`

**Result demonstrated:** The tool ran for 12 seconds and returned a green Success badge reading "`describe_schema` executed successfully with no arguments." Under the heading "All available database tables", six tables were listed: categories (Table 1), customers (Table 2), notes (Table 3), order_items (Table 4), orders (Table 5) and products (Table 6).

This demonstrates that `describe_schema` returns every table in the `staging` schema and needs no input.

---

#### ChatGPT Screenshot 2: Describe Schema (Continued) and List Notes Start

![ChatGPT Describe Schema Continued and List Notes Start](chatgpt1.png)

**What is shown:** The end of the `describe_schema` results, followed by the `list_notes` call.

**Action performed:** Continued from the previous screenshot, then the user prompted: "Call `list_notes` with limit 5 and display the result."

**Tool visible:** `describe_schema` (results), `list_notes`

**Result demonstrated:** The table list ends with order_items (Table 4), orders (Table 5) and products (Table 6). The summary line shows "Total tables: 6" with a green "Retrieved" badge, and "Database tables retrieved:" repeats the numbered list 1 to 6 (categories, customers, notes, order_items, orders, products). Below it, the `list_notes` call shows "Worked for 14s" and a Success badge: "`list_notes` executed successfully with limit: 5."

---

#### ChatGPT Screenshot 3: List Notes Results

![ChatGPT List Notes Results](chatgpt2.png)

**What is shown:** The `list_notes` results for the signed-in organization.

**Action performed:** Continued from the previous screenshot, showing the results of the limit-5 call.

**Tool visible:** `list_notes`

**Result demonstrated:** Under the heading "Results" the response shows "2 notes returned (newest first)" in a table:
- #1: Note ID `mxf1nuey-7fc56e4c` — Preview: "my professional note"
- #2: Note ID `mxf1pgg0-6b90aafb` — Preview: "Notes from ChatGPT: Company has one member, Muniza Zubair, who is the admin. An ..."

The "Execution summary" lists Requested limit: 5, Notes returned: 2 and Status: Successful, followed by a green "All tests passed" badge.

This demonstrates that `list_notes` honours the parameterized limit, returns only the caller's organization's notes, and orders them newest first.

---

#### ChatGPT Screenshot 4: Answer Business Question

![ChatGPT Answer Business Question](chatgpt3.png)

**What is shown:** The `answer_business_question` tool answering the combined revenue-and-spending question.

**Action performed:** User prompted ChatGPT with: "Call `answer_business_question` with this question: 'Which five products generate the highest total revenue, and who are our top five customers by total spending?'"

**Tool visible:** `answer_business_question`

**Result demonstrated:** The tool ran for 17 seconds and returned "Successfully executed" with the note "The `answer_business_question` tool returned the following database results." Section "1. Top 5 products by total revenue" shows:

| Rank | Product | Revenue |
|---|---|---:|
| 1 | Laptop | $999.99 |
| 2 | Monitor | $299.99 |
| 3 | Keyboard | $79.99 |
| 4 | Jeans | $45.00 |
| 5 | T-Shirt | $39.98 |

Section "2. Top customers by total spending" begins at the bottom of the screen.

---

#### ChatGPT Screenshot 5: Answer Business Question (Continued) and Compare Designs Prompt

![ChatGPT Answer Business Question Continued](chatgpt4.png)

**What is shown:** The customer-spending results, ChatGPT's key findings, and the start of the next prompt.

**Action performed:** Continued from the previous screenshot.

**Tool visible:** `answer_business_question` (results), with the `compare_designs` prompt appearing at the bottom.

**Result demonstrated:** The product table continues (Monitor $299.99, Keyboard $79.99, Jeans $45.00, T-Shirt $39.98), and "2. Top customers by total spending" shows:

| Rank | Customer | Total Spending |
|---|---|---:|
| 1 | Alice Johnson | $1,369.95 |
| 2 | Bob Smith | $116.66 |
| 3 | Carol Davis | $60.50 |

A "Key findings" box highlights $999.99 (Highest product revenue, Laptop) and $1,369.95 (Highest customer spending, Alice), followed by the note: "Only three customers were returned by the database, rather than five." and "Status: Tool execution successful". The next prompt, "Call `compare_designs` with this question:", is just visible at the bottom.

---

#### ChatGPT Screenshot 6: Compare Designs

![ChatGPT Compare Designs](chatgpt5.png)

**What is shown:** The `compare_designs` tool returning its comparison.

**Action performed:** User prompted ChatGPT with: "Call `compare_designs` with this question: 'Compare flat and normalized database designs for an e-commerce system. Explain their advantages, disadvantages, data redundancy, query performance, and scalability.'"

**Tool visible:** `compare_designs`

**Result demonstrated:** The tool ran for 20 seconds and returned "Successfully executed" with the note "The `compare_designs` tool returned the following comparison." Under the heading "Flat vs. Normalized Database Design", section "1. Flat database design" reads: "A flat database stores all e-commerce information in one large table, including customers, products, orders, and order items." The Advantages list shows: Simple to create and understand, Easy to retrieve data without JOIN operations, Suitable for small datasets. The Disadvantages list begins with "High data redundancy" (partially visible).

This demonstrates that the tool returns a static conceptual comparison rather than a database query.

---

### 12.2 Claude Screenshots

There are 5 Claude screenshots showing the MCP integration workflow.

---

#### Claude Screenshot 1: Describe Schema

![Claude Describe Schema](claude.png)

**What is shown:** The Claude interface showing the `describe_schema` tool execution.

**Action performed:** User prompted Claude to "Call describe_schema with no arguments and display all available tables."

**Tool visible:** `describe_schema`

**Result demonstrated:** Claude loaded tools via "Stockroom integration" and returned:
"The Stockroom database has six tables:
1. categories
2. customers
3. notes
4. order_items
5. orders
6. products"

Claude noted: "describe_schema returned only the table names, not their columns or relationships. If you'd like, I can ask the Stockroom a business question to see how these tables fit together, for example how orders, order items, and products connect."

Then a prompt for `list_notes` is visible at the bottom.

---

#### Claude Screenshot 2: List Notes + Business Question Start

![Claude List Notes and Business Question](claude1.png)

**What is shown:** The Claude interface showing the `list_notes` tool execution and the start of `answer_business_question`.

**Action performed:** Continued from previous screenshot. User prompted: "Call list_notes with limit 5 and display the result." Then prompted: "Call answer_business_question with this question: 'Which five products generate the highest total revenue, and who are our top five customers by total spending?'"

**Tool visible:** `list_notes`, `answer_business_question`

**Result demonstrated:**
- `list_notes` returned: "list_notes with a limit of 5 returned 'No notes yet', so the notes table has no entries for this account."
- Claude noted: "I can add some sample data with the Stockroom's seed_demo_data tool if you'd like. That would fill the categories, products, customers, orders, and order items, but it may not add notes."
- Then `answer_business_question` started with "Answer Business Question" header and "Here is what the Stockroom returned." followed by "Top 5 products by revenue" (partially visible).

---

#### Claude Screenshot 3: Answer Business Question Results

![Claude Answer Business Question](claude2.png)

**What is shown:** The Claude interface showing the `answer_business_question` tool results.

**Action performed:** Continued from previous screenshot showing the full results.

**Tool visible:** `answer_business_question`

**Result demonstrated:** The tool returned two tables:
1. **Top 5 products by revenue:**
   - Rank 1: Laptop — $999.99
   - Rank 2: Monitor — $299.99
   - Rank 3: Keyboard — $79.99
   - Rank 4: Jeans — $45.00
   - Rank 5: T-Shirt — $39.98

2. **Top customers by spending:** (partially visible with headers Rank, Customer, Total spending)

---

#### Claude Screenshot 4: Business Question Analysis + Compare Designs Start

![Claude Business Question Analysis](claude3.png)

**What is shown:** The Claude interface showing analysis of the business question results and the start of `compare_designs`.

**Action performed:** Continued from previous screenshot showing customer spending results and then prompted for compare_designs.

**Tool visible:** `answer_business_question` (results), `compare_designs`

**Result demonstrated:**
- **Customer spending results:**
  - Rank 1: Alice Johnson — $1,369.95
  - Rank 2: Bob Smith — $116.66
  - Rank 3: Carol Davis — $60.50

- **Claude's analysis:** "Only three customers came back, not five, so the database probably has just three customers with orders. The data looks like a small demo set."
- "Alice accounts for about 88% of the total spending shown ($1,369.95 of $1,547.11)."

- **Compare designs prompt:** "Call compare_designs with this question: 'Compare flat and normalized database designs for an e-commerce system. Explain their advantages, disadvantages, data redundancy, query performance, and scalability.'"

- **Tool response start:** "The Stockroom's comparison tool returned a short summary and did not cover every point you asked about."
- **What the tool reported:**
  - "Flat design: All data sits in one conceptual table, like a spreadsheet. This causes data redundancy and update anomalies."
  - "Normalized design: The data is split across five tables (customers, categories, products, orders, order_items) with proper foreign keys. This eliminates redundancy and makes..."

---

#### Claude Screenshot 5: Compare Designs Results

![Claude Compare Designs](claude4.png)

**What is shown:** The Claude interface showing the full `compare_designs` tool response.

**Action performed:** Continued from previous screenshot showing the complete comparison output.

**Tool visible:** `compare_designs`

**Result demonstrated:** The tool returned a summary covering:
- **Flat design:** "All data sits in one conceptual table, like a spreadsheet. This causes data redundancy and update anomalies."
- **Normalized design:** "The data is split across five tables (customers, categories, products, orders, order_items) with proper foreign keys. This eliminates redundancy and makes analysis efficient."
- **Third normal form (3NF):** "No non-key attribute depends on another non-key attribute, and every fact lives in the table that describes it."
- **Multi-tenancy:** "org_id is part of the composite primary and foreign keys, so relationships stay scoped to one tenant. The tool says tenant isolation uses CHECK constraints, not PostgreSQL Row-Level Security."

Claude noted: "The tool said nothing explicit about advantages and disadvantages, query performance, or scalability. The notes below are standard database-design knowledge, not output from the Stockroom."

This demonstrates that the `compare_designs` tool returns a concise conceptual comparison, and Claude correctly identified that some requested topics (query performance, scalability) were not explicitly covered by the tool output.

---

**Practice:** 1 C, 2 A, 3 D, 4 B, 5 A, 6 C, 7 B, 8 D, 9 A, 10 C

## 13. Security and Configuration

Sensitive environment values are stored locally and must not be committed.

Important files:

- `.dev.vars` (git-ignored, contains actual secrets)
- `.dev.vars.example` (committed template with placeholder values)

The `.dev.vars.example` file contains:
```
BETTER_AUTH_SECRET=
DATABASE_URL=
```

Security practices:

- Never expose database passwords or authentication secrets.
- Do not commit `.dev.vars`.
- Use environment variables for sensitive configuration.
- Preserve tenant isolation via CHECK constraints and parameterized queries.
- Protect administrator-only operations (seed_demo_data requires admin role).
- MCP endpoint requires OAuth token verification before any tool execution.
- Organization ID flows from verified JWT → authInfo → tool handlers → SQL parameters (never from model input).

## 14. Project Reflection

This project demonstrates how database normalization and MCP integration can work together in a practical application.

The normalization stages (1NF → 2NF → 3NF) show how a flat database design with data redundancy and anomalies can be transformed into a five-table relational structure with proper foreign keys, constraints, and tenant isolation. The `unit_price` denormalization on `order_items` illustrates when to deliberately break normalization rules for business accuracy (preserving historical sale prices).

The MCP implementation makes database functionality accessible through five tools, while authentication (Better Auth with D1) and organization-aware access (CHECK constraints + parameterized queries) help protect data. The `seed_demo_data` tool demonstrates transactional safety with BEGIN/COMMIT/ROLLBACK.

Automated testing verifies the behavior of all five registered MCP tools, and the ChatGPT (6 screenshots) and Claude (5 screenshots) screenshots provide visual evidence of the integration workflows, including successful tool executions, business query results, and design comparisons.

## 15. Final Submission Checklist

- [x] Database normalization explained (1NF, 2NF, 3NF).
- [x] Migration walkthrough documented.
- [x] Accurate Mermaid ER diagram included.
- [x] All five MCP tools documented.
- [x] Authentication and multi-tenancy explained.
- [x] ChatGPT screenshots included and explained (6 screenshots).
- [x] Claude screenshots included and explained (5 screenshots).
- [x] NOTES matches the implementation. (Full README/NOTES consistency is **not** claimed: the step README still documents "three read-only tools" while the server registers five — `seed_demo_data` writes data — and the README is a bootcamp-owned file, so it was left unchanged.)
- [x] No secrets or `.dev.vars` committed.
- [x] Automated tests pass (22 tests).
- [x] TypeScript typecheck passes.
- [x] Production MCP endpoint documented.

**Learning:** Normal forms are practical rules rather than theory — walking `staging.flat_sales` through 1NF, 2NF and 3NF showed exactly how each partial dependency disappears into its own table, and how the MCP tool descriptions have to change as the schema underneath them changes.
**Challenges:** The deployed tools first failed because the Worker was missing its `DATABASE_URL` secret, and the ChatGPT and Claude screenshots in this folder had been filed in a different order than their descriptions, so every claim had to be re-checked against `src/tools.ts`, the migrations and the images themselves before it could stay in this file.
**Next steps:** TypeScript typecheck passes and all 22 tests have passed, so the remaining work is step 06 (Neon production: Hyperdrive, paginated and transactional tools, row-level security) on a fresh `step-06` branch.
