import { Router, type Request, type Response } from 'express';
import { success } from '../utils/apiResponse.js';
import { config, hasSupabaseConfig } from '../config/env.js';

const router = Router();
const PROBE_TIMEOUT_MS = 3_500;

type CheckState = 'operational' | 'degraded' | 'unavailable' | 'not_configured';

interface ProbeResult {
  state: CheckState;
  httpStatus: number | null;
  latencyMs: number | null;
}

/**
 * Lightweight reachability probe. Any HTTP response below 500 proves the
 * service answered. 401/403 means the public key or permission was rejected,
 * which is reported as degraded instead of a false success.
 */
async function probe(
  url: string,
  headers: Record<string, string>,
  options: { permissionDeniedIsReachable?: boolean } = {},
): Promise<ProbeResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { ...headers, 'Cache-Control': 'no-cache' },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (response.status >= 500) {
      return { state: 'unavailable', httpStatus: response.status, latencyMs };
    }
    if (response.status === 401 || response.status === 403) {
      // An anon/publishable key has no table privileges by design. PostgreSQL
      // code 42501 proves PostgREST and the database answered; an invalid key
      // or gateway rejection is not a database success.
      let permissionDenied = false;
      if (options.permissionDeniedIsReachable) {
        try {
          const body = await response.text();
          permissionDenied = /"code"\s*:\s*"42501"|permission denied/i.test(body);
        } catch {
          permissionDenied = false;
        }
      }
      return {
        state: permissionDenied ? 'operational' : 'degraded',
        httpStatus: response.status,
        latencyMs,
      };
    }
    if (response.status === 404) {
      return { state: 'degraded', httpStatus: response.status, latencyMs };
    }
    return { state: 'operational', httpStatus: response.status, latencyMs };
  } catch {
    return { state: 'unavailable', httpStatus: null, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

function overallStatusOf(
  configured: boolean,
  database: CheckState,
  auth: CheckState,
  storage: CheckState,
): { overallStatus: string; overallMessage: string } {
  if (!configured) {
    return {
      overallStatus: 'configuration_error',
      overallMessage:
        'The API is running, but Supabase is not configured on the server. Set SUPABASE_URL and SUPABASE_ANON_KEY in the backend environment.',
    };
  }
  if (database === 'unavailable' && auth === 'unavailable') {
    return {
      overallStatus: 'unavailable',
      overallMessage: 'The API is running, but the database and authentication services cannot be reached.',
    };
  }
  if (database !== 'operational' || auth !== 'operational') {
    return {
      overallStatus: 'partially_operational',
      overallMessage: 'The API is running, but one or more required Supabase services are unavailable.',
    };
  }
  if (storage !== 'operational') {
    return {
      overallStatus: 'degraded',
      overallMessage: 'The API, database and authentication are working, but storage is not fully available.',
    };
  }
  return {
    overallStatus: 'operational',
    overallMessage: 'The API, database, authentication and storage services are reachable.',
  };
}

/**
 * GET /api/health
 * Confirms the API is running and probes the real configured Supabase
 * endpoints with the public anon/publishable key only. It never returns
 * secret values or raw internal errors.
 */
router.get('/', async (_req: Request, res: Response) => {
  const configured = hasSupabaseConfig();
  let database: ProbeResult = { state: 'not_configured', httpStatus: null, latencyMs: null };
  let auth: ProbeResult = database;
  let storage: ProbeResult = database;

  if (configured) {
    const base = config.supabase.url.replace(/\/+$/, '');
    const headers = {
      apikey: config.supabase.anonKey,
      Authorization: `Bearer ${config.supabase.anonKey}`,
      Accept: 'application/json',
    };
    [database, auth, storage] = await Promise.all([
      probe(`${base}/rest/v1/profiles?select=user_id&limit=1`, headers, {
        permissionDeniedIsReachable: true,
      }),
      probe(`${base}/auth/v1/health`, headers),
      probe(`${base}/storage/v1/version`, headers),
    ]);
  }

  const status = overallStatusOf(configured, database.state, auth.state, storage.state);

  res.set('Cache-Control', 'no-store');
  res.json(
    success(
      {
        // Kept for existing callers: the API process answered this request.
        status: 'ok',
        overallStatus: status.overallStatus,
        overallMessage: status.overallMessage,
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        environment: config.nodeEnv,
        checks: {
          api: { state: 'operational', httpStatus: 200, latencyMs: null },
          database,
          auth,
          storage,
          email: {
            state: config.resendApiKey ? 'operational' : 'not_configured',
            httpStatus: null,
            latencyMs: null,
          },
        },
        integrations: {
          supabase: configured,
          resend: Boolean(config.resendApiKey),
        },
      },
      'Diaspora KE API health check',
    ),
  );
});

export default router;
