// Authentication endpoints use the tenant-aware API. Keep the fallback for
// environments that still define the shared API URL.
const AUTH_API_URL =
  import.meta.env.VITE_TENANT_API_URL || import.meta.env.VITE_API_URL;

type AuthResponse = {
  success: boolean;
  message?: string;
  user: AuthUser;
  tenant: AuthTenant;
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type AuthTenant = {
  id: string;
  name: string;
};

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (!AUTH_API_URL) {
    throw new Error("Set VITE_TENANT_API_URL to your TypeScript API URL.");
  }

  const response = await fetch(`${AUTH_API_URL}/auth${path}`, {
    ...options,
    // The API stores the session in an HTTP-only cookie rather than browser JS.
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "Authentication request failed.");
  }

  return data as T;
}

export function registerAccount(values: {
  name: string;
  businessName: string;
  email: string;
  password: string;
}) {
  return request<AuthResponse>("/register", {
    method: "POST",
    body: JSON.stringify(values),
  });
}

export function loginAccount(values: { email: string; password: string }) {
  return request<AuthResponse>("/login", {
    method: "POST",
    body: JSON.stringify(values),
  });
}

export function getCurrentUser() {
  return request<AuthResponse>("/me");
}

export function logoutAccount() {
  return request<{ success: boolean }>("/logout", { method: "POST" });
}
