import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { useToast } from "./ui/toaster";
import { getImportRows, uploadImportFile, updateImportRow, validateImport, commitImport, type ImportRowView, type ImportSessionView } from "../services/imports";

const statuses = ["ALL", "VALID", "INVALID", "DUPLICATE", "IMPORTED", "FAILED"] as const;
const statusVariant = (status: string) => status === "VALID" || status === "IMPORTED" ? "success" as const : status === "INVALID" || status === "DUPLICATE" || status === "FAILED" ? "danger" as const : "muted" as const;

export default function ImportReview() {
  const [session, setSession] = useState<ImportSessionView | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<ImportRowView[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [draftData, setDraftData] = useState<Record<string, unknown>>({});
  const [savingRow, setSavingRow] = useState(false);
  const [committing, setCommitting] = useState(false);
  const { toast } = useToast();

  const loadRows = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const result = await getImportRows(id, { page, pageSize, status, search });
      setRows(result.rows);
      setTotal(result.pagination.total);
      setTotalPages(Math.max(1, result.pagination.totalPages));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load import rows.";
      setError(message);
      toast({ title: "Could not load rows", description: message, variant: "error" });
    } finally { setLoading(false); }
  }, [page, pageSize, status, search, toast]);

  useEffect(() => { if (session) void loadRows(session.id); }, [session, loadRows]);

  async function handleUpload() {
    if (!file) return;

    setUploading(true);
    setError("");

    try {
      const result = await uploadImportFile(file);

      setSession(result.import);
      toast({
        title: "File staged",
        description: result.message,
        variant: "success",
      });

      setValidating(true);

      const validated = await validateImport(result.import.id);
      setSession(validated.import);

      toast({
        title: "Validation complete",
        description: validated.message,
        variant: "success",
      });

      setPage(1);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed.";
      setError(message);
      toast({
        title: "Import failed",
        description: message,
        variant: "error",
      });
    } finally {
      setUploading(false);
      setValidating(false);
    }
  }

  async function rerunValidation() {
    if (!session) return;
    setValidating(true);
    try {
      const result = await validateImport(session.id);
      setSession(result.import);
      await loadRows(session.id);
      toast({ title: "Validation complete", description: result.message, variant: "success" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Validation failed.";
      setError(message);
      toast({ title: "Validation failed", description: message, variant: "error" });
    } finally { setValidating(false); }
  }

  async function handleCommit() {
    if (!session) return;
    setCommitting(true);
    setError("");
    try {
      const result = await commitImport(session.id);
      setSession(result.import);
      setPage(1);
      setStatus("ALL");
      await loadRows(session.id);
      toast({
        title: result.import.status === "COMMITTED" ? "Import completed" : "Import partially completed",
        description: result.message,
        variant: result.import.status === "COMMITTED" ? "success" : "error",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not commit this import.";
      setError(message);
      toast({ title: "Import could not be committed", description: message, variant: "error" });
    } finally {
      setCommitting(false);
    }
  }

  function startEditing(row: ImportRowView) {
    setEditingRowId(row.id);
    setDraftData({ ...row.data });
    setError("");
  }

  function cancelEditing() {
    setEditingRowId(null);
    setDraftData({});
  }

  async function saveRow(rowId: string) {
    if (!session) return;
    setSavingRow(true);
    setError("");
    try {
      const result = await updateImportRow(session.id, rowId, draftData);
      setRows((current) => current.map((row) => row.id === rowId ? result.row : row));
      setSession((current) => current ? {
        ...current,
        status: "UPLOADED",
        validRows: 0,
        invalidRows: 0,
        duplicateRows: 0,
      } : current);
      cancelEditing();
      toast({
        title: "Row changes saved",
        description: "Revalidate the import to refresh row statuses and errors.",
        variant: "success",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save row changes.";
      setError(message);
      toast({ title: "Could not save row", description: message, variant: "error" });
    } finally {
      setSavingRow(false);
    }
  }

  function resetImport() {
    setSession(null); setFile(null); setRows([]); setPage(1); setStatus("ALL"); setSearch(""); setError(""); cancelEditing();
  }

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    if (selected && !/\.(csv|xlsx)$/i.test(selected.name)) {
      setError("Choose a .csv or .xlsx file.");
      setFile(null);
      return;
    }
    if (selected && selected.size > 50 * 1024 * 1024) {
      setError("File size must not exceed 50 MB.");
      setFile(null);
      return;
    }
    setError(""); setFile(selected);
  };

  if (!session) return <section className="mx-auto max-w-3xl space-y-5">
    <div><Badge variant="default">Import · Step 1</Badge><h2 className="mt-3 text-xl font-semibold text-slate-950">Upload product spreadsheet</h2><p className="mt-1 text-sm text-slate-500">Upload CSV or XLSX. The server parses and stages rows without loading the whole file into the browser.</p></div>
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 sm:p-9">
      <label className="block text-sm font-medium text-slate-700">Choose CSV or Excel file<input className="mt-3 block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white" type="file" accept=".csv,.xlsx" onChange={chooseFile}/></label>
      {file && <p className="mt-3 text-sm text-slate-600">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
      <p className="mt-3 text-xs text-slate-400">Maximum size: 50 MB</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <Button className="mt-5 w-full" disabled={!file || uploading} onClick={handleUpload}>{uploading ? validating ? "Validating rows…" : "Uploading and staging…" : "Upload and validate"}</Button>
    </div>
  </section>;

  return <section className="space-y-5">
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
      <div><Badge variant="default">Import · Step 2</Badge><h2 className="mt-2 text-xl font-semibold text-slate-950">Review imported rows</h2><p className="mt-1 text-sm text-slate-500">{session.fileName} · {session.totalRows.toLocaleString()} rows staged</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={resetImport}>Start another import</Button><Button variant="outline" disabled={validating || committing || savingRow || session.status === "COMMITTED"} onClick={rerunValidation}>{validating ? "Validating…" : "Revalidate"}</Button><Button disabled={validating || committing || savingRow || session.status === "COMMITTED" || session.validRows === 0 || !["READY_FOR_REVIEW", "PARTIALLY_COMMITTED"].includes(session.status)} onClick={() => void handleCommit()}>{committing ? "Committing…" : session.status === "PARTIALLY_COMMITTED" ? "Retry failed rows" : "Import valid rows"}</Button></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-500">Total rows</p><strong className="mt-1 block text-2xl">{session.totalRows}</strong></div>
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4"><p className="text-xs text-emerald-700">Valid</p><strong className="mt-1 block text-2xl text-emerald-700">{session.validRows}</strong></div>
      <div className="rounded-xl border border-red-200 bg-red-50/50 p-4"><p className="text-xs text-red-700">Invalid</p><strong className="mt-1 block text-2xl text-red-700">{session.invalidRows}</strong></div>
      <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4"><p className="text-xs text-amber-700">Duplicates</p><strong className="mt-1 block text-2xl text-amber-700">{session.duplicateRows}</strong></div>
    </div>
    {(session.importedRows !== undefined || session.failedRows !== undefined) && <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4"><p className="text-xs text-emerald-700">Imported</p><strong className="mt-1 block text-2xl text-emerald-700">{session.importedRows ?? 0}</strong></div>
      <div className="rounded-xl border border-red-200 bg-red-50/50 p-4"><p className="text-xs text-red-700">Commit failures</p><strong className="mt-1 block text-2xl text-red-700">{session.failedRows ?? 0}</strong></div>
    </div>}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <Input className="sm:max-w-sm" placeholder="Search SKU or product name…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}/>
      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">{statuses.map((item) => <button key={item} onClick={() => { setStatus(item); setPage(1); }} className={`rounded-md px-3 py-2 text-xs font-medium ${status === item ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{item === "ALL" ? "All rows" : item === "FAILED" ? "Commit failed" : item[0] + item.slice(1).toLowerCase()}</button>)}</div>
    </div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>{["Row","SKU","Product","Barcode","Brand","Description","Category","Unit","Cost","Selling","Quantity","Status","Issues","Actions"].map((heading) => <th key={heading} className="border-b border-slate-200 px-3 py-3 font-semibold">{heading}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((row) => {
            const data = row.data ?? {};
            const isEditing = editingRowId === row.id;
            const matchingKey = (...aliases: string[]) => Object.keys(data).find((key) =>
              aliases.includes(key.toLowerCase().replace(/[^a-z0-9]/g, ""))
            ) ?? aliases[0];
            const value = (...keys: string[]) => {
              const key = matchingKey(...keys);
              const current = isEditing ? draftData[key] : data[key];
              return current == null || current === "" ? "—" : String(current);
            };
            const editable = (...aliases: string[]) => {
              const key = matchingKey(...aliases);
              return <Input
                className="h-8 min-w-24 px-2 text-xs"
                value={String(draftData[key] ?? "")}
                onChange={(event) => setDraftData((current) => ({ ...current, [key]: event.target.value }))}
                aria-label={aliases[0]}
              />;
            };
            const errors = row.fieldErrors ? Object.entries(row.fieldErrors).flatMap(([field, messages]) => messages.map((message) => `${field}: ${message}`)) : [];
            return <tr key={row.id} className="align-top hover:bg-slate-50/70">
              <td className="px-3 py-3 tabular-nums text-slate-500">{row.rowNumber}</td>
              <td className="px-3 py-3 font-mono text-xs">{isEditing ? editable("sku","productsku","itemsku","code","productcode") : row.sku ?? "—"}</td>
              <td className="px-3 py-3 font-medium">{isEditing ? editable("name","productname","itemname","title") : row.name ?? "—"}</td>
              <td className="px-3 py-3">{isEditing ? editable("barcode","ean","upc","gtin") : row.barcode ?? "—"}</td>
              <td className="px-3 py-3">{isEditing ? editable("brand","brandname") : value("brand","brandname")}</td>
              <td className="px-3 py-3">{isEditing ? editable("description","productdescription") : value("description","productdescription")}</td>
              <td className="px-3 py-3">{isEditing ? editable("category","categoryname","productcategory") : value("category","categoryname","productcategory")}</td>
              <td className="px-3 py-3">{isEditing ? editable("unit","unitname","uom") : value("unit","unitname","uom")}</td>
              <td className="px-3 py-3 tabular-nums">{isEditing ? editable("costprice","cost","purchaseprice","buyingprice") : value("costprice","cost","purchaseprice","buyingprice")}</td>
              <td className="px-3 py-3 tabular-nums">{isEditing ? editable("sellingprice","saleprice","retailprice","price") : value("sellingprice","saleprice","retailprice","price")}</td>
              <td className="px-3 py-3 tabular-nums">{isEditing ? editable("quantity","qty","stock","openingstock") : value("quantity","qty","stock","openingstock")}</td>
              <td className="px-3 py-3"><Badge variant={statusVariant(row.status)}>{row.status}</Badge></td>
              <td className="max-w-64 px-3 py-3 text-xs text-red-700">{errors.length ? errors.join(" · ") : "—"}</td>
              <td className="px-3 py-3">
                <div className="flex gap-1">
                  {isEditing ? <>
                    <Button size="sm" disabled={savingRow} onClick={() => void saveRow(row.id)}>{savingRow ? "Saving…" : "Save"}</Button>
                    <Button size="sm" variant="outline" disabled={savingRow} onClick={cancelEditing}>Cancel</Button>
                  </> : <Button size="sm" variant="outline" disabled={Boolean(editingRowId) || row.status === "IMPORTED" || validating} onClick={() => startEditing(row)}>Edit</Button>}
                </div>
              </td>
            </tr>;
          })}
          {!loading && rows.length === 0 && <tr><td colSpan={14} className="px-4 py-12 text-center text-slate-500">No rows match these filters.</td></tr>}
          {loading && <tr><td colSpan={14} className="px-4 py-12 text-center text-slate-500">Loading rows…</td></tr>}
        </tbody>
      </table></div>
      <div className="flex flex-col justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center"><p className="text-xs text-slate-500">Showing {rows.length} of {total.toLocaleString()} rows · Page {page} of {totalPages}</p><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>
    </div>
    <p className="text-xs text-slate-400">Edit a row, save your corrections, then revalidate the import to refresh its status and field errors. Imported rows cannot be edited.</p>
  </section>;
}
