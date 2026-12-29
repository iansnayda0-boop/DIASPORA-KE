import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FilterX, Search } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import EventCard from '../components/EventCard';
import * as eventService from '../services/eventService';
import type {
  EventCategory,
  EventCityFilterValue,
  EventFilterValue,
  EventFilters,
  EventFormat,
  EventPage,
  EventSort,
} from '../types';
import '../events.css';

function readFilters(params: URLSearchParams): EventFilters {
  const page = Number(params.get('page') ?? '1');
  const format = params.get('format');
  const sort = params.get('sort');
  return {
    q: params.get('q') ?? undefined,
    country: params.get('country') ?? undefined,
    city: params.get('city') ?? undefined,
    category: params.get('category') ?? undefined,
    format: format === 'PHYSICAL' || format === 'ONLINE' || format === 'HYBRID' ? format : undefined,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
    available: params.get('available') === 'true' ? true : undefined,
    sort:
      sort === 'recent' || sort === 'popular' || sort === 'featured' || sort === 'dateAsc' || sort === 'dateDesc'
        ? sort
        : 'soonest',
    page: Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1,
  };
}

function writeFilters(filters: EventFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.country) params.set('country', filters.country);
  if (filters.city) params.set('city', filters.city);
  if (filters.category) params.set('category', filters.category);
  if (filters.format) params.set('format', filters.format);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.available) params.set('available', 'true');
  if (filters.sort && filters.sort !== 'soonest') params.set('sort', filters.sort);
  if ((filters.page ?? 1) > 1) params.set('page', String(filters.page));
  return params;
}

