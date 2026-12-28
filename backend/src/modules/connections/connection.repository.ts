import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type {
  ConnectionRequestRow,
  ConnectionStatus,
} from './connection.types.js';

const NOT_READY = 'The connection tables are not set up on the server yet';

export function connectionError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage = 'The connection request could not be completed',
): AppError {
  return mapPhaseError(error, NOT_READY, new AppError(500, 'CONNECTION_STORE_ERROR', fallbackMessage));
}

async function callRpc<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  fallbackMessage: string,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw connectionError(error, fallbackMessage);
  return data as T;
}

export interface ListConnectionsRow {
  request_id: string;
  direction: 'INCOMING' | 'OUTGOING';
  status: ConnectionStatus;
  created_at: string;
  responded_at: string | null;
  accepted_at: string | null;
  other_user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
}

export interface ListSuggestionsRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  score: number;
  shared_interests: number | string;
  shared_communities: number | string;
}

export async function listConnections(
  client: SupabaseClient,
  box: 'all' | 'received' | 'sent',
  status: ConnectionStatus | undefined,
  search: string | undefined,
  page: number,
  limit: number,
): Promise<{ rows: ListConnectionsRow[]; total: number }> {
  const data = await callRpc<ListConnectionsRow[]>(
    client,
    'list_connections',
    {
      p_box: box,
      p_status: status ?? null,
      p_search: search ?? null,
      p_limit: limit,
      p_offset: (page - 1) * limit,
    },
    'The connection list could not be loaded',
  );
  const rows = data ?? [];
  // The function does not return a total; report hasMore via page size.
  return { rows, total: rows.length === limit ? page * limit + 1 : (page - 1) * limit + rows.length };
}

export async function listSuggestions(
  client: SupabaseClient,
  page: number,
  limit: number,
): Promise<{ rows: ListSuggestionsRow[]; total: number }> {
  const data = await callRpc<ListSuggestionsRow[]>(
    client,
    'list_connection_suggestions',
    { p_limit: limit, p_offset: (page - 1) * limit },
    'The suggested connections could not be loaded',
  );
  const rows = data ?? [];
  return { rows, total: rows.length === limit ? page * limit + 1 : (page - 1) * limit + rows.length };
}

export async function sendRequest(
  client: SupabaseClient,
  recipientId: string,
): Promise<ConnectionRequestRow> {
  return callRpc<ConnectionRequestRow>(
    client,
    'send_connection_request',
    { p_recipient: recipientId },
    'The connection request could not be sent',
  );
}

export async function acceptRequest(
  client: SupabaseClient,
  requestId: string,
): Promise<ConnectionRequestRow> {
  return callRpc<ConnectionRequestRow>(
    client,
    'accept_connection_request',
    { p_request: requestId },
    'The request could not be accepted',
  );
}

export async function rejectRequest(
  client: SupabaseClient,
  requestId: string,
): Promise<ConnectionRequestRow> {
  return callRpc<ConnectionRequestRow>(
    client,
    'reject_connection_request',
    { p_request: requestId },
    'The request could not be rejected',
  );
}

export async function cancelRequest(
  client: SupabaseClient,
  requestId: string,
): Promise<ConnectionRequestRow> {
  return callRpc<ConnectionRequestRow>(
    client,
    'cancel_connection_request',
    { p_request: requestId },
    'The request could not be cancelled',
  );
}

export async function removeConnection(
  client: SupabaseClient,
  requestId: string,
): Promise<ConnectionRequestRow> {
  return callRpc<ConnectionRequestRow>(
    client,
    'remove_connection',
    { p_request: requestId },
    'The connection could not be removed',
  );
}

export async function connectionWith(
  client: SupabaseClient,
  userId: string,
): Promise<{ request_id: string; status: ConnectionStatus; direction: string }[]> {
  const data = await callRpc<{ request_id: string; status: ConnectionStatus; direction: string }[]>(
    client,
    'connection_with',
    { p_user: userId },
    'The connection status could not be loaded',
  );
  return data ?? [];
}

export async function signAvatars(
  client: SupabaseClient,
  paths: (string | null)[],
): Promise<Map<string, string>> {
  const { signPaths } = await import('../../utils/supabaseErrors.js');
  return signPaths(client, 'profile-avatars', paths);
}
