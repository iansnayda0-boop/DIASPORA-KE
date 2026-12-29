import { useState } from 'react';
import { CalendarCheck, CalendarX } from 'lucide-react';
import * as eventService from '../services/eventService';
import type { EventSummary } from '../types';
import { registrationDeadlinePassed } from '../eventUtils';
import '../events.css';

interface Props {
  event: EventSummary;
  onUpdated: (event: EventSummary) => void;
}

export default function EventRegistrationButton({ event, onUpdated }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = event.viewer.registrationStatus;
  const active = status === 'CONFIRMED' || status === 'PENDING' || status === 'WAITLISTED';
  const deadlinePassed = registrationDeadlinePassed(event.registrationDeadline);
  const canWaitlist = event.viewer.isFull && event.waitlistEnabled;
  const unavailable = event.status === 'CANCELLED' || event.hiddenByModeration;

  const register = async () => {
    setBusy(true);
    setError(null);
    try {
      onUpdated(await eventService.rsvpEvent(event.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your registration could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!window.confirm('Cancel your registration for this event?')) return;
    setBusy(true);
    setError(null);
    try {
      onUpdated(await eventService.cancelRsvp(event.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your registration could not be cancelled.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="event-registration">
      {unavailable ? (
        <p className="field-hint">
          {event.status === 'CANCELLED' ? 'This event was cancelled.' : 'This event is not available.'}
        </p>
      ) : active ? (
        <div className="event-registration-active">
          <p className="registration-status">
            {status === 'CONFIRMED'
              ? 'You are registered for this event.'
              : status === 'PENDING'
                ? 'Your registration is waiting for the organiser to approve it.'
                : 'You are on the waitlist. We will notify you when a place opens.'}
          </p>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void cancel()}>
            <CalendarX size={16} aria-hidden="true" />
            {busy
              ? 'Working…'
              : status === 'WAITLISTED'
                ? 'Leave waitlist'
                : 'Cancel registration'}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || (deadlinePassed && !canWaitlist) || (event.viewer.isFull && !event.waitlistEnabled)}
          onClick={() => void register()}
        >
          <CalendarCheck size={16} aria-hidden="true" />
          {busy
            ? 'Working…'
            : event.viewer.isFull && event.waitlistEnabled
              ? 'Join waitlist'
              : event.registrationRequiresApproval
                ? 'Request a place'
                : 'Register'}
        </button>
      )}
      {deadlinePassed && !active && !unavailable ? (
        <p className="field-hint">Registration closed.</p>
      ) : null}
      {event.registrationRequiresApproval && !active && !unavailable ? (
        <p className="field-hint">The organiser reviews each registration before it is confirmed.</p>
      ) : null}
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
