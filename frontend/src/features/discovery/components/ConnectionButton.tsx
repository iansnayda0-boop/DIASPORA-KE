import { useEffect, useState } from 'react';
import { Check, Clock, UserMinus, UserPlus, X } from 'lucide-react';
import * as connectionService from '../../connections/services/connectionService';
import type { ConnectionStateView } from '../types';
import '../../../styles/discovery.css';

interface Props {
  userId: string;
  displayName: string;
  connection: ConnectionStateView;
  allowConnectionRequests?: boolean;
  onChanged?: (next: ConnectionStateView) => void;
}

/** Real connection lifecycle actions backed by /connections endpoints. */
export default function ConnectionButton({
  userId,
  displayName,
  connection,
  allowConnectionRequests = true,
  onChanged,
}: Props) {
  const [state, setState] = useState(connection);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setState(connection);
  }, [connection]);

  const change = (next: ConnectionStateView) => {
    setState(next);
    setError(null);
    onChanged?.(next);
  };

  const run = async (work: () => Promise<ConnectionStateView>) => {
    setBusy(true);
    setError(null);
    try {
      change(await work());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The connection could not be updated.');
    } finally {
      setBusy(false);
    }
  };

  if (state.status === 'BLOCKED') {
    return <span className="connection-note">Blocked</span>;
  }

  return (
    <div className="connection-actions">
      {state.status === 'NOT_CONNECTED' ? (
        <button
          type="button"
          className="btn btn-primary btn-small"
          disabled={busy || !allowConnectionRequests}
          title={
            allowConnectionRequests ? undefined : 'This member is not accepting connection requests'
          }
          onClick={() =>
            void run(async () => {
              const result = await connectionService.sendRequest(userId);
              return { status: 'REQUEST_SENT', requestId: result.requestId, direction: 'OUTGOING' };
            })
          }
        >
          <UserPlus size={15} aria-hidden="true" />
          {busy ? 'Sending…' : 'Connect'}
        </button>
      ) : null}

      {state.status === 'REQUEST_SENT' && state.requestId ? (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await connectionService.cancelRequest(state.requestId!);
              return { status: 'NOT_CONNECTED', requestId: null, direction: null };
            })
          }
        >
          <Clock size={15} aria-hidden="true" />
          {busy ? 'Cancelling…' : 'Cancel request'}
        </button>
      ) : null}

      {state.status === 'REQUEST_RECEIVED' && state.requestId ? (
        <>
          <button
            type="button"
            className="btn btn-primary btn-small"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await connectionService.acceptRequest(state.requestId!);
                return { status: 'CONNECTED', requestId: state.requestId, direction: state.direction };
              })
            }
          >
            <Check size={15} aria-hidden="true" />
            {busy ? 'Working…' : 'Accept'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await connectionService.rejectRequest(state.requestId!);
                return { status: 'NOT_CONNECTED', requestId: null, direction: null };
              })
            }
          >
            <X size={15} aria-hidden="true" />
            Decline
          </button>
        </>
      ) : null}

      {state.status === 'CONNECTED' && state.requestId ? (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={busy}
          onClick={() => {
            if (!window.confirm(`Remove your connection with ${displayName}?`)) return;
            void run(async () => {
              await connectionService.removeConnection(state.requestId!);
              return { status: 'NOT_CONNECTED', requestId: null, direction: null };
            });
          }}
        >
          <UserMinus size={15} aria-hidden="true" />
          {busy ? 'Removing…' : 'Connected'}
        </button>
      ) : null}

      {error ? (
        <p className="field-error connection-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
