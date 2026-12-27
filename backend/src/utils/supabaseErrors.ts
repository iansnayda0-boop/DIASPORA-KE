import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from './AppError.js';

/**
 * Phase 4 error mapping. PostgREST and our SQL functions report problems in
 * three ways: a Postgres code, a PostgREST code, or an exception message that
 * we raised on purpose. The client never sees the raw text.
 */

const RPC_MESSAGES: Record<string, () => AppError> = {
  AUTH_REQUIRED: () => AppError.unauthorized(),
  FORBIDDEN: () => AppError.forbidden('You are not allowed to do this'),
  COMMUNITY_NOT_FOUND: () => AppError.notFound('That community was not found'),
  MEMBERSHIP_NOT_FOUND: () => AppError.notFound('That membership was not found'),
  NOT_A_MEMBER: () => AppError.badRequest('NOT_A_MEMBER', 'You are not an approved member of this community'),
  ALREADY_MEMBER: () =>
    AppError.conflict('ALREADY_MEMBER', 'You are already a member of this community'),
  ALREADY_REQUESTED: () =>
    AppError.conflict('ALREADY_REQUESTED', 'You already have a pending request for this community'),
  ALREADY_REVIEWED: () =>
    AppError.conflict('ALREADY_REVIEWED', 'That request has already been reviewed'),
  CANNOT_REVIEW_OWN: () =>
    AppError.forbidden('You cannot review your own membership request'),
  CANNOT_REMOVE_OWNER: () =>
    AppError.conflict(
      'CANNOT_REMOVE_OWNER',
      'The owner cannot be removed. Transfer ownership first.',
    ),
  CANNOT_CHANGE_OWNER: () =>
    AppError.conflict('CANNOT_CHANGE_OWNER', 'Only ownership transfer can change the owner'),
  CANNOT_CHANGE_OWN_ROLE: () =>
    AppError.conflict('CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own role'),
  OWNER_MUST_TRANSFER: () =>
    AppError.conflict('OWNER_MUST_TRANSFER', 'Transfer ownership before you leave the community'),
  NEW_OWNER_NOT_A_MEMBER: () =>
    AppError.badRequest('NEW_OWNER_NOT_A_MEMBER', 'The new owner must be an approved member'),
  ALREADY_OWNER: () => AppError.conflict('ALREADY_OWNER', 'You already own this community'),
  USE_TRANSFER: () =>
    AppError.badRequest('USE_TRANSFER', 'Use ownership transfer to make a member the owner'),
  USE_LEAVE: () => AppError.badRequest('USE_LEAVE', 'Use the leave action to remove yourself'),
  NO_PENDING_REQUEST: () =>
    AppError.notFound('There is no pending request to cancel'),
  INVALID_DECISION: () => AppError.badRequest('INVALID_DECISION', 'Choose approve or reject'),
  SLUG_TAKEN: () =>
    AppError.conflict('SLUG_TAKEN', 'A community with a similar name already exists'),
};

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
}

function messageCode(message: string | undefined): string | null {
  if (!message) return null;
  const firstLine = message.split('\n')[0]?.trim() ?? '';
  if (RPC_MESSAGES[firstLine]) return firstLine;
  // PostgREST can prefix the message with the SQLSTATE, for example
  // "P0001: ALREADY_MEMBER".
  const parts = firstLine.split(':');
  const last = parts[parts.length - 1]?.trim() ?? '';
  return RPC_MESSAGES[last] ? last : null;
}

export function mapPhaseError(
  error: SupabaseErrorLike | null,
  notReadyMessage: string,
  fallback: AppError,
): AppError {
  if (!error) return fallback;

  const named = messageCode(error.message);
  if (named) return RPC_MESSAGES[named]!();

  switch (error.code) {
    case '42501':
      return AppError.forbidden('You are not allowed to do this');
    case '23505': {
      if (error.message?.includes('communities_name_unique')) {
        return AppError.conflict(
          'COMMUNITY_NAME_TAKEN',
          'A community with this name already exists',
        );
      }
      return AppError.conflict('DUPLICATE_RECORD', 'This record already exists');
    }
    case '23514':
      return AppError.badRequest('INVALID_VALUE', 'One value in the request is not valid');
    case '23503':
      return AppError.badRequest('INVALID_REFERENCE', 'One selected value does not exist');
    case '22P02':
      return AppError.badRequest('INVALID_IDENTIFIER', 'One identifier is not valid');
    case '42P01':
    case 'PGRST205':
      return new AppError(503, 'DATABASE_NOT_READY', notReadyMessage);
    case 'P0001':
    case 'P0002':
      // An SQL function raised a message we did not list. Do not echo it.
      console.error('[communities] unlisted function error', { message: error.message });
      return fallback;
    default:
      if (error.message?.toLowerCase().includes('could not find the table')) {
        return new AppError(503, 'DATABASE_NOT_READY', notReadyMessage);
      }
      console.error('[phase 4] database error', {
        code: error.code,
        message: error.message,
        details: error.details,
      });
      return fallback;
  }
}

/**
 * Signs many private storage objects in one request. A failure never breaks a
 * page: the image is simply absent.
 */
export async function signPaths(
  client: SupabaseClient,
  bucket: string,
  paths: (string | null | undefined)[],
  ttlSeconds = 60 * 60,
): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  const urls = new Map<string, string>();
  if (unique.length === 0) return urls;

  try {
    const { data, error } = await client.storage.from(bucket).createSignedUrls(unique, ttlSeconds);
    if (error || !data) {
      console.error('[storage] could not sign objects', { bucket, message: error?.message });
      return urls;
    }
    for (const item of data) {
      if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
    }
  } catch (caught) {
    console.error('[storage] signing is not available', {
      bucket,
      message: caught instanceof Error ? caught.message : String(caught),
    });
  }
  return urls;
}
