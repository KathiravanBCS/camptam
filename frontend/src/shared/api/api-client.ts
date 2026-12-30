import { useAuthStore } from '@/shared/api/authStore';

// Used when VITE_API_BASE_URL is not set: the API running on this computer.
const DEFAULT_API_BASE_URL = 'http://localhost:8050/api';

// Endpoints start with "/", so the base URL must not end with one.
export const apiBaseUrl = (
  import.meta.env.VITE_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL
).replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(`Request failed with status ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export function getErrorMessage(error: unknown) {
  if (error instanceof TypeError) {
    return 'We could not reach the server. Please check your connection and try again.';
  }

  if (
    error instanceof ApiError &&
    error.status < 500 &&
    typeof error.body === 'object' &&
    error.body !== null
  ) {
    const message = 'message' in error.body ? error.body.message : undefined;

    if (typeof message === 'string') {
      return message;
    }

    if (Array.isArray(message) && typeof message[0] === 'string') {
      return message[0];
    }
  }

  return 'Something went wrong. Please try again.';
}

type RequestOptions = Omit<RequestInit, 'method' | 'body'>;

/** A file the server sent (an export): its bytes and the name it suggested. */
export interface DownloadedFile {
  blob: Blob;
  fileName: string | null;
}

async function readResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }

  const contentType = response.headers.get('Content-Type') ?? '';
  return contentType.includes('json') ? response.json() : response.text();
}

async function readDownload(response: Response): Promise<DownloadedFile> {
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? null;

  return { blob: await response.blob(), fileName };
}

async function request<TResponse>(
  method: string,
  endpoint: string,
  body?: unknown,
  options: RequestOptions = {},
  // How a successful response is read; an error is always read as JSON or text.
  readSuccess: (response: Response) => Promise<unknown> = readResponseBody,
): Promise<TResponse> {
  const headers = new Headers(options.headers);
  const { accessToken, clearSession } = useAuthStore.getState();

  // FormData (file uploads) is sent as-is: the browser adds the multipart Content-Type and boundary.
  const isFormData = body instanceof FormData;

  if (body !== undefined && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${apiBaseUrl}${endpoint}`, {
    ...options,
    method,
    headers,
    body: body === undefined || isFormData ? (body as FormData | undefined) : JSON.stringify(body),
  });
  const responseBody = response.ok ? await readSuccess(response) : await readResponseBody(response);

  if (!response.ok) {
    // Only end the session that sent this request. A request still in flight with a token that
    // has since been replaced (for example right after a password change, which revokes the old
    // token) must not sign out the new session.
    if (
      response.status === 401 &&
      accessToken &&
      useAuthStore.getState().accessToken === accessToken
    ) {
      clearSession();
    }

    throw new ApiError(response.status, responseBody);
  }

  return responseBody as TResponse;
}

export const apiClient = {
  get: <TResponse>(endpoint: string, options?: RequestOptions) =>
    request<TResponse>('GET', endpoint, undefined, options),
  /** A file download (with the sign-in header, which a plain link cannot send). */
  getFile: (endpoint: string, options?: RequestOptions) =>
    request<DownloadedFile>('GET', endpoint, undefined, options, readDownload),
  post: <TResponse>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<TResponse>('POST', endpoint, body, options),
  put: <TResponse>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<TResponse>('PUT', endpoint, body, options),
  patch: <TResponse>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<TResponse>('PATCH', endpoint, body, options),
  delete: <TResponse>(endpoint: string, options?: RequestOptions) =>
    request<TResponse>('DELETE', endpoint, undefined, options),
};
