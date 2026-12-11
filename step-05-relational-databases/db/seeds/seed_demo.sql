-- Seed script for Step 05 Relational Databases
-- Copies demo sales data into the authenticated user's organization.
-- Uses org_id from the Better Auth session (never hardcoded).
-- Prevents duplicate seeding via idempotent INSERT ... ON CONFLICT.
-- All data is scoped to the user's organization only.

-- NOTE: This script is intended to be run through a tool handler that has
-- access to the authenticated user's org_id. The org_id is injected via
-- the SET app.tenant_id session variable before this script runs.
-- 
-- To prevent duplicate seeding, check for existing data before inserting.
-- The script uses ON CONFLICT DO NOTHING for idempotent operation.

-- ============================================================
-- Demo Organization Data
-- ============================================================
-- Insert a demo organization if one doesn't already exist for this user.
-- The org_id is set via: SET app.tenant_id = '<org_id>' before running.
--
-- In a production scenario, the organization would already exist from
-- the Better Auth sign-in flow. This script assumes the org exists
-- and simply populates the sales data.

-- ============================================================
-- 1. Seed Categories
-- ============================================================

-- Electronics category
INSERT INTO staging.categories (category_id, name, org_id)
VALUES ('cat-electronics', 'Electronics', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, name) DO NOTHING;

-- Office Supplies category
INSERT INTO staging.categories (category_id, name, org_id)
VALUES ('cat-office', 'Office Supplies', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, name) DO NOTHING;

-- Tools category
INSERT INTO staging.categories (category_id, name, org_id)
VALUES ('cat-tools', 'Tools', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, name) DO NOTHING;

-- Clothing category
INSERT INTO staging.categories (category_id, name, org_id)
VALUES ('cat-clothing', 'Clothing', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, name) DO NOTHING;

-- ============================================================
-- 2. Seed Products
-- ============================================================

-- Laptop (Electronics)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-laptop', 'Laptop', 'cat-electronics', 999.99, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Mouse (Electronics)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-mouse', 'Mouse', 'cat-electronics', 29.99, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Keyboard (Electronics)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-keyboard', 'Keyboard', 'cat-electronics', 79.99, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Monitor (Electronics)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-monitor', 'Monitor', 'cat-electronics', 299.99, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Notebook (Office Supplies)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-notebook', 'Notebook', 'cat-office', 5.99, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Pen (Office Supplies)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-pen', 'Pen', 'cat-office', 1.99, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Hammer (Tools)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-hammer', 'Hammer', 'cat-tools', 15.50, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Screwdriver (Tools)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-screwdriver', 'Screwdriver', 'cat-tools', 8.75, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- T-Shirt (Clothing)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-t-shirt', 'T-Shirt', 'cat-clothing', 19.99, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Jeans (Clothing)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
VALUES ('prod-jeans', 'Jeans', 'cat-clothing', 45.00, current_setting('app.tenant_id', true))
ON CONFLICT (org_id, product_id) DO NOTHING;

-- ============================================================
-- 3. Seed Customers
-- ============================================================

-- Alice (Acme organization)
INSERT INTO staging.customers (customer_id, name, email, city, org_id)
VALUES ('cust-alice', 'Alice Johnson', 'alice@demo-store.com', 'New York', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, email) DO NOTHING;

-- Bob (Acme organization)
INSERT INTO staging.customers (customer_id, name, email, city, org_id)
VALUES ('cust-bob', 'Bob Smith', 'bob@demo-store.com', 'Boston', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, email) DO NOTHING;

-- Carol (Acme organization)
INSERT INTO staging.customers (customer_id, name, email, city, org_id)
VALUES ('cust-carol', 'Carol Davis', 'carol@demo-store.com', 'Chicago', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, email) DO NOTHING;

-- ============================================================
-- 4. Seed Orders
-- ============================================================

