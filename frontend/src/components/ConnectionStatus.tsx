import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, ServerCrash, Server, TriangleAlert } from 'lucide-react';
import { ApiError, getHealth } from '../services/api';
import type { HealthCheck, HealthData, HealthOverallStatus } from '../types/api';

type State =
  | { kind: 'checking' }
  | { kind: 'error'; message: string; code: string }
  | { kind: 'ok'; health: HealthData };

const STATUS_LABEL: Record<HealthOverallStatus, string> = {
  operational: 'Operational',
  partially_operational: 'Partially operational',
  degraded: 'Degraded',
  unavailable: 'Temporarily unavailable',
  configuration_error: 'Configuration error',
};

function checkLabel(check: HealthCheck | undefined): string {
  switch (check?.state) {
    case 'operational':
      return 'Working';
    case 'degraded':
      return 'Limited';
    case 'unavailable':
      return 'Unavailable';
    case 'not_configured':
      return 'Not configured';
    default:
      return 'Unknown';
  }
}

function checkClass(check: HealthCheck | undefined): string {
  if (check?.state === 'operational') return 'status-ok';
  if (check?.state === 'unavailable') return 'status-bad';
  return 'status-warn';
}

/**
 * Checks the real backend health endpoint. The API probes the configured
 * Supabase database, auth and storage services with the public key only.
 * A failed check is retried once after a short delay; the button starts a
 * fresh request and overlapping checks are ignored.
 */
export default function ConnectionStatus() {
  const [state, setState] = useState<State>({ kind: 'checking' });
  const inFlight = useRef(false);
  const autoRetries = useRef(0);
  const retryTimer = useRef<number | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    if (retryTimer.current !== null) {
      window.clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ kind: 'checking' });

    try {
      const health = await getHealth(controller.signal);
      if (controller.signal.aborted) return;
      autoRetries.current = 0;
      setState({ kind: 'ok', health });
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError(0, 'UNKNOWN_ERROR', 'Could not read the server response.');
      setState({ kind: 'error', message: apiError.message, code: apiError.code });

      const transient =
        apiError.code === 'NETWORK_ERROR' ||
        apiError.code === 'TIMEOUT' ||
        apiError.code === 'SERVICE_UNAVAILABLE';
      if (transient && autoRetries.current < 1) {
        autoRetries.current += 1;
        retryTimer.current = window.setTimeout(() => {
          retryTimer.current = null;
          void load();
        }, 5000);
      }
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      controllerRef.current?.abort();
      if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
    };
  }, [load]);

  const retry = () => {
    autoRetries.current = 0;
    void load();
  };

  const overall = state.kind === 'ok' ? state.health.overallStatus : null;
  const isOk = overall === 'operational';
  const isError =
    state.kind === 'error' ||
    overall === 'unavailable' ||
    overall === 'configuration_error';

  return (
    <div className="card connection-card" role="status" aria-live="polite">
      <div className="connection-head">
        {state.kind === 'ok' && isOk ? (
          <CheckCircle2 size={20} color="var(--success)" aria-hidden="true" />
        ) : isError ? (
          <ServerCrash size={20} color="var(--danger)" aria-hidden="true" />
        ) : state.kind === 'ok' ? (
          <TriangleAlert size={20} color="var(--warning, #b45309)" aria-hidden="true" />
        ) : (
          <Server size={20} color="var(--text-muted)" aria-hidden="true" />
        )}
        <h3 style={{ margin: 0 }}>System status</h3>
      </div>

      {state.kind === 'checking' && (
        <p className="muted">Checking connectivity with the backend…</p>
      )}

      {state.kind === 'error' && (
        <>
          <p className="status-error">{state.message}</p>
          {state.code === 'NETWORK_ERROR' && (
            <p className="field-hint">
              The API address for this build may be missing or incorrect. Check that the backend is
              running and that VITE_API_URL points to it.
            </p>
          )}
          <button type="button" className="btn btn-secondary" onClick={retry}>
            <RefreshCw size={16} aria-hidden="true" />
            Try again
          </button>
        </>
      )}

      {state.kind === 'ok' && (
        <>
          <p className={isOk ? 'status-ok' : isError ? 'status-error' : 'status-warn'}>
            {STATUS_LABEL[overall ?? 'degraded']}
            {state.health.overallMessage ? ` — ${state.health.overallMessage}` : ''}
          </p>
          <dl className="status-list">
            <div>
              <dt>API</dt>
              <dd className={checkClass(state.health.checks.api)}>
                {checkLabel(state.health.checks.api)}
              </dd>
            </div>
            <div>
              <dt>Database</dt>
              <dd className={checkClass(state.health.checks.database)}>
                {checkLabel(state.health.checks.database)}
              </dd>
            </div>
            <div>
              <dt>Authentication</dt>
              <dd className={checkClass(state.health.checks.auth)}>
                {checkLabel(state.health.checks.auth)}
              </dd>
            </div>
            <div>
              <dt>Storage</dt>
              <dd className={checkClass(state.health.checks.storage)}>
                {checkLabel(state.health.checks.storage)}
              </dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd className={checkClass(state.health.checks.email)}>
                {checkLabel(state.health.checks.email)}
              </dd>
            </div>
            <div>
              <dt>Environment</dt>
              <dd>{state.health.environment}</dd>
            </div>
          </dl>
          <button type="button" className="btn btn-secondary" onClick={retry}>
            <RefreshCw size={16} aria-hidden="true" />
            Check again
          </button>
        </>
      )}
    </div>
  );
}
