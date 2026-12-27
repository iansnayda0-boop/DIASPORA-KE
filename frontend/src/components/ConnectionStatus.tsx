import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ServerCrash, Server } from 'lucide-react';
import { ApiError, getHealth } from '../services/api';
import type { HealthData } from '../types/api';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; health: HealthData };

/**
 * Proves the frontend-to-backend link with real data from GET /api/health.
 * It is temporary scaffolding for Phase 1 and can leave the homepage later.
 */
export default function ConnectionStatus() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback((signal?: AbortSignal) => {
    setState({ kind: 'loading' });
    getHealth(signal)
      .then((health) => setState({ kind: 'ok', health }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        const message =
          error instanceof ApiError ? error.message : 'Could not read the server response.';
        setState({ kind: 'error', message });
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <div className="card connection-card" role="status" aria-live="polite">
      <div className="connection-head">
        {state.kind === 'ok' ? (
          <CheckCircle2 size={20} color="var(--success)" aria-hidden="true" />
        ) : state.kind === 'error' ? (
          <ServerCrash size={20} color="var(--danger)" aria-hidden="true" />
        ) : (
          <Server size={20} color="var(--text-muted)" aria-hidden="true" />
        )}
        <h3 style={{ margin: 0 }}>System status</h3>
      </div>

      {state.kind === 'loading' && <p className="muted">Checking the API connection…</p>}

      {state.kind === 'error' && (
        <>
          <p className="status-error">{state.message}</p>
          <button type="button" className="btn btn-secondary" onClick={() => load()}>
            <RefreshCw size={16} aria-hidden="true" />
            Try again
          </button>
        </>
      )}

      {state.kind === 'ok' && (
        <dl className="status-list">
          <div>
            <dt>API</dt>
            <dd className="status-ok">Online</dd>
          </div>
          <div>
            <dt>Environment</dt>
            <dd>{state.health.environment}</dd>
          </div>
          <div>
            <dt>Uptime</dt>
            <dd>{state.health.uptimeSeconds}s</dd>
          </div>
          <div>
            <dt>Database</dt>
            <dd>{state.health.integrations.supabase ? 'Configured' : 'Not configured yet'}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{state.health.integrations.resend ? 'Configured' : 'Not configured yet'}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
