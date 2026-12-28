import { useState } from 'react';
import Alert from '../../../components/feedback/Alert';
import Modal from './Modal';
import * as safetyService from '../services/safetyService';
import {
  REPORT_REASONS,
  type ReportReason,
  type ReportTargetType,
} from '../types';

interface Props {
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  onClose: () => void;
  onReported?: () => void;
}

export default function ReportDialog({
  targetType,
  targetId,
  targetLabel,
  onClose,
  onReported,
}: Props) {
  const [reason, setReason] = useState<ReportReason>('HARASSMENT');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const needsDescription = reason === 'OTHER';

  async function submit() {
    if (needsDescription && description.trim().length < 10) {
      setError('Describe the problem in at least 10 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await safetyService.submitReport({
        targetType,
        targetId,
        reason,
        ...(description.trim() ? { description: description.trim() } : {}),
      });
      setDone(true);
      onReported?.();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The report could not be sent.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Report ${targetLabel}`}
      onClose={onClose}
      footer={
        done ? (
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
              {busy ? 'Sending…' : 'Send report'}
            </button>
          </>
        )
      }
    >
      {error && <Alert variant="error">{error}</Alert>}
      {done ? (
        <Alert variant="success">
          Thank you. A moderator will review the report. You can see its status on the “My
          reports” page.
        </Alert>
      ) : (
        <>
          <p>
            A report does not prove wrongdoing. It tells the moderators to look. Your name is
            not shown to the reported member.
          </p>
          <div className="field">
            <label className="field-label" htmlFor="report-reason">
              Reason
            </label>
            <select
              id="report-reason"
              className="select"
              value={reason}
              onChange={(event) => setReason(event.target.value as ReportReason)}
            >
              {REPORT_REASONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="report-description">
              What happened? {needsDescription ? '' : '(optional)'}
            </label>
            <textarea
              id="report-description"
              className="textarea"
              rows={4}
              maxLength={2000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={needsDescription ? 'Describe the problem (at least 10 characters)' : 'Add details that help the moderators.'}
            />
            <p className="field-hint">{description.length} / 2000</p>
          </div>
        </>
      )}
    </Modal>
  );
}
