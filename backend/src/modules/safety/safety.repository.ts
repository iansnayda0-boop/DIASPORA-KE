import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type {
  BlockedUserRow,
  BlockRow,
  ReportRow,
  MyReportRow,
} from './safety.types.js';

const NOT_READY = 'The safety tables are not set up on the server yet';

export function safetyError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage = 'The safety request could not be completed',
): AppError {
  return mapPhaseError(
    error,
    NOT_READY,
    new AppError(500, 'SAFETY_STORE_ERROR', fallbackMessage),
  );
}

async function callRpc<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  fallbackMessage: string,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw safetyError(error, fallbackMessage);
  return data as T;
}

export function blockUserRpc(
  client: SupabaseClient,
  blockedId: string,
  reason: string | null,
): Promise<BlockRow> {
  return callRpc<BlockRow>(
    client,
    'block_user',
    { p_blocked: blockedId, p_reason: reason },
    'The member could not be blocked',
  );
}

export function unblockUserRpc(client: SupabaseClient, userId: string): Promise<void> {
  return callRpc<void>(
    client,
    'unblock_user',
    { p_blocked: userId },
    'The member could not be unblocked',
  );
}

export function listBlockedRpc(
  client: SupabaseClient,
  limit: number,
  offset: number,
): Promise<BlockedUserRow[]> {
  return callRpc<BlockedUserRow[]>(
    client,
    'list_blocked_users',
    { p_limit: limit, p_offset: offset },
    'The blocked list could not be loaded',
  );
}

export function submitReportRpc(
  client: SupabaseClient,
  input: {
    targetType: string;
    targetId: string;
    reason: string;
    description: string | null;
  },
): Promise<ReportRow> {
  return callRpc<ReportRow>(
    client,
    'submit_report',
    {
      p_target_type: input.targetType,
      p_target_id: input.targetId,
      p_reason: input.reason,
      p_description: input.description,
    },
    'The report could not be submitted',
  );
}

export function myReportsRpc(
  client: SupabaseClient,
  limit: number,
  offset: number,
): Promise<MyReportRow[]> {
  return callRpc<MyReportRow[]>(
    client,
    'my_reports',
    { p_limit: limit, p_offset: offset },
    'Your reports could not be loaded',
  );
}

export async function signAvatars(
  client: SupabaseClient,
  paths: (string | null)[],
): Promise<Map<string, string>> {
  const { signPaths } = await import('../../utils/supabaseErrors.js');
  return signPaths(client, 'profile-avatars', paths);
}
