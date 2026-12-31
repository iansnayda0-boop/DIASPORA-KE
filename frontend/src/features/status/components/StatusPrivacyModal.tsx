import { useEffect, useState } from 'react';
import {
  Globe2,
  LockKeyhole,
  Search,
  UserCheck,
  UserX,
  UsersRound,
  X,
} from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import * as messagingService from '../../messaging/services/messagingService';
import * as statusService from '../services/statusService';
import type {
  StatusPrivacyMember,
  StatusPrivacyView,
  StatusVisibility,
} from '../types';
import { VISIBILITY_DESCRIPTIONS, VISIBILITY_LABELS } from '../utils/statusUtils';

interface Props {
  onClose: () => void;
  onSaved: (privacy: StatusPrivacyView) => void;
}

const OPTIONS: {
  id: StatusVisibility;
  icon: typeof Globe2;
}[] = [
  { id: 'ALL_ELIGIBLE', icon: Globe2 },
  { id: 'CONNECTIONS', icon: UsersRound },
  { id: 'SELECTED', icon: UserCheck },
  { id: 'EXCEPT_SELECTED', icon: UserX },
];

export default function StatusPrivacyModal({ onClose, onSaved }: Props) {
  const [visibility, setVisibility] = useState<StatusVisibility>('ALL_ELIGIBLE');
  const [allowed, setAllowed] = useState<StatusPrivacyMember[]>([]);
  const [excluded, setExcluded] = useState<StatusPrivacyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<StatusPrivacyMember[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const needsMembers = visibility === 'SELECTED' || visibility === 'EXCEPT_SELECTED';
  const activeList = visibility === 'SELECTED' ? allowed : excluded;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    statusService
      .getStatusPrivacy(controller.signal)
      .then((privacy) => {
        if (controller.signal.aborted) return;
        setVisibility(privacy.visibilityStatus);
        setAllowed(privacy.allowedMembers ?? []);
        setExcluded(privacy.excludedMembers ?? []);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(caught instanceof Error ? caught.message : 'Your status privacy could not be loaded.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  useEffect(() => {
    const needle = query.trim();
    if (!needsMembers || needle.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      messagingService
        .discoverVerifiedMembers(needle, undefined, undefined, undefined, 12, 1, controller.signal)
        .then((page) => {
          if (controller.signal.aborted) return;
          setResults(
            page.items.map((member) => ({
              userId: member.userId,
              displayName: member.displayName,
              username: member.username,
              avatarUrl: member.avatarUrl,
            })),
          );
        })
        .catch((caught: unknown) => {
          if (!controller.signal.aborted) {
            setSearchError(caught instanceof Error ? caught.message : 'Member search failed.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [needsMembers, query]);

  function chooseVisibility(next: StatusVisibility) {
    setVisibility(next);
    setSaved(false);
    setError(null);
    setQuery('');
    setResults([]);
    setSearchError(null);
  }

  function isInList(list: StatusPrivacyMember[], userId: string): boolean {
    return list.some((member) => member.userId === userId);
  }

  function toggleMember(member: StatusPrivacyMember) {
    setSaved(false);
    setError(null);
    if (visibility === 'SELECTED') {
      setAllowed((current) =>
        isInList(current, member.userId)
          ? current.filter((item) => item.userId !== member.userId)
          : [...current, member],
      );
    } else {
      setExcluded((current) =>
        isInList(current, member.userId)
          ? current.filter((item) => item.userId !== member.userId)
          : [...current, member],
      );
    }
  }

  async function save() {
    if (saving) return;
    if (visibility === 'SELECTED' && allowed.length === 0) {
      setError('Select at least one member before you save this privacy option.');
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const privacy = await statusService.updateStatusPrivacy({
        visibilityStatus: visibility,
        allowedUserIds: visibility === 'SELECTED' ? allowed.map((member) => member.userId) : [],
        excludedUserIds:
          visibility === 'EXCEPT_SELECTED' ? excluded.map((member) => member.userId) : [],
      });
      setVisibility(privacy.visibilityStatus);
      setAllowed(privacy.allowedMembers ?? []);
      setExcluded(privacy.excludedMembers ?? []);
      setSaved(true);
      onSaved(privacy);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your status privacy could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const searchFiltered = results.filter(
    (member) => !isInList(activeList, member.userId),
  );

  return (
    <div
      className="st-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="st-privacy-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="st-privacy-title"
      >
        <header className="st-privacy-head">
          <div className="st-composer-title">
            <span className="st-composer-title-icon st-composer-title-icon-privacy">
              <LockKeyhole size={19} aria-hidden="true" />
            </span>
            <div>
              <h2 id="st-privacy-title">Status privacy</h2>
              <p>Choose who can see the statuses you publish.</p>
            </div>
          </div>
          <button
            type="button"
            className="msg-icon-btn"
            aria-label="Close status privacy"
            onClick={onClose}
            disabled={saving}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="st-privacy-body">
          {loading ? (
            <p role="status" className="st-privacy-loading">
              Loading your status privacy…
            </p>
          ) : loadError ? (
            <Alert variant="error">
              <p>{loadError}</p>
              <button
                type="button"
                className="btn btn-secondary st-file-btn"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </button>
            </Alert>
          ) : (
            <>
              {saved ? (
                <Alert variant="success">
                  <p>Your status privacy was saved. It applies to new and existing statuses.</p>
                </Alert>
              ) : null}
              {error ? <Alert variant="error">{error}</Alert> : null}

              <fieldset className="st-privacy-fieldset">
                <legend>Who can see my status?</legend>
                <div className="st-privacy-options">
                  {OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const selected = visibility === option.id;
                    return (
                      <label
                        key={option.id}
                        className={`st-privacy-option${selected ? ' is-selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="status-visibility"
                          value={option.id}
                          checked={selected}
                          disabled={saving}
                          onChange={() => chooseVisibility(option.id)}
                        />
                        <span className="st-privacy-option-icon" aria-hidden="true">
                          <Icon size={19} />
                        </span>
                        <span className="st-privacy-option-text">
                          <strong>{VISIBILITY_LABELS[option.id]}</strong>
                          <small>{VISIBILITY_DESCRIPTIONS[option.id]}</small>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <p className="st-privacy-default-note">
                  <strong>Default:</strong> All eligible members. This includes verified Diaspora KE
                  members who are not blocked and do not have a private profile restriction with you.
                </p>
              </fieldset>

              {needsMembers ? (
                <section className="st-privacy-members" aria-label="Choose members">
                  <div className="st-privacy-members-head">
                    <h3>
                      {visibility === 'SELECTED'
                        ? `Allowed members (${allowed.length})`
                        : `Hidden from members (${excluded.length})`}
                    </h3>
                    <p>
                      {visibility === 'SELECTED'
                        ? 'Only these members can see your statuses.'
                        : 'These members cannot see any of your statuses.'}
                    </p>
                  </div>

                  {activeList.length > 0 ? (
                    <ul className="st-privacy-chosen">
                      {activeList.map((member) => (
                        <li key={member.userId} className="st-privacy-chip">
                          <ProfileAvatar url={member.avatarUrl} name={member.displayName} size="sm" />
                          <span>
                            <strong>{member.displayName}</strong>
                            {member.username ? <small>@{member.username}</small> : null}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${member.displayName}`}
                            title="Remove"
                            disabled={saving}
                            onClick={() => toggleMember(member)}
                          >
                            <X size={15} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="st-privacy-none">
                      {visibility === 'SELECTED'
                        ? 'No members selected yet.'
                        : 'No members are hidden yet.'}
                    </p>
                  )}

                  <div className="st-privacy-search">
                    <Search size={17} aria-hidden="true" />
                    <label className="sr-only" htmlFor="st-privacy-search-input">
                      Search verified members
                    </label>
                    <input
                      id="st-privacy-search-input"
                      type="search"
                      value={query}
                      placeholder="Search members by name or username"
                      onChange={(event) => setQuery(event.target.value)}
                      disabled={saving}
                    />
                    {query ? (
                      <button
                        type="button"
                        className="msg-search-clear"
                        aria-label="Clear member search"
                        onClick={() => setQuery('')}
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  {searchError ? <Alert variant="error">{searchError}</Alert> : null}
                  {searching ? (
                    <p className="st-privacy-hint" role="status">
                      Searching members…
                    </p>
                  ) : null}
                  {query.trim().length >= 2 && !searching && !searchError ? (
                    searchFiltered.length === 0 ? (
                      <p className="st-privacy-hint">
                        No available verified members match “{query.trim()}”.
                      </p>
                    ) : (
                      <ul className="st-privacy-results">
                        {searchFiltered.map((member) => (
                          <li key={member.userId}>
                            <div className="st-privacy-result-row">
                              <ProfileAvatar
                                url={member.avatarUrl}
                                name={member.displayName}
                                size="sm"
                              />
                              <span className="st-privacy-result-info">
                                <strong>{member.displayName}</strong>
                                {member.username ? <small>@{member.username}</small> : null}
                              </span>
                              <button
                                type="button"
                                className="btn btn-secondary st-privacy-add-btn"
                                disabled={saving}
                                onClick={() => toggleMember(member)}
                              >
                                {visibility === 'SELECTED' ? 'Allow' : 'Hide from'}
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </div>

        <footer className="st-privacy-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void save()}
            disabled={saving || loading || Boolean(loadError)}
          >
            {saving ? <span className="spinner" aria-hidden="true" /> : null}
            {saving ? 'Saving…' : 'Save privacy'}
          </button>
        </footer>
      </section>
    </div>
  );
}
