
-- Migration number: 004
-- Final schema enhancements: validation constraints for the 3NF tables.
--
-- Migration 003 already creates all five normalized tables,
-- migrates the data, and drops staging.flat_sales.
-- Therefore, this migration must NOT recreate tables or migrate data.

-- Customers
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'customers_name_nonempty'
      AND conrelid = 'staging.customers'::regclass
  ) THEN
    ALTER TABLE staging.customers
      ADD CONSTRAINT customers_name_nonempty
      CHECK (char_length(name) > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'customers_email_nonempty'
      AND conrelid = 'staging.customers'::regclass
  ) THEN
    ALTER TABLE staging.customers
      ADD CONSTRAINT customers_email_nonempty
      CHECK (char_length(email) > 0);
  END IF;
END $$;

-- Categories
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'categories_name_nonempty'
      AND conrelid = 'staging.categories'::regclass
  ) THEN
    ALTER TABLE staging.categories
      ADD CONSTRAINT categories_name_nonempty
      CHECK (char_length(name) > 0);
  END IF;
END $$;

-- Products
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_name_nonempty'
      AND conrelid = 'staging.products'::regclass
  ) THEN
    ALTER TABLE staging.products
      ADD CONSTRAINT products_name_nonempty
      CHECK (char_length(name) > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_price_positive'
      AND conrelid = 'staging.products'::regclass
  ) THEN
    ALTER TABLE staging.products
      ADD CONSTRAINT products_price_positive
      CHECK (price > 0);
  END IF;
END $$;

-- Orders
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_order_id_nonempty'
      AND conrelid = 'staging.orders'::regclass
  ) THEN
    ALTER TABLE staging.orders
      ADD CONSTRAINT orders_order_id_nonempty
      CHECK (char_length(order_id) > 0);
  END IF;
END $$;

-- Order items
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'order_items_quantity_positive'
      AND conrelid = 'staging.order_items'::regclass
  ) THEN
    ALTER TABLE staging.order_items
      ADD CONSTRAINT order_items_quantity_positive
      CHECK (quantity > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'order_items_unit_price_positive'
      AND conrelid = 'staging.order_items'::regclass
  ) THEN
    ALTER TABLE staging.order_items
      ADD CONSTRAINT order_items_unit_price_positive
      CHECK (unit_price > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'order_items_id_nonempty'
      AND conrelid = 'staging.order_items'::regclass
  ) THEN
    ALTER TABLE staging.order_items
      ADD CONSTRAINT order_items_id_nonempty
      CHECK (char_length(order_item_id) > 0);
  END IF;
END $$;

-- Indexes are already created by migration 003.
-- No duplicate indexes are needed here.
