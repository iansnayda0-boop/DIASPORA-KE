import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './connection.repository.js';
import {
  triggerConnectionAccepted,
  triggerConnectionRequested,
} from '../notifications/services/notificationTriggers.service.js';
import type {
  ConnectionPage,
  ConnectionStatus,
  ConnectionStatusView,
  ConnectionSummary,
  SuggestionPage,
} from './connection.types.js';
import type {
  ConnectionListQuery,
  ConnectionSuggestionsQuery,
  SendConnectionRequestInput,
} from './connection.validation.js';

const DEFAULT_NAME = 'Diaspora member';

function pageOf<T>(items: T[], page: number, limit: number, total: number) {
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

// ------------------------------------------------------------------ reads

export async function listConnections(
  viewer: AuthenticatedUser,
  query: ConnectionListQuery,
): Promise<ConnectionPage> {
  const client = createUserClient(viewer.accessToken);
  const result = await repository.listConnections(
    client,
    query.box,
    query.status,
    query.q,
    query.page,
    query.limit,
  );

  const avatars = await repository.signAvatars(
    client,
    result.rows.map((row) => row.avatar_path),
  );

  const items: ConnectionSummary[] = result.rows.map((row) => ({
    requestId: row.request_id,
    direction: row.direction,
    status: row.status,
    createdAt: row.created_at,
    respondedAt: row.responded_at,
    acceptedAt: row.accepted_at,
    other: {
      userId: row.other_user_id,
      displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
      username: row.username,
      avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
      country: row.country,
      city: row.city,
      occupation: row.occupation,
    },
  }));

  return pageOf(items, query.page, query.limit, result.total);
}

export async function listSuggestions(
  viewer: AuthenticatedUser,
  query: ConnectionSuggestionsQuery,
): Promise<SuggestionPage> {
  const client = createUserClient(viewer.accessToken);
  const result = await repository.listSuggestions(client, query.page, query.limit);

  const avatars = await repository.signAvatars(
    client,
    result.rows.map((row) => row.avatar_path),
  );

  const items = result.rows.map((row) => {
    const sharedInterests = Number(row.shared_interests);
    const sharedCommunities = Number(row.shared_communities);
    const reasons: string[] = [];
    if (sharedInterests > 0) {
      reasons.push(
        sharedInterests === 1
          ? 'Because you share an interest'
          : `Because you share ${sharedInterests} interests`,
      );
    }
    if (sharedCommunities > 0) {
      reasons.push(
        sharedCommunities === 1
          ? 'Because you share a community'
          : `Because you share ${sharedCommunities} communities`,
      );
    }
    return {
      userId: row.user_id,
      displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
      username: row.username,
      avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
      country: row.country,
      city: row.city,
      occupation: row.occupation,
      score: Number(row.score),
      sharedInterests,
      sharedCommunities,
      reasons,
    };
  });

  return pageOf(items, query.page, query.limit, result.total);
}

export async function connectionStatus(
  viewer: AuthenticatedUser,
  userId: string,
): Promise<ConnectionStatusView> {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.connectionWith(client, userId);
  const row = rows[0];
  return {
    requestId: row?.request_id ?? null,
    status: (row?.status as ConnectionStatus) ?? null,
    direction: (row?.direction as 'INCOMING' | 'OUTGOING') ?? null,
  };
}

// ------------------------------------------------------------- mutations

export async function sendRequest(
  viewer: AuthenticatedUser,
  input: SendConnectionRequestInput,
): Promise<{ requestId: string; status: ConnectionStatus }> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.sendRequest(client, input.recipientId);
  await triggerConnectionRequested({
    requestId: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
  });
  return { requestId: row.id, status: row.status };
}

export async function acceptRequest(
  viewer: AuthenticatedUser,
  requestId: string,
): Promise<{ requestId: string; status: ConnectionStatus }> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.acceptRequest(client, requestId);
  await triggerConnectionAccepted({
    requestId: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
  });
  return { requestId: row.id, status: row.status };
}

export async function rejectRequest(
  viewer: AuthenticatedUser,
  requestId: string,
): Promise<{ requestId: string; status: ConnectionStatus }> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.rejectRequest(client, requestId);
  return { requestId: row.id, status: row.status };
}

export async function cancelRequest(
  viewer: AuthenticatedUser,
  requestId: string,
): Promise<{ requestId: string; status: ConnectionStatus }> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.cancelRequest(client, requestId);
  return { requestId: row.id, status: row.status };
}

export async function removeConnection(
  viewer: AuthenticatedUser,
  requestId: string,
): Promise<{ requestId: string; status: ConnectionStatus }> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.removeConnection(client, requestId);
  return { requestId: row.id, status: row.status };
}
