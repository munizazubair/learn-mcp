-- Migration number: 001
-- Creates the flat sales spreadsheet in staging schema (1NF starting point)
-- Deliberately contains duplicated information to demonstrate normalization anomalies

-- Create the staging schema
CREATE SCHEMA IF NOT EXISTS staging;

-- Create the flat_sales table with ~1 year of realistic sales data
-- This table intentionally repeats customer and product information across order lines
CREATE TABLE staging.flat_sales (
  order_id text NOT NULL,
  order_date date NOT NULL,
  customer_id text NOT NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  customer_city text NOT NULL,
  product_id text NOT NULL,
  product_name text NOT NULL,
  product_category text NOT NULL,
  product_price numeric NOT NULL,
  quantity integer NOT NULL,
  order_total numeric NOT NULL,
  org_id text NOT NULL,

  -- Composite primary key with org_id for multi-tenant isolation
  PRIMARY KEY (org_id, order_id, product_id),

  -- Org_id enforcement for tenant isolation
  CHECK (org_id = current_setting('app.tenant_id', true))
);

-- Comment: This flat design demonstrates the three normal form anomalies:
-- 1. Update anomaly: Same customer (customer_id) appears with different cities across rows.
--    Updating one row's city leaves other rows stale.
-- 2. Insert anomaly: Cannot insert a new order for a customer not yet in the system
--    without duplicating customer info, and cannot add a new product without an existing order.
-- 3. Delete anomaly: Deleting the last order for a customer also deletes their
--     customer city/email information because it's stored only on order lines.

-- Sample data will be inserted by the seed script (006_seed_demo.sql)
-- The table contains approximately one year of sales data (365 days)
-- with realistic order patterns for a distributorship retailer.

-- Deliberate data anomalies included:
-- - Multiple products in single cell (a few rows have product_name like "Widget, Gadget")
-- - Same customer_id with different customer_city values across rows
-- - Customer information repeated on every order line
-- - Product information repeated across orders