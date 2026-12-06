/**
 * Tiny in-memory stand-in for the supabase-js calls the worker uses.
 * Supports select (with count/head), insert, update, upsert(+select), delete, filters
 * eq/neq/gte/in/not.in, order, maybeSingle, and storage download. Not a general mock.
 */
import { randomUUID } from "node:crypto";

type Row = Record<string, unknown>;

export class FakeSupabase {
  tables = new Map<string, Row[]>();
  files = new Map<string, Uint8Array>();

  rows(table: string): Row[] {
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }

  from(table: string) {
    return new Query(this, table);
  }

  /** Stub RPC results by function name (e.g. match_chunks). Calls are recorded. */
  rpcResults = new Map<string, (args: Record<string, unknown>) => unknown>();
  rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
  async rpc(fn: string, args: Record<string, unknown>) {
    this.rpcCalls.push({ fn, args });
    const handler = this.rpcResults.get(fn);
    if (!handler) return { data: null, error: { message: `no rpc ${fn}` } };
    return { data: handler(args), error: null };
  }

  deletedUsers: string[] = [];
  auth = {
    admin: {
      deleteUser: async (id: string) => {
        this.deletedUsers.push(id);
        return { data: {}, error: null };
      },
    },
  };

  storage = {
    from: (_bucket: string) => ({
      download: async (path: string) => {
        const bytes = this.files.get(path);
        if (!bytes) return { data: null, error: { message: "not found" } };
        return { data: new Blob([bytes]), error: null };
      },
      list: async (prefix: string, opts: { limit?: number; offset?: number } = {}) => {
        const names = [...this.files.keys()]
          .filter((k) => k.startsWith(prefix + "/"))
          .map((k) => k.slice(prefix.length + 1))
          .filter((n) => !n.includes("/"));
        const start = opts.offset ?? 0;
        return { data: names.slice(start, start + (opts.limit ?? 100)).map((name) => ({ name })), error: null };
      },
      remove: async (paths: string[]) => {
        for (const p of paths) this.files.delete(p);
        return { data: paths.map((name) => ({ name })), error: null };
      },
    }),
  };
}

type Filter = (r: Row) => boolean;
type Result = { data: unknown; error: null; count?: number };

class Query implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private op: "select" | "update" | "delete" | "upsert" | "insert" = "select";
  private patch: Row = {};
  private writeRows: Row[] = [];
  private conflictKeys: string[] = [];
  private returning = false;
  private countOnly = false;
  private orderBy: { col: string; asc: boolean } | null = null;

  constructor(
    private db: FakeSupabase,
    private table: string,
  ) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === "select") this.countOnly = !!opts?.head;
    else this.returning = true;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.writeRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  upsert(rows: Row | Row[], opts: { onConflict: string }) {
    this.op = "upsert";
    this.writeRows = Array.isArray(rows) ? rows : [rows];
    this.conflictKeys = opts.onConflict.split(",");
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }
  neq(col: string, val: unknown) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }
  gte(col: string, val: number) {
    this.filters.push((r) => (r[col] as number) >= val);
    return this;
  }
  in(col: string, vals: unknown[]) {
    this.filters.push((r) => vals.includes(r[col]));
    return this;
  }
  not(col: string, op: string, list: string) {
    if (op !== "in") throw new Error("fake supports not.in only");
    const vals = list.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, ""));
    this.filters.push((r) => !vals.includes(String(r[col])));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, asc: opts?.ascending !== false };
    return this;
  }
  async maybeSingle() {
    const { data } = this.run();
    return { data: (data as Row[] | null)?.[0] ?? null, error: null };
  }
  async single() {
    return this.maybeSingle();
  }

  private run(): Result {
    const all = this.db.rows(this.table);
    const match = (r: Row) => this.filters.every((f) => f(r));
    switch (this.op) {
      case "select": {
        let rows = all.filter(match).map((r) => ({ ...r }));
        if (this.orderBy) {
          const { col, asc } = this.orderBy;
          rows = rows.sort((a, b) => ((a[col] as number) < (b[col] as number) ? -1 : 1) * (asc ? 1 : -1));
        }
        return this.countOnly ? { data: null, error: null, count: rows.length } : { data: rows, error: null };
      }
      case "insert": {
        const inserted = this.writeRows.map((r) => ({ id: randomUUID(), ...r }));
        all.push(...inserted);
        return { data: this.returning ? inserted : null, error: null };
      }
      case "update":
        for (const r of all.filter(match)) Object.assign(r, this.patch);
        return { data: null, error: null };
      case "delete":
        this.db.tables.set(this.table, all.filter((r) => !match(r)));
        return { data: null, error: null };
      case "upsert": {
        const out: Row[] = [];
        for (const row of this.writeRows) {
          const existing = all.find((r) => this.conflictKeys.every((k) => r[k] === row[k]));
          if (existing) {
            Object.assign(existing, row);
            out.push({ ...existing });
          } else {
            const created = { id: randomUUID(), ...row };
            all.push(created);
            out.push({ ...created });
          }
        }
        return { data: this.returning ? out : null, error: null };
      }
    }
  }

  then<T1, T2>(
    onfulfilled?: ((v: Result) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((e: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}
