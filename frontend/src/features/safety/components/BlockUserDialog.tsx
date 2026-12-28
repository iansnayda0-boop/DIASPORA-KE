import { useState } from 'react';
import Alert from '../../../components/feedback/Alert';
import Modal from './Modal';
import * as safetyService from '../services/safetyService';

interface Props {
  userId: string;
  displayName: string;
  onClose: () => void;
  onBlocked: () => void;
}

export default function BlockUserDialog({ userId, displayName, onClose, onBlocked }: Props) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await safetyService.blockUser(userId, reason.trim() || undefined);
      onBlocked();
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The member could not be blocked.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Block ${displayName}?`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={submit} disabled={busy}>
            {busy ? 'Blocking…' : 'Block member'}
          </button>
        </>
      }
    >
      {error && <Alert variant="error">{error}</Alert>}
      <p>
        You will not see each other in discovery. Neither of you can send messages or
        connection requests. Any pending request is cancelled and any active connection is
        removed. Old messages stay stored.
      </p>
      <label className="field">
        <span className="field-label">Reason (optional, only you can read it)</span>
        <textarea
          className="textarea"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="For example: unwanted messages"
        />
      </label>
    </Modal>
  );
}
