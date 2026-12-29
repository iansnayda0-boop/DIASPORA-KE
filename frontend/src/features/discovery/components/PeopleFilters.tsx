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

export interface CommunityOption {
  id: string;
  name: string;
}

interface Props {
  filters: Filters;
  countries: FilterValue[];
  cities: CityFilterValue[];
  interests: Interest[];
  languages: string[];
  communities: CommunityOption[];
  nearMeAvailable: boolean;
  onChange: (patch: Partial<Filters>) => void;
  onClear: () => void;
}

function toggleValue(list: string[] | undefined, value: string, max: number): string[] | undefined {
  const current = list ?? [];
  const next = current.includes(value)
    ? current.filter((item) => item !== value)
    : [...current, value].slice(0, max);
  return next.length > 0 ? next : undefined;
}

/** Filter sidebar. Every control writes to the address query string. */
export default function PeopleFilters({
  filters,
  countries,
  cities,
  interests,
  languages,
  communities,
  nearMeAvailable,
  onChange,
  onClear,
}: Props) {
  const selectedInterests = filters.interests ?? [];
  const selectedLanguages = filters.languages ?? [];
  const hasFilters = Boolean(
    filters.q ||
      filters.country ||
      filters.city ||
      filters.profession ||
      filters.verified ||
      filters.community ||
      filters.nearMe ||
      selectedInterests.length > 0 ||
      selectedLanguages.length > 0 ||
      filters.sort === 'name' ||
      filters.sort === 'active' ||
      filters.match === 'all',
  );

  return (
    <aside className="discovery-sidebar" aria-label="Filters">
      <div className="card filter-card">
        <div className="filter-card-head">
          <h2>Filters</h2>
          <button type="button" className="link-button" onClick={onClear} disabled={!hasFilters}>
            <FilterX size={15} aria-hidden="true" />
            Clear
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="filter-profession">
            Profession
          </label>
          <input
            id="filter-profession"
            className="input"
            type="text"
            maxLength={60}
            placeholder="e.g. Nurse, Engineer"
            value={filters.profession ?? ''}
            onChange={(event) => onChange({ profession: event.target.value || undefined })}
          />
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
            <option value="">{cities.length === 0 ? 'No cities listed yet' : 'All cities'}</option>
            {cities.map((city) => (
              <option key={`${city.country ?? ''}-${city.value}`} value={city.value}>
                {city.label} ({city.count})
              </option>
            ))}
          </select>
          <p className="field-hint">City-level only. Exact home addresses are never stored.</p>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="filter-verified">
            Verification
          </label>
          <select
            id="filter-verified"
            className="select"
            value={filters.verified ?? ''}
            onChange={(event) =>
              onChange({
                verified: (event.target.value || undefined) as 'true' | 'false' | undefined,
              })
            }
          >
            <option value="">Any member</option>
            <option value="true">Verified members only</option>
            <option value="false">Unverified members only</option>
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="filter-community">
            Community membership
          </label>
          <select
            id="filter-community"
            className="select"
            value={filters.community ?? ''}
            onChange={(event) => onChange({ community: event.target.value || undefined })}
          >
            <option value="">Any community</option>
            {communities.map((community) => (
              <option key={community.id} value={community.id}>
                {community.name}
              </option>
            ))}
          </select>
          <p className="field-hint">Shows members of a community you belong to.</p>
        </div>

        {nearMeAvailable ? (
          <div className="field">
            <label className="checkbox-row" htmlFor="filter-near-me">
              <input
                id="filter-near-me"
                type="checkbox"
                checked={filters.nearMe === 'true'}
                onChange={(event) =>
                  onChange({ nearMe: event.target.checked ? 'true' : undefined })
                }
              />
              <span>
                Kenyans Near Me
                <span className="field-hint" style={{ display: 'block' }}>
                  Members in your city or country who opted into location discovery.
                </span>
              </span>
            </label>
          </div>
        ) : null}

        <fieldset className="field filter-fieldset">
          <legend className="field-label">Languages</legend>
          {languages.length === 0 ? (
            <p className="field-hint">No member languages listed yet.</p>
          ) : (
            <div className="filter-interest-list">
              {languages.slice(0, 30).map((language) => (
                <label key={language} className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={selectedLanguages.includes(language)}
                    onChange={() => onChange({ languages: toggleValue(filters.languages, language, 5) })}
                  />
                  <span>{language}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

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
                    onChange={() =>
                      onChange({ interests: toggleValue(filters.interests, interest.slug, 8) })
                    }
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
            onChange={(event) => onChange({ sort: event.target.value as PeopleSort })}
          >
            <option value="recent">Recently joined</option>
            <option value="name">Name (A to Z)</option>
            <option value="active">Recently active</option>
          </select>
        </div>
      </div>
    </aside>
  );
}
