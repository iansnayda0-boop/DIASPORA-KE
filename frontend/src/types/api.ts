/**
 * Shared API response types. These mirror backend/src/utils/apiResponse.ts.
 * Keep both files in step when the contract changes.
 */
export interface ApiSuccess<T> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorBody {
  success: false;
  message: string;
  code: string;
  details?: unknown;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiErrorBody;

export interface HealthData {
  status: string;
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  integrations: {
    supabase: boolean;
    resend: boolean;
  };
}
