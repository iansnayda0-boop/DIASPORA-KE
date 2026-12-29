export const VERIFICATION_TYPES = ['EMAIL', 'PHONE', 'IDENTITY', 'BUSINESS'] as const;
export type VerificationType = (typeof VERIFICATION_TYPES)[number];

export const VERIFICATION_STATUSES = ['NOT_SUBMITTED', 'PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export interface VerificationRequest {
  id: string;
  user_id: string;
  verification_type: VerificationType;
  status: VerificationStatus;
  details: string;
  document_path: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  reviewer_id: string | null;
  rejection_reason: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PrivacySettings {
  user_id: string;
  profile_visibility: string;
  discovery_visibility: string;
  location_visibility: string;
  messaging_permission: string;
  connection_permission: string;
  show_online_status: boolean;
  show_last_seen: boolean;
  read_receipts: boolean;
  created_at: string;
  updated_at: string;
}

export interface LanguagePreference {
  user_id: string;
  language_code: string;
  updated_at: string;
}
