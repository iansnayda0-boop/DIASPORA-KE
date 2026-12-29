import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, ChevronDown, ChevronRight, Plus, Search, X } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import type { Interest, OwnProfile } from '../../../types';
import { listInterests, updateMyInterests } from '../services/profileService';
import {
  buildInterestsPayload,
  customSelectedCount,
  CUSTOM_CATEGORY,
  filterGroups,
  findCatalogueByName,
  findSelectedByName,
  groupInterests,
  MAX_CUSTOM_INTERESTS,
  MAX_CUSTOM_LENGTH,
  MAX_INTERESTS,
  normalizeInterestName,
  selectedFromProfile,
  validateCustomInterest,
  type SelectedInterest,
} from '../interestsUtils';
import '../../../styles/interests.css';

interface Props {
  profile: OwnProfile;
  onSaved: (profile: OwnProfile) => void;
}

export default function InterestsManager({ profile, onSaved }: Props) {
  const [catalogue, setCatalogue] = useState<Interest[]>([]);
  const [loadingCatalogue, setLoadingCatalogue] = useState(true);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedInterest[]>(() =>
    selectedFromProfile(profile.interests),
  );
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [customInput, setCustomInput] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listInterests()
      .then((list) => {
        if (!active) return;
        setCatalogue(list);
        const groups = groupInterests(list);
        if (groups[0]) setExpanded({ [groups[0].category]: true });
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setCatalogueError(
          caught instanceof Error ? caught.message : 'The interest list could not be loaded.',
        );
      })
      .finally(() => {
        if (active) setLoadingCatalogue(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => groupInterests(catalogue), [catalogue]);
  const visibleGroups = useMemo(() => filterGroups(groups, search), [groups, search]);
  const searching = search.trim().length > 0;

  const selectedIds = useMemo(
    () => new Set(selected.filter((item) => item.id).map((item) => item.id as string)),
    [selected],
  );
  const selectedNames = useMemo(
    () => new Set(selected.map((item) => item.name.toLowerCase())),
    [selected],
  );

  const initialKey = useMemo(
    () => JSON.stringify(buildInterestsPayload(selectedFromProfile(profile.interests))),
    [profile.interests],
  );
  const dirty = JSON.stringify(buildInterestsPayload(selected)) !== initialKey;

  function toggleCatalogue(interest: Interest) {
    setError(null);
    setNotice(null);
    if (selectedIds.has(interest.id)) {
      setSelected((current) => current.filter((item) => item.id !== interest.id));
      return;
    }
    if (selected.length >= MAX_INTERESTS) {
      setError(`You can choose up to ${MAX_INTERESTS} interests.`);
      return;
    }
    setSelected((current) => [
      ...current,
      {
        id: interest.id,
        name: interest.name,
        category: interest.category,
        isCustom: false,
      },
    ]);
  }

  function removeSelected(item: SelectedInterest) {
    setError(null);
    setNotice(null);
    setSelected((current) =>
      current.filter((entry) =>
        item.id ? entry.id !== item.id : !(entry.name.toLowerCase() === item.name.toLowerCase() && !entry.id),
      ),
    );
  }

  function clearAll() {
    setError(null);
    setNotice(null);
    setSelected([]);
  }

  function addCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const name = normalizeInterestName(customInput);
    const problem = validateCustomInterest(customInput);
    if (problem) {
      setCustomError(problem);
      return;
    }
    setCustomError(null);

    if (findSelectedByName(selected, name)) {
      setCustomError(`"${name}" is already in your interests.`);
      return;
    }
    const existing = findCatalogueByName(catalogue, name);
    if (existing) {
      if (selected.length >= MAX_INTERESTS) {
        setCustomError(`You can choose up to ${MAX_INTERESTS} interests.`);
        return;
      }
      setSelected((current) => [
        ...current,
        { id: existing.id, name: existing.name, category: existing.category, isCustom: false },
      ]);
      setCustomInput('');
      setNotice(`"${existing.name}" is already in the list and was selected for you.`);
      return;
    }
    if (customSelectedCount(selected) >= MAX_CUSTOM_INTERESTS) {
      setCustomError(`You can add up to ${MAX_CUSTOM_INTERESTS} custom interests.`);
      return;
    }
    if (selected.length >= MAX_INTERESTS) {
      setCustomError(`You can choose up to ${MAX_INTERESTS} interests.`);
      return;
    }
    setSelected((current) => [
      ...current,
      { name, category: CUSTOM_CATEGORY, isCustom: true },
    ]);
    setCustomInput('');
  }

  async function save() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateMyInterests(buildInterestsPayload(selected));
      setSelected(selectedFromProfile(updated.interests));
      onSaved(updated);
      setNotice('Your interests were saved.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your interests could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function resetChanges() {
    setSelected(selectedFromProfile(profile.interests));
    setError(null);
    setNotice(null);
    setCustomError(null);
    setCustomInput('');
  }

  return (
    <section className="card interests-manager" id="my-interests" aria-labelledby="my-interests-heading">
      <div className="interests-heading">
        <div>
          <h2 id="my-interests-heading">My Interests</h2>
          <p className="field-hint">
            Choose as many interests as you like. They help other members find you.
          </p>
        </div>
        <span className="badge">{selected.length} selected</span>
      </div>

      {notice ? (
        <Alert variant="success">
          <p>{notice}</p>
        </Alert>
      ) : null}
      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}

      <div className="interests-selected" aria-live="polite">
        <div className="interests-selected-head">
          <h3>Selected interests</h3>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={clearAll}
            disabled={selected.length === 0 || saving}
          >
            Clear all
          </button>
        </div>
        {selected.length === 0 ? (
          <p className="field-hint">No interests selected yet. Pick some below or add your own.</p>
        ) : (
          <ul className="chip-list interest-chips">
            {selected.map((item) => (
              <li
                key={item.id ?? `new-${item.name.toLowerCase()}`}
                className={`chip interest-chip${item.isCustom ? ' interest-chip-custom' : ''}`}
              >
                <span>{item.name}</span>
                {item.isCustom ? <small>Custom</small> : null}
                <button
                  type="button"
                  className="interest-chip-remove"
                  onClick={() => removeSelected(item)}
                  aria-label={`Remove ${item.name}`}
                  disabled={saving}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="interests-search">
        <label className="field-label" htmlFor="interest-search">
          Search interests
        </label>
        <span className="admin-search">
          <Search size={16} aria-hidden="true" />
          <input
            id="interest-search"
            type="search"
            value={search}
            maxLength={60}
            placeholder="Search by interest or category"
            onChange={(event) => setSearch(event.target.value)}
          />
        </span>
      </div>

      {loadingCatalogue ? (
        <p className="field-hint" role="status">
          Loading interests…
        </p>
      ) : catalogueError ? (
        <Alert variant="error">
          <p>{catalogueError}</p>
        </Alert>
      ) : visibleGroups.length === 0 ? (
        <p className="field-hint">No interests match "{search.trim()}". You can add it as your own interest below.</p>
      ) : (
        <div className="interest-categories">
          {visibleGroups.map((group) => {
            const open = searching || Boolean(expanded[group.category]);
            const groupId = `interest-group-${group.category.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
            return (
              <div className="interest-category" key={group.category}>
                <button
                  type="button"
                  className="interest-category-toggle"
                  aria-expanded={open}
                  aria-controls={groupId}
                  onClick={() =>
                    setExpanded((current) => ({
                      ...current,
                      [group.category]: !current[group.category],
                    }))
                  }
                >
                  {open ? (
                    <ChevronDown size={16} aria-hidden="true" />
                  ) : (
                    <ChevronRight size={16} aria-hidden="true" />
                  )}
                  <span>{group.category}</span>
                  <small>{group.items.length}</small>
                </button>
                {open ? (
                  <ul className="interest-option-list" id={groupId}>
                    {group.items.map((interest) => {
                      const isSelected =
                        selectedIds.has(interest.id) || selectedNames.has(interest.name.toLowerCase());
                      return (
                        <li key={interest.id}>
                          <button
                            type="button"
                            className={`interest-option${isSelected ? ' is-selected' : ''}`}
                            aria-pressed={isSelected}
                            onClick={() => toggleCatalogue(interest)}
                            disabled={saving}
                          >
                            <span className="interest-option-check" aria-hidden="true">
                              {isSelected ? <Check size={13} /> : null}
                            </span>
                            {interest.name}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <form className="interests-custom" onSubmit={addCustom} noValidate>
        <label className="field-label" htmlFor="custom-interest">
          Add your own interest
        </label>
        <div className="interests-custom-row">
          <input
            id="custom-interest"
            className="input"
            type="text"
            value={customInput}
            maxLength={MAX_CUSTOM_LENGTH}
            placeholder="For example: Salsa dancing"
            aria-invalid={customError ? true : undefined}
            aria-describedby={customError ? 'custom-interest-error' : 'custom-interest-hint'}
            onChange={(event) => {
              setCustomInput(event.target.value);
              if (customError) setCustomError(null);
            }}
            disabled={saving}
          />
          <button type="submit" className="btn btn-secondary" disabled={saving || !customInput.trim()}>
            <Plus size={16} aria-hidden="true" />
            Add interest
          </button>
        </div>
        {customError ? (
          <p className="field-error" id="custom-interest-error" role="alert">
            {customError}
          </p>
        ) : (
          <p className="field-hint" id="custom-interest-hint">
            2 to 40 characters. Up to {MAX_CUSTOM_INTERESTS} custom interests. Duplicates are ignored.
          </p>
        )}
      </form>

      <div className="form-actions interests-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void save()}
          disabled={saving || !dirty}
        >
          {saving ? <span className="spinner" aria-hidden="true" /> : null}
          {saving ? 'Saving…' : 'Save interests'}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={resetChanges}
          disabled={saving || !dirty}
        >
          Reset changes
        </button>
        {dirty ? <span className="field-hint">You have unsaved interest changes.</span> : null}
      </div>
    </section>
  );
}
