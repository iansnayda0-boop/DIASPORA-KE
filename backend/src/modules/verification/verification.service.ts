import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './verification.repository.js';
import type {
  LanguagePreference,
  PrivacySettings,
  VerificationRequest,
  VerificationStatus,
} from './verification.types.js';
import type {
  LanguagePreferenceInput,
  PrivacySettingsInput,
  VerificationListQuery,
  VerificationReviewInput,
  VerificationSubmitInput,
} from './verification.validation.js';

export async function submitVerification(
  viewer: AuthenticatedUser,
  input: VerificationSubmitInput,
): Promise<VerificationRequest> {
  const client = createUserClient(viewer.accessToken);
  return repository.createVerificationRequest(client, {
    userId: viewer.id,
    type: input.verificationType,
    details: input.details,
    documentPath: input.storagePath ?? null,
    documentType: input.documentType,
  });
}

export async function listMyVerifications(viewer: AuthenticatedUser): Promise<VerificationRequest[]> {
  const client = createUserClient(viewer.accessToken);
  return repository.listUserVerificationRequests(client, viewer.id);
}

export async function listVerifications(
  viewer: AuthenticatedUser,
  query: VerificationListQuery,
): Promise<VerificationRequest[]> {
  const client = createUserClient(viewer.accessToken);
  return repository.listVerificationRequests(client, {
    status: query.status,
    type: query.type,
    page: query.page,
    limit: query.limit,
  });
}

export async function reviewVerification(
  viewer: AuthenticatedUser,
  id: string,
  input: VerificationReviewInput,
): Promise<VerificationRequest> {
  const client = createUserClient(viewer.accessToken);
  const current = await repository.getVerificationRequest(client, id);
  if (!current) throw AppError.notFound('That verification request was not found');
  const status: VerificationStatus =
    input.decision === 'APPROVE' ? 'VERIFIED' : input.decision === 'REJECT' ? 'REJECTED' : 'UNDER_REVIEW';
  return repository.updateVerificationRequest(client, id, {
    status,
    reviewer_id: viewer.id,
    reviewed_at: new Date().toISOString(),
    rejection_reason: input.decision === 'REJECT' ? input.reason : null,
  });
}

export async function getPrivacySettings(viewer: AuthenticatedUser): Promise<PrivacySettings> {
  const client = createUserClient(viewer.accessToken);
  const existing = await repository.getPrivacySettings(client, viewer.id);
  if (existing) return existing;
  return repository.upsertPrivacySettings(client, viewer.id, {});
}

export async function updatePrivacySettings(
  viewer: AuthenticatedUser,
  input: PrivacySettingsInput,
): Promise<PrivacySettings> {
  const client = createUserClient(viewer.accessToken);
  const patch: Record<string, unknown> = {};
  if (input.profileVisibility !== undefined) patch.profile_visibility = input.profileVisibility;
  if (input.discoveryVisibility !== undefined) patch.discovery_visibility = input.discoveryVisibility;
  if (input.locationVisibility !== undefined) patch.location_visibility = input.locationVisibility;
  if (input.messagingPermission !== undefined) patch.messaging_permission = input.messagingPermission;
  if (input.connectionPermission !== undefined) patch.connection_permission = input.connectionPermission;
  if (input.showOnlineStatus !== undefined) patch.show_online_status = input.showOnlineStatus;
  if (input.showLastSeen !== undefined) patch.show_last_seen = input.showLastSeen;
  if (input.readReceipts !== undefined) patch.read_receipts = input.readReceipts;
  return repository.upsertPrivacySettings(client, viewer.id, patch);
}

export async function getLanguagePreference(viewer: AuthenticatedUser): Promise<LanguagePreference> {
  const client = createUserClient(viewer.accessToken);
  const existing = await repository.getLanguagePreference(client, viewer.id);
  if (existing) return existing;
  return repository.upsertLanguagePreference(client, viewer.id, 'en');
}

export async function updateLanguagePreference(
  viewer: AuthenticatedUser,
  languageCode: string,
): Promise<LanguagePreference> {
  const client = createUserClient(viewer.accessToken);
  return repository.upsertLanguagePreference(client, viewer.id, languageCode);
}
