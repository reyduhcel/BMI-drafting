const baseUrl = import.meta.env.VITE_BACKEND_URL || "";

interface ApiErrorPayload {
  error: { message: string; code?: string; nextAvailable?: { date: string; hour: number } | null; conflictingHours?: number[] };
}

export class ApiConflictError extends Error {
  nextAvailable: { date: string; hour: number } | null;
  conflictingHours: number[];
  code: string | undefined;
  constructor(
    message: string,
    nextAvailable: { date: string; hour: number } | null,
    conflictingHours: number[] = [],
    code?: string
  ) {
    super(message);
    this.name = "ApiConflictError";
    this.nextAvailable = nextAvailable;
    this.conflictingHours = conflictingHours;
    this.code = code;
  }
}

export class ApiError extends Error {
  status: number;
  data?: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

const request = async <T>(url: string, options: RequestInit = {}): Promise<T> => {
  const headers: Record<string, string> = {};

  if (options.body) {
    headers["Content-Type"] = "application/json";
  }

  const extraHeaders = options.headers as Record<string, string> | undefined;
  if (extraHeaders) {
    Object.assign(headers, extraHeaders);
  }

  const response = await fetch(`${baseUrl}${url}`, {
    ...options,
    credentials: "include",
    headers,
  });

  const json = await response.json().catch(() => null);

  if (response.status === 409) {
    const errData = json as ApiErrorPayload;
    throw new ApiConflictError(
      errData?.error?.message || "Conflict",
      errData?.error?.nextAvailable ?? null,
      errData?.error?.conflictingHours ?? [],
      errData?.error?.code
    );
  }

  if (!response.ok) {
    const errData = json as ApiErrorPayload;
    throw new ApiError(
      errData?.error?.message || `Request failed: ${response.status}`,
      response.status,
      json
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  if (json !== null && "data" in (json as object)) {
    return (json as { data: T }).data;
  }

  return json as T;
};

export const api = {
  get: <T>(url: string, headers?: Record<string, string>) =>
    request<T>(url, { method: "GET", headers }),
  post: <T>(url: string, body: unknown, headers?: Record<string, string>) =>
    request<T>(url, { method: "POST", body: JSON.stringify(body), headers }),
  put: <T>(url: string, body: unknown, headers?: Record<string, string>) =>
    request<T>(url, { method: "PUT", body: JSON.stringify(body), headers }),
  patch: <T>(url: string, body: unknown, headers?: Record<string, string>) =>
    request<T>(url, { method: "PATCH", body: JSON.stringify(body), headers }),
  delete: <T>(url: string, headers?: Record<string, string>) =>
    request<T>(url, { method: "DELETE", headers }),
  raw: async (url: string, options: RequestInit = {}) =>
    fetch(`${baseUrl}${url}`, { ...options, credentials: "include" }),
};
