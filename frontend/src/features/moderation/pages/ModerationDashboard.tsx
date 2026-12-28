import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import { formatDate } from '../../../utils/formatDate';
import * as moderationService from '../services/moderationService';
import type { ModerationStats } from '../types';
import '../../../styles/phase6.css';

export default function ModerationDashboard() {
  const [stats, setStats] = useState<ModerationStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    moderationService
      .getStats(controller.signal)
      .then(setStats)
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'The statistics could not load.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  if (loading) return <p>Loading moderation dashboard…</p>;

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Moderation dashboard</h1>
          <p>Review reports, take action, and keep a full record.</p>
        </div>
        <div className="phase6-head-actions">
          <Link className="btn btn-primary" to="/moderation/reports">
            Open report queue
          </Link>
          <Link className="btn btn-secondary" to="/moderation/history">
            Action history
          </Link>
        </div>
      </header>

      {error && <Alert variant="error">{error}</Alert>}

      {stats && (
        <>
          <div className="phase6-stats">
            {[
              { label: 'Pending', value: stats.counts.pending },
              { label: 'Under review', value: stats.counts.underReview },
              { label: 'Action taken', value: stats.counts.actionTaken },
              { label: 'Dismissed', value: stats.counts.dismissed },
              { label: 'Resolved', value: stats.counts.resolved },
              { label: 'Assigned to me', value: stats.counts.assignedToMe },
            ].map((item) => (
              <div className="card phase6-stat" key={item.label}>
                <span className="phase6-stat-value">{item.value}</span>
                <span className="phase6-muted">{item.label}</span>
              </div>
            ))}
          </div>

          <h2>Recent moderation actions</h2>
          {stats.recentActions.length === 0 ? (
            <p className="phase6-muted">No moderation action has been recorded yet.</p>
          ) : (
            <ul className="phase6-report-list">
              {stats.recentActions.map((action) => (
                <li key={action.id} className="card phase6-report-card">
                  <div className="phase6-report-top">
                    <strong>{action.actionType.replaceAll('_', ' ').toLowerCase()}</strong>
                    <span className="phase6-muted">{formatDate(action.createdAt)}</span>
                  </div>
                  <p className="phase6-report-text">{action.reason}</p>
                  <Link className="phase6-link" to={`/moderation/reports/${action.reportId}`}>
                    View report
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
