// Vitest setup for Step 05 - Relational Databases
// Configures the test environment for PostgreSQL via Hyperdrive.
// 
// Note: Real PostgreSQL tests are run against a dedicated Neon test branch,
// not a mock. This setup file is referenced by vitest.config.ts.

// Import pg types and set up any global test utilities

// Configure the test to expect real database queries
// (Individual test files will use their own db connection setup)

// Global utility: delay function for polling
export const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Global utility: format SQL for readability in test output
export const formatSql = (sql: string, params?: any[]) => {
  if (params && params.length > 0) {
    return sql.replace(/:(\w+)/g, (match, key) => String(params[key]));
  }
  return sql;
};

// Ensure TypeScript strict mode is respected
// No 'any' types without explanation in test files

console.log("Step 05 Vitest setup loaded");