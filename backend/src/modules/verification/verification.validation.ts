import { z } from 'zod';
import { VERIFICATION_STATUSES, VERIFICATION_TYPES } from './verification.types.js';

export const verificationSubmitSchema = z
  .object({
    verificationType: z.enum(VERIFICATION_TYPES),
    details: z.string().trim().max(2000).optional().default(''),
    documentType: z.enum(['PASSPORT', 'NATIONAL_ID', 'BUSINESS_CERTIFICATE', 'OTHER']).optional(),
    storagePath: z.string().trim().min(3).max(400).optional(),
  })
  .strict()
  .refine(
    (value) => value.verificationType === 'EMAIL' || value.verificationType === 'PHONE' || Boolean(value.storagePath),
    { message: 'A document is required for this verification type', path: ['storagePath'] },
  );

export type VerificationSubmitInput = z.infer<typeof verificationSubmitSchema>;

export const verificationReviewSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT', 'UNDER_REVIEW']),
    reason: z.string().trim().max(500).optional().default(''),
  })
  .strict()
  .refine((value) => value.decision !== 'REJECT' || value.reason.length >= 3, {
    message: 'A rejection reason is required',
    path: ['reason'],
  });

export type VerificationReviewInput = z.infer<typeof verificationReviewSchema>;

export const verificationListQuerySchema = z.object({
  status: z.enum(VERIFICATION_STATUSES).optional(),
  type: z.enum(VERIFICATION_TYPES).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type VerificationListQuery = z.infer<typeof verificationListQuerySchema>;

export const verificationIdSchema = z.object({
  id: z.uuid('The verification request id is not valid'),
});

export const privacySettingsSchema = z
  .object({
    profileVisibility: z.enum(['PUBLIC', 'MEMBERS', 'PRIVATE']).optional(),
    discoveryVisibility: z.enum(['PUBLIC', 'MEMBERS', 'PRIVATE']).optional(),
    locationVisibility: z.enum(['CITY', 'COUNTRY', 'HIDDEN']).optional(),
    messagingPermission: z.enum(['ALL', 'VERIFIED', 'CONNECTIONS', 'NONE']).optional(),
    connectionPermission: z.enum(['ALL', 'VERIFIED', 'NONE']).optional(),
    showOnlineStatus: z.boolean().optional(),
    showLastSeen: z.boolean().optional(),
    readReceipts: z.boolean().optional(),
  })
  .strict();

export type PrivacySettingsInput = z.infer<typeof privacySettingsSchema>;

export const languagePreferenceSchema = z
  .object({
    languageCode: z.enum(['en', 'sw', 'fr', 'de', 'es']),
  })
  .strict();

export type LanguagePreferenceInput = z.infer<typeof languagePreferenceSchema>;
