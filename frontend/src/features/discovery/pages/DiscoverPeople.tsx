import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import PeopleFiltersPanel, { type CommunityOption } from '../components/PeopleFilters';
import PeopleGrid from '../components/PeopleGrid';
import PeopleSearch from '../components/PeopleSearch';
import DiscoveryEmptyState from '../components/DiscoveryEmptyState';
import SuggestedMembers from '../components/SuggestedMembers';
import {
  getDiscoverySections,
  listCities,
  listCountries,
  listInterestCatalogue,
  listLanguages,
  peopleQuery,
  searchPeople,
} from '../services/discoveryService';
import { listSuggestions } from '../../connections/services/connectionService';
import { listMyCommunities } from '../../communities/services/communityService';
import type { ConnectionSuggestion } from '../../connections/types';
import {
  type CityFilterValue,
  type DiscoverySections,
  type FilterValue,
  type PeopleFilters,
  type PeoplePage,
} from '../types';
import type { Interest } from '../../../types';
import '../../../styles/discovery.css';

function readFilters(params: URLSearchParams): PeopleFilters {
  const interests = params.get('interests');
  const languages = params.get('languages');
  const page = Number(params.get('page') ?? '1');
  const match = params.get('match');
  const sort = params.get('sort');
  const verified = params.get('verified');
  return {
    q: params.get('q') ?? undefined,
    country: params.get('country') ?? undefined,
    city: params.get('city') ?? undefined,
    profession: params.get('profession') ?? undefined,
    interests: interests ? interests.split(',').filter(Boolean) : undefined,
    languages: languages ? languages.split(',').filter(Boolean) : undefined,
    verified: verified === 'true' || verified === 'false' ? verified : undefined,
    community: params.get('community') ?? undefined,
    nearMe: params.get('nearMe') === 'true' ? 'true' : undefined,
    match: match === 'all' ? 'all' : 'any',
    sort: sort === 'name' || sort === 'active' ? sort : 'recent',
    page: Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1,
  };
}

