import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as authService from './auth.service.js';
import type { ResendVerificationInput } from './auth.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

export const me = asyncHandler(async (request: Request, response: Response) => {
  const view = await authService.getMe(currentUser(request));
  response.json(success(view, 'Authenticated user'));
});

export const status = (request: Request, response: Response): void => {
  const view = authService.getStatus(currentUser(request));
  response.json(success(view, 'Authentication status'));
};

export const resendVerification = asyncHandler(async (request: Request, response: Response) => {
  const { email } = request.body as ResendVerificationInput;
  await authService.resendVerificationEmail(email);
  response.json(
    success(
      { email },
      'If that address needs a verification email, it is on its way. Check your inbox and spam folder.',
    ),
  );
});
