import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import Modal from '../../safety/components/Modal';
import { formatDate } from '../../../utils/formatDate';
import {
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  type ReportStatus,
} from '../../safety/types';
import { MODERATION_ACTIONS, type ModerationActionType, type ReportDetail } from '../types';
import * as moderationService from '../services/moderationService';
import '../../../styles/phase6.css';

const NEXT_STATUS: Record<ReportStatus, ReportStatus[]> = {
  PENDING: ['UNDER_REVIEW', 'DISMISSED', 'RESOLVED'],
  UNDER_REVIEW: ['ACTION_TAKEN', 'DISMISSED', 'RESOLVED'],
  ACTION_TAKEN: ['RESOLVED'],
  DISMISSED: [],
  RESOLVED: [],
};

export default function ReportReview() {
  const { id = '' } = useParams();
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const [actionOpen, setActionOpen] = useState(false);
  const [actionType, setActionType] = useState<ModerationActionType>('WARN_USER');
  const [reason, setReason] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    setError(null);
    try {
      const result = await moderationService.getReport(id, signal);
      setDetail(result);
    } catch (caught) {
      if (signal?.aborted) return;
      setError(caught instanceof Error ? caught.message : 'The report could not load.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function run(task: () => Promise<ReportDetail>, message: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await task();
      setDetail(updated);
      setNotice(message);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The change could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  async function submitAction() {
    if (reason.trim().length < 3) {
      setError('Give a reason for the action.');
      return;
    }
    await run(
      () =>
        moderationService.addAction(id, {
          actionType,
          reason: reason.trim(),
          ...(internalNote.trim() ? { internalNote: internalNote.trim() } : {}),
          ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
        }),
      'The moderation action is recorded.',
    );
    setActionOpen(false);
    setReason('');
    setInternalNote('');
    setExpiresAt('');
  }

  if (loading) return <p>Loading report…</p>;

  if (!detail) {
    return (
      <section>
        {error && <Alert variant="error">{error}</Alert>}
        <p>
          The report is not available. <Link to="/moderation/reports">Back to the queue</Link>
        </p>
      </section>
    );
  }

  const closed = detail.status === 'DISMISSED' || detail.status === 'RESOLVED';
  const nextStatuses = NEXT_STATUS[detail.status];

  return (
    <section className="phase6-review">
      <header className="page-head">
        <div>
          <h1>Report review</h1>
          <p>
            Reference <code>{detail.id.slice(0, 8)}</code> · {formatDate(detail.createdAt)}
          </p>
        </div>
        <Link className="btn btn-secondary" to="/moderation/reports">
          Back to queue
        </Link>
      </header>

      {error && <Alert variant="error">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      <div className="card phase6-review-card">
        <div className="phase6-report-top">
          <strong>{REPORT_REASON_LABELS[detail.reason]}</strong>
          <span className={`chip phase6-status phase6-status-${detail.status.toLowerCase()}`}>
            {REPORT_STATUS_LABELS[detail.status]}
          </span>
        </div>
        <dl className="phase6-details">
          <dt>Target</dt>
          <dd>
            {detail.target.type.toLowerCase()} · {detail.target.title}
            {detail.target.subtitle ? ` · ${detail.target.subtitle}` : ''}
          </dd>
          <dt>About</dt>
          <dd>{detail.reportedUser?.displayName ?? 'Content, not a person'}</dd>
          <dt>Reporter</dt>
          <dd>{detail.reporter.displayName}</dd>
          <dt>Assigned to</dt>
          <dd>{detail.assignedModeratorName ?? 'No moderator yet'}</dd>
          <dt>Description</dt>
          <dd>{detail.description ?? 'No description given'}</dd>
        </dl>

        {!detail.canReview && (
          <Alert variant="error">You cannot review a report you filed. Ask another moderator.</Alert>
        )}
      </div>

      {detail.evidence && (
        <div className="card phase6-review-card">
          <h2>Reported message</h2>
          <p className="phase6-muted">
            Sent {formatDate(detail.evidence.messageCreatedAt)} · captured{' '}
            {formatDate(detail.evidence.capturedAt)}
          </p>
          <pre className="phase6-evidence">{detail.evidence.content ?? 'No content stored'}</pre>
        </div>
      )}

      <div className="card phase6-review-card">
        <h2>Workflow</h2>
        <div className="phase6-actions-row">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy || !detail.canReview || closed}
            onClick={() => run(() => moderationService.assignReport(id), 'Report assigned to you.')}
          >
            Assign to me
          </button>
          {nextStatuses.map((status) => (
            <button
              key={status}
              type="button"
              className="btn btn-secondary"
              disabled={busy || !detail.canReview}
              onClick={() => run(() => moderationService.setStatus(id, status), `Status changed to ${REPORT_STATUS_LABELS[status]}.`)}
            >
              Mark {REPORT_STATUS_LABELS[status].toLowerCase()}
            </button>
          ))}
          {detail.target.type === 'EVENT' ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || !detail.canReview}
                onClick={() => {
                  const reason = window.prompt('Reason for hiding this event (3 to 500 characters):');
                  if (!reason || reason.trim().length < 3) return;
                  void run(
                    () =>
                      moderationService
                        .setEventHidden(detail.target.id, true, reason.trim())
                        .then(() => moderationService.getReport(id)),
                    'Event hidden from members.',
                  );
                }}
              >
                Hide event
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || !detail.canReview}
                onClick={() => {
                  const reason = window.prompt('Reason for restoring this event (3 to 500 characters):');
                  if (!reason || reason.trim().length < 3) return;
                  void run(
                    () =>
                      moderationService
                        .setEventHidden(detail.target.id, false, reason.trim())
                        .then(() => moderationService.getReport(id)),
                    'Event restored.',
                  );
                }}
              >
                Restore event
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !detail.canReview || closed}
            onClick={() => setActionOpen(true)}
          >
            Take moderation action
          </button>
        </div>
      </div>

      <div className="card phase6-review-card">
        <h2>Status history</h2>
        <ul className="phase6-history">
          {detail.history.map((event, index) => (
            <li key={`${event.changedAt}-${index}`}>
              {event.fromStatus ? `${REPORT_STATUS_LABELS[event.fromStatus]} → ` : 'Created as '}
              {REPORT_STATUS_LABELS[event.toStatus]} · {formatDate(event.changedAt)}
            </li>
          ))}
        </ul>
      </div>

      <div className="card phase6-review-card">
        <h2>Moderation actions</h2>
        {detail.actions.length === 0 ? (
          <p className="phase6-muted">No action recorded yet.</p>
        ) : (
          <ul className="phase6-history">
            {detail.actions.map((action) => (
              <li key={action.id}>
                <strong>{action.actionType.replaceAll('_', ' ').toLowerCase()}</strong> ·{' '}
                {formatDate(action.createdAt)}
                <div className="phase6-muted">Reason: {action.reason}</div>
                {action.expiresAt && (
                  <div className="phase6-muted">Ends {formatDate(action.expiresAt)}</div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card phase6-review-card">
        <h2>Internal notes</h2>
        <p className="phase6-muted">Only moderators can read these notes.</p>
        <ul className="phase6-history">
          {detail.notes.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.authorName}</strong> · {formatDate(entry.createdAt)}
              <div>{entry.note}</div>
            </li>
          ))}
        </ul>
        <label className="field">
          <span className="field-label">New note</span>
          <textarea
            className="textarea"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={!detail.canReview}
          />
        </label>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy || note.trim().length === 0 || !detail.canReview}
          onClick={() =>
            run(() => moderationService.addNote(id, note.trim()), 'Note saved.').then(() => setNote(''))
          }
        >
          Save note
        </button>
      </div>

      {actionOpen && (
        <Modal
          title="Confirm moderation action"
          onClose={() => setActionOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setActionOpen(false)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={submitAction} disabled={busy}>
                {busy ? 'Saving…' : 'Confirm action'}
              </button>
            </>
          }
        >
          <p>
            Target: <strong>{detail.reportedUser?.displayName ?? detail.target.title}</strong>
          </p>
          <div className="field">
            <label className="field-label" htmlFor="action-type">Action</label>
            <select
              id="action-type"
              className="select"
              value={actionType}
              onChange={(event) => setActionType(event.target.value as ModerationActionType)}
            >
              {MODERATION_ACTIONS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="action-reason">Reason (shown to the member where relevant)</label>
            <textarea
              id="action-reason"
              className="textarea"
              rows={2}
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="action-expiry">End date (optional)</label>
            <input
              id="action-expiry"
              className="input"
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="action-note">Internal note (optional)</label>
            <textarea
              id="action-note"
              className="textarea"
              rows={2}
              maxLength={2000}
              value={internalNote}
              onChange={(event) => setInternalNote(event.target.value)}
            />
          </div>
        </Modal>
      )}
    </section>
  );
}
