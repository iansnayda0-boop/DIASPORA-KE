import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import PeopleFiltersPanel from '../components/PeopleFilters';
import PeopleGrid from '../components/PeopleGrid';
import PeopleSearch from '../components/PeopleSearch';
import DiscoveryEmptyState from '../components/DiscoveryEmptyState';
import {
  listCities,
  listCountries,
  listInterestCatalogue,
  peopleQuery,
  searchPeople,
} from '../services/discoveryService';
import {
  type CityFilterValue,
  type FilterValue,
  type PeopleFilters,
  type PeoplePage,
} from '../types';
import type { Interest } from '../../../types';
import '../../../styles/discovery.css';

function readFilters(params: URLSearchParams): PeopleFilters {
  const interests = params.get('interests');
  const page = Number(params.get('page') ?? '1');
  const match = params.get('match');
  const sort = params.get('sort');
  return {
    q: params.get('q') ?? undefined,
    country: params.get('country') ?? undefined,
    city: params.get('city') ?? undefined,
    interests: interests ? interests.split(',').filter(Boolean) : undefined,
    match: match === 'all' ? 'all' : 'any',
    sort: sort === 'name' ? 'name' : 'recent',
    page: Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1,
  };
}

function writeFilters(filters: PeopleFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.country) params.set('country', filters.country);
  if (filters.city) params.set('city', filters.city);
  if (filters.interests && filters.interests.length > 0) {
    params.set('interests', filters.interests.join(','));
    if (filters.match === 'all') params.set('match', 'all');
  }
  if (filters.sort === 'name') params.set('sort', 'name');
  if ((filters.page ?? 1) > 1) params.set('page', String(filters.page));
  return params;
}

export default function DiscoverPeople() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);

  const [page, setPage] = useState<PeoplePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const [countries, setCountries] = useState<FilterValue[]>([]);
  const [cities, setCities] = useState<CityFilterValue[]>([]);
  const [interests, setInterests] = useState<Interest[]>([]);

  const update = useCallback(
    (patch: Partial<PeopleFilters>, resetPage = true) => {
      const next: PeopleFilters = {
        ...filters,
        ...patch,
        ...(resetPage ? { page: 1 } : {}),
      };
      setSearchParams(writeFilters(next), { replace: true });
    },
    [filters, setSearchParams],
  );

  const clearAll = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  // Filter options load once.
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listCountries(controller.signal),
      listInterestCatalogue(controller.signal),
    ])
      .then(([countryList, interestList]) => {
        setCountries(countryList);
        setInterests(interestList);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setOptionsError(
          caught instanceof Error
            ? caught.message
            : 'The filter options could not be loaded.',
        );
      });
    return () => controller.abort();
  }, []);

  // Cities depend on the selected country.
  useEffect(() => {
    const controller = new AbortController();
    listCities(filters.country, controller.signal)
      .then((list) => setCities(list))
      .catch(() => {
        if (!controller.signal.aborted) setCities([]);
      });
    return () => controller.abort();
  }, [filters.country]);

  // Results follow the address query string.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    searchPeople(filters, controller.signal)
      .then((result) => {
        setPage(result);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof Error ? caught.message : 'The member list could not be loaded.',
        );
        setLoading(false);
      });

    return () => controller.abort();
    // peopleQuery is the stable description of the current filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peopleQuery(filters)]);

  const activeChips: { key: string; label: string; clear: () => void }[] = [];
  if (filters.q) {
    activeChips.push({ key: 'q', label: `Search: ${filters.q}`, clear: () => update({ q: undefined }) });
  }
  if (filters.country) {
    activeChips.push({
      key: 'country',
      label: filters.country,
      clear: () => update({ country: undefined, city: undefined }),
    });
  }
  if (filters.city) {
    activeChips.push({ key: 'city', label: filters.city, clear: () => update({ city: undefined }) });
  }
  for (const slug of filters.interests ?? []) {
    const interest = interests.find((item) => item.slug === slug);
    activeChips.push({
      key: `interest-${slug}`,
      label: interest?.name ?? slug,
      clear: () =>
        update({
          interests:
            (filters.interests ?? []).filter((item) => item !== slug).length > 0
              ? (filters.interests ?? []).filter((item) => item !== slug)
              : undefined,
        }),
    });
  }

  const total = page?.pagination.total ?? 0;
  const totalPages = page?.pagination.totalPages ?? 0;
  const currentPage = page?.pagination.page ?? filters.page ?? 1;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Discover People</h1>
          <p>Find Kenyans abroad by country, city and shared interests.</p>
        </div>
        <Link to="/communities" className="btn btn-secondary">
          Browse communities
        </Link>
      </div>

      <PeopleSearch initialValue={filters.q} onSearch={(term) => update({ q: term || undefined })} />

      {optionsError ? (
        <Alert variant="info">
          <p>{optionsError} You can still search by name.</p>
        </Alert>
      ) : null}

      <div className="discovery-layout">
        <PeopleFiltersPanel
          filters={filters}
          countries={countries}
          cities={cities}
          interests={interests}
          onChange={(patch) => update(patch)}
          onClear={clearAll}
        />

        <section className="discovery-results" aria-live="polite">
          <div className="results-head">
            <p className="results-count">
              {loading && !page
                ? 'Loading members…'
                : `${total} ${total === 1 ? 'member' : 'members'} found`}
            </p>
            {filters.sort === 'name' ? <span className="tag">Sorted A to Z</span> : null}
          </div>

          {activeChips.length > 0 ? (
            <ul className="active-filters" aria-label="Active filters">
              {activeChips.map((chip) => (
                <li key={chip.key}>
                  <button type="button" className="filter-chip" onClick={chip.clear}>
                    {chip.label}
                    <X size={13} aria-hidden="true" />
                    <span className="visually-hidden">Remove filter</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {error ? (
            <Alert variant="error">
              <p>{error}</p>
            </Alert>
          ) : null}

          {loading && !page ? (
            <div className="skeleton-grid" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="skeleton-card" />
              ))}
            </div>
          ) : null}

          {!loading && !error && page && page.items.length === 0 ? (
            <DiscoveryEmptyState
              title="No members match these filters"
              message="Try a different country, remove an interest, or search for another name."
              action={
                <button type="button" className="btn btn-secondary" onClick={clearAll}>
                  Clear all filters
                </button>
              }
            />
          ) : null}

          {page && page.items.length > 0 ? <PeopleGrid people={page.items} /> : null}

          {page && page.items.length > 0 && totalPages > 1 ? (
            <nav className="pagination" aria-label="Pages of results">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => update({ page: currentPage - 1 }, false)}
                disabled={currentPage <= 1 || loading}
              >
                <ChevronLeft size={16} aria-hidden="true" />
                Previous
              </button>
              <span className="pagination-status">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => update({ page: currentPage + 1 }, false)}
                disabled={currentPage >= totalPages || loading}
              >
                Next
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          ) : null}
        </section>
      </div>
    </>
  );
}
