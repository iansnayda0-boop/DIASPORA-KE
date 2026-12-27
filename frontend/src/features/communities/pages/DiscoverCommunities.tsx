import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import CommunityFiltersPanel from '../components/CommunityFilters';
import CommunityGrid from '../components/CommunityGrid';
import CommunitySearch from '../components/CommunitySearch';
import {
  communityQuery,
  listCategories,
  listCommunities,
  listCommunityCities,
  listCommunityCountries,
} from '../services/communityService';
import {
  type Category,
  type CommunityCityFilterValue,
  type CommunityFilterValue,
  type CommunityFilters,
  type CommunityJoinPolicy,
  type CommunityPage,
  type CommunitySort,
  type CommunityVisibility,
} from '../types';
import '../../../styles/communities.css';

function readFilters(params: URLSearchParams): CommunityFilters {
  const page = Number(params.get('page') ?? '1');
  const sort = params.get('sort');
  const visibility = params.get('visibility');
  const joinPolicy = params.get('joinPolicy');
  return {
    q: params.get('q') ?? undefined,
    country: params.get('country') ?? undefined,
    city: params.get('city') ?? undefined,
    category: params.get('category') ?? undefined,
    visibility:
      visibility === 'PRIVATE' || visibility === 'ALL' ? (visibility as CommunityVisibility | 'ALL') : 'PUBLIC',
    joinPolicy: joinPolicy === 'OPEN' || joinPolicy === 'APPROVAL' ? (joinPolicy as CommunityJoinPolicy) : undefined,
    sort: sort === 'name' || sort === 'popular' ? (sort as CommunitySort) : 'recent',
    page: Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1,
  };
}

function writeFilters(filters: CommunityFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.country) params.set('country', filters.country);
  if (filters.city) params.set('city', filters.city);
  if (filters.category) params.set('category', filters.category);
  if (filters.joinPolicy) params.set('joinPolicy', filters.joinPolicy);
  if (filters.sort && filters.sort !== 'recent') params.set('sort', filters.sort);
  if ((filters.page ?? 1) > 1) params.set('page', String(filters.page));
  return params;
}

export default function DiscoverCommunities() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);

  const [page, setPage] = useState<CommunityPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [countries, setCountries] = useState<CommunityFilterValue[]>([]);
  const [cities, setCities] = useState<CommunityCityFilterValue[]>([]);

  const update = useCallback(
    (patch: Partial<CommunityFilters>, resetPage = true) => {
      setSearchParams(writeFilters({ ...filters, ...patch, ...(resetPage ? { page: 1 } : {}) }), {
        replace: true,
      });
    },
    [filters, setSearchParams],
  );

  const clearAll = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listCategories(controller.signal),
      listCommunityCountries(controller.signal),
    ])
      .then(([categoryList, countryList]) => {
        setCategories(categoryList);
        setCountries(countryList);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setNotice(
            caught instanceof Error ? caught.message : 'Some filter options could not be loaded.',
          );
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listCommunityCities(filters.country, controller.signal)
      .then(setCities)
      .catch(() => {
        if (!controller.signal.aborted) setCities([]);
      });
    return () => controller.abort();
  }, [filters.country]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    listCommunities(filters, controller.signal)
      .then((result) => {
        setPage(result);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'Communities could not be loaded.');
        setLoading(false);
      });

    return () => controller.abort();
    // communityQuery is the stable description of the current filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityQuery(filters)]);

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (filters.q) chips.push({ key: 'q', label: `Search: ${filters.q}`, clear: () => update({ q: undefined }) });
  if (filters.country) {
    chips.push({
      key: 'country',
      label: filters.country,
      clear: () => update({ country: undefined, city: undefined }),
    });
  }
  if (filters.city) chips.push({ key: 'city', label: filters.city, clear: () => update({ city: undefined }) });
  if (filters.category) {
    const category = categories.find((item) => item.slug === filters.category);
    chips.push({
      key: 'category',
      label: category?.name ?? filters.category,
      clear: () => update({ category: undefined }),
    });
  }
  if (filters.joinPolicy) {
    chips.push({
      key: 'join',
      label: filters.joinPolicy === 'OPEN' ? 'Open to join' : 'Approval to join',
      clear: () => update({ joinPolicy: undefined }),
    });
  }

  const total = page?.pagination.total ?? 0;
  const totalPages = page?.pagination.totalPages ?? 0;
  const currentPage = page?.pagination.page ?? 1;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Communities</h1>
          <p>Find a diaspora community by place, interest or professional group.</p>
        </div>
        <div className="form-actions">
          <Link to="/communities/me" className="btn btn-secondary">
            My communities
          </Link>
          <Link to="/communities/new" className="btn btn-primary">
            <Plus size={16} aria-hidden="true" />
            Create community
          </Link>
        </div>
      </div>

      <CommunitySearch initialValue={filters.q} onSearch={(term) => update({ q: term || undefined })} />

      {notice ? (
        <Alert variant="info">
          <p>{notice}</p>
        </Alert>
      ) : null}

      <div className="discovery-layout">
        <CommunityFiltersPanel
          filters={filters}
          categories={categories}
          countries={countries}
          cities={cities}
          onChange={(patch) => update(patch)}
          onClear={clearAll}
        />

        <section className="discovery-results" aria-live="polite">
          <div className="results-head">
            <p className="results-count">
              {loading && !page
                ? 'Loading communities…'
                : `${total} ${total === 1 ? 'community' : 'communities'} found`}
            </p>
          </div>

          {chips.length > 0 ? (
            <ul className="active-filters" aria-label="Active filters">
              {chips.map((chip) => (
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
            <div className="empty-state-card card">
              <h2>No communities match these filters</h2>
              <p>Clear the filters, or create the community you are looking for.</p>
              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={clearAll}>
                  Clear filters
                </button>
                <Link to="/communities/new" className="btn btn-primary">
                  Create community
                </Link>
              </div>
            </div>
          ) : null}

          {page && page.items.length > 0 ? <CommunityGrid communities={page.items} /> : null}

          {page && page.items.length > 0 && totalPages > 1 ? (
            <nav className="pagination" aria-label="Pages of communities">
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
