import { useEffect, useState, type FormEvent } from 'react';
import Alert from '../../../components/feedback/Alert';
import { listMyCommunities } from '../../communities/services/communityService';
import { browserTimeZone, fromLocalInput, toLocalInput } from '../services/eventService';
import type {
  CreateEventInput,
  EventCategory,
  EventFormat,
  EventSummary,
  EventVisibility,
} from '../types';
import '../events.css';

interface Props {
  categories: EventCategory[];
  initial?: EventSummary;
  submitting: boolean;
  error: string | null;
  onSubmit: (input: CreateEventInput) => Promise<void>;
}

interface FormState {
  title: string;
  description: string;
  category: string;
  format: EventFormat;
  visibility: EventVisibility;
  communityId: string;
  startAt: string;
  endAt: string;
  timezone: string;
  country: string;
  city: string;
  venueName: string;
  venueLocation: string;
  onlinePlatform: string;
  onlineMeetingUrl: string;
  joiningInstructions: string;
  maximumCapacity: string;
  registrationDeadline: string;
  registrationRequiresApproval: boolean;
  waitlistEnabled: boolean;
}

const COMMON_TIMEZONES = [
  'UTC',
  'Africa/Nairobi',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'America/Toronto',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Shanghai',
  'Australia/Sydney',
  'Africa/Johannesburg',
];

