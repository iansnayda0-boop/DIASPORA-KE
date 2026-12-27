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

export function success<T>(data: T, message = 'Operation completed successfully'): ApiSuccess<T> {
  return { success: true, message, data };
}
