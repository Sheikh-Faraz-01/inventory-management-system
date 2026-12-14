const API_URL = import.meta.env.VITE_TENANT_API_URL;

type ApiResult<T> = T & { success: boolean; message?: string };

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
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "The request could not be completed.");
  }

  return data as T;
}

export type CatalogCategory = { id: string; name: string };
export type CatalogUnit = { id: string; name: string; symbol: string | null };

export type CatalogProduct = {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  categoryId: string;
  unitId: string;
  costPrice: string;
  sellingPrice: string;
  quantity: number;
  createdAt: string;
  updatedAt: string;
  category: CatalogCategory;
  unit: CatalogUnit;
};

export type ProductInput = {
  sku: string;
  barcode?: string;
  name: string;
  description?: string;
  categoryId: string;
  unitId: string;
  costPrice: string;
  sellingPrice: string;
  quantity: number;
};

export function getCategories() {
  return request<ApiResult<{ categories: CatalogCategory[] }>>("/categories");
}

export function createCategory(name: string) {
  return request<ApiResult<{ category: CatalogCategory }>>("/categories", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function updateCategory(id: string, name: string) {
  return request<ApiResult<{ category: CatalogCategory }>>(
    `/categories/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ name }),
    },
  );
}

export function deleteCategory(id: string) {
  return request<ApiResult<{ message: string }>>(
    `/categories/${id}`,
    { method: "DELETE" },
  );
}

export function getUnits() {
  return request<ApiResult<{ units: CatalogUnit[] }>>("/units");
}

export function createUnit(name: string, symbol: string) {
  return request<ApiResult<{ unit: CatalogUnit }>>("/units", {
    method: "POST",
    body: JSON.stringify({ name, symbol }),
  });
}

export function updateUnit(id: string, name: string, symbol: string) {
  return request<ApiResult<{ unit: CatalogUnit }>>(`/units/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name, symbol }),
  });
}

export function deleteUnit(id: string) {
  return request<ApiResult<{ message: string }>>(
    `/units/${id}`,
    { method: "DELETE" },
  );
}

export function getProducts(params: {
  page: number;
  pageSize: number;
  search: string;
}) {
  const query = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
    ...(params.search ? { search: params.search } : {}),
  });

  return request<
    ApiResult<{
      products: CatalogProduct[];
      pagination: {
        page: number;
        pageSize: number;
        total: number;
        totalPages: number;
      };
    }>
  >(`/products?${query.toString()}`);
}

export function createProduct(values: ProductInput) {
  return request<ApiResult<{ product: CatalogProduct }>>("/products", {
    method: "POST",
    body: JSON.stringify(values),
  });
}

export function updateProduct(id: string, values: Partial<ProductInput>) {
  return request<ApiResult<{ product: CatalogProduct }>>(
    `/products/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(values),
    },
  );
}

export function deleteProduct(id: string) {
  return request<ApiResult<{ message: string }>>(
    `/products/${id}`,
    { method: "DELETE" },
  );
}

export type ProductDraftInput = Omit<Partial<ProductInput>, "quantity"> & { quantity?: number | null };

export type ProductDraft = {
  id: string;
  data: ProductDraftInput;
  createdAt: string;
  updatedAt: string;
};

export function getProductDrafts() {
  return request<ApiResult<{ drafts: ProductDraft[] }>>("/product-drafts");
}

export function createProductDraft() {
  return request<ApiResult<{ draft: ProductDraft }>>("/product-drafts", {
    method: "POST",
  });
}

export function updateProductDraft(id: string, data: ProductDraftInput) {
  return request<ApiResult<{ draft: ProductDraft }>>(`/product-drafts/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ data }),
  });
}

export function deleteProductDraft(id: string) {
  return request<ApiResult<{ message: string }>>(`/product-drafts/${id}`, {
    method: "DELETE",
  });
}

export function finalizeProductDraft(id: string) {
  return request<ApiResult<{ product: CatalogProduct }>>(`/product-drafts/${id}/finalize`, {
    method: "POST",
  });
}
