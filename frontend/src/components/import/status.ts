export type RowFilter = "ALL" | "VALID" | "NEEDS_FIXING" | "IMPORTED";

export type StatusTone = "default" | "success" | "warning" | "danger" | "muted";

const NEEDS_FIXING_STATUSES = ["INVALID", "DUPLICATE", "FAILED"];

export function rowMatchesFilter(status: string, filter: RowFilter) {
  if (filter === "ALL") return true;
  if (filter === "VALID") return status === "VALID";
  if (filter === "IMPORTED") return status === "IMPORTED";
  return NEEDS_FIXING_STATUSES.includes(status);
}

export function statusLabel(status: string) {
  switch (status) {
    case "VALID":
      return "Ready";
    case "INVALID":
      return "Needs fixing";
    case "DUPLICATE":
      return "Duplicate SKU";
    case "IMPORTED":
      return "Imported";
    case "FAILED":
      return "Import failed";
    case "PENDING":
      return "Not checked";
    default:
      return status;
  }
}

export function statusTone(status: string): StatusTone {
  switch (status) {
    case "VALID":
      return "success";
    case "IMPORTED":
      return "success";
    case "INVALID":
      return "danger";
    case "DUPLICATE":
      return "warning";
    case "FAILED":
      return "danger";
    default:
      return "muted";
  }
}

export const fieldLabels: Record<string, string> = {
  sku: "SKU",
  name: "Product name",
  barcode: "Barcode",
  brand: "Brand",
  description: "Description",
  category: "Category",
  unit: "Unit",
  costPrice: "Cost price",
  sellingPrice: "Selling price",
  quantity: "Quantity",
  commit: "Import",
};

export function countFieldIssues(fieldErrors: Record<string, string[]> | null | undefined) {
  if (!fieldErrors) return 0;
  return Object.values(fieldErrors).reduce((total, messages) => total + messages.length, 0);
}
