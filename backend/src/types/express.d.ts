import type { AuthenticatedUser } from '../types/auth.js';

declare global {
  namespace Express {
    interface Request {
      /** Set only by the authenticate middleware, after token verification. */
      auth?: AuthenticatedUser;
      /** Set only by validateQuery, after the schema has accepted the values. */
      validatedQuery?: unknown;
    }
  }
}

export {};
