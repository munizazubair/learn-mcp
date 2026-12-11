-- Migration number: 003
-- Second Normal Form (2NF): Every non-key column must depend on the entire
-- primary key, not just part of a composite key.
--
-- Partial dependencies identified in staging.flat_sales:
-- - product_name → product_id (product name depends on product, not on order)
-- - customer_city → customer_id (customer details depend on customer, not on order)
-- - product_category → product_id (product category depends on product)
--
-- This migration creates the normalized tables and moves data into them.
--
-- Tables created:
--  1. customers(org_id, customer_id) - PK(org_id, customer_id)
--  2. categories(org_id, category_id) - PK(org_id, category_id)
--  3. products(org_id, product_id) - PK(org_id, product_id), FK to categories
--  4. orders(org_id, order_id) - PK(org_id, order_id), FK to customers
--  5. order_items(org_id, order_id, product_id) - PK(org_id, order_id, product_id)
--
-- Data flow:
--   staging.flat_sales → customers (deduplicated) → orders → order_items → products
--
-- Migration steps:

-- Step 1: Create the categories table
CREATE TABLE IF NOT EXISTS staging.categories (
  category_id text NOT NULL,
  name text NOT NULL,
  org_id text NOT NULL,

  PRIMARY KEY (org_id, category_id),
  UNIQUE (org_id, name),
  CHECK (org_id = current_setting('app.tenant_id', true))
);

-- Step 2: Create the customers table
CREATE TABLE IF NOT EXISTS staging.customers (
  customer_id text NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  city text,
  org_id text NOT NULL,

  PRIMARY KEY (org_id, customer_id),
  UNIQUE (org_id, email),
  CHECK (org_id = current_setting('app.tenant_id', true))
);

-- Step 3: Create the products table
CREATE TABLE IF NOT EXISTS staging.products (
  product_id text NOT NULL,
  name text NOT NULL,
  category_id text NOT NULL,
  price numeric NOT NULL,       -- Current catalog price
  org_id text NOT NULL,

  PRIMARY KEY (org_id, product_id),
  FOREIGN KEY (org_id, category_id) REFERENCES staging.categories(org_id, category_id),
  CHECK (org_id = current_setting('app.tenant_id', true))
);

-- Step 4: Create the orders table
CREATE TABLE IF NOT EXISTS staging.orders (
  order_id text NOT NULL,
  order_date timestamptz NOT NULL,
  customer_id text NOT NULL,
  org_id text NOT NULL,

  PRIMARY KEY (org_id, order_id),
  FOREIGN KEY (org_id, customer_id) REFERENCES staging.customers(org_id, customer_id),
  CHECK (org_id = current_setting('app.tenant_id', true))
);

-- Step 5: Create the order_items table (the junction table)
CREATE TABLE IF NOT EXISTS staging.order_items (
  order_item_id text NOT NULL,
  org_id text NOT NULL,
  order_id text NOT NULL,
  product_id text NOT NULL,
  quantity integer NOT NULL,
  unit_price numeric NOT NULL,  -- Historical price at time of sale (intentional denormalization)

  PRIMARY KEY (org_id, order_id, product_id),
  FOREIGN KEY (org_id, product_id) REFERENCES staging.products(org_id, product_id),
  FOREIGN KEY (org_id, order_id) REFERENCES staging.orders(org_id, order_id),
  CHECK (org_id = current_setting('app.tenant_id', true))
);

-- Step 6: Migrate data from staging.flat_sales to the normalized tables

-- Step 6a: Insert distinct customers from flat_sales into staging.customers
-- (Only insert if not already present - customers are deduplicated)
INSERT INTO staging.customers (customer_id, name, email, city, org_id)
SELECT DISTINCT ON (customer_id, org_id)
  customer_id,
  customer_name,
  customer_email,
  customer_city,
  org_id
FROM staging.flat_sales
ORDER BY customer_id, org_id, order_date DESC;

-- Step 6b: Insert distinct categories from flat_sales into staging.categories
INSERT INTO staging.categories (category_id, name, org_id)
SELECT DISTINCT product_category, product_category, org_id
FROM staging.flat_sales
ON CONFLICT (org_id, name) DO NOTHING;

-- Step 6c: Insert distinct products from flat_sales into staging.products
-- using the current catalog price (product_price from flat_sales)
INSERT INTO staging.products (product_id, name, category_id, price, org_id)
SELECT DISTINCT ON (product_id, org_id)
  product_id,
  product_name,
  (SELECT category_id FROM staging.categories c WHERE c.org_id = fs.org_id AND c.name = fs.product_category),
  product_price,  -- Current catalog price (will be preserved as unit_price in order_items for historical accuracy)
  fs.org_id
FROM staging.flat_sales fs
ORDER BY product_id, org_id, order_date DESC
ON CONFLICT (org_id, product_id) DO NOTHING;

-- Step 6d: Insert orders from flat_sales into staging.orders
INSERT INTO staging.orders (order_id, order_date, customer_id, org_id)
SELECT DISTINCT ON (order_id, org_id)
  order_id,
  order_date,
  customer_id,
  org_id
FROM staging.flat_sales
ORDER BY order_id, org_id, order_date DESC, customer_id;

-- Step 6e: Insert order_items from flat_sales into staging.order_items
-- One row per order line, with unit_price preserved from the sale
INSERT INTO staging.order_items (order_item_id, org_id, order_id, product_id, quantity, unit_price)
SELECT 
  md5(order_id || '-' || product_id)::text AS order_item_id,
  org_id,
  order_id,
  product_id,
  quantity,
  product_price AS unit_price  -- Historical price at time of sale
FROM staging.flat_sales;

-- Step 7: Drop the staging.flat_sales table (no longer needed after normalization)
DROP TABLE IF EXISTS staging.flat_sales;

-- Step 8: Add helpful indexes for query performance
CREATE INDEX IF NOT EXISTS idx_orderitems_order_id ON staging.order_items(org_id, order_id);
CREATE INDEX IF NOT EXISTS idx_orderitems_product_id ON staging.order_items(org_id, product_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON staging.orders(org_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_products_category_id ON staging.products(org_id, category_id);
CREATE INDEX IF NOT EXISTS idx_customers_org_id ON staging.customers(org_id);

-- Summary: 2NF is achieved by removing partial dependencies. Now:
-- - product_name depends on product_id (stored in products table, not order_items)
-- - customer details depend on customer_id (stored in customers table, not orders)
-- - product_category depends on product_id (stored in products table)
-- - Every non-key column depends on the ENTIRE primary key