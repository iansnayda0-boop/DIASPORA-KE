import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import EventOrganizerDashboard from '../components/EventOrganizerDashboard';
import * as eventService from '../services/eventService';
import type { EventSummary } from '../types';
import '../events.css';

export default function EventManagePage() {
  const { id = '' } = useParams<{ id: string }>();
  const [event, setEvent] = useState<EventSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    eventService
      .getEvent(id, controller.signal)
      .then((result) => setEvent(result))
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'The event could not be loaded.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id]);

  if (loading) return <LoadingScreen message="Loading organiser dashboard…" />;
  if (error || !event) {
    return (
      <section className="card empty-state-card">
        <h1>Event not available</h1>
        <p>{error ?? 'This event could not be loaded.'}</p>
        <Link to="/events" className="btn btn-secondary">Back to events</Link>
      </section>
    );
  }
  if (!event.viewer.canManage) {
    return (
      <section className="card empty-state-card">
        <h1>Not allowed</h1>
        <Alert variant="error">Only the event organiser and authorised community organisers can manage this event.</Alert>
        <Link to={`/events/${event.id}`} className="btn btn-secondary">Back to event</Link>
      </section>
    );
  }
  return <EventOrganizerDashboard event={event} onEventUpdated={setEvent} />;
}
