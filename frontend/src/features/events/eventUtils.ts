import type { EventFormat, EventRegistrationStatus } from './types';

export function formatEventDateTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function formatEventDate(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeZone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleDateString();
  }
}

export function formatEventTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeStyle: 'short',
      timeZone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString();
  }
}

export function eventFormatLabel(format: EventFormat): string {
  if (format === 'ONLINE') return 'Online event';
  if (format === 'HYBRID') return 'Hybrid event';
  return 'In-person event';
}

export function registrationLabel(status: EventRegistrationStatus | null): string {
  switch (status) {
    case 'CONFIRMED':
      return 'Registered';
    case 'PENDING':
      return 'Pending approval';
    case 'WAITLISTED':
      return 'On the waitlist';
    case 'REJECTED':
      return 'Registration not approved';
    case 'CANCELLED':
      return 'Registration cancelled';
    default:
      return 'Not registered';
  }
}

export function registrationDeadlinePassed(deadline: string | null): boolean {
  return Boolean(deadline && Date.parse(deadline) <= Date.now());
}

export function localDateInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
