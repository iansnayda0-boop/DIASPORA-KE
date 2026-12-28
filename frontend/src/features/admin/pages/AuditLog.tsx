import { useEffect, useState } from 'react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import * as adminService from '../services/adminService';
import type { AuditItem } from '../types';
import '../../../styles/admin.css';

const PAGE_SIZE = 50;

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    adminService
      .listAudit(page, PAGE_SIZE)
      .then((result) => {
        if (active) setItems(result);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : 'Could not load the audit log.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page]);

  return (
    <div className="admin-page">
      <div className="page-heading">
        <div>
          <h1>Audit log</h1>
          <p>Immutable records of role, permission, and account-management actions.</p>
        </div>
      </div>

      {error ? <Alert variant="error"><p>{error}</p></Alert> : null}
      <section className="card admin-panel" aria-label="Recent administrative activity">
        {loading ? <LoadingScreen message="Loading audit events…" /> : items.length === 0 ? (
          <div className="empty-state"><p>No audit events on this page.</p></div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Action</th>
                  <th scope="col">Actor</th>
                  <th scope="col">Target</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.createdAt).toLocaleString()}</td>
                    <td><span className="admin-badge">{item.action.replaceAll('_', ' ')}</span></td>
                    <td>{item.actorId ?? 'System/bootstrap'}</td>
                    <td>{[item.targetType, item.targetId].filter(Boolean).join(': ') || '—'}</td>
                    <td><pre className="admin-audit-metadata">{JSON.stringify(item.metadata, null, 2)}</pre></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="admin-pagination">
          <button type="button" className="btn btn-secondary btn-sm" disabled={loading || page <= 1} onClick={() => setPage((current) => current - 1)}>
            Previous
          </button>
          <span>Page {page}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={loading || items.length < PAGE_SIZE} onClick={() => setPage((current) => current + 1)}>
            Next
          </button>
        </div>
      </section>
    </div>
  );
}
