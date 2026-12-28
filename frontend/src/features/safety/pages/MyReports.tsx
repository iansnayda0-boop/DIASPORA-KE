import { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import { formatDate } from '../../../utils/formatDate';
import * as safetyService from '../services/safetyService';
import {
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  type MyReport,
} from '../types';
import '../../../styles/phase6.css';

export default function MyReports() {
  const [items, setItems] = useState<MyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    safetyService
      .myReports(1, controller.signal)
      .then((page) => setItems(page.items))
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'Your reports could not load.');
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
          <h1>My reports</h1>
          <p>Track the reports you sent. Internal notes stay private.</p>
        </div>
      </header>

      {error && <Alert variant="error">{error}</Alert>}

      {loading ? (
        <p>Loading…</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <FileText size={28} aria-hidden="true" />
          <h2>You have not sent a report</h2>
          <p>Use “Report” on a profile, a message, a community or an event.</p>
        </div>
      ) : (
        <ul className="phase6-report-list">
          {items.map((report) => (
            <li key={report.id} className="card phase6-report-card">
              <div className="phase6-report-top">
                <strong>{REPORT_REASON_LABELS[report.reason]}</strong>
                <span className={`chip phase6-status phase6-status-${report.status.toLowerCase()}`}>
                  {REPORT_STATUS_LABELS[report.status]}
                </span>
              </div>
              <p className="phase6-muted">
                {report.targetType.toLowerCase()} · sent {formatDate(report.createdAt)}
              </p>
              {report.description && <p className="phase6-report-text">{report.description}</p>}
              <p className="phase6-muted">
                Reference: <code>{report.id.slice(0, 8)}</code>
                {report.resolvedAt && ` · closed ${formatDate(report.resolvedAt)}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
