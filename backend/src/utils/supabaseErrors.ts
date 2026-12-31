import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from './AppError.js';

/**
 * Phase 4 and Phase 5 error mapping. PostgREST and our SQL functions report
 * problems in three ways: a Postgres code, a PostgREST code, or an exception
 * message that we raised on purpose. The client never sees the raw text.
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
  INVITE_ONLY: () =>
    AppError.conflict('INVITE_ONLY', 'This community is invite only'),
  INVALID_CATEGORY: () =>
    AppError.badRequest('INVALID_CATEGORY', 'Choose a valid category'),
  INVALID_SUBCATEGORY: () =>
    AppError.badRequest('INVALID_SUBCATEGORY', 'Choose a valid subcategory'),
  INVALID_AUDIENCE: () =>
    AppError.badRequest('INVALID_AUDIENCE', 'Choose a valid audience'),
  INVALID_TAG: () =>
    AppError.badRequest('INVALID_TAG', 'Choose a valid tag'),
  INVALID_LOCATION: () =>
    AppError.badRequest('INVALID_LOCATION', 'Choose a valid location'),
  INVALID_USERNAME: () =>
    AppError.badRequest('INVALID_USERNAME', 'That username is not valid'),
  INVITATION_NOT_FOUND: () => AppError.notFound('That invitation was not found'),
  CATEGORY_NOT_FOUND: () => AppError.notFound('That category was not found'),
  CATEGORY_EXISTS: () =>
    AppError.conflict('CATEGORY_EXISTS', 'A category with this slug already exists'),
  SUBCATEGORY_NOT_FOUND: () => AppError.notFound('That subcategory was not found'),
  SUBCATEGORY_EXISTS: () =>
    AppError.conflict('SUBCATEGORY_EXISTS', 'A subcategory with this slug already exists'),

  // -------------------------------------------------------------- Phase 5, events
  EVENT_NOT_FOUND: () => AppError.notFound('That event was not found'),
  EVENT_CANCELLED: () => AppError.conflict('EVENT_CANCELLED', 'This event was cancelled'),
  EVENT_STARTED: () =>
    AppError.conflict('EVENT_STARTED', 'This event has already started'),
  REGISTRATION_CLOSED: () =>
    AppError.conflict('REGISTRATION_CLOSED', 'Registration for this event has closed'),
  EVENT_FULL: () =>
    AppError.conflict('EVENT_FULL', 'This event is full. No places are left.'),
  EVENT_UNAVAILABLE: () =>
    AppError.notFound('That event is not available'),
  ALREADY_RSVPED: () =>
    AppError.conflict('ALREADY_RSVPED', 'You already have a place at this event'),
  ALREADY_WAITLISTED: () =>
    AppError.conflict('ALREADY_WAITLISTED', 'You are already on the waitlist for this event'),
  REGISTRATION_NOT_FOUND: () =>
    AppError.notFound('That registration was not found'),
  REGISTRATION_NOT_PENDING: () =>
    AppError.conflict('REGISTRATION_NOT_PENDING', 'That registration is not waiting for approval'),
  INVALID_ANNOUNCEMENT: () =>
    AppError.badRequest('INVALID_ANNOUNCEMENT', 'Add a title and message for the announcement'),
  NO_ACTIVE_RSVP: () => AppError.notFound('You do not have a place at this event'),
  ALREADY_CANCELLED: () =>
    AppError.conflict('ALREADY_CANCELLED', 'This event is already cancelled'),
  COMMUNITY_REQUIRED: () =>
    AppError.badRequest('COMMUNITY_REQUIRED', 'Choose the community for this event'),

  // --------------------------------------------------------- Phase 5, connections
  REQUEST_NOT_FOUND: () => AppError.notFound('That connection request was not found'),
  CANNOT_CONNECT_SELF: () =>
    AppError.badRequest('CANNOT_CONNECT_SELF', 'You cannot connect with yourself'),
  RECIPIENT_NOT_AVAILABLE: () =>
    AppError.badRequest(
      'RECIPIENT_NOT_AVAILABLE',
      'This member does not accept connection requests',
    ),
  ALREADY_CONNECTED: () =>
    AppError.conflict('ALREADY_CONNECTED', 'You are already connected with this member'),
  CONNECTION_ALREADY_REQUESTED: () =>
    AppError.conflict('ALREADY_REQUESTED', 'A connection request between you is already pending'),
  INCOMING_REQUEST_EXISTS: () =>
    AppError.conflict(
      'INCOMING_REQUEST_EXISTS',
      'This member already sent you a request. Answer it instead.',
    ),
  NOT_REQUEST_RECIPIENT: () =>
    AppError.forbidden('Only the member who received the request can answer it'),
  NOT_REQUEST_SENDER: () =>
    AppError.forbidden('Only the sender can cancel this request'),
  NOT_A_PARTICIPANT: () =>
    AppError.forbidden('You are not part of this connection'),
  NOT_CONNECTED: () =>
    AppError.conflict('NOT_CONNECTED', 'That connection is not active'),
  ALREADY_RESPONDED: () =>
    AppError.conflict('ALREADY_RESPONDED', 'That request was already answered'),
  BLOCKED: () =>
    new AppError(
      403,
      'BLOCKED',
      'A block between you and this member prevents this action',
    ),
  CONNECTION_REQUESTS_CLOSED: () =>
    AppError.conflict(
      'CONNECTION_REQUESTS_CLOSED',
      'This member is not accepting connection requests right now',
    ),
  INVALID_BOX: () => AppError.badRequest('INVALID_BOX', 'Choose a valid list'),

  // ------------------------------------------------------------ Phase 6, messaging
  CANNOT_MESSAGE_SELF: () =>
    AppError.badRequest('CANNOT_MESSAGE_SELF', 'You cannot message yourself'),
  USER_NOT_FOUND: () => AppError.notFound('That member was not found'),
  MESSAGING_RECIPIENT_UNAVAILABLE: () =>
    AppError.badRequest(
      'MESSAGING_RECIPIENT_UNAVAILABLE',
      'This member is not available for private messages',
    ),
  RECIPIENT_PRIVACY: () =>
    new AppError(
      403,
      'RECIPIENT_PRIVACY',
      'This member’s messaging privacy settings do not accept messages from you right now',
    ),
  DUPLICATE_CLIENT_MESSAGE_ID: () =>
    AppError.conflict(
      'DUPLICATE_CLIENT_MESSAGE_ID',
      'This send attempt was already used for another conversation. Try again.',
    ),
  EMAIL_NOT_VERIFIED: () =>
    AppError.forbidden('Verify your email address before using private messaging'),
  ATTACHMENTS_NOT_ALLOWED: () =>
    AppError.badRequest('ATTACHMENTS_NOT_ALLOWED', 'This member does not accept attachments'),
  INVALID_ATTACHMENT: () =>
    AppError.badRequest('INVALID_ATTACHMENT', 'The attachment information is not valid'),
  INVALID_REPLY_TARGET: () =>
    AppError.badRequest('INVALID_REPLY_TARGET', 'Choose a message from this conversation to reply to'),
  MESSAGE_NOT_EDITABLE: () =>
    AppError.conflict('MESSAGE_NOT_EDITABLE', 'Only active text messages can be edited'),
  CONVERSATION_NOT_FOUND: () => AppError.notFound('That conversation was not found'),
  CONVERSATION_CLOSED: () =>
    AppError.conflict('CONVERSATION_CLOSED', 'This conversation is closed'),
  MESSAGE_NOT_FOUND: () => AppError.notFound('That message was not found'),
  EMPTY_MESSAGE: () => AppError.badRequest('EMPTY_MESSAGE', 'Write a message before you send'),
  MESSAGE_TOO_LONG: () =>
    AppError.badRequest('MESSAGE_TOO_LONG', 'A message can hold at most 4000 characters'),
  NOT_MESSAGE_SENDER: () =>
    new AppError(403, 'NOT_MESSAGE_SENDER', 'You can only remove your own messages'),
  ALREADY_DELETED: () =>
    AppError.conflict('ALREADY_DELETED', 'That message was already removed'),

  // --------------------------------------------------------------- statuses
  STATUS_NOT_VERIFIED: () =>
    AppError.forbidden('Verify your email address and check your account before you post a status'),
  STATUS_INVALID_TYPE: () =>
    AppError.badRequest('STATUS_INVALID_TYPE', 'Choose text, photo or video for the status'),
  STATUS_CONTENT_REQUIRED: () =>
    AppError.badRequest('STATUS_CONTENT_REQUIRED', 'Write something before you publish'),
  STATUS_CONTENT_TOO_LONG: () =>
    AppError.badRequest('STATUS_CONTENT_TOO_LONG', 'A text status can hold at most 700 characters'),
  STATUS_CAPTION_TOO_LONG: () =>
    AppError.badRequest('STATUS_CAPTION_TOO_LONG', 'A caption can hold at most 300 characters'),
  STATUS_INVALID_MEDIA: () =>
    AppError.badRequest('STATUS_INVALID_MEDIA', 'The selected photo or video is not valid'),
  STATUS_INVALID_DURATION: () =>
    AppError.badRequest('STATUS_INVALID_DURATION', 'A video status can last at most 60 seconds'),
  STATUS_MEDIA_NOT_FOUND: () =>
    AppError.badRequest('STATUS_MEDIA_NOT_FOUND', 'The uploaded file was not found. Upload it again.'),
  STATUS_MEDIA_ALREADY_USED: () =>
    AppError.conflict('STATUS_MEDIA_ALREADY_USED', 'This file is already attached to a status'),
  STATUS_INVALID_VISIBILITY: () =>
    AppError.badRequest('STATUS_INVALID_VISIBILITY', 'Choose a supported privacy option'),
  STATUS_INVALID_MEMBER: () =>
    AppError.badRequest('STATUS_INVALID_MEMBER', 'One of the selected members is not available'),
  STATUS_AUDIENCE_REQUIRED: () =>
    AppError.badRequest('STATUS_AUDIENCE_REQUIRED', 'Select at least one member for this privacy option'),
  STATUS_NOT_FOUND: () => AppError.notFound('That status was not found or is no longer available'),
  STATUS_EXPIRED: () => AppError.notFound('That status has expired'),
  STATUS_FORBIDDEN: () => AppError.forbidden('Only the publisher can do this'),
  STATUS_INVALID_REACTION: () =>
    AppError.badRequest('STATUS_INVALID_REACTION', 'Choose a supported reaction'),
  STATUS_OWN_REACTION: () =>
    AppError.badRequest('STATUS_OWN_REACTION', 'You cannot react to your own status'),
  STATUS_REPLY_OWN: () =>
    AppError.badRequest('STATUS_REPLY_OWN', 'You cannot reply privately to your own status'),

  // ------------------------------------------------------------- Phase 6, safety
  ACCOUNT_SUSPENDED: () =>
    new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended. You cannot do this now.'),
  MESSAGING_RESTRICTED: () =>
    new AppError(403, 'MESSAGING_RESTRICTED', 'Your account cannot send messages at this time'),
  CANNOT_BLOCK_SELF: () => AppError.badRequest('CANNOT_BLOCK_SELF', 'You cannot block yourself'),
  ALREADY_BLOCKED: () =>
    AppError.conflict('ALREADY_BLOCKED', 'You already blocked this member'),
  NOT_BLOCKED: () => AppError.notFound('You have not blocked this member'),
  CANNOT_REPORT_SELF: () =>
    AppError.badRequest('CANNOT_REPORT_SELF', 'You cannot report yourself'),
  TARGET_NOT_FOUND: () => AppError.notFound('That content was not found'),
  INVALID_TARGET: () => AppError.badRequest('INVALID_TARGET', 'Choose something to report'),
  CANNOT_REPORT_OWN_MESSAGE: () =>
    AppError.badRequest('CANNOT_REPORT_OWN_MESSAGE', 'You cannot report your own message'),
  ALREADY_REPORTED: () =>
    AppError.conflict('ALREADY_REPORTED', 'You already have an open report for this content'),
  DESCRIPTION_TOO_LONG: () =>
    AppError.badRequest('DESCRIPTION_TOO_LONG', 'The description can hold at most 2000 characters'),
  OTHER_REASON_NEEDS_DESCRIPTION: () =>
    AppError.badRequest(
      'OTHER_REASON_NEEDS_DESCRIPTION',
      'Describe the problem when you choose Other',
    ),

  // --------------------------------------------------------- Phase 6, moderation
  REPORT_NOT_FOUND: () => AppError.notFound('That report was not found'),
  MODERATOR_ONLY: () => AppError.forbidden('Only moderators can do this'),
  ADMIN_ONLY: () => AppError.forbidden('Only administrators can do this'),
  CANNOT_REVIEW_OWN_REPORT: () =>
    new AppError(403, 'CANNOT_REVIEW_OWN_REPORT', 'You cannot review a report you filed'),
  REPORT_CLOSED: () => AppError.conflict('REPORT_CLOSED', 'That report is already closed'),
  MODERATOR_NOT_ELIGIBLE: () =>
    AppError.badRequest('MODERATOR_NOT_ELIGIBLE', 'Choose an active moderator'),
  INVALID_STATUS_TRANSITION: () =>
    AppError.conflict('INVALID_STATUS_TRANSITION', 'That status change is not allowed'),
  REASON_REQUIRED: () => AppError.badRequest('REASON_REQUIRED', 'Give a reason for the action'),
  REASON_TOO_LONG: () => AppError.badRequest('REASON_TOO_LONG', 'The reason is too long'),
  ACTION_NEEDS_TARGET_USER: () =>
    AppError.badRequest('ACTION_NEEDS_TARGET_USER', 'This action needs a user to act on'),
  ACTION_NOT_VALID_FOR_TARGET: () =>
    AppError.badRequest(
      'ACTION_NOT_VALID_FOR_TARGET',
      'This action does not apply to this kind of report',
    ),
  NOTE_REQUIRED: () => AppError.badRequest('NOTE_REQUIRED', 'Write a note before you save'),
  NOTE_TOO_LONG: () => AppError.badRequest('NOTE_TOO_LONG', 'The note is too long'),
  RESTRICTION_NOT_FOUND: () =>
    AppError.notFound('That restriction was not found or was already removed'),

  // --------------------------------------------------------------- RBAC
  ROLE_NOT_FOUND: () => AppError.notFound('That role was not found or is inactive'),
  ROLE_IN_USE: () =>
    AppError.conflict('ROLE_IN_USE', 'A role assigned to a user cannot be deleted'),
  PERMISSION_NOT_FOUND: () => AppError.notFound('That permission was not found'),
  USER_ROLE_NOT_FOUND: () =>
    AppError.conflict('USER_ROLE_NOT_FOUND', 'The user does not have an active role assignment'),
  CANNOT_ASSIGN_SELF: () =>
    AppError.forbidden('You cannot change your own role'),
  CANNOT_CHANGE_SELF_STATUS: () =>
    AppError.forbidden('You cannot change your own account status'),
  LAST_SUPER_ADMIN: () =>
    AppError.conflict('LAST_SUPER_ADMIN', 'At least one Super Admin must remain assigned'),
  PROTECTED_ACCOUNT: () =>
    new AppError(
      403,
      'PROTECTED_ACCOUNT',
      'This protected account cannot be changed through user management',
    ),
  CANNOT_DEACTIVATE_SELF: () =>
    new AppError(403, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own account'),
  INVALID_VERIFICATION_FILTER: () =>
    AppError.badRequest('INVALID_VERIFICATION_FILTER', 'Choose a supported verification filter'),

  // ------------------------------------------------------- profile interests
  INVALID_INTEREST: () =>
    AppError.badRequest('INVALID_INTEREST', 'One of the chosen interests does not exist'),
  TOO_MANY_INTERESTS: () =>
    AppError.badRequest('TOO_MANY_INTERESTS', 'You can select up to 50 interests'),
  TOO_MANY_CUSTOM_INTERESTS: () =>
    AppError.badRequest('TOO_MANY_CUSTOM_INTERESTS', 'You can add up to 10 custom interests'),
  INVALID_CUSTOM_INTEREST: () =>
    AppError.badRequest(
      'INVALID_CUSTOM_INTEREST',
      'Enter a custom interest of 2 to 40 characters without <, >, ; or --',
    ),
  SYSTEM_ROLE_PROTECTED: () =>
    AppError.forbidden('This system role and its permissions are protected'),
  PRIVILEGED_PERMISSION_PROTECTED: () =>
    AppError.forbidden('This permission cannot be granted to a non-Super Admin role'),
  USE_ACCOUNT_SUSPENSION: () =>
    AppError.badRequest('USE_ACCOUNT_SUSPENSION', 'Use account suspension to restrict a member'),
  INVALID_REASON: () =>
    AppError.badRequest('INVALID_REASON', 'Provide a reason between 3 and 500 characters'),
  INVALID_STATUS: () =>
    AppError.badRequest('INVALID_STATUS', 'Choose a supported account status'),
  INVALID_SORT: () =>
    AppError.badRequest('INVALID_SORT', 'Choose a supported sort order'),
  INVALID_EXPIRY: () =>
    AppError.badRequest('INVALID_EXPIRY', 'The expiry must be in the future'),
  SUPER_ADMIN_CANNOT_EXPIRE: () =>
    AppError.badRequest('SUPER_ADMIN_CANNOT_EXPIRE', 'Super Admin assignments cannot expire'),
  INVALID_ROLE: () =>
    AppError.badRequest('INVALID_ROLE', 'The role information is not valid'),
  INVALID_PERMISSION: () =>
    AppError.badRequest('INVALID_PERMISSION', 'The permission information is not valid'),
  INVALID_PROFILE: () =>
    AppError.badRequest('INVALID_PROFILE', 'The profile fields are not valid'),
  NO_PROFILE_CHANGES: () =>
    AppError.conflict('NO_PROFILE_CHANGES', 'There are no profile changes to save'),
  INVALID_BOOTSTRAP_INPUT: () =>
    AppError.badRequest('INVALID_BOOTSTRAP_INPUT', 'Provide a verified account email and reason'),
  SUPER_ADMIN_ALREADY_EXISTS: () =>
    AppError.conflict('SUPER_ADMIN_ALREADY_EXISTS', 'A Super Admin is already configured'),
};

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
}

export function messageCode(message: string | undefined): string | null {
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
    case '22023':
      return AppError.badRequest('INVALID_VALUE', 'One value in the request is not valid');
    case '23503':
      return AppError.badRequest('INVALID_REFERENCE', 'One selected value does not exist');
    case '22P02':
      return AppError.badRequest('INVALID_IDENTIFIER', 'One identifier is not valid');
    case '42P01':
    case 'PGRST205':
    case 'PGRST202':
      return new AppError(503, 'DATABASE_NOT_READY', notReadyMessage);
    case 'P0001':
    case 'P0002':
      // An SQL function raised a message we did not list. Do not echo it.
      console.error('[sql function] unlisted error', { message: error.message });
      return fallback;
    default:
      if (error.message?.toLowerCase().includes('could not find the table')) {
        return new AppError(503, 'DATABASE_NOT_READY', notReadyMessage);
      }
      console.error('[database] query error', {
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