export default function EventsDiscovery() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const [term, setTerm] = useState(filters.q ?? '');
  const [page, setPage] = useState<EventPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [countries, setCountries] = useState<EventFilterValue[]>([]);
  const [cities, setCities] = useState<EventCityFilterValue[]>([]);

  const update = useCallback(
    (patch: Partial<EventFilters>) => {
      setParams(writeFilters({ ...filters, ...patch, page: patch.page ?? 1 }), { replace: true });
    },
    [filters, setParams],
  );

  useEffect(() => {
    setTerm(filters.q ?? '');
  }, [filters.q]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (term.trim() !== (filters.q ?? '')) update({ q: term.trim() || undefined });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [term, filters.q, update]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      eventService.listEventCategories(controller.signal),
      eventService.listEventCountries(controller.signal),
    ])
      .then(([cats, countryList]) => {
        setCategories(cats);
        setCountries(countryList);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    eventService
      .listEventCities(filters.country, controller.signal)
      .then(setCities)
      .catch(() => setCities([]));
    return () => controller.abort();
  }, [filters.country]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    eventService
      .listEvents(filters, controller.signal)
      .then((result) => {
        setPage(result);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'Events could not be loaded.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [eventService.eventQuery(filters)]);

  const hasFilters = Boolean(
    filters.q || filters.country || filters.city || filters.category || filters.format || filters.from || filters.to || filters.available || (filters.sort && filters.sort !== 'soonest'),
  );
  const totalPages = page?.pagination.totalPages ?? 0;
  const currentPage = page?.pagination.page ?? filters.page ?? 1;

  return (
    <section className="events-page">
      <div className="page-heading">
        <div>
          <h1>Events</h1>
          <p>Discover, create and join Kenyan diaspora events around the world, online and in person.</p>
        </div>
        <div className="phase6-head-actions">
          <Link to="/events/calendar" className="btn btn-secondary">Calendar</Link>
          <Link to="/events/me" className="btn btn-secondary">My events</Link>
          <Link to="/events/new" className="btn btn-primary">Create event</Link>
        </div>
      </div>

      <div className="events-toolbar card">
        <div className="people-search events-search">
          <Search size={17} aria-hidden="true" className="people-search-icon" />
          <label className="visually-hidden" htmlFor="events-q">Search events</label>
          <input id="events-q" className="input people-search-input" type="search" placeholder="Search by event name, country, city or organiser" value={term} onChange={(e) => setTerm(e.target.value)} />
        </div>
        <div className="events-filters">
          <div className="field">
            <label className="field-label" htmlFor="events-category">Category</label>
            <select id="events-category" className="select" value={filters.category ?? ''} onChange={(e) => update({ category: e.target.value || undefined })}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="events-format">Format</label>
            <select id="events-format" className="select" value={filters.format ?? ''} onChange={(e) => update({ format: (e.target.value || undefined) as EventFormat | undefined })}>
              <option value="">Any format</option>
              <option value="PHYSICAL">In-person</option>
              <option value="ONLINE">Online</option>
              <option value="HYBRID">Hybrid</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="events-country">Country</label>
            <select id="events-country" className="select" value={filters.country ?? ''} onChange={(e) => update({ country: e.target.value || undefined, city: undefined })}>
              <option value="">All countries</option>
              {countries.map((c) => <option key={c.value} value={c.value}>{c.label} ({c.count})</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="events-city">City</label>
            <select id="events-city" className="select" value={filters.city ?? ''} disabled={cities.length === 0} onChange={(e) => update({ city: e.target.value || undefined })}>
              <option value="">{cities.length === 0 ? 'Choose a country first' : 'All cities'}</option>
              {cities.map((c) => <option key={`${c.country ?? ''}-${c.value}`} value={c.value}>{c.label} ({c.count})</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="events-from">From date</label>
            <input id="events-from" className="input" type="date" value={filters.from?.slice(0, 10) ?? ''} onChange={(e) => update({ from: e.target.value ? new Date(`${e.target.value}T00:00:00`).toISOString() : undefined })} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="events-to">To date</label>
            <input id="events-to" className="input" type="date" value={filters.to?.slice(0, 10) ?? ''} onChange={(e) => update({ to: e.target.value ? new Date(`${e.target.value}T23:59:59`).toISOString() : undefined })} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="events-sort">Sort</label>
            <select id="events-sort" className="select" value={filters.sort ?? 'soonest'} onChange={(e) => update({ sort: e.target.value as EventSort })}>
              <option value="soonest">Upcoming first</option>
              <option value="recent">Recently added</option>
              <option value="popular">Most registered</option>
              <option value="featured">Featured events</option>
            </select>
          </div>
          <label className="checkbox-row events-available" htmlFor="events-available">
            <input id="events-available" type="checkbox" checked={Boolean(filters.available)} onChange={(e) => update({ available: e.target.checked ? true : undefined })} />
            <span>Only events with places left</span>
          </label>
          <button type="button" className="link-button" disabled={!hasFilters} onClick={() => { setParams(new URLSearchParams(), { replace: true }); setTerm(''); }}>
            <FilterX size={15} aria-hidden="true" /> Clear filters
          </button>
        </div>
      </div>

      {error ? <Alert variant="error"><p>{error}</p></Alert> : null}

      <div className="results-head">
        <p className="results-count">
          {loading && !page ? 'Loading events…' : `${page?.pagination.total ?? 0} ${page?.pagination.total === 1 ? 'event' : 'events'} found`}
        </p>
      </div>

      {loading && !page ? (
        <div className="skeleton-grid" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton-card" />)}
        </div>
      ) : null}

      {!loading && page && page.items.length === 0 ? (
        <div className="empty-state-card card">
          <h2>No events match these filters</h2>
          <p>Try another category, country or date range, or create a new event.</p>
          <button type="button" className="btn btn-secondary" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Clear filters</button>
        </div>
      ) : null}

      {page && page.items.length > 0 ? (
        <div className="events-grid">
          {page.items.map((event) => <EventCard key={event.id} event={event} />)}
        </div>
      ) : null}

      {page && page.items.length > 0 && totalPages > 1 ? (
        <nav className="pagination" aria-label="Event pages">
          <button type="button" className="btn btn-secondary" disabled={currentPage <= 1 || loading} onClick={() => update({ page: currentPage - 1 })}>
            <ChevronLeft size={16} aria-hidden="true" /> Previous
          </button>
          <span className="pagination-status">Page {currentPage} of {totalPages}</span>
          <button type="button" className="btn btn-secondary" disabled={currentPage >= totalPages || loading} onClick={() => update({ page: currentPage + 1 })}>
            Next <ChevronRight size={16} aria-hidden="true" />
          </button>
        </nav>
      ) : null}
    </section>
  );
}
