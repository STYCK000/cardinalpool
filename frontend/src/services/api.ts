import { isDemoMode } from '../config/demoFlag';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Array<{ field?: string; message?: string }>;

  constructor(
    message: string,
    status: number,
    code = 'REQUEST_FAILED',
    details?: Array<{ field?: string; message?: string }>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: ((err: ApiError) => void) | null = null;

export function registerUnauthorizedHandler(handler: ((err: ApiError) => void) | null): void {
  unauthorizedHandler = handler;
}

export function triggerUnauthorized(message = 'Session expired. Please sign in again.'): void {
  unauthorizedHandler?.(new ApiError(message, 401, 'UNAUTHORIZED'));
}

export function getAuthToken(): string | null {
  return localStorage.getItem('cardiride_token');
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem('cardiride_token', token);
  } else {
    localStorage.removeItem('cardiride_token');
  }
}

const PUBLIC_AUTH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/verify-otp',
  '/auth/verify-email',
  '/auth/resend-verification',
  '/auth/skip-verification',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (isDemoMode()) {
    const { handleDemoApiRequest } = await import('./demoEngine');
    return handleDemoApiRequest<T>(path, options);
  }

  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      'Unable to reach CardiRide right now. Check your internet connection and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const details = Array.isArray(data.details) ? data.details : undefined;
    const detailMsg = details?.[0]?.message;
    const message =
      (data.message === 'Invalid request payload.' && detailMsg) ||
      data.message ||
      detailMsg ||
      `Request failed (${res.status})`;

    const err = new ApiError(message, res.status, data.error || 'REQUEST_FAILED', details);
    const cleanPath = path.split('?')[0];
    if (res.status === 401 && !PUBLIC_AUTH_PATHS.has(cleanPath)) {
      unauthorizedHandler?.(err);
    }
    throw err;
  }

  return data as T;
}
