import { Router, type Request, type Response } from 'express';
import { success } from '../utils/apiResponse.js';
import { config, hasSupabaseConfig } from '../config/env.js';

const router = Router();

/**
 * GET /api/health
 * Confirms the API is running and reports which integrations are configured.
 * It never returns secret values.
 */
router.get('/', (_req: Request, res: Response) => {
  res.json(
    success(
      {
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        environment: config.nodeEnv,
        integrations: {
          supabase: hasSupabaseConfig(),
          resend: Boolean(config.resendApiKey),
        },
      },
      'Diaspora KE API is running',
    ),
  );
});

export default router;
