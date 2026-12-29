import { Link } from 'react-router-dom';
import { CalendarDays, MapPin, Users, Video } from 'lucide-react';
import type { EventSummary } from '../types';
import { eventFormatLabel, formatEventDate, formatEventTime } from '../eventUtils';
import '../events.css';

export default function EventCard({ event }: { event: EventSummary }) {
  const isOnline = event.format === 'ONLINE';
  const place = isOnline
    ? event.online.platform ?? 'Online'
    : [event.venue?.name, event.city, event.country].filter(Boolean).join(', ');

  return (
    <article className="card event-card">
      {event.posterUrl ? (
        <img
          src={event.posterUrl}
          alt=""
          className="event-card-poster"
          loading="lazy"
        />
      ) : (
        <div className="event-card-poster event-card-poster-placeholder" aria-hidden="true">
          <CalendarDays size={28} />
        </div>
      )}
      <div className="event-card-body">
        <div className="event-card-tags">
          <span className="tag">{event.category.name}</span>
          {event.isFeatured ? <span className="tag tag-featured">Featured</span> : null}
          {event.status === 'CANCELLED' ? <span className="tag tag-danger">Cancelled</span> : null}
        </div>
        <h2 className="event-card-title">
          <Link to={`/events/${event.id}`}>{event.title}</Link>
        </h2>
        <p className="person-meta">
          <CalendarDays size={14} aria-hidden="true" />
          {formatEventDate(event.startAt, event.timezone)} · {formatEventTime(event.startAt, event.timezone)}
          {' '}({event.timezone})
        </p>
        <p className="person-meta">
          {isOnline ? <Video size={14} aria-hidden="true" /> : <MapPin size={14} aria-hidden="true" />}
          {place || eventFormatLabel(event.format)}
        </p>
        <p className="person-meta">
          <Users size={14} aria-hidden="true" />
          {event.attendeeCount}
          {event.maximumCapacity ? ` / ${event.maximumCapacity}` : ''} registered
          {event.viewer.registrationStatus === 'CONFIRMED' ? ' · You are registered' : ''}
        </p>
        <Link to={`/events/${event.id}`} className="btn btn-secondary btn-small">
          View event
        </Link>
      </div>
    </article>
  );
}
