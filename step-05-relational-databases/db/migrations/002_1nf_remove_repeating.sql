
-- Migration number: 002
-- First Normal Form (1NF)
-- Ensure each row contains one atomic product name.

-- Reject non-atomic product names instead of inventing product IDs
-- or duplicating quantities and revenue.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM staging.flat_sales
    WHERE product_name LIKE '%,%'
  ) THEN
    RAISE EXCEPTION
      '1NF migration failed: flat_sales contains comma-separated product names. Seed individual product rows with their correct quantities and prices first.';
  END IF;
END $$;

-- Enforce atomic product names going forward.
ALTER TABLE staging.flat_sales
  DROP CONSTRAINT IF EXISTS chk_single_product_name;

ALTER TABLE staging.flat_sales
  ADD CONSTRAINT chk_single_product_name
  CHECK (product_name !~ ',');
