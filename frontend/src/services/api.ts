const API_URL = import.meta.env.VITE_API_URL;

export async function uploadCSV(file: File) {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_URL}/imports`, {
    method: "POST",
    body: formData,
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "CSV upload failed");
  }

  return result;
}


export async function updateImportRecords(
  importId: string,
  records: {
    rowId: string;
    fields: Record<string, string>;
  }[]
) {
  const response = await fetch(
    `${API_URL}/imports/${importId}/records`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ records }),
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Failed to save changes");
  }

  return result;
}


export async function validateImportSession(importId: string) {
  const response = await fetch(
    `${API_URL}/imports/${importId}/validate`,
    {
      method: "POST",
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Validation failed");
  }

  return result;
}

export const getImportSummary = async (importId: string) => {
  const response = await fetch(
    `${API_URL}/imports/${importId}/summary`
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Failed to get import summary.");
  }

  return data;
};

export const finalizeImport = async (importId: string) => {
  const response = await fetch(
    `${API_URL}/imports/${importId}/finalize`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ confirm: true }),
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Failed to finalize import.");
  }

  return data;
};


export const getInventory = async () => {
  const response = await fetch(`${API_URL}/inventory`);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Failed to fetch inventory.");
  }

  return data;
};

export const updateInventory = async (
  id: string,
  updates: Record<string, unknown>
) => {
  const response = await fetch(`${API_URL}/inventory/${id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(updates),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Failed to update inventory.");
  }

  return data;
};

export const cancelImport = async (importId: string) => {
  const response = await fetch(`${API_URL}/imports/${importId}`, { method: "DELETE" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Failed to cancel import.");
  return data;
};
