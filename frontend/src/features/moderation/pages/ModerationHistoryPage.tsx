import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import { formatDate } from '../../../utils/formatDate';
import * as moderationService from '../services/moderationService';
import type { ActionHistoryItem } from '../types';
import '../../../styles/phase6.css';

export default function ModerationHistoryPage() {
  const [items, setItems] = useState<ActionHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    moderationService
      .actionHistory(1, controller.signal)
      .then((page) => setItems(page.items))
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'The history could not load.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Moderation history</h1>
          <p>Every privileged action is recorded and cannot be edited.</p>
        </div>
      </header>

      {error && <Alert variant="error">{error}</Alert>}

      {loading ? (
        <p>Loading history…</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <h2>No moderation actions yet</h2>
          <p>Actions appear here after a moderator records one.</p>
        </div>
      ) : (
        <ul className="phase6-report-list">
          {items.map((item) => (
            <li key={item.id} className="card phase6-report-card">
              <div className="phase6-report-top">
                <strong>{item.actionType.replaceAll('_', ' ').toLowerCase()}</strong>
                <span className="phase6-muted">{formatDate(item.createdAt)}</span>
              </div>
              <p className="phase6-muted">By {item.moderatorName}</p>
              <p className="phase6-report-text">{item.reason}</p>
              {item.expiresAt && <p className="phase6-muted">Ends {formatDate(item.expiresAt)}</p>}
              <Link className="phase6-link" to={`/moderation/reports/${item.reportId}`}>
                View report
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
