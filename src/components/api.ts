/** A refusal from the server, with its code and details. */
export class ApiError extends Error {
  constructor(message: string, public code = "", public details: Record<string, any> = {}) {
    super(message);
  }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error?.message ?? "Something went wrong. Please try again.", data.error?.code, data.error);
  return data as T;
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