function writeFilters(filters: PeopleFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.country) params.set('country', filters.country);
  if (filters.city) params.set('city', filters.city);
  if (filters.profession) params.set('profession', filters.profession);
  if (filters.interests && filters.interests.length > 0) {
    params.set('interests', filters.interests.join(','));
    if (filters.match === 'all') params.set('match', 'all');
  }
  if (filters.languages && filters.languages.length > 0) {
    params.set('languages', filters.languages.join(','));
  }
  if (filters.verified) params.set('verified', filters.verified);
  if (filters.community) params.set('community', filters.community);
  if (filters.nearMe === 'true') params.set('nearMe', 'true');
  if (filters.sort && filters.sort !== 'recent') params.set('sort', filters.sort);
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
  const [languages, setLanguages] = useState<string[]>([]);
  const [communities, setCommunities] = useState<CommunityOption[]>([]);

  const [sections, setSections] = useState<DiscoverySections | null>(null);
  const [suggestions, setSuggestions] = useState<ConnectionSuggestion[]>([]);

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

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listCountries(controller.signal),
      listInterestCatalogue(controller.signal),
      listLanguages(controller.signal),
      listMyCommunities(controller.signal).catch(() => null),
    ])
      .then(([countryList, interestList, languageList, mine]) => {
        setCountries(countryList);
        setInterests(interestList);
        setLanguages(languageList);
        if (mine) {
          const seen = new Set<string>();
          const options: CommunityOption[] = [];
          for (const group of [...mine.memberships, ...mine.managing]) {
            if (seen.has(group.community.id)) continue;
            seen.add(group.community.id);
            options.push({ id: group.community.id, name: group.community.name });
          }
          setCommunities(options);
        }
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setOptionsError(caught instanceof Error ? caught.message : 'The filter options could not be loaded.');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listCities(filters.country, controller.signal)
      .then((list) => setCities(list))
      .catch(() => {
        if (!controller.signal.aborted) setCities([]);
      });
    return () => controller.abort();
  }, [filters.country]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getDiscoverySections(controller.signal),
      listSuggestions(1, controller.signal).catch(() => ({ items: [] })),
    ])
      .then(([sectionData, suggestionPage]) => {
        setSections(sectionData);
        setSuggestions(suggestionPage.items);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setOptionsError(caught instanceof Error ? caught.message : 'Discovery suggestions could not be loaded.');
      });
    return () => controller.abort();
  }, []);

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
        setError(caught instanceof Error ? caught.message : 'The member list could not be loaded.');
        setLoading(false);
      });

    return () => controller.abort();
    // peopleQuery is the stable description of the current filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peopleQuery(filters)]);

  const hasSearch = Boolean(
    filters.q ||
      filters.country ||
      filters.city ||
      filters.profession ||
      filters.interests?.length ||
      filters.languages?.length ||
      filters.verified ||
      filters.community ||
      filters.nearMe,
  );

  const activeChips: { key: string; label: string; clear: () => void }[] = [];
  if (filters.q) activeChips.push({ key: 'q', label: `Search: ${filters.q}`, clear: () => update({ q: undefined }) });
  if (filters.profession) activeChips.push({ key: 'profession', label: `Profession: ${filters.profession}`, clear: () => update({ profession: undefined }) });
  if (filters.country) activeChips.push({ key: 'country', label: filters.country, clear: () => update({ country: undefined, city: undefined }) });
  if (filters.city) activeChips.push({ key: 'city', label: filters.city, clear: () => update({ city: undefined }) });
  if (filters.verified) activeChips.push({ key: 'verified', label: filters.verified === 'true' ? 'Verified only' : 'Unverified only', clear: () => update({ verified: undefined }) });
  if (filters.community) {
    const community = communities.find((item) => item.id === filters.community);
    activeChips.push({ key: 'community', label: community?.name ?? 'Community', clear: () => update({ community: undefined }) });
  }
  if (filters.nearMe) activeChips.push({ key: 'nearMe', label: 'Kenyans Near Me', clear: () => update({ nearMe: undefined }) });
  for (const language of filters.languages ?? []) {
    activeChips.push({
      key: `lang-${language}`,
      label: language,
      clear: () => update({ languages: (filters.languages ?? []).filter((item) => item !== language).length ? (filters.languages ?? []).filter((item) => item !== language) : undefined }),
    });
  }
  for (const slug of filters.interests ?? []) {
    const interest = interests.find((item) => item.slug === slug);
    activeChips.push({
      key: `interest-${slug}`,
      label: interest?.name ?? slug,
      clear: () => update({ interests: (filters.interests ?? []).filter((item) => item !== slug).length ? (filters.interests ?? []).filter((item) => item !== slug) : undefined }),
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
          <p>Find Kenyans abroad by country, city, profession, languages, skills and shared interests.</p>
        </div>
        <div className="phase6-head-actions">
          <Link to="/connections" className="btn btn-secondary">
            My connections
          </Link>
          <Link to="/communities" className="btn btn-secondary">
            Browse communities
          </Link>
        </div>
      </div>

      <PeopleSearch
        initialValue={filters.q ?? ''}
        onSearch={(term) => update({ q: term || undefined })}
      />

      {optionsError ? (
        <Alert variant="error">
          <p>{optionsError}</p>
        </Alert>
      ) : null}

      {!hasSearch && sections ? (
        <div className="discovery-sections">
          <SuggestedMembers
            title="Suggested members"
            description="Recommendations from shared interests and communities."
            suggestions={suggestions}
          />
          <SuggestedMembers
            title="Members with similar interests"
            description="Because you share interests with these members."
            people={sections.similarInterests}
          />
          <SuggestedMembers
            title="Members with shared communities"
            people={sections.sharedCommunities}
          />
          <SuggestedMembers
            title="Verified members"
            description="Members who have completed verification."
            people={sections.verified}
          />
          <SuggestedMembers
            title="Professional networking suggestions"
            description="Members in your country and city, or with shared professional interests."
            people={sections.recentlyJoined.slice(0, 3)}
          />
          {sections.nearMeAvailable ? (
            <SuggestedMembers
              title="Kenyans Near Me"
              description="Members in your city or country who opted into location discovery."
              people={sections.nearMe}
            />
          ) : null}
          <SuggestedMembers
            title="Recently active members"
            description="Members who chose to show recent activity."
            people={sections.recentlyActive}
          />
          <SuggestedMembers
            title="Recently joined members"
            people={sections.recentlyJoined}
          />
        </div>
      ) : null}

      <div className="discovery-layout">
        <PeopleFiltersPanel
          filters={filters}
          countries={countries}
          cities={cities}
          interests={interests}
          languages={languages}
          communities={communities}
          nearMeAvailable={Boolean(sections?.nearMeAvailable)}
          onChange={(patch) => update(patch)}
          onClear={clearAll}
        />

        <section className="discovery-results" aria-live="polite">
          <div className="results-head">
            <p className="results-count">
              {loading && !page ? 'Loading members…' : `${total} ${total === 1 ? 'member' : 'members'} found`}
            </p>
            {filters.sort === 'name' ? <span className="tag">Sorted A to Z</span> : null}
            {filters.sort === 'active' ? <span className="tag">Recently active first</span> : null}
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
              message="Try a different country, remove a filter, or search for another name."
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
