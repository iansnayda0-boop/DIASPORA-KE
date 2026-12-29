import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CalendarDays,
  Clock,
  ExternalLink,
  Flag,
  MapPin,
  MessageSquare,
  Settings,
  Share2,
  Users,
  Video,
} from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import ReportDialog from '../../safety/components/ReportDialog';
import EventRegistrationButton from '../components/EventRegistrationButton';
import * as eventService from '../services/eventService';
import { startConversation } from '../../messaging/services/messagingService';
import { browserTimeZone } from '../services/eventService';
import {
  formatEventDateTime,
  formatEventTime,
  registrationLabel,
} from '../eventUtils';
import type { EventAnnouncement, EventSummary } from '../types';
import '../events.css';

export default function EventDetail() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventSummary | null>(null);
  const [announcements, setAnnouncements] = useState<EventAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    eventService
      .getEvent(id, controller.signal)
      .then(async (result) => {
        if (controller.signal.aborted) return;
        setEvent(result);
        setLoading(false);
        if (result.viewer.canManage || result.viewer.registrationStatus === 'CONFIRMED') {
          try {
            setAnnouncements(await eventService.listAnnouncements(id, controller.signal));
          } catch {
            setAnnouncements([]);
          }
        }
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'This event could not be loaded.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [id]);

  if (loading) return <LoadingScreen message="Loading event…" />;
  if (error || !event) {
    return (
      <section className="card empty-state-card">
        <h1>Event not available</h1>
        <p>{error ?? 'This event does not exist or you do not have access to it.'}</p>
        <Link to="/events" className="btn btn-secondary">Back to events</Link>
      </section>
    );
  }

  const isOnline = event.format === 'ONLINE';
  const needsVenue = event.format !== 'ONLINE';
  const spotsLeft =
    event.maximumCapacity !== null ? Math.max(0, event.maximumCapacity - event.attendeeCount) : null;
  const mapQuery = [event.venue?.name, event.venue?.location, event.city, event.country]
    .filter(Boolean)
    .join(', ');
  const mapUrl = mapQuery
    ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(mapQuery)}`
    : null;
  const localZone = browserTimeZone();

  const toggleSave = async () => {
    setBusyAction('save');
    setNotice(null);
    try {
      const updated = event.viewer.isSaved
        ? await eventService.unsaveEvent(event.id)
        : await eventService.saveEvent(event.id);
      setEvent(updated);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The event could not be saved.');
    } finally {
      setBusyAction(null);
    }
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: event.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNotice('Event link copied to your clipboard.');
    } catch {
      setNotice('Copy the address from your browser to share this event.');
    }
  };

  const contactOrganizer = async () => {
    setBusyAction('contact');
    setNotice(null);
    try {
      const conversation = await startConversation(event.organizer.userId);
      navigate(`/messages/${conversation.id}`);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'The organiser could not be contacted.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      <Link to="/events" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" /> Back to events
      </Link>

      {event.coverUrl ? (
        <img src={event.coverUrl} alt="" className="event-detail-cover" loading="lazy" />
      ) : null}

      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="event-detail-layout">
        <article className="card event-detail-card">
          <div className="event-detail-head">
            {event.posterUrl ? (
              <img src={event.posterUrl} alt="" className="event-detail-poster" loading="lazy" />
            ) : null}
            <div>
              <div className="event-card-tags">
                <span className="tag">{event.category.name}</span>
                {event.isFeatured ? <span className="tag tag-featured">Featured</span> : null}
                {event.status === 'CANCELLED' ? <span className="tag tag-danger">Cancelled</span> : null}
              </div>
              <h1>{event.title}</h1>
              <p className="event-organizer">
                Organised by{' '}
                <Link to={`/people/${event.organizer.userId}`} className="event-organizer-link">
                  <ProfileAvatar url={event.organizer.avatarUrl} name={event.organizer.displayName} size="sm" />
                  {event.organizer.displayName}
                </Link>
                {event.community ? (
                  <> · <Link to={`/communities/${event.community.id}`}>{event.community.name}</Link></>
                ) : null}
              </p>
            </div>
          </div>

          <div className="event-detail-facts">
            <p className="person-meta">
              <CalendarDays size={16} aria-hidden="true" />
              {formatEventDateTime(event.startAt, event.timezone)} to {formatEventTime(event.endAt, event.timezone)} ({event.timezone})
            </p>
            <p className="person-meta">
              <Clock size={16} aria-hidden="true" />
              Your local time: {formatEventDateTime(event.startAt, localZone)} to {formatEventTime(event.endAt, localZone)} ({localZone})
            </p>
            <p className="person-meta">
              {isOnline ? <Video size={16} aria-hidden="true" /> : <MapPin size={16} aria-hidden="true" />}
              {isOnline
                ? `Online${event.online.platform ? ` via ${event.online.platform}` : ''}`
                : [event.venue?.name, event.venue?.location, event.city, event.country].filter(Boolean).join(', ')}
            </p>
            {needsVenue && mapUrl ? (
              <p className="person-meta">
                <ExternalLink size={15} aria-hidden="true" />
                <a href={mapUrl} target="_blank" rel="noreferrer">Open general location in map</a>
              </p>
            ) : null}
            <p className="person-meta">
              <Users size={16} aria-hidden="true" />
              {event.attendeeCount} registered{event.maximumCapacity ? ` · ${spotsLeft} of ${event.maximumCapacity} places left` : ' · No capacity limit'}
            </p>
            {event.registrationDeadline ? (
              <p className="person-meta">
                Registration closes {formatEventDateTime(event.registrationDeadline, event.timezone)}
              </p>
            ) : null}
            <p className="person-meta">Your registration: {registrationLabel(event.viewer.registrationStatus)}</p>
            <p className="field-hint">
              {event.visibility === 'PUBLIC'
                ? 'Public event'
                : event.visibility === 'COMMUNITY'
                  ? 'Visible to members of this community'
                  : 'Private event'}
              {event.registrationRequiresApproval ? ' · Organiser approves registrations' : ''}
              {event.waitlistEnabled ? ' · Waitlist enabled' : ''}
            </p>
          </div>

          {event.viewer.registrationStatus === 'CONFIRMED' && event.online.meetingUrl ? (
            <div className="event-online-box">
              <h2>Joining details</h2>
              <p>
                <a href={event.online.meetingUrl} target="_blank" rel="noreferrer">Open meeting link</a>
              </p>
              {event.online.joiningInstructions ? <p>{event.online.joiningInstructions}</p> : null}
            </div>
          ) : null}

          <section className="public-profile-section">
            <h2>About this event</h2>
            <p className="profile-bio-full">{event.description}</p>
          </section>

          <section className="public-profile-section">
            <h2>Announcements</h2>
            {event.viewer.canManage || event.viewer.registrationStatus === 'CONFIRMED' ? (
              announcements.length === 0 ? (
                <p className="field-hint">No announcements yet.</p>
              ) : (
                <ul className="event-announcements">
                  {announcements.map((item) => (
                    <li key={item.id} className="card event-announcement">
                      <strong>{item.title}</strong>
                      <span className="field-hint">{formatEventDateTime(item.createdAt, localZone)}</span>
                      <p>{item.body}</p>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <p className="field-hint">Announcements are visible to confirmed attendees and the organiser.</p>
            )}
          </section>
        </article>

        <aside className="card event-detail-side">
          <h2>Registration</h2>
          <EventRegistrationButton event={event} onUpdated={setEvent} />
          <div className="event-detail-actions">
            <button type="button" className="btn btn-secondary" disabled={busyAction === 'save'} onClick={() => void toggleSave()}>
              {event.viewer.isSaved ? <BookmarkCheck size={16} aria-hidden="true" /> : <Bookmark size={16} aria-hidden="true" />}
              {event.viewer.isSaved ? 'Saved' : 'Save event'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void share()}>
              <Share2 size={16} aria-hidden="true" /> Share
            </button>
            {!event.viewer.isOrganizer ? (
              <button type="button" className="btn btn-secondary" disabled={busyAction === 'contact'} onClick={() => void contactOrganizer()}>
                <MessageSquare size={16} aria-hidden="true" /> Contact organiser
              </button>
            ) : null}
            {event.viewer.canManage ? (
              <Link to={`/events/${event.id}/manage`} className="btn btn-primary">
                <Settings size={16} aria-hidden="true" /> Manage event
              </Link>
            ) : null}
            <button type="button" className="btn btn-secondary" onClick={() => setReportOpen(true)}>
              <Flag size={16} aria-hidden="true" /> Report event
            </button>
          </div>
        </aside>
      </div>

      {reportOpen ? (
        <ReportDialog
          targetType="EVENT"
          targetId={event.id}
          targetLabel={event.title}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </>
  );
}
