import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import * as adminService from '../services/adminService';
import type { ActiveRestrictionItem } from '../types';
import '../../../styles/admin.css';

export default function AccountRestrictions() {
  const { me } = useAuth();
  const canReactivate = me?.user.permissions.includes('users.suspend') ?? false;

  const [items, setItems] = useState<ActiveRestrictionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await adminService.listRestrictions());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load account restrictions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function reactivate(item: ActiveRestrictionItem) {
    if (!window.confirm(`Reactivate ${item.email ?? 'this account'}?`)) return;
    setSavingUserId(item.userId);
    setError(null);
    setNotice(null);
    try {
      await adminService.setAccountStatus(item.userId, 'ACTIVE');
      setNotice(`${item.email ?? 'The account'} is active again.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The account could not be reactivated.');
    } finally {
      setSavingUserId(null);
    }
  }

  return (
    <div className="admin-page">
      <div className="page-heading">
        <div>
          <h1>Account restrictions</h1>
          <p>Active account and messaging restrictions. Suspended members cannot use the platform.</p>
        </div>
      </div>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}
      {notice ? (
        <Alert variant="success">
          <p>{notice}</p>
        </Alert>
      ) : null}

      <section className="card admin-panel" aria-labelledby="restrictions-heading">
        <div className="admin-panel-heading">
          <div>
            <h2 id="restrictions-heading">
              <ShieldCheck size={20} aria-hidden="true" /> Active restrictions
            </h2>
            <p>{items.length} active restrictions</p>
          </div>
        </div>

        {loading ? (
          <LoadingScreen message="Loading active restrictions…" />
        ) : items.length === 0 ? (
          <div className="empty-state">
            <p>No active restrictions.</p>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Account</th>
                  <th scope="col">Type</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Started</th>
                  <th scope="col">Ends</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.restrictionId}>
                    <td>
                      <strong>{item.email ?? item.userId}</strong>
                      <br />
                      <small>{item.roleSlug ?? 'No role'}</small>
                    </td>
                    <td>
                      <span className={`admin-badge ${item.kind === 'ACCOUNT' ? 'admin-badge-danger' : ''}`}>
                        {item.kind === 'ACCOUNT' ? 'Account' : 'Messaging'}
                      </span>
                    </td>
                    <td>{item.reason}</td>
                    <td>{new Date(item.createdAt).toLocaleString()}</td>
                    <td>{item.expiresAt ? new Date(item.expiresAt).toLocaleString() : 'No expiry'}</td>
                    <td>
                      {item.kind === 'ACCOUNT' && canReactivate ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={savingUserId === item.userId}
                          onClick={() => void reactivate(item)}
                        >
                          {savingUserId === item.userId ? 'Saving…' : 'Reactivate'}
                        </button>
                      ) : (
                        <small>
                          {item.kind === 'MESSAGING'
                            ? 'End it in the moderation console'
                            : 'Read only'}
                        </small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
