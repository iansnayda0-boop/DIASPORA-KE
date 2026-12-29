import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import EventCard from '../components/EventCard';
import * as eventService from '../services/eventService';
import type { EventSummary, MyEventsView } from '../types';
import '../events.css';

function Group({ title, events }: { title: string; events: EventSummary[] }) {
  if (events.length === 0) return null;
  return (
    <section className="event-group">
      <h2>{title}</h2>
      <div className="events-grid">
        {events.map((event) => <EventCard key={event.id} event={event} />)}
      </div>
    </section>
  );
}

export default function MyEventsPage() {
  const [view, setView] = useState<MyEventsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    eventService
      .listMyEvents(controller.signal)
      .then(setView)
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'Your events could not be loaded.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  if (loading) return <LoadingScreen message="Loading your events…" />;

  return (
    <section className="events-page">
      <div className="page-heading">
        <div>
          <h1>My events</h1>
          <p>Events you organise, events you registered for, pending requests and waitlists.</p>
        </div>
        <div className="phase6-head-actions">
          <Link to="/events" className="btn btn-secondary">Discover events</Link>
          <Link to="/events/new" className="btn btn-primary">Create event</Link>
        </div>
      </div>
      {error ? <Alert variant="error"><p>{error}</p></Alert> : null}
      {view ? (
        <>
          <Group title="Organising" events={view.organising} />
          <Group title="Registered" events={view.attending} />
          <Group title="Pending approval" events={view.pending} />
          <Group title="Waitlisted" events={view.waitlisted} />
          <Group title="Past events" events={view.past} />
          <Group title="Cancelled events you organise" events={view.cancelled} />
          {[view.organising, view.attending, view.pending, view.waitlisted, view.past].every((list) => list.length === 0) ? (
            <div className="empty-state-card card">
              <h2>No events yet</h2>
              <p>Find an event to join, or create your own community gathering.</p>
              <Link to="/events" className="btn btn-primary">Discover events</Link>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
