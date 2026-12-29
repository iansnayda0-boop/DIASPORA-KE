import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import * as verificationService from './verification.service.js';
import type {
  VerificationSubmitInput,
  VerificationReviewInput,
  VerificationListQuery,
  PrivacySettingsInput,
  LanguagePreferenceInput,
} from './verification.validation.js';
import type { AuthenticatedUser } from '../../types/auth.js';

export async function submitVerificationHandler(request: Request, response: Response) {
  const body = request.body as VerificationSubmitInput;
  const viewer: AuthenticatedUser = request.auth!;
  if (!viewer) throw AppError.unauthorized();
  const result = await verificationService.submitVerification(viewer, body);
  response.json(success(result, 'Verification request submitted'));
}

export async function listMyVerificationsHandler(request: Request, response: Response) {
  const viewer: AuthenticatedUser = request.auth!;
  if (!viewer) throw AppError.unauthorized();
  const result = await verificationService.listMyVerifications(viewer);
  response.json(success(result, 'Your verification requests'));
}

export async function listVerificationsHandler(request: Request, response: Response) {
  const viewer: AuthenticatedUser = request.auth!;
  const query = request.validatedQuery as VerificationListQuery;
  const result = await verificationService.listVerifications(viewer, query);
  response.json(success(result, 'Verification requests'));
}

export async function reviewVerificationHandler(request: Request, response: Response) {
  const viewer: AuthenticatedUser = request.auth!;
  const { id } = request.params as { id: string };
  const body = request.body as VerificationReviewInput;
  if (!id) throw AppError.badRequest('MISSING_ID', 'Verification request id is required');
  const result = await verificationService.reviewVerification(viewer, id, body);
  response.json(success(result, `Verification ${body.decision === 'APPROVE' ? 'approved' : body.decision === 'REJECT' ? 'rejected' : 'set to under review'}`));
}

export async function getPrivacySettingsHandler(request: Request, response: Response) {
  const viewer: AuthenticatedUser = request.auth!;
  if (!viewer) throw AppError.unauthorized();
  const result = await verificationService.getPrivacySettings(viewer);
  response.json(success(result, 'Privacy settings'));
}

export async function updatePrivacySettingsHandler(request: Request, response: Response) {
  const viewer: AuthenticatedUser = request.auth!;
  if (!viewer) throw AppError.unauthorized();
  const body = request.body as PrivacySettingsInput;
  const result = await verificationService.updatePrivacySettings(viewer, body);
  response.json(success(result, 'Privacy settings updated'));
}

export async function getLanguagePreferenceHandler(request: Request, response: Response) {
  const viewer: AuthenticatedUser = request.auth!;
  if (!viewer) throw AppError.unauthorized();
  const result = await verificationService.getLanguagePreference(viewer);
  response.json(success(result, 'Language preference'));
}

export async function updateLanguagePreferenceHandler(request: Request, response: Response) {
  const viewer: AuthenticatedUser = request.auth!;
  if (!viewer) throw AppError.unauthorized();
  const body = request.body as LanguagePreferenceInput;
  const result = await verificationService.updateLanguagePreference(viewer, body.languageCode);
  response.json(success(result, 'Language preference updated'));
}
