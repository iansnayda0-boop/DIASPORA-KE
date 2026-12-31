import type { ApiResponse, HealthData } from '../types/api';
import { apiConfig } from './config';
import { isSupabaseConfigured, supabase } from './supabase';

export const API_URL = apiConfig.url;

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  /** Send the Supabase access token. Required for protected endpoints. */
  auth?: boolean;
}

/**
 * How long a request may take before it is treated as a network failure.
 * Without this, a stalled server leaves the form spinning for ever.
 */
const REQUEST_TIMEOUT_MS = 20_000;

async function authorizationHeader(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * Single place for HTTP calls. Every response uses the shared envelope, so
 * callers get typed data or a typed ApiError, never a raw fetch response.
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, auth = false } = options;

  if (!apiConfig.configured) {
    throw new ApiError(
      0,
      'CONFIGURATION_ERROR',
      apiConfig.error ?? 'The backend API address is not configured in this build.',
    );
  }

  // Stop the request after the timeout, or when the caller aborts.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener('abort', forwardAbort);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(auth ? await authorizationHeader() : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(
        0,
        'TIMEOUT',
        'The server took too long to answer. Please try again.',
      );
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    if (response.status === 401) {
      throw new ApiError(response.status, 'UNAUTHORIZED', 'Please log in again to continue.');
    }
    if (response.status === 403) {
      throw new ApiError(response.status, 'FORBIDDEN', 'You are not allowed to do this.');
    }
    if (response.status === 404) {
      throw new ApiError(response.status, 'NOT_FOUND', 'The requested resource was not found.');
    }
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new ApiError(
        response.status,
        'SERVICE_UNAVAILABLE',
        'The server is temporarily unavailable. Please try again.',
      );
    }
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'The server sent an unreadable response.');
  }

  if (!payload.success) {
    throw new ApiError(response.status, payload.code, payload.message, payload.details);
  }
  return payload.data;
}

export function getHealth(signal?: AbortSignal): Promise<HealthData> {
  return apiRequest<HealthData>('/health', { signal });
}
