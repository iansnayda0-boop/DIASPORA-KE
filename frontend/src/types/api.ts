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

export type HealthCheckState =
  | 'operational'
  | 'degraded'
  | 'unavailable'
  | 'not_configured';

export type HealthOverallStatus =
  | 'operational'
  | 'partially_operational'
  | 'degraded'
  | 'unavailable'
  | 'configuration_error';

export interface HealthCheck {
  state: HealthCheckState;
  /** HTTP status returned by the probed service, when a response was received. */
  httpStatus?: number | null;
  latencyMs?: number | null;
}

export interface HealthData {
  /** Legacy field: the API process answered the request. */
  status: string;
  /** Real state of the backend and its required services. */
  overallStatus: HealthOverallStatus;
  overallMessage: string;
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  checks: {
    api: HealthCheck;
    database: HealthCheck;
    auth: HealthCheck;
    storage: HealthCheck;
    email: HealthCheck;
  };
  integrations: {
    supabase: boolean;
    resend: boolean;
  };
}
