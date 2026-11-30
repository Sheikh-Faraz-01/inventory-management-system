import { useRef, useState } from "react";
import { uploadCSV } from "../services/api";
import type { ImportSession } from "../types/inventory";

interface CsvUploaderProps {
  onUploadSuccess: (session: ImportSession) => void;
}

export default function CsvUploader({
  onUploadSuccess,
}: CsvUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");

  const selectFile = (selectedFile?: File) => {
    setError("");

    if (!selectedFile) return;

    if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
      setError("Please select a CSV file.");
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

      onUploadSuccess(result.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <section className="upload-card">
      <h2>Import inventory</h2>
      <p className="muted">
        Upload a CSV file to preview and manage your inventory records.
      </p>

      <div
        className={`drop-zone ${isDragging ? "dragging" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          selectFile(event.dataTransfer.files[0]);
        }}
      >
        <div className="upload-icon">↑</div>
        <h3>Drag and drop your CSV file here</h3>
        <p className="muted">or</p>

        <button
          type="button"
          className="secondary-button"
          onClick={() => fileInputRef.current?.click()}
        >
          Browse files
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(event) => selectFile(event.target.files?.[0])}
        />

        <p className="file-hint">CSV files only · Maximum size 5 MB</p>
      </div>

      {file && (
        <div className="selected-file">
          <div>
            <strong>{file.name}</strong>
            <p className="muted">
              {(file.size / 1024).toFixed(1)} KB
            </p>
          </div>

          <button
            type="button"
            className="text-button"
            onClick={() => setFile(null)}
          >
            Remove
          </button>
        </div>
      )}

      {error && <p className="error-message">{error}</p>}

      <button
        type="button"
        className="primary-button upload-button"
        disabled={!file || isUploading}
        onClick={handleUpload}
      >
        {isUploading ? "Uploading..." : "Upload and preview"}
      </button>
    </section>
  );
}