export default function EventForm({ categories, initial, submitting, error, onSubmit }: Props) {
  const initialZone = initial?.timezone ?? browserTimeZone();
  const defaultStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
  defaultStart.setMinutes(0, 0, 0);

  const [form, setForm] = useState<FormState>(() => ({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    category: initial?.category.slug ?? categories[0]?.slug ?? '',
    format: initial?.format ?? 'PHYSICAL',
    visibility: initial?.visibility ?? 'PUBLIC',
    communityId: initial?.community?.id ?? '',
    startAt: initial ? toLocalInput(initial.startAt, initialZone) : toLocalInput(defaultStart.toISOString()),
    endAt: initial
      ? toLocalInput(initial.endAt, initialZone)
      : toLocalInput(new Date(defaultStart.getTime() + 2 * 60 * 60 * 1000).toISOString()),
    timezone: initialZone,
    country: initial?.country ?? '',
    city: initial?.city ?? '',
    venueName: initial?.venue?.name ?? '',
    venueLocation: initial?.venue?.location ?? '',
    onlinePlatform: initial?.online.platform ?? '',
    onlineMeetingUrl: initial?.online.meetingUrl ?? '',
    joiningInstructions: initial?.online.joiningInstructions ?? '',
    maximumCapacity: initial?.maximumCapacity ? String(initial.maximumCapacity) : '',
    registrationDeadline: initial?.registrationDeadline
      ? toLocalInput(initial.registrationDeadline, initialZone)
      : '',
    registrationRequiresApproval: initial?.registrationRequiresApproval ?? false,
    waitlistEnabled: initial?.waitlistEnabled ?? true,
  }));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [communities, setCommunities] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    listMyCommunities(controller.signal)
      .then((mine) => {
        const seen = new Set<string>();
        const list: { id: string; name: string }[] = [];
        for (const group of [...mine.managing, ...mine.memberships]) {
          if (seen.has(group.community.id)) continue;
          seen.add(group.community.id);
          list.push({ id: group.community.id, name: group.community.name });
        }
        setCommunities(list);
      })
      .catch(() => setCommunities([]));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!form.category && categories.length > 0) {
      setForm((current) => ({ ...current, category: categories[0]!.slug }));
    }
  }, [categories, form.category]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setProblems((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.title.trim().length < 3) next.title = 'Enter a title of at least 3 characters.';
    if (form.description.trim().length < 20) next.description = 'Write at least 20 characters about the event.';
    if (!form.category) next.category = 'Choose a category.';
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone: form.timezone });
    } catch {
      next.timezone = 'Choose a valid time zone, for example Africa/Nairobi.';
    }
    if (!form.startAt) next.startAt = 'Choose a start date and time.';
    if (!form.endAt) next.endAt = 'Choose an end date and time.';
    if (next.timezone || next.startAt || next.endAt) {
      setProblems(next);
      return;
    }
    const startAt = fromLocalInput(form.startAt, form.timezone);
    const endAt = fromLocalInput(form.endAt, form.timezone);
    if (Date.parse(endAt) <= Date.parse(startAt)) {
      next.endAt = 'The end time must be after the start time.';
    }
    const deadline = form.registrationDeadline
      ? fromLocalInput(form.registrationDeadline, form.timezone)
      : null;
    if (deadline && Date.parse(deadline) > Date.parse(startAt)) {
      next.registrationDeadline = 'Registration must close before the event starts.';
    }
    const needsVenue = form.format !== 'ONLINE';
    const needsOnline = form.format !== 'PHYSICAL';
    if (needsVenue) {
      if (!form.venueName.trim()) next.venueName = 'Enter the venue name.';
      if (!form.venueLocation.trim()) next.venueLocation = 'Enter the venue address.';
      if (!form.country.trim()) next.country = 'Enter the country.';
      if (!form.city.trim()) next.city = 'Enter the city.';
    }
    if (needsOnline && !form.onlineMeetingUrl.trim()) {
      next.onlineMeetingUrl = 'Enter the meeting link.';
    }
    if (form.visibility === 'COMMUNITY' && !form.communityId) {
      next.communityId = 'Choose the community for this event.';
    }
    const capacity = form.maximumCapacity.trim() === '' ? null : Number(form.maximumCapacity);
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) {
      next.maximumCapacity = 'Enter a whole number of 1 or more, or leave empty.';
    }
    if (Object.keys(next).length > 0) {
      setProblems(next);
      return;
    }
    setProblems({});
    await onSubmit({
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      format: form.format,
      visibility: form.visibility,
      communityId: form.visibility === 'COMMUNITY' ? form.communityId || null : null,
      startAt,
      endAt,
      timezone: form.timezone,
      country: needsVenue ? form.country.trim() || null : null,
      city: needsVenue ? form.city.trim() || null : null,
      venueName: needsVenue ? form.venueName.trim() || null : null,
      venueLocation: needsVenue ? form.venueLocation.trim() || null : null,
      onlinePlatform: needsOnline ? form.onlinePlatform.trim() || null : null,
      onlineMeetingUrl: needsOnline ? form.onlineMeetingUrl.trim() || null : null,
      joiningInstructions: needsOnline ? form.joiningInstructions.trim() || null : null,
      maximumCapacity: capacity,
      registrationDeadline: deadline,
      registrationRequiresApproval: form.registrationRequiresApproval,
      waitlistEnabled: form.waitlistEnabled,
    });
  };

  const needsVenue = form.format !== 'ONLINE';
  const needsOnline = form.format !== 'PHYSICAL';

  return (
    <form className="card form event-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}

      <div className="field">
        <label className="field-label" htmlFor="event-title">Event title</label>
        <input id="event-title" className="input" maxLength={120} value={form.title} onChange={(e) => set('title', e.target.value)} aria-invalid={Boolean(problems.title)} />
        {problems.title ? <p className="field-error" role="alert">{problems.title}</p> : null}
      </div>

      <div className="field">
        <label className="field-label" htmlFor="event-description">Description and guidelines</label>
        <textarea id="event-description" className="textarea" rows={5} maxLength={4000} value={form.description} onChange={(e) => set('description', e.target.value)} aria-invalid={Boolean(problems.description)} />
        {problems.description ? <p className="field-error" role="alert">{problems.description}</p> : <p className="field-hint">At least 20 characters. Include any event guidelines.</p>}
      </div>

      <div className="form-row">
        <div className="field">
          <label className="field-label" htmlFor="event-category">Category</label>
          <select id="event-category" className="select" value={form.category} onChange={(e) => set('category', e.target.value)}>
            {categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
          </select>
          {problems.category ? <p className="field-error" role="alert">{problems.category}</p> : null}
        </div>
        <div className="field">
          <label className="field-label" htmlFor="event-format">Format</label>
          <select id="event-format" className="select" value={form.format} onChange={(e) => set('format', e.target.value as EventFormat)}>
            <option value="PHYSICAL">In-person</option>
            <option value="ONLINE">Online</option>
            <option value="HYBRID">Hybrid</option>
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="event-visibility">Visibility</label>
          <select id="event-visibility" className="select" value={form.visibility} onChange={(e) => set('visibility', e.target.value as EventVisibility)}>
            <option value="PUBLIC">Public</option>
            <option value="COMMUNITY">Community members</option>
            <option value="PRIVATE">Invited / private (visible to you)</option>
          </select>
        </div>
      </div>

      {form.visibility === 'COMMUNITY' ? (
        <div className="field">
          <label className="field-label" htmlFor="event-community">Community</label>
          <select id="event-community" className="select" value={form.communityId} onChange={(e) => set('communityId', e.target.value)}>
            <option value="">Choose a community</option>
            {communities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {problems.communityId ? <p className="field-error" role="alert">{problems.communityId}</p> : <p className="field-hint">You must be an owner or organiser of the community.</p>}
        </div>
      ) : null}

      <div className="form-row">
        <div className="field">
          <label className="field-label" htmlFor="event-start">Start (local time)</label>
          <input id="event-start" className="input" type="datetime-local" value={form.startAt} onChange={(e) => set('startAt', e.target.value)} />
          {problems.startAt ? <p className="field-error" role="alert">{problems.startAt}</p> : null}
        </div>
        <div className="field">
          <label className="field-label" htmlFor="event-end">End (local time)</label>
          <input id="event-end" className="input" type="datetime-local" value={form.endAt} onChange={(e) => set('endAt', e.target.value)} />
          {problems.endAt ? <p className="field-error" role="alert">{problems.endAt}</p> : null}
        </div>
      </div>

      <div className="form-row">
        <div className="field">
          <label className="field-label" htmlFor="event-timezone">Time zone (IANA)</label>
          <input id="event-timezone" className="input" list="event-timezones" value={form.timezone} onChange={(e) => set('timezone', e.target.value)} />
          <datalist id="event-timezones">
            {COMMON_TIMEZONES.map((zone) => <option key={zone} value={zone} />)}
          </datalist>
          {problems.timezone ? <p className="field-error" role="alert">{problems.timezone}</p> : <p className="field-hint">Times are stored in UTC and shown in this zone.</p>}
        </div>
        <div className="field">
          <label className="field-label" htmlFor="event-deadline">Registration deadline (optional)</label>
          <input id="event-deadline" className="input" type="datetime-local" value={form.registrationDeadline} onChange={(e) => set('registrationDeadline', e.target.value)} />
          {problems.registrationDeadline ? <p className="field-error" role="alert">{problems.registrationDeadline}</p> : null}
        </div>
      </div>

      {needsVenue ? (
        <>
          <h2 className="event-form-section-title">Physical location</h2>
          <div className="form-row">
            <div className="field">
              <label className="field-label" htmlFor="event-venue-name">Venue name</label>
              <input id="event-venue-name" className="input" maxLength={120} value={form.venueName} onChange={(e) => set('venueName', e.target.value)} />
              {problems.venueName ? <p className="field-error" role="alert">{problems.venueName}</p> : null}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="event-venue-location">Venue address</label>
              <input id="event-venue-location" className="input" maxLength={200} value={form.venueLocation} onChange={(e) => set('venueLocation', e.target.value)} />
              {problems.venueLocation ? <p className="field-error" role="alert">{problems.venueLocation}</p> : null}
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="field-label" htmlFor="event-country">Country</label>
              <input id="event-country" className="input" maxLength={60} value={form.country} onChange={(e) => set('country', e.target.value)} />
              {problems.country ? <p className="field-error" role="alert">{problems.country}</p> : null}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="event-city">City</label>
              <input id="event-city" className="input" maxLength={80} value={form.city} onChange={(e) => set('city', e.target.value)} />
              {problems.city ? <p className="field-error" role="alert">{problems.city}</p> : null}
            </div>
          </div>
        </>
      ) : null}

      {needsOnline ? (
        <>
          <h2 className="event-form-section-title">Online details</h2>
          <div className="form-row">
            <div className="field">
              <label className="field-label" htmlFor="event-platform">Platform (optional)</label>
              <input id="event-platform" className="input" maxLength={40} placeholder="Zoom, Google Meet" value={form.onlinePlatform} onChange={(e) => set('onlinePlatform', e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="event-meeting-url">Meeting link</label>
              <input id="event-meeting-url" className="input" type="url" placeholder="https://…" maxLength={500} value={form.onlineMeetingUrl} onChange={(e) => set('onlineMeetingUrl', e.target.value)} />
              {problems.onlineMeetingUrl ? <p className="field-error" role="alert">{problems.onlineMeetingUrl}</p> : <p className="field-hint">Shown only to the organiser and confirmed attendees.</p>}
            </div>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="event-joining">Joining instructions (optional)</label>
            <textarea id="event-joining" className="textarea" rows={3} maxLength={1000} value={form.joiningInstructions} onChange={(e) => set('joiningInstructions', e.target.value)} />
          </div>
        </>
      ) : null}

      <h2 className="event-form-section-title">Registration</h2>
      <div className="form-row">
        <div className="field">
          <label className="field-label" htmlFor="event-capacity">Maximum attendance (optional)</label>
          <input id="event-capacity" className="input" type="number" min={1} max={100000} value={form.maximumCapacity} onChange={(e) => set('maximumCapacity', e.target.value)} />
          {problems.maximumCapacity ? <p className="field-error" role="alert">{problems.maximumCapacity}</p> : <p className="field-hint">Leave empty for unlimited places.</p>}
        </div>
      </div>
      <label className="checkbox-row" htmlFor="event-approval">
        <input id="event-approval" type="checkbox" checked={form.registrationRequiresApproval} onChange={(e) => set('registrationRequiresApproval', e.target.checked)} />
        <span>Require organiser approval for registrations</span>
      </label>
      <label className="checkbox-row" htmlFor="event-waitlist">
        <input id="event-waitlist" type="checkbox" checked={form.waitlistEnabled} onChange={(e) => set('waitlistEnabled', e.target.checked)} />
        <span>Enable a waitlist when the event is full</span>
      </label>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving…' : initial ? 'Save event changes' : 'Create event'}
        </button>
      </div>
    </form>
  );
}
