const API_URL = import.meta.env.VITE_TENANT_API_URL;

export type ApiError = Error & { data?: unknown; status?: number };

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (!API_URL) {
    throw new Error("Set VITE_TENANT_API_URL to your TypeScript API URL.");
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      // Let the browser set the multipart boundary for FormData uploads.
      ...(options.body && !(options.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error((data as { message?: string }).message || "The request could not be completed.") as ApiError;
    error.data = data;
    error.status = response.status;
    throw error;
  }

  return data as T;
}

export type ImportSessionView = {
  id: string;
  fileName: string;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  importedRows?: number;
  failedRows?: number;
  createdAt: string;
};

export type ImportRowView = {
  id: string;
  rowNumber: number;
  sku: string | null;
  barcode: string | null;
  name: string | null;
  data: Record<string, unknown>;
  fieldErrors: Record<string, string[]> | null;
  status: string;
};

export type ImportPage = {
  rows: ImportRowView[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

export function uploadImportFile(file: File) {
  const body = new FormData();
  body.append("file", file);

  return request<{
    success: boolean;
    message: string;
    import: ImportSessionView;
    lookups: { missingCategories: string[]; missingUnits: string[] };
  }>("/imports", { method: "POST", body });
}

export function getImportSession(id: string) {
  return request<{ success: boolean; import: ImportSessionView }>(`/imports/${id}`);
}

export function deleteImportSession(id: string) {
  return request<{ success: boolean; message: string }>(`/imports/${id}`, {
    method: "DELETE",
  });
}

export function getMissingImportLookups(id: string) {
  return request<{
    success: boolean;
    missingCategories: string[];
    missingUnits: string[];
  }>(`/imports/${id}/missing-lookups`);
}

export function resolveImportLookups(id: string) {
  return request<{
    success: boolean;
    message: string;
    created: { categories: number; units: number };
  }>(`/imports/${id}/resolve-lookups`, {
    method: "POST",
    body: JSON.stringify({ createMissing: true }),
  });
}

export function validateImport(id: string) {
  return request<{
    success: boolean;
    message: string;
    import: ImportSessionView;
  }>(`/imports/${id}/validate`, { method: "POST" });
}

export function getImportRows(
  id: string,
  params: {
    page: number;
    pageSize: number;
    status: string;
    search: string;
  },
) {
  const query = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
    status: params.status,
    ...(params.search ? { search: params.search } : {}),
  });

  return request<{ success: boolean } & ImportPage>(
    `/imports/${id}/rows?${query}`,
  );
}

export type ImportRowSaveResult = {
  success: boolean;
  message: string;
  row: ImportRowView | null;
  import: ImportSessionView;
};

export function updateImportRow(
  id: string,
  rowId: string,
  data: Record<string, unknown>,
) {
  return request<ImportRowSaveResult>(`/imports/${id}/rows/${rowId}`, {
    method: "PATCH",
    body: JSON.stringify({ data }),
  });
}

export function importRows(id: string) {
  return request<{
    success: boolean;
    message: string;
    import: ImportSessionView;
    remainingValidRows: number;
  }>(`/imports/${id}/import`, { method: "POST" });
}

export function commitImport(id: string) {
  return request<{
    success: boolean;
    message: string;
    import: ImportSessionView;
    remainingValidRows: number;
  }>(`/imports/${id}/commit`, { method: "POST" });
}
