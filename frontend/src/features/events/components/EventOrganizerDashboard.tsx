import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, Megaphone, X } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import * as eventService from '../services/eventService';
import {
  formatEventDateTime,
  formatEventDate,
  registrationLabel,
} from '../eventUtils';
import type {
  AttendeePage,
  AttendeeView,
  EventAnnouncement,
  EventRegistrationStatus,
  EventSummary,
} from '../types';
import '../events.css';

const STATUS_FILTERS: (EventRegistrationStatus | 'ALL')[] = [
  'ALL',
  'PENDING',
  'CONFIRMED',
  'WAITLISTED',
  'CANCELLED',
  'REJECTED',
];

interface Props {
  event: EventSummary;
  onEventUpdated: (event: EventSummary) => void;
}

export default function EventOrganizerDashboard({ event, onEventUpdated }: Props) {
  const [status, setStatus] = useState<EventRegistrationStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const [attendees, setAttendees] = useState<AttendeePage | null>(null);
  const [loadingAttendees, setLoadingAttendees] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [posting, setPosting] = useState(false);
  const [announcements, setAnnouncements] = useState<EventAnnouncement[]>([]);
  const [cancelling, setCancelling] = useState(false);

  const loadAttendees = useCallback(async (signal?: AbortSignal) => {
    setLoadingAttendees(true);
    setError(null);
    try {
      const result = await eventService.listAttendees(event.id, status, page, signal);
      if (!signal?.aborted) setAttendees(result);
    } catch (caught) {
      if (!signal?.aborted) {
        setError(caught instanceof Error ? caught.message : 'Registrations could not be loaded.');
      }
    } finally {
      if (!signal?.aborted) setLoadingAttendees(false);
    }
  }, [event.id, status, page]);

  useEffect(() => {
    const controller = new AbortController();
    void loadAttendees(controller.signal);
    return () => controller.abort();
  }, [loadAttendees]);

  useEffect(() => {
    const controller = new AbortController();
    eventService
      .listAnnouncements(event.id, controller.signal)
      .then(setAnnouncements)
      .catch(() => undefined);
    return () => controller.abort();
  }, [event.id]);

  const review = async (attendee: AttendeeView, decision: 'APPROVE' | 'REJECT') => {
    setBusyUser(attendee.userId);
    setError(null);
    setNotice(null);
    try {
      await eventService.reviewRegistration(event.id, attendee.userId, decision);
      setNotice(
        decision === 'APPROVE'
          ? `${attendee.displayName} was approved.`
          : `${attendee.displayName} was not approved.`,
      );
      await loadAttendees();
      onEventUpdated(await eventService.getEvent(event.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The registration could not be reviewed.');
    } finally {
      setBusyUser(null);
    }
  };

  const postAnnouncement = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setPosting(true);
    setError(null);
    setNotice(null);
    try {
      const created = await eventService.createAnnouncement(event.id, {
        title: announcementTitle.trim(),
        body: announcementBody.trim(),
      });
      setAnnouncements((current) => [created, ...current]);
      setAnnouncementTitle('');
      setAnnouncementBody('');
      setNotice('Announcement posted. Confirmed attendees were notified.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The announcement could not be posted.');
    } finally {
      setPosting(false);
    }
  };

  const cancelEvent = async () => {
    if (!window.confirm('Cancel this event? Registered attendees will be notified.')) return;
    setCancelling(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await eventService.cancelEvent(event.id);
      onEventUpdated(updated);
      setNotice('Event cancelled. Registered attendees were notified.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The event could not be cancelled.');
    } finally {
      setCancelling(false);
    }
  };

  const pendingCount = attendees?.items.filter((item) => item.status === 'PENDING').length ?? 0;

  return (
    <div className="organizer-dashboard">
      <div className="page-heading">
        <div>
          <h1>{event.title}</h1>
          <p>Organiser dashboard · {registrationLabel(event.viewer.registrationStatus)}</p>
        </div>
        <div className="phase6-head-actions">
          <Link to={`/events/${event.id}`} className="btn btn-secondary">View public page</Link>
          <Link to={`/events/${event.id}/edit`} className="btn btn-secondary">Edit event</Link>
          {event.status === 'PUBLISHED' ? (
            <button type="button" className="btn btn-secondary" disabled={cancelling} onClick={() => void cancelEvent()}>
              {cancelling ? 'Cancelling…' : 'Cancel event'}
            </button>
          ) : null}
        </div>
      </div>

      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      <section className="card organizer-stats" aria-label="Registration statistics">
        <div><span>Total registrations</span><strong>{event.attendeeCount}</strong></div>
        <div><span>Capacity</span><strong>{event.maximumCapacity ?? 'Unlimited'}</strong></div>
        <div><span>Pending approval in this page</span><strong>{pendingCount}</strong></div>
        <div><span>Status</span><strong>{event.status === 'CANCELLED' ? 'Cancelled' : 'Published'}</strong></div>
      </section>

      <section className="card organizer-panel">
        <div className="filter-card-head">
          <h2>Registrations</h2>
          <label className="field-label" htmlFor="attendee-status">Filter by status</label>
        </div>
        <div className="organizer-filter-row">
          <select id="attendee-status" className="select" value={status} onChange={(e) => { setStatus(e.target.value as EventRegistrationStatus | 'ALL'); setPage(1); }}>
            {STATUS_FILTERS.map((item) => <option key={item} value={item}>{item === 'ALL' ? 'All registrations' : registrationLabel(item)}</option>)}
          </select>
        </div>

        {loadingAttendees ? (
          <LoadingScreen message="Loading registrations…" />
        ) : attendees && attendees.items.length > 0 ? (
          <ul className="attendee-list">
            {attendees.items.map((item) => (
              <li key={item.userId} className="attendee-row">
                <Link to={`/people/${item.userId}`} className="connection-person">
                  <ProfileAvatar url={item.avatarUrl} name={item.displayName} size="sm" />
                  <span>
                    <strong>{item.displayName}</strong>
                    {item.username ? <span className="person-meta">@{item.username}</span> : null}
                    <span className="field-hint">Registered {formatEventDate(item.rsvpAt, event.timezone)}</span>
                  </span>
                </Link>
                <span className={`registration-pill registration-${item.status.toLowerCase()}`}>{registrationLabel(item.status)}</span>
                <div className="attendee-actions">
                  {item.status === 'PENDING' ? (
                    <>
                      <button type="button" className="btn btn-primary btn-small" disabled={busyUser === item.userId} onClick={() => void review(item, 'APPROVE')}>
                        <Check size={15} aria-hidden="true" /> Approve
                      </button>
                      <button type="button" className="btn btn-secondary btn-small" disabled={busyUser === item.userId} onClick={() => void review(item, 'REJECT')}>
                        <X size={15} aria-hidden="true" /> Reject
                      </button>
                    </>
                  ) : null}
                  {item.status === 'CONFIRMED' ? (
                    <button type="button" className="btn btn-secondary btn-small" disabled={busyUser === item.userId} onClick={() => void review(item, 'REJECT')}>
                      <X size={15} aria-hidden="true" /> Remove
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="field-hint">No registrations match this filter.</p>
        )}

        {attendees && (page > 1 || attendees.hasMore) ? (
          <div className="pagination">
            <button type="button" className="btn btn-secondary" disabled={page <= 1 || loadingAttendees} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
            <span className="pagination-status">Page {page}</span>
            <button type="button" className="btn btn-secondary" disabled={!attendees.hasMore || loadingAttendees} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        ) : null}
      </section>

      <section className="card organizer-panel">
        <h2><Megaphone size={18} aria-hidden="true" /> Announcements</h2>
        <form className="form" onSubmit={(e) => void postAnnouncement(e)}>
          <div className="field">
            <label className="field-label" htmlFor="announcement-title">Title</label>
            <input id="announcement-title" className="input" maxLength={120} value={announcementTitle} onChange={(e) => setAnnouncementTitle(e.target.value)} required />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="announcement-body">Message</label>
            <textarea id="announcement-body" className="textarea" rows={3} maxLength={2000} value={announcementBody} onChange={(e) => setAnnouncementBody(e.target.value)} required />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={posting}>{posting ? 'Posting…' : 'Post announcement'}</button>
          </div>
        </form>
        {announcements.length > 0 ? (
          <ul className="event-announcements">
            {announcements.map((item) => (
              <li key={item.id} className="event-announcement">
                <strong>{item.title}</strong>
                <span className="field-hint">{formatEventDateTime(item.createdAt, event.timezone)}</span>
                <p>{item.body}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
