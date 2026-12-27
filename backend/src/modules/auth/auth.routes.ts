import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validateRequest.js';
import { resendVerificationSchema } from './auth.validation.js';
import { me, resendVerification, status } from './auth.controller.js';

/**
 * Supabase Auth handles registration, login, verification and password reset on
 * the client. This router only exposes the server-side reads the app needs, so
 * there is never a second authentication system.
 */
export const authRouter = Router();

authRouter.get('/me', authenticate(), me);
authRouter.get('/status', authenticate(), status);

// This endpoint is public and sends email, so it is rate limited per caller and
// per address. Without the limit it could be used to flood an inbox.
authRouter.post(
  '/resend-verification',
  validateBody(resendVerificationSchema),
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 3,
    key: (request) => {
      const email = typeof request.body?.email === 'string' ? request.body.email : 'unknown';
      return `${request.ip ?? 'unknown'}:${email}`;
    },
    message: 'Too many verification emails were requested. Please wait 15 minutes and try again.',
  }),
  resendVerification,
);

export default authRouter;
