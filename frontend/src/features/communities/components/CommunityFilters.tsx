import { FilterX } from 'lucide-react';
import type {
  Category,
  CommunityCityFilterValue,
  CommunityFilterValue,
  CommunityFilters as Filters,
  CommunityJoinPolicy,
  CommunitySort,
} from '../types';
import '../../../styles/communities.css';

interface Props {
  filters: Filters;
  categories: Category[];
  countries: CommunityFilterValue[];
  cities: CommunityCityFilterValue[];
  onChange: (patch: Partial<Filters>) => void;
  onClear: () => void;
}

export default function CommunityFilters({
  filters,
  categories,
  countries,
  cities,
  onChange,
  onClear,
}: Props) {
  const hasFilters = Boolean(
    filters.q || filters.country || filters.city || filters.category || filters.joinPolicy,
  );

  return (
    <aside className="discovery-sidebar" aria-label="Community filters">
      <div className="card filter-card">
        <div className="filter-card-head">
          <h2>Filters</h2>
          <button type="button" className="link-button" onClick={onClear} disabled={!hasFilters}>
            <FilterX size={15} aria-hidden="true" />
            Clear
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="community-filter-category">
            Category
          </label>
          <select
            id="community-filter-category"
            className="select"
            value={filters.category ?? ''}
            onChange={(event) => onChange({ category: event.target.value || undefined })}
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="community-filter-country">
            Country
          </label>
          <select
            id="community-filter-country"
            className="select"
            value={filters.country ?? ''}
            onChange={(event) =>
              onChange({ country: event.target.value || undefined, city: undefined })
            }
          >
            <option value="">All countries</option>
            {countries.map((country) => (
              <option key={country.value} value={country.value}>
                {country.label} ({country.count})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="community-filter-city">
            City
          </label>
          <select
            id="community-filter-city"
            className="select"
            value={filters.city ?? ''}
            onChange={(event) => onChange({ city: event.target.value || undefined })}
            disabled={cities.length === 0}
          >
            <option value="">
              {cities.length === 0 ? 'No cities listed yet' : 'All cities'}
            </option>
            {cities.map((city) => (
              <option key={`${city.country ?? ''}-${city.value}`} value={city.value}>
                {city.label} ({city.count})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="community-filter-join">
            Joining
          </label>
          <select
            id="community-filter-join"
            className="select"
            value={filters.joinPolicy ?? ''}
            onChange={(event) =>
              onChange({ joinPolicy: (event.target.value || undefined) as CommunityJoinPolicy | undefined })
            }
          >
            <option value="">Any joining policy</option>
            <option value="OPEN">Open to join</option>
            <option value="APPROVAL">Approval needed</option>
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="community-filter-sort">
            Sort by
          </label>
          <select
            id="community-filter-sort"
            className="select"
            value={filters.sort ?? 'recent'}
            onChange={(event) => onChange({ sort: event.target.value as CommunitySort })}
          >
            <option value="recent">Recently created</option>
            <option value="name">Name (A to Z)</option>
            <option value="popular">Most members</option>
          </select>
          <p className="field-hint">
            "Most members" counts approved memberships in the database.
          </p>
        </div>

        <p className="field-hint">
          Only public communities are listed here. Private communities are never listed; open one
          with a direct link.
        </p>
      </div>
    </aside>
  );
}
