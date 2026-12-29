import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import EventCalendar from '../components/EventCalendar';
import * as eventService from '../services/eventService';
import type { EventFilters, EventSummary } from '../types';
import '../events.css';

export default function EventCalendarPage() {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const from = month.toISOString();
    const to = new Date(month.getFullYear(), month.getMonth() + 1, 1).toISOString();

    const loadAll = async () => {
      const filters: EventFilters = {
        from,
        to,
        upcoming: false,
        sort: 'soonest',
        page: 1,
      };
      const first = await eventService.listEvents(filters, controller.signal);
      const all = [...first.items];
      for (let page = 2; page <= first.pagination.totalPages && page <= 10; page += 1) {
        const next = await eventService.listEvents({ ...filters, page }, controller.signal);
        all.push(...next.items);
      }
      return all;
    };

    loadAll()
      .then((list) => {
        if (!controller.signal.aborted) {
          setEvents(list);
          setLoading(false);
        }
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'The event calendar could not be loaded.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [month]);

  const label = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(month);

  return (
    <section className="events-page">
      <div className="page-heading">
        <div>
          <h1>Event calendar</h1>
          <p>Events shown on your local calendar dates. Open any event for full details and its time zone.</p>
        </div>
        <div className="phase6-head-actions">
          <Link to="/events" className="btn btn-secondary">Event list</Link>
          <Link to="/events/new" className="btn btn-primary">Create event</Link>
        </div>
      </div>

      <div className="calendar-toolbar">
        <button type="button" className="btn btn-secondary" onClick={() => setMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}>
          <ChevronLeft size={16} aria-hidden="true" /> Previous month
        </button>
        <h2 aria-live="polite">{label}</h2>
        <button type="button" className="btn btn-secondary" onClick={() => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}>
          Next month <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>

      {error ? <Alert variant="error"><p>{error}</p></Alert> : null}
      {loading ? <p role="status">Loading calendar…</p> : <EventCalendar month={month} events={events} />}
    </section>
  );
}
