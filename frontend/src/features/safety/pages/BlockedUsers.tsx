import { useEffect, useState } from 'react';
import { ShieldOff } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatDate } from '../../../utils/formatDate';
import * as safetyService from '../services/safetyService';
import type { BlockedUser } from '../types';
import '../../../styles/phase6.css';

export default function BlockedUsers() {
  const [items, setItems] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    safetyService
      .listBlocked(1, controller.signal)
      .then((page) => setItems(page.items))
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'The blocked list could not load.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function unblock(user: BlockedUser) {
    setError(null);
    try {
      await safetyService.unblockUser(user.userId);
      setItems((current) => current.filter((item) => item.userId !== user.userId));
      setNotice(`${user.displayName} is unblocked. Old connections and requests are not restored.`);
      setConfirming(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The member could not be unblocked.');
    }
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Blocked members</h1>
          <p>Only you can see this list.</p>
        </div>
      </header>

      {error && <Alert variant="error">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {loading ? (
        <p>Loading…</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <ShieldOff size={28} aria-hidden="true" />
          <h2>You have not blocked anyone</h2>
          <p>Use “Block” on a member profile or in a conversation when you need to.</p>
        </div>
      ) : (
        <ul className="phase6-person-list">
          {items.map((user) => (
            <li key={user.userId} className="card phase6-person-card">
              <ProfileAvatar url={user.avatarUrl} name={user.displayName} size="md" />
              <div className="phase6-person-body">
                <strong>{user.displayName}</strong>
                <span className="phase6-muted">
                  {[user.city, user.country].filter(Boolean).join(', ') || 'Location not set'}
                </span>
                <span className="phase6-muted">Blocked on {formatDate(user.blockedAt)}</span>
              </div>
              {confirming === user.userId ? (
                <div className="phase6-confirm">
                  <p>Communication becomes possible again. Old connections are not restored.</p>
                  <button type="button" className="btn btn-primary" onClick={() => unblock(user)}>
                    Yes, unblock
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setConfirming(null)}>
                    Keep blocked
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfirming(user.userId)}
                >
                  Unblock
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