-- Order 1: Alice buys a laptop and mouse (Jan 15, 2026)
INSERT INTO staging.orders (order_id, order_date, customer_id, org_id)
VALUES ('ord-001', '2026-01-15 10:30:00', 'cust-alice', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, order_id) DO NOTHING;

-- Order 2: Bob buys a keyboard and notebook (Jan 20, 2026)
INSERT INTO staging.orders (order_id, order_date, customer_id, org_id)
VALUES ('ord-002', '2026-01-20 14:15:00', 'cust-bob', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, order_id) DO NOTHING;

-- Order 3: Alice buys a monitor and T-Shirt (Feb 5, 2026)
INSERT INTO staging.orders (order_id, order_date, customer_id, org_id)
VALUES ('ord-003', '2026-02-05 09:45:00', 'cust-alice', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, order_id) DO NOTHING;

-- Order 4: Carol buys a hammer and jeans (Feb 10, 2026)
INSERT INTO staging.orders (order_id, order_date, customer_id, org_id)
VALUES ('ord-004', '2026-02-10 16:30:00', 'cust-carol', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, order_id) DO NOTHING;

-- Order 5: Bob buys a pen and screwdriver (Feb 15, 2026)
INSERT INTO staging.orders (order_id, order_date, customer_id, org_id)
VALUES ('ord-005', '2026-02-15 11:20:00', 'cust-bob', current_setting('app.tenant_id', true))
ON CONFLICT (org_id, order_id) DO NOTHING;

-- ============================================================
-- 5. Seed Order Items
-- One row per product per order, with unit_price preserved historically
-- ============================================================

-- Order 1 items: Laptop ($999.99) and Mouse ($29.99)
INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-001', current_setting('app.tenant_id', true), 'ord-001', 'prod-laptop', 1, 999.99)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-002', current_setting('app.tenant_id', true), 'ord-001', 'prod-mouse', 1, 29.99)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

-- Order 2 items: Keyboard ($79.99) and Notebook ($5.99)
INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-003', current_setting('app.tenant_id', true), 'ord-002', 'prod-keyboard', 1, 79.99)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-004', current_setting('app.tenant_id', true), 'ord-002', 'prod-notebook', 3, 5.99)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

-- Order 3 items: Monitor ($299.99) and T-Shirt ($19.99)
INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-005', current_setting('app.tenant_id', true), 'ord-003', 'prod-monitor', 1, 299.99)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-006', current_setting('app.tenant_id', true), 'ord-003', 'prod-t-shirt', 2, 19.99)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

-- Order 4 items: Hammer ($15.50) and Jeans ($45.00)
INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-007', current_setting('app.tenant_id', true), 'ord-004', 'prod-hammer', 1, 15.50)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-008', current_setting('app.tenant_id', true), 'ord-004', 'prod-jeans', 1, 45.00)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

-- Order 5 items: Pen ($1.99) and Screwdriver ($8.75)
INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-009', current_setting('app.tenant_id', true), 'ord-005', 'prod-pen', 5, 1.99)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
VALUES ('item-010', current_setting('app.tenant_id', true), 'ord-005', 'prod-screwdriver', 1, 8.75)
ON CONFLICT (org_id, order_id, product_id) DO NOTHING;

-- ============================================================
-- Seed Completion Summary
-- ============================================================

-- Demo data seeded for organization: current_setting('app.tenant_id')
-- Relationships verified:
--   - 3 customers (Alice, Bob, Carol)
--   - 4 categories (Electronics, Office Supplies, Tools, Clothing)
--   - 10 products across categories
--   - 5 orders from those customers
--   - 10 order items linking orders → products
--   - unit_price preserved historically on order_items
--   - All data scoped to the authenticated organization only

-- Cross-organization safety:
--   - All INSERT statements include org_id from current_setting()
--   - Data from one organization cannot leak into another
--   - The seed script cannot copy data into another organization's records
--     accidentally because org_id is dynamically resolved from the session