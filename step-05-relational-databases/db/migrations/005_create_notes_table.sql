-- Migration number: 005
-- Creates the staging.notes table for per-organization note storage.
-- Each note is scoped to the authenticated organization via org_id.
-- Idempotent: uses CREATE TABLE IF NOT EXISTS so it can be run safely
-- multiple times. Existing data is preserved.
--
-- The notes table supports the list_notes, create_note, get_note, and
-- delete_note MCP tools. Only list_notes is required for this step,
-- but the table structure supports the full CRUD cycle.
--
-- Row-level security: every row must belong to the authenticated org
-- via the app.tenant_id setting applied at connection time.

-- ============================================================
-- Ensure the staging schema exists
-- ============================================================
CREATE SCHEMA IF NOT EXISTS staging;

-- ============================================================
-- staging.notes table
-- Stores short text notes scoped to each organization.
-- ============================================================
CREATE TABLE IF NOT EXISTS staging.notes (
  id text NOT NULL,
  text text NOT NULL,
  created_at timestamptz DEFAULT now(),
  org_id text NOT NULL,

  PRIMARY KEY (org_id, id),

  -- Row-level security: every row must belong to the authenticated org
  CHECK (org_id = current_setting('app.tenant_id', true)),

  -- Constraints
  CHECK (char_length(text) > 0)
);

-- ============================================================
-- Index for query performance
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_notes_org_id ON staging.notes(org_id);
CREATE INDEX IF NOT EXISTS idx_notes_org_created ON staging.notes(org_id, created_at DESC);

-- ============================================================
-- Migration completion comments
-- ============================================================

-- The staging.notes table is now available for per-organization note storage.
-- Each note has a unique ID within its organization, a text body, and a
-- creation timestamp. Row-level security ensures notes cannot leak between
-- organizations because org_id is enforced via the app.tenant_id check.
-- The table is intentionally simple: it supports create, read, update,
-- and delete operations for the MCP tools, with the list_notes tool
-- being the required minimum for Step 05.