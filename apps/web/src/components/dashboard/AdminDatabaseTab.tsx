import { useEffect, useMemo, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/Card";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../../providers/ToastProvider";
import {
  deleteDbRow,
  fetchDbRow,
  fetchDbRows,
  fetchDbTables,
  updateDbRow,
  type DbRow,
  type DbTable,
} from "../../lib/adminApi";
import { queryKeys } from "../../lib/queryKeys";
import { cn } from "../../lib/cn";

const PAGE_SIZES = [10, 25, 50, 100].map((n) => ({
  value: String(n),
  label: `${n} rows`,
}));

const show = (v: unknown): string =>
  v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);

/** Text for the edit box: JSON for objects, the plain value otherwise. */
const toEdit = (v: unknown): string =>
  v == null
    ? ""
    : typeof v === "object"
      ? JSON.stringify(v, null, 2)
      : String(v);

function keyOf(t: DbTable, r: DbRow): DbRow | null {
  const pk = t.columns.filter((c) => c.primaryKey);
  return pk.length
    ? Object.fromEntries(pk.map((c) => [c.name, r[c.name]]))
    : null;
}

/** One row in full, with edit and delete. */
function RowDetail({
  table,
  rowKey,
  authHeaders,
  onClose,
  onChanged,
}: {
  table: DbTable;
  rowKey: DbRow;
  authHeaders: (opts?: {
    interactive?: boolean;
  }) => Promise<Record<string, string>>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const q = useQuery({
    queryKey: ["admin", "db-row", table.name, JSON.stringify(rowKey)],
    queryFn: async () =>
      fetchDbRow(await authHeaders({ interactive: false }), table.name, rowKey),
  });
  const [draft, setDraft] = useState<Record<string, string | null>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    setDraft({});
    setConfirmDelete(false);
  }, [table.name, JSON.stringify(rowKey)]);

  const save = useMutation({
    mutationFn: async () =>
      updateDbRow(await authHeaders(), table.name, rowKey, draft),
    onSuccess: () => {
      toast.success(
        "Row saved. The old values are in Actions → Recent commands.",
      );
      setDraft({});
      void q.refetch();
      onChanged();
    },
    onError: (e) => toast.error((e as Error).message, "Not saved"),
  });
  const del = useMutation({
    mutationFn: async () =>
      deleteDbRow(await authHeaders(), table.name, rowKey),
    onSuccess: () => {
      toast.success("Row deleted. A copy is in Actions → Recent commands.");
      onChanged();
      onClose();
    },
    onError: (e) => toast.error((e as Error).message, "Not deleted"),
  });

  const changed = Object.keys(draft).length;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="font-mono text-[13px]">
          {table.name} · {Object.values(rowKey).map(show).join(" / ")}
        </CardTitle>
        <button
          type="button"
          className="text-[12px] text-fg-soft hover:text-fg"
          onClick={onClose}
        >
          Close
        </button>
      </CardHeader>
      <CardContent className="space-y-3">
        {!q.data ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <>
            <div className="space-y-2">
              {table.columns.map((c) => {
                const original = q.data.row[c.name];
                const editing = c.name in draft;
                const locked = c.primaryKey || c.type.startsWith("vector");
                const multiline =
                  typeof original === "object" && original !== null;
                return (
                  <label key={c.name} className="block space-y-1">
                    <span className="flex items-center gap-2 text-[12px]">
                      <span className="font-mono text-fg">{c.name}</span>
                      <span className="text-fg-disabled">
                        {c.type}
                        {c.primaryKey ? " · key" : ""}
                        {c.nullable ? "" : " · required"}
                      </span>
                      {editing && (
                        <Badge
                          tone="warning"
                          className="normal-case tracking-normal"
                        >
                          changed
                        </Badge>
                      )}
                      {editing && c.nullable && (
                        <button
                          type="button"
                          className="text-[11px] text-fg-soft hover:text-fg"
                          onClick={() =>
                            setDraft((d) => ({ ...d, [c.name]: null }))
                          }
                        >
                          set empty
                        </button>
                      )}
                    </span>
                    {locked ? (
                      <div className="break-all rounded-[8px] bg-surface-sunken px-3 py-2 font-mono text-[12px] text-fg-soft">
                        {c.type.startsWith("vector")
                          ? "<vector>"
                          : show(original)}
                      </div>
                    ) : multiline || String(original ?? "").length > 80 ? (
                      <textarea
                        className="min-h-[90px] w-full rounded-[8px] border border-border bg-surface-sunken px-3 py-2 font-mono text-[12px] text-fg"
                        value={
                          editing ? (draft[c.name] ?? "") : toEdit(original)
                        }
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, [c.name]: e.target.value }))
                        }
                      />
                    ) : (
                      <Input
                        className="font-mono text-[12px]"
                        value={
                          editing ? (draft[c.name] ?? "") : toEdit(original)
                        }
                        placeholder={original == null ? "empty" : undefined}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, [c.name]: e.target.value }))
                        }
                      />
                    )}
                  </label>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Button
                size="sm"
                disabled={!changed || save.isPending}
                onClick={() => save.mutate()}
              >
                {save.isPending
                  ? "Saving…"
                  : changed
                    ? `Save ${changed} change${changed > 1 ? "s" : ""}`
                    : "Save"}
              </Button>
              {changed > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setDraft({})}>
                  Undo edits
                </Button>
              )}
              <span className="flex-1" />
              {confirmDelete ? (
                <>
                  <span className="text-[12px] text-fg-danger">
                    Delete this row from the live database?
                  </span>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={del.isPending}
                    onClick={() => del.mutate()}
                  >
                    {del.isPending ? "Deleting…" : "Yes, delete"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete row
                </Button>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Browse every app table page by page; open a row to edit or delete it. */
export function AdminDatabaseTab({
  userId,
  authHeaders,
}: {
  userId: string;
  authHeaders: (opts?: {
    interactive?: boolean;
  }) => Promise<Record<string, string>>;
}) {
  const qc = useQueryClient();
  const tablesQ = useQuery({
    queryKey: [...queryKeys.admin.all, "db-tables", userId.toLowerCase()],
    queryFn: async () =>
      fetchDbTables(await authHeaders({ interactive: false })),
    staleTime: 60_000,
  });
  const [table, setTable] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<string | undefined>();
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [open, setOpen] = useState<DbRow | null>(null);

  const tables = tablesQ.data?.tables ?? [];
  const current = tables.find((t) => t.name === table) ?? tables[0];
  useEffect(() => {
    setPage(1);
    setOpen(null);
    setSort(undefined);
    setDir("desc");
  }, [current?.name]);
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const rowsKey = [
    ...queryKeys.admin.all,
    "db-rows",
    current?.name,
    page,
    pageSize,
    q,
    sort,
    dir,
  ];
  const rowsQ = useQuery({
    queryKey: rowsKey,
    queryFn: async () =>
      fetchDbRows(await authHeaders({ interactive: false }), {
        table: current!.name,
        page,
        pageSize,
        q,
        sort,
        dir,
      }),
    enabled: Boolean(current),
    placeholderData: keepPreviousData,
  });
  const pages = rowsQ.data
    ? Math.max(1, Math.ceil(rowsQ.data.total / rowsQ.data.pageSize))
    : 1;
  const options = useMemo(
    () =>
      tables.map((t) => ({
        value: t.name,
        label: `${t.name} (~${t.rows.toLocaleString()})`,
      })),
    [tables],
  );

  if (tablesQ.isError)
    return (
      <Card>
        <CardContent className="py-6 text-sm text-fg-danger">
          Could not load tables: {(tablesQ.error as Error).message}
        </CardContent>
      </Card>
    );
  if (!current) return <Skeleton className="h-64 w-full rounded-[10px]" />;

  const toggleSort = (col: string) => {
    if ((rowsQ.data?.sort ?? sort) === col)
      setDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSort(col);
      setDir("desc");
    }
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-64 space-y-1 text-[12px] text-fg-soft">
          <span>Table</span>
          <Select
            aria-label="Table"
            value={current.name}
            options={options}
            onChange={setTable}
          />
        </label>
        <label className="w-64 space-y-1 text-[12px] text-fg-soft">
          <span>Search in rows</span>
          <Input
            value={search}
            placeholder="any text, id, address…"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="w-32 space-y-1 text-[12px] text-fg-soft">
          <span>Page size</span>
          <Select
            aria-label="Page size"
            value={String(pageSize)}
            options={PAGE_SIZES}
            onChange={(v) => {
              setPageSize(Number(v));
              setPage(1);
            }}
          />
        </label>
        <span className="pb-2 text-[12px] text-fg-disabled">
          {rowsQ.data
            ? `${rowsQ.data.total.toLocaleString()} rows${q ? " match" : ""}`
            : ""}
          {!current.columns.some((c) => c.primaryKey) &&
            " · no primary key: read only"}
        </span>
      </div>

      <div
        className={cn(
          "grid gap-4",
          open && "xl:grid-cols-[minmax(0,1fr)_420px]",
        )}
      >
        <Card>
          <CardContent className="overflow-x-auto p-0">
            {!rowsQ.data ? (
              <Skeleton className="m-4 h-48" />
            ) : (
              <table
                className={cn(
                  "w-full text-left text-[12px]",
                  rowsQ.isFetching && "opacity-60",
                )}
              >
                <thead>
                  <tr className="border-b border-border">
                    {current.columns.map((c) => (
                      <th
                        key={c.name}
                        className="whitespace-nowrap px-3 py-2 font-medium text-fg-soft"
                      >
                        <button
                          type="button"
                          className="hover:text-fg"
                          title={`${c.type}. Click to sort.`}
                          onClick={() => toggleSort(c.name)}
                        >
                          {c.name}
                          {c.primaryKey ? " 🔑" : ""}
                          {rowsQ.data.sort === c.name
                            ? rowsQ.data.dir === "desc"
                              ? " ↓"
                              : " ↑"
                            : ""}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rowsQ.data.rows.length === 0 && (
                    <tr>
                      <td
                        className="px-3 py-6 text-fg-disabled"
                        colSpan={current.columns.length}
                      >
                        No rows.
                      </td>
                    </tr>
                  )}
                  {rowsQ.data.rows.map((r, i) => {
                    const key = keyOf(current, r);
                    const selected =
                      open &&
                      key &&
                      JSON.stringify(key) === JSON.stringify(open);
                    return (
                      <tr
                        key={key ? JSON.stringify(key) : i}
                        className={cn(
                          "border-t border-border align-top",
                          key && "cursor-pointer hover:bg-surface-sunken",
                          selected && "bg-surface-sunken",
                        )}
                        onClick={() => key && setOpen(key)}
                      >
                        {current.columns.map((c) => (
                          <td
                            key={c.name}
                            className="max-w-[260px] truncate px-3 py-1.5 font-mono text-fg-soft"
                            title={show(r[c.name])}
                          >
                            {r[c.name] == null ? (
                              <span className="text-fg-disabled">null</span>
                            ) : (
                              show(r[c.name])
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
          <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-[12px] text-fg-soft">
            <span>
              Page {page} of {pages.toLocaleString()}
            </span>
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                disabled={page <= 1}
                onClick={() => setPage(1)}
              >
                First
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={page >= pages}
                onClick={() => setPage(pages)}
              >
                Last
              </Button>
            </div>
          </div>
        </Card>
        {open && (
          <RowDetail
            table={current}
            rowKey={open}
            authHeaders={authHeaders}
            onClose={() => setOpen(null)}
            onChanged={() =>
              void qc.invalidateQueries({
                queryKey: [...queryKeys.admin.all, "db-rows", current.name],
              })
            }
          />
        )}
      </div>
    </div>
  );
}
