import { useEffect, useState } from 'react';
import { Eye, RefreshCw, X } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatMessageTime } from '../../messaging/utils/format';
import * as statusService from '../services/statusService';
import type { StatusViewersResult } from '../types';

interface Props {
  statusId: string;
  onClose: () => void;
}

function viewedLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return `Today at ${formatMessageTime(value)}`;
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function StatusViewersPanel({ statusId, onClose }: Props) {
  const [result, setResult] = useState<StatusViewersResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    statusService
      .getStatusViewers(statusId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'The viewers could not be loaded.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [statusId, reloadKey]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="st-modal-backdrop st-viewers-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="st-viewers-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="st-viewers-title"
      >
        <header className="st-viewers-head">
          <div>
            <span className="st-viewers-eyebrow">Status activity</span>
            <h2 id="st-viewers-title">Viewers</h2>
          </div>
          <button type="button" className="msg-icon-btn" aria-label="Close viewers" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="st-viewers-summary">
          <span className="st-viewers-total-icon" aria-hidden="true">
            <Eye size={19} />
          </span>
          <div>
            <strong>{result ? result.total : loading ? '…' : 0} unique viewers</strong>
            <span>Only you can see who viewed your status.</span>
          </div>
          <button
            type="button"
            className="msg-icon-btn"
            aria-label="Refresh viewers"
            title="Refresh viewers"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
          >
            <RefreshCw size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="st-viewers-body">
          {error ? (
            <Alert variant="error">
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-secondary st-file-btn"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </button>
            </Alert>
          ) : loading ? (
            <div className="st-viewers-skeletons" aria-hidden="true">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="st-viewers-skeleton" />
              ))}
            </div>
          ) : !result || result.viewers.length === 0 ? (
            <div className="st-viewers-empty">
              <Eye size={28} aria-hidden="true" />
              <h3>No views yet</h3>
              <p>When a member opens this status, their name appears here.</p>
            </div>
          ) : (
            <ul className="st-viewers-list">
              {result.viewers.map((viewer) => (
                <li key={viewer.userId} className="st-viewer-row">
                  <ProfileAvatar url={viewer.avatarUrl} name={viewer.displayName} size="sm" />
                  <div className="st-viewer-info">
                    <strong>{viewer.displayName}</strong>
                    {viewer.username ? <span>@{viewer.username}</span> : null}
                  </div>
                  <time dateTime={viewer.viewedAt} className="st-viewer-time">
                    {viewedLabel(viewer.viewedAt)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
