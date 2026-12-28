import { createUserClient } from '../../config/supabase.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './safety.repository.js';
import type {
  BlockedUserView,
  MyReportView,
  ReportRow,
} from './safety.types.js';
import type {
  BlockListQuery,
  BlockUserInput,
  MyReportsQuery,
  SubmitReportInput,
} from './safety.validation.js';

const DEFAULT_NAME = 'Diaspora member';

export async function blockUser(
  viewer: AuthenticatedUser,
  input: BlockUserInput,
): Promise<{ blockId: string; blockedId: string; blockedAt: string }> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.blockUserRpc(
    client,
    input.blockedId,
    input.reason ?? null,
  );
  return { blockId: row.id, blockedId: row.blocked_id, blockedAt: row.created_at };
}

export async function unblockUser(
  viewer: AuthenticatedUser,
  userId: string,
): Promise<{ blockedId: string }> {
  const client = createUserClient(viewer.accessToken);
  await repository.unblockUserRpc(client, userId);
  return { blockedId: userId };
}

export async function listBlockedUsers(
  viewer: AuthenticatedUser,
  query: BlockListQuery,
): Promise<{ items: BlockedUserView[]; pagination: { page: number; limit: number; hasMore: boolean } }> {
  const client = createUserClient(viewer.accessToken);
  const offset = (query.page - 1) * query.limit;
  const rows = await repository.listBlockedRpc(client, query.limit, offset);
  const avatars = await repository.signAvatars(
    client,
    rows.map((row) => row.avatar_path),
  );

  const items = rows.map((row) => ({
    userId: row.user_id,
    displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
    username: row.username,
    avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
    country: row.country,
    city: row.city,
    occupation: row.occupation,
    blockedAt: row.blocked_at,
  }));

  return {
    items,
    pagination: { page: query.page, limit: query.limit, hasMore: items.length === query.limit },
  };
}

function reportView(row: Pick<ReportRow, 'id' | 'target_type' | 'target_id' | 'reason' | 'description' | 'status' | 'created_at' | 'updated_at' | 'resolved_at'>) {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    reason: row.reason,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at,
  };
}

export async function submitReport(
  viewer: AuthenticatedUser,
  input: SubmitReportInput,
): Promise<ReturnType<typeof reportView>> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.submitReportRpc(client, {
    targetType: input.targetType,
    targetId: input.targetId,
    reason: input.reason,
    description: input.description ?? null,
  });
  return reportView(row);
}

export async function myReports(
  viewer: AuthenticatedUser,
  query: MyReportsQuery,
): Promise<{ items: MyReportView[]; pagination: { page: number; limit: number; hasMore: boolean } }> {
  const client = createUserClient(viewer.accessToken);
  const offset = (query.page - 1) * query.limit;
  const rows = await repository.myReportsRpc(client, query.limit, offset);

  // The database function already returns only permitted fields.
  const items: MyReportView[] = rows.map((row) => ({
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    reason: row.reason,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at,
  }));

  return {
    items,
    pagination: { page: query.page, limit: query.limit, hasMore: items.length === query.limit },
  };
}
