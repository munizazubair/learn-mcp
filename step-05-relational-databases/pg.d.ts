// Type declarations for `pg` (node-postgres), covering the small part of the
// API this step uses. Written by hand instead of adding @types/pg so the step
// keeps its dependencies minimal; the shapes mirror the real library:
// `query()` resolves with `fields` (not `columns`) and a client is closed with
// `end()` (there is no `close()`).
declare module "pg" {
  export interface QueryResultField {
    name: string;
    dataTypeID?: number;
  }

  export interface QueryResult<R = any> {
    rows: R[];
    fields: QueryResultField[];
    rowCount: number | null;
    command: string;
  }

  export interface ClientConfig {
    connectionString?: string;
    [key: string]: unknown;
  }

  export class Client {
    constructor(config?: ClientConfig);
    connect(): Promise<void>;
    end(): Promise<void>;
    on(event: "error", listener: (err: Error) => void): this;
    query<R = any>(sql: string, values?: unknown[]): Promise<QueryResult<R>>;
  }
}
