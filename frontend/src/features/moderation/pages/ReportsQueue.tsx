import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import { formatDate } from '../../../utils/formatDate';
import {
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  type ReportReason,
  type ReportStatus,
  type ReportTargetType,
} from '../../safety/types';
import * as moderationService from '../services/moderationService';
import type { ReportQueuePage } from '../types';
import '../../../styles/phase6.css';

const STATUSES: ReportStatus[] = ['PENDING', 'UNDER_REVIEW', 'ACTION_TAKEN', 'DISMISSED', 'RESOLVED'];
const TARGETS: ReportTargetType[] = ['USER', 'PROFILE', 'MESSAGE', 'COMMUNITY', 'EVENT'];

export default function ReportsQueue() {
  const [page, setPage] = useState<ReportQueuePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ReportStatus | ''>('');
  const [targetType, setTargetType] = useState<ReportTargetType | ''>('');
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [assigned, setAssigned] = useState<'all' | 'me' | 'unassigned'>('all');
  const [term, setTerm] = useState('');
  const [pageNumber, setPageNumber] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    moderationService
      .listReports(
        {
          status: status || undefined,
          targetType: targetType || undefined,
          reason: reason || undefined,
          assigned,
          q: term.trim() || undefined,
          page: pageNumber,
        },
        controller.signal,
      )
      .then(setPage)
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'The report queue could not load.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status, targetType, reason, assigned, term, pageNumber]);

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Report queue</h1>
          <p>Only members with moderation access can open this page.</p>
        </div>
      </header>

      {error && <Alert variant="error">{error}</Alert>}

      <div className="phase6-filters">
        <label className="field">
          <span className="field-label">Status</span>
          <select className="select" value={status} onChange={(event) => { setStatus(event.target.value as ReportStatus | ''); setPageNumber(1); }}>
            <option value="">All</option>
            {STATUSES.map((item) => (
              <option key={item} value={item}>{REPORT_STATUS_LABELS[item]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Target</span>
          <select className="select" value={targetType} onChange={(event) => { setTargetType(event.target.value as ReportTargetType | ''); setPageNumber(1); }}>
            <option value="">All</option>
            {TARGETS.map((item) => (
              <option key={item} value={item}>{item.toLowerCase()}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Reason</span>
          <select className="select" value={reason} onChange={(event) => { setReason(event.target.value as ReportReason | ''); setPageNumber(1); }}>
            <option value="">All</option>
            {REPORT_REASONS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Assignment</span>
          <select className="select" value={assigned} onChange={(event) => { setAssigned(event.target.value as typeof assigned); setPageNumber(1); }}>
            <option value="all">All</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
          </select>
        </label>
        <label className="field phase6-filter-search">
          <span className="field-label">Search description</span>
          <input
            className="input"
            type="search"
            value={term}
            onChange={(event) => { setTerm(event.target.value); setPageNumber(1); }}
            placeholder="Words from the report"
          />
        </label>
      </div>

      {loading ? (
        <p>Loading reports…</p>
      ) : !page || page.items.length === 0 ? (
        <div className="empty-state">
          <h2>No reports match these filters</h2>
          <p>Change the filters, or wait for new reports.</p>
        </div>
      ) : (
        <>
          <ul className="phase6-report-list">
            {page.items.map((report) => (
              <li key={report.id} className="card phase6-report-card">
                <div className="phase6-report-top">
                  <strong>
                    {REPORT_REASON_LABELS[report.reason]} · {report.targetType.toLowerCase()}
                  </strong>
                  <span className={`chip phase6-status phase6-status-${report.status.toLowerCase()}`}>
                    {REPORT_STATUS_LABELS[report.status]}
                  </span>
                </div>
                <p className="phase6-muted">
                  {report.reportedUser ? `About ${report.reportedUser.displayName}` : 'About content'}
                  {' · '}
                  {formatDate(report.createdAt)}
                  {' · '}
                  {report.assignedModeratorId ? 'assigned' : 'unassigned'}
                </p>
                <Link className="btn btn-secondary" to={`/moderation/reports/${report.id}`}>
                  Review report
                </Link>
              </li>
            ))}
          </ul>
          <div className="pagination">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPageNumber((value) => Math.max(1, value - 1))}
              disabled={pageNumber <= 1}
            >
              Previous
            </button>
            <span className="phase6-muted">
              Page {page.pagination.page} of {Math.max(1, page.pagination.totalPages)}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPageNumber((value) => value + 1)}
              disabled={pageNumber >= page.pagination.totalPages}
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}
