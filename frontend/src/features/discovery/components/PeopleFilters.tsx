import { FilterX } from 'lucide-react';
import type { Interest } from '../../../types';
import type {
  CityFilterValue,
  FilterValue,
  InterestMatch,
  PeopleFilters as Filters,
  PeopleSort,
} from '../types';
import '../../../styles/discovery.css';

interface Props {
  filters: Filters;
  countries: FilterValue[];
  cities: CityFilterValue[];
  interests: Interest[];
  onChange: (patch: Partial<Filters>) => void;
  onClear: () => void;
}

/** Filter sidebar. Every control writes to the address query string. */
export default function PeopleFilters({
  filters,
  countries,
  cities,
  interests,
  onChange,
  onClear,
}: Props) {
  const selectedInterests = filters.interests ?? [];
  const hasFilters = Boolean(
    filters.q ||
      filters.country ||
      filters.city ||
      selectedInterests.length > 0 ||
      filters.sort === 'name' ||
      filters.match === 'all',
  );

  function toggleInterest(slug: string) {
    const next = selectedInterests.includes(slug)
      ? selectedInterests.filter((item) => item !== slug)
      : [...selectedInterests, slug].slice(0, 8);
    onChange({ interests: next.length > 0 ? next : undefined });
  }

  return (
    <aside className="discovery-sidebar" aria-label="Filters">
      <div className="card filter-card">
        <div className="filter-card-head">
          <h2>Filters</h2>
          <button
            type="button"
            className="link-button"
            onClick={onClear}
            disabled={!hasFilters}
          >
            <FilterX size={15} aria-hidden="true" />
            Clear
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="filter-country">
            Country
          </label>
          <select
            id="filter-country"
            className="select"
            value={filters.country ?? ''}
            onChange={(event) =>
              onChange({
                country: event.target.value || undefined,
                city: undefined,
              })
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
          <label className="field-label" htmlFor="filter-city">
            City
          </label>
          <select
            id="filter-city"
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
          <p className="field-hint">
            Choose a country first to see its cities. Exact home addresses are never stored.
          </p>
        </div>

        <fieldset className="field filter-fieldset">
          <legend className="field-label">Interests</legend>
          <p className="field-hint">Match members who share any or all selected interests.</p>
          <div className="filter-interest-list">
            {interests.length === 0 ? (
              <p className="field-hint">The interest list is not available yet.</p>
            ) : (
              interests.map((interest) => (
                <label key={interest.id} className="checkbox-row">
                  <input
                    type="checkbox"
                    value={interest.slug}
                    checked={selectedInterests.includes(interest.slug)}
                    onChange={() => toggleInterest(interest.slug)}
                  />
                  <span>{interest.name}</span>
                </label>
              ))
            )}
          </div>
        </fieldset>

        {selectedInterests.length > 1 ? (
          <fieldset className="field filter-fieldset">
            <legend className="field-label">Interest match</legend>
            <div className="radio-row">
              {(['any', 'all'] as InterestMatch[]).map((match) => (
                <label key={match} className="checkbox-row">
                  <input
                    type="radio"
                    name="interest-match"
                    value={match}
                    checked={(filters.match ?? 'any') === match}
                    onChange={() => onChange({ match })}
                  />
                  <span>{match === 'any' ? 'Any selected interest' : 'All selected interests'}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        <div className="field">
          <label className="field-label" htmlFor="filter-sort">
            Sort by
          </label>
          <select
            id="filter-sort"
            className="select"
            value={filters.sort ?? 'recent'}
            onChange={(event) =>
              onChange({ sort: event.target.value as PeopleSort })
            }
          >
            <option value="recent">Recently joined</option>
            <option value="name">Name (A to Z)</option>
          </select>
        </div>
      </div>
    </aside>
  );
}
