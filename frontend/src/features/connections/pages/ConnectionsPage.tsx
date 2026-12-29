import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, UserMinus, UserPlus, X } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import ConnectionButton from '../../discovery/components/ConnectionButton';
import * as connectionService from '../services/connectionService';
import type { ConnectionPage, ConnectionSummary, SuggestionPage } from '../types';
import '../../../styles/discovery.css';
import '../../../styles/phase6.css';

type Tab = 'received' | 'sent' | 'established' | 'suggestions';

const TABS: { key: Tab; label: string }[] = [
  { key: 'received', label: 'Incoming requests' },
  { key: 'sent', label: 'Outgoing requests' },
  { key: 'established', label: 'Established connections' },
  { key: 'suggestions', label: 'Suggestions' },
];

export default function ConnectionsPage() {
  const [tab, setTab] = useState<Tab>('received');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ConnectionPage | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        if (tab === 'suggestions') {
          const result = await connectionService.listSuggestions(page, signal);
          if (!signal?.aborted) setSuggestions(result);
        } else if (tab === 'received') {
          const result = await connectionService.listReceived({ page }, signal);
          if (!signal?.aborted) setData(result);
        } else if (tab === 'sent') {
          const result = await connectionService.listSent({ page }, signal);
          if (!signal?.aborted) setData(result);
        } else {
          const result = await connectionService.listConnections({ status: 'ACCEPTED', page }, signal);
          if (!signal?.aborted) setData(result);
        }
      } catch (caught) {
        if (signal?.aborted) return;
        setError(caught instanceof Error ? caught.message : 'Connections could not be loaded.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [tab, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const act = async (
    id: string,
    work: () => Promise<unknown>,
    message: string,
  ) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await work();
      setNotice(message);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The connection could not be updated.');
    } finally {
      setBusyId(null);
    }
  };

  const changeTab = (next: Tab) => {
    setTab(next);
    setPage(1);
    setData(null);
    setSuggestions(null);
    setNotice(null);
  };

  const totalPages = tab === 'suggestions' ? (suggestions?.pagination.totalPages ?? 0) : (data?.pagination.totalPages ?? 0);

  return (
    <section className="connections-page">
      <div className="page-heading">
        <div>
          <h1>Connections</h1>
          <p>Manage connection requests, established connections and suggested members.</p>
        </div>
        <Link to="/discover" className="btn btn-secondary">
          Discover people
        </Link>
      </div>

      <div className="connection-tabs" role="tablist" aria-label="Connection lists">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`connection-tab${tab === item.key ? ' is-active' : ''}`}
            onClick={() => changeTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      {loading ? (
        <LoadingScreen message="Loading connections…" />
      ) : tab === 'suggestions' ? (
        suggestions && suggestions.items.length > 0 ? (
          <ul className="people-grid" aria-label="Suggested members">
            {suggestions.items.map((item) => (
              <li key={item.userId} className="card person-card">
                <div className="person-card-head">
                  <ProfileAvatar url={item.avatarUrl} name={item.displayName} size="md" />
                  <div className="person-card-identity">
                    <h2 className="person-name">
                      <Link to={`/people/${item.userId}`}>{item.displayName}</Link>
                    </h2>
                    {item.occupation ? <p className="person-meta">{item.occupation}</p> : null}
                    {[item.city, item.country].filter(Boolean).length > 0 ? (
                      <p className="person-meta">{[item.city, item.country].filter(Boolean).join(', ')}</p>
                    ) : null}
                  </div>
                </div>
                {item.reasons.length > 0 ? (
                  <p className="suggestion-reason">{item.reasons.join(' · ')}</p>
                ) : null}
                <ConnectionButton
                  userId={item.userId}
                  displayName={item.displayName}
                  connection={{ status: 'NOT_CONNECTED', requestId: null, direction: null }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-state-card card">
            <h2>No suggestions yet</h2>
            <p>Complete your interests and join communities to get relevant suggestions.</p>
          </div>
        )
      ) : data && data.items.length > 0 ? (
        <ul className="connection-list" aria-label="Connections">
          {data.items.map((item: ConnectionSummary) => {
            const person = item.other;
            return (
              <li key={item.requestId} className="card connection-row">
                <Link to={`/people/${person.userId}`} className="connection-person">
                  <ProfileAvatar url={person.avatarUrl} name={person.displayName} size="md" />
                  <span>
                    <strong>{person.displayName}</strong>
                    {person.username ? <span className="person-meta">@{person.username}</span> : null}
                    {[person.city, person.country].filter(Boolean).length > 0 ? (
                      <span className="person-meta">{[person.city, person.country].filter(Boolean).join(', ')}</span>
                    ) : null}
                    {person.occupation ? <span className="person-meta">{person.occupation}</span> : null}
                  </span>
                </Link>
                <div className="connection-row-actions">
                  {item.direction === 'INCOMING' && item.status === 'PENDING' ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={busyId === item.requestId}
                        onClick={() =>
                          void act(
                            item.requestId,
                            () => connectionService.acceptRequest(item.requestId),
                            `You are now connected with ${person.displayName}.`,
                          )
                        }
                      >
                        <Check size={15} aria-hidden="true" /> Accept
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        disabled={busyId === item.requestId}
                        onClick={() =>
                          void act(
                            item.requestId,
                            () => connectionService.rejectRequest(item.requestId),
                            'Connection request declined.',
                          )
                        }
                      >
                        <X size={15} aria-hidden="true" /> Decline
                      </button>
                    </>
                  ) : null}
                  {item.direction === 'OUTGOING' && item.status === 'PENDING' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={busyId === item.requestId}
                      onClick={() =>
                        void act(
                          item.requestId,
                          () => connectionService.cancelRequest(item.requestId),
                          'Connection request cancelled.',
                        )
                      }
                    >
                      <X size={15} aria-hidden="true" /> Cancel request
                    </button>
                  ) : null}
                  {item.status === 'ACCEPTED' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={busyId === item.requestId}
                      onClick={() => {
                        if (!window.confirm(`Remove your connection with ${person.displayName}?`)) return;
                        void act(
                          item.requestId,
                          () => connectionService.removeConnection(item.requestId),
                          'Connection removed.',
                        );
                      }}
                    >
                      <UserMinus size={15} aria-hidden="true" /> Remove
                    </button>
                  ) : null}
                  {item.status === 'PENDING' ? <UserPlus size={15} aria-hidden="true" className="person-meta" /> : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty-state-card card">
          <h2>Nothing here yet</h2>
          <p>
            {tab === 'received'
              ? 'You have no incoming connection requests.'
              : tab === 'sent'
                ? 'You have no outgoing connection requests.'
                : 'You have not added any connections yet.'}
          </p>
          <Link to="/discover" className="btn btn-primary">
            Discover people
          </Link>
        </div>
      )}

      {totalPages > 1 ? (
        <nav className="pagination" aria-label="Connection pages">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={page <= 1 || loading}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Previous
          </button>
          <span className="pagination-status">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </nav>
      ) : null}
    </section>
  );
}
