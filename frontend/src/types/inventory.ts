export interface ValidationError {
  field: string;
  message: string;
}

export interface InventoryRecord {
  _id?: string;
  rowId: string;
  sku: string;
  productName: string;
  category: string;
  brand: string;
  costPrice: string;
  sellingPrice: string;
  quantity: string;
  warehouse: string;
  supplier: string;
  status: string;
  action: "new" | "unchanged" | "modified" | "deleted";
  validationErrors: ValidationError[];
}

export interface ImportSession {
  importId: string;
  fileName: string;
  headers: string[];
  totalRecords: number;
  records: InventoryRecord[];
}