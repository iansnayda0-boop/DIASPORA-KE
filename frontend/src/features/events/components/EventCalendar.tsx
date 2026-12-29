import { Link } from 'react-router-dom';
import type { EventSummary } from '../types';
import { formatEventDate, formatEventTime } from '../eventUtils';
import '../events.css';

interface Props {
  month: Date;
  events: EventSummary[];
}

function keyOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function EventCalendar({ month, events }: Props) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startOffset; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(new Date(year, monthIndex, day));

  const byDay = new Map<string, EventSummary[]>();
  for (const event of events) {
    const key = keyOf(new Date(event.startAt));
    const list = byDay.get(key) ?? [];
    list.push(event);
    byDay.set(key, list);
  }

  return (
    <div className="event-calendar">
      <div className="calendar-weekdays" aria-hidden="true">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="calendar-grid">
        {cells.map((date, index) => {
          if (!date) return <div key={`blank-${index}`} className="calendar-cell is-blank" />;
          const key = keyOf(date);
          const dayEvents = byDay.get(key) ?? [];
          const today = keyOf(new Date()) === key;
          return (
            <div key={key} className={`calendar-cell${today ? ' is-today' : ''}`}>
              <span className="calendar-day-number">{date.getDate()}</span>
              <ul className="calendar-events">
                {dayEvents.slice(0, 3).map((event) => (
                  <li key={event.id}>
                    <Link to={`/events/${event.id}`} title={event.title}>
                      {formatEventTime(event.startAt, event.timezone)} {event.title}
                    </Link>
                  </li>
                ))}
                {dayEvents.length > 3 ? <li className="field-hint">+{dayEvents.length - 3} more</li> : null}
              </ul>
            </div>
          );
        })}
      </div>

      {events.length > 0 ? (
        <div className="calendar-list">
          <h2>Events in this month</h2>
          <ul>
            {events.map((event) => (
              <li key={event.id}>
                <Link to={`/events/${event.id}`}>{event.title}</Link>
                <span className="field-hint">
                  {formatEventDate(event.startAt, event.timezone)} · {formatEventTime(event.startAt, event.timezone)} ({event.timezone})
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
