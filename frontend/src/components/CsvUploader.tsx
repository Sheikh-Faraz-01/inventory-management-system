import { useRef, useState } from "react";

import type { ImportSession } from "../types/inventory";
import { cancelImport, uploadCSV } from "../services/api";

import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Card, CardContent, } from "./ui/card";

import { useToast } from "./ui/toaster";

interface CsvUploaderProps { 
  onUploadSuccess: (session: ImportSession) => void; 
};

export default function CsvUploader({ onUploadSuccess }: CsvUploaderProps) {

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const [previewSession, setPreviewSession] = useState<ImportSession | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const { toast } = useToast();

  const selectFile = (selectedFile?: File) => {
    setError("");
    if (!selectedFile) return;
    if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
      setError("Please choose a CSV file.");
      toast({ title: "Unsupported file type", description: "Only .csv files can be uploaded.", variant: "error" });
      return;
    }
    if (selectedFile.size > 5 * 1024 * 1024) {
      setError("This file exceeds the 5 MB upload limit.");
      toast({ title: "File is too large", description: "Choose a CSV file smaller than 5 MB.", variant: "error" });
      return;
    }
    setFile(selectedFile);
  };

  const handleUpload = async () => {
    if (!file) return;
    
    try {
      setIsUploading(true);
      setError("");

      const result = await uploadCSV(file);
      setPreviewSession(result.data);

      toast({ 
        title: "CSV uploaded", 
        description: "Review the imported rows before opening the editor.", 
        variant: "success" 
      });

    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      setError(message);
      
      toast({ 
        title: "Upload failed", 
        description: message, 
        variant: "error" 
      });

    } finally { 
      setIsUploading(false); 
    }

  };

  const handleCancelImport = async () => {
    if (!previewSession) return;
    
    try {
      setIsCancelling(true);
      
      await cancelImport(previewSession.importId);
      setPreviewSession(null);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";

      toast({ 
        title: "Import cancelled", 
        description: "The staged session was discarded.", 
        variant: "success" 
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not cancel import.";
      setError(message);

      toast({ 
        title: "Cancellation failed", 
        description: message, 
        variant: "error" 
      });

    } finally { 
      setIsCancelling(false); 
    }
  };

  if (previewSession) {
    const columns = previewSession.headers;
    
    const requiredFields = ["sku", "productName", "category", "costPrice", "sellingPrice", "quantity", "warehouse", "status"] as const;
    
    const previewIssues = previewSession.records.flatMap((row, index) => {
    const issues = row.validationErrors.map((issue) => `Row ${index + 1}: ${issue.message}`);

      requiredFields.forEach((field) => { if (!String(row[field] ?? "").trim()) issues.push(`Row ${index + 1}: ${field} is required`); });
      (["costPrice", "sellingPrice"] as const).forEach((field) => { const value = String(row[field] ?? "").trim(); if (value && (!Number.isFinite(Number(value)) || Number(value) < 0)) issues.push(`Row ${index + 1}: ${field} must be a non-negative number`); });
      
      const quantity = String(row.quantity ?? "").trim();

      if (quantity && (!Number.isInteger(Number(quantity)) || Number(quantity) < 0)) issues.push(`Row ${index + 1}: quantity must be a non-negative whole number`);
      if (row.status && !["Active", "Inactive"].includes(row.status)) issues.push(`Row ${index + 1}: status must be Active or Inactive`);
      
      return issues;
    });

    const issueCount = previewIssues.length;

    return <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Badge variant="default">Step 02 · Preview</Badge>
        <h2 className="mt-3 text-xl font-semibold text-slate-950">Review imported data</h2>
        <p className="mt-1 text-sm text-slate-500">
          {previewSession.fileName} · {previewSession.totalRecords.toLocaleString()} records detected
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4 shadow-none">
          <p className="text-xs text-slate-500">Records detected</p>
          <strong className="mt-1 block text-2xl">{previewSession.totalRecords}</strong>
        </Card>
        
        <Card className="p-4 shadow-none">
          <p className="text-xs text-slate-500">Columns mapped</p>
          <strong className="mt-1 block text-2xl">{columns.length}</strong>
        </Card>
        
        <Card className="p-4 shadow-none">
          <p className="text-xs text-slate-500">Preliminary issues</p>
          <strong className={`mt-1 block text-2xl ${issueCount ? "text-red-600" : "text-emerald-700"}`}>{issueCount}</strong>
        </Card>  
      </div>

      {issueCount > 0 && 
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Potential data issues detected</p>
          <ul className="mt-2 list-inside list-disc space-y-1 text-amber-800">
            {previewIssues.slice(0, 6).map((issue, index) => <li key={index}>{issue}</li>)}
          </ul>
          
          {issueCount > 6 && 
            <p className="mt-2 text-xs">And {issueCount - 6} more issues. Continue to the spreadsheet to correct them.</p>
          }
        </div>
      }

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="max-w-full overflow-x-auto">
          
          <table className="w-full min-w-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                {columns.map((column) => <th key={column} className="border-b px-3 py-2.5">{column}</th>)}
              </tr>
            </thead>
            
            <tbody>
              {previewSession.records.slice(0, 8).map((record) => <tr key={record.rowId} className="border-b last:border-0">
                {columns.map((column) => 
                  <td key={column} className="max-w-56 truncate px-3 py-2">
                    {String(record[column as keyof typeof record] ?? "—")}
                  </td>)}
                </tr>)}
            </tbody>
          </table>

        </div>
      </div>
      
      <p className="text-xs text-slate-400">Showing the first {Math.min(8, previewSession.records.length)} rows. Imported data remains staged and is not yet saved to inventory.</p>
      
      <div className="flex flex-wrap justify-end gap-2">
        <Button 
          variant="outline" 
          disabled={isCancelling} 
          onClick={handleCancelImport}
        >
          {isCancelling ? "Cancelling…" : "Cancel import"}
        </Button>
        <Button 
          onClick={() => onUploadSuccess(previewSession)}
        >
          Continue to spreadsheet →
        </Button>
      </div>

    </div>;
  }

  return (
    <div className="mx-auto max-w-3xl">
      
      <div className="mb-6">
        <Badge variant="default">Step 01 · Upload</Badge>
        <h2 className="mt-3 text-xl font-semibold tracking-tight text-slate-950">Import your inventory</h2>
        <p className="mt-1 text-sm leading-6 text-slate-500">Add a CSV file to stage your products, check the data, and prepare it for import.</p>
      </div>

      <Card className="border-dashed shadow-none">
        <CardContent className="p-4 sm:p-7">
          <div
            role="button" tabIndex={0}
            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") fileInputRef.current?.click(); }}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => { event.preventDefault(); setIsDragging(false); selectFile(event.dataTransfer.files[0]); }}
            className={`flex min-h-64 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-5 py-10 text-center transition ${isDragging ? "border-blue-400 bg-blue-50" : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"}`}
          >
            <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-white text-slate-700 shadow-sm ring-1 ring-slate-200">
              <svg viewBox="0 0 24 24" fill="none" className="size-6" stroke="currentColor" strokeWidth="1.7"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 16.5v2A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <p className="text-sm font-semibold text-slate-800">Drag and drop your CSV here</p>
            <p className="mt-1 text-sm text-slate-500">or browse files from your computer</p>
            <Button 
              type="button" 
              variant="outline" 
              size="sm" 
              className="mt-5" 
              onClick={(event) => { event.stopPropagation(); fileInputRef.current?.click(); }}
            >
              Browse files
            </Button>
            <p className="mt-4 text-xs text-slate-400">CSV format · Maximum file size 5 MB</p>
          </div>

          <input 
            ref={fileInputRef} 
            type="file" 
            accept=".csv,text/csv" 
            hidden onChange={(event) => selectFile(event.target.files?.[0])} 
          />
          {file && (
            <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <svg 
                    viewBox="0 0 24 24" 
                    fill="none" 
                    className="size-5" 
                    stroke="currentColor" 
                    strokeWidth="1.7"
                  >
                    <path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z"/>
                    <path d="M14 3.75v4h4M8 13h8M8 16h8" strokeLinecap="round"/>
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{file.name}</p>
                  <p className="text-xs text-slate-500">{(file.size / 1024).toFixed(1)} KB</p>
                </div>
              </div>
              <Button 
                type="button" 
                variant="ghost" 
                size="sm" 
                className="text-red-600 hover:bg-red-50 hover:text-red-700" 
                onClick={() => { setFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
              >
                Remove file
              </Button>
            </div>
          )}

          {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
          <Button 
            type="button" 
            className="mt-5 w-full" 
            disabled={!file || isUploading} 
            onClick={handleUpload}
          >
            {isUploading ? "Uploading your file…" : "Upload and preview"}
            {!isUploading && <span aria-hidden="true">→</span>}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
