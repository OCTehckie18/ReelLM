/**
 * Tiny in-memory stand-in for the supabase-js calls the worker uses.
 * Supports: from().select().eq().in().not().maybeSingle(), update().eq(), upsert(), delete().eq().not(),
 * and storage.from().download(). Enough for processor tests; not a general mock.
 */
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

  storage = {
    from: (_bucket: string) => ({
      download: async (path: string) => {
        const bytes = this.files.get(path);
        if (!bytes) return { data: null, error: { message: "not found" } };
        return { data: new Blob([bytes]), error: null };
      },
    }),
  };
}

type Filter = (r: Row) => boolean;

class Query implements PromiseLike<{ data: unknown; error: null }> {
  private filters: Filter[] = [];
  private op: "select" | "update" | "delete" | "upsert" = "select";
  private patch: Row = {};
  private upsertRows: Row[] = [];
  private conflictKeys: string[] = [];

  constructor(
    private db: FakeSupabase,
    private table: string,
  ) {}

  select(_cols?: string) {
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
    this.upsertRows = Array.isArray(rows) ? rows : [rows];
    this.conflictKeys = opts.onConflict.split(",");
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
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
  async maybeSingle() {
    const rows = this.run() as Row[];
    return { data: rows[0] ?? null, error: null };
  }

  private run(): unknown {
    const all = this.db.rows(this.table);
    const match = (r: Row) => this.filters.every((f) => f(r));
    switch (this.op) {
      case "select":
        return all.filter(match).map((r) => ({ ...r }));
      case "update":
        for (const r of all.filter(match)) Object.assign(r, this.patch);
        return null;
      case "delete": {
        const keep = all.filter((r) => !match(r));
        this.db.tables.set(this.table, keep);
        return null;
      }
      case "upsert":
        for (const row of this.upsertRows) {
          const existing = all.find((r) => this.conflictKeys.every((k) => r[k] === row[k]));
          if (existing) Object.assign(existing, row);
          else all.push({ ...row });
        }
        return null;
    }
  }

  then<T1, T2>(
    onfulfilled?: ((v: { data: unknown; error: null }) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((e: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve({ data: this.run(), error: null as null }).then(onfulfilled, onrejected);
  }
}
