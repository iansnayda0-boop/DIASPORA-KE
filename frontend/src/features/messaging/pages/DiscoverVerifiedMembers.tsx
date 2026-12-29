import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, MessageSquare, BadgeCheck } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatDate } from '../../../utils/formatDate';
import * as messagingService from '../services/messagingService';
import type { VerifiedMemberDiscovery } from '../types';
import '../../../styles/phase6.css';

export default function DiscoverVerifiedMembers() {
  const [members, setMembers] = useState<VerifiedMemberDiscovery[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [profession, setProfession] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const isFirstPage = page === 1;
    if (isFirstPage) setLoading(true);
    else setLoadingMore(true);
    setError(null);
    const timer = window.setTimeout(() => {
      messagingService
        .discoverVerifiedMembers(
          search || undefined,
          country || undefined,
          city || undefined,
          profession || undefined,
          20,
          page,
          controller.signal,
        )
        .then((result) => {
          setMembers((current) =>
            isFirstPage ? result.items : [...current, ...result.items],
          );
          setHasMore(result.pagination.hasMore);
        })
        .catch((caught: unknown) => {
          if (!controller.signal.aborted) {
            setError(caught instanceof Error ? caught.message : 'Verified members could not be loaded.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
            setLoadingMore(false);
          }
        });
    }, search || country || city || profession ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [city, country, page, profession, search]);

  function updateFilter(setter: (value: string) => void, value: string) {
    setMembers([]);
    setPage(1);
    setter(value);
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Discover Verified Members</h1>
          <p>Find verified members you can message directly.</p>
        </div>
      </header>

      {error && <Alert variant="error">{error}</Alert>}

      <div className="phase6-toolbar">
        <label className="phase6-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search members</span>
          <input
            type="search"
            placeholder="Search by name, username or profession"
            value={search}
            onChange={(event) => updateFilter(setSearch, event.target.value)}
          />
        </label>
        <label className="phase6-search">
          <span className="sr-only">Filter by country</span>
          <input
            type="search"
            placeholder="Country"
            value={country}
            onChange={(event) => updateFilter(setCountry, event.target.value)}
          />
        </label>
        <label className="phase6-search">
          <span className="sr-only">Filter by city</span>
          <input
            type="search"
            placeholder="City"
            value={city}
            onChange={(event) => updateFilter(setCity, event.target.value)}
          />
        </label>
        <label className="phase6-search">
          <span className="sr-only">Filter by profession</span>
          <input
            type="search"
            placeholder="Profession"
            value={profession}
            onChange={(event) => updateFilter(setProfession, event.target.value)}
          />
        </label>
      </div>

      {loading ? (
        <div className="skeleton-grid" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="skeleton-card" />
          ))}
        </div>
      ) : members.length === 0 ? (
        <div className="empty-state">
          <MessageSquare size={28} aria-hidden="true" />
          <h2>No verified members found</h2>
          <p>Try adjusting your search or filters.</p>
        </div>
      ) : (
        <ul className="phase6-conversation-list">
          {members.map((member) => (
            <li key={member.userId}>
              <div className="phase6-conversation-card card">
                <ProfileAvatar
                  url={member.avatarUrl}
                  name={member.displayName}
                  size="md"
                />
                <div className="phase6-conversation-body">
                  <div className="phase6-conversation-top">
                    <strong>{member.displayName}</strong>
                    <BadgeCheck size={16} className="verified-badge" aria-hidden="true" />
                  </div>
                  {member.username && (
                    <span className="phase6-muted">@{member.username}</span>
                  )}
                  {member.occupation && (
                    <p className="phase6-preview">{member.occupation}</p>
                  )}
                  {member.country && (
                    <span className="phase6-muted">
                      {member.city ? `${member.city}, ${member.country}` : member.country}
                    </span>
                  )}
                  {member.isOnline && (
                    <span className="chip chip-success">Online</span>
                  )}
                  {!member.isOnline && member.lastSeenAt && (
                    <span className="phase6-muted">Last seen {formatDate(member.lastSeenAt)}</span>
                  )}
                </div>
                <Link
                  to={`/messages?recipient=${member.userId}`}
                  className="btn btn-primary btn-sm"
                >
                  <MessageSquare size={14} aria-hidden="true" /> Message
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!loading && hasMore && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setPage((current) => current + 1)}
          disabled={loadingMore}
        >
          {loadingMore ? 'Loading…' : 'Load more members'}
        </button>
      )}
    </section>
  );
}
