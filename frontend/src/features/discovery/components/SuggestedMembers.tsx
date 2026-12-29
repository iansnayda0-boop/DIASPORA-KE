import { Link } from 'react-router-dom';
import { BadgeCheck, MapPin } from 'lucide-react';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import ConnectionButton from './ConnectionButton';
import type { PersonSummary } from '../types';
import type { ConnectionSuggestion } from '../../connections/types';
import '../../../styles/discovery.css';

interface SuggestedMembersProps {
  title: string;
  description?: string;
  people?: PersonSummary[];
  suggestions?: ConnectionSuggestion[];
  emptyText?: string;
}

/**
 * Compact horizontal strip for discovery sections. Each card shows only the
 * permitted fields returned by the server.
 */
export default function SuggestedMembers({
  title,
  description,
  people = [],
  suggestions = [],
  emptyText,
}: SuggestedMembersProps) {
  if (people.length === 0 && suggestions.length === 0) {
    if (!emptyText) return null;
    return (
      <section className="discovery-section">
        <h2>{title}</h2>
        {description ? <p className="field-hint">{description}</p> : null}
        <p className="field-hint">{emptyText}</p>
      </section>
    );
  }

  return (
    <section className="discovery-section" aria-label={title}>
      <div className="discovery-section-head">
        <div>
          <h2>{title}</h2>
          {description ? <p className="field-hint">{description}</p> : null}
        </div>
        <Link to="/connections" className="link-button">
          My connections
        </Link>
      </div>
      <ul className="suggestion-strip">
        {people.map((person) => {
          const name = person.fullName ?? person.username ?? 'Diaspora member';
          const location = [person.cityOfResidence, person.countryOfResidence]
            .filter(Boolean)
            .join(', ');
          return (
            <li key={person.userId} className="card suggestion-card">
              <div className="suggestion-card-head">
                <ProfileAvatar url={person.avatarUrl} name={name} size="sm" />
                <div className="suggestion-card-identity">
                  <Link to={`/people/${person.userId}`} className="suggestion-name">
                    {name}
                    {person.isVerified ? (
                      <BadgeCheck size={14} className="verified-badge" aria-label="Verified member" />
                    ) : null}
                  </Link>
                  {person.occupation ? <span className="person-meta">{person.occupation}</span> : null}
                  {location ? (
                    <span className="person-meta">
                      <MapPin size={12} aria-hidden="true" /> {location}
                    </span>
                  ) : null}
                </div>
              </div>
              <ConnectionButton
                userId={person.userId}
                displayName={name}
                connection={person.connection}
                allowConnectionRequests={person.allowConnectionRequests}
              />
            </li>
          );
        })}
        {suggestions.map((item) => {
          const name = item.displayName;
          const location = [item.city, item.country].filter(Boolean).join(', ');
          return (
            <li key={item.userId} className="card suggestion-card">
              <div className="suggestion-card-head">
                <ProfileAvatar url={item.avatarUrl} name={name} size="sm" />
                <div className="suggestion-card-identity">
                  <Link to={`/people/${item.userId}`} className="suggestion-name">
                    {name}
                  </Link>
                  {item.occupation ? <span className="person-meta">{item.occupation}</span> : null}
                  {location ? (
                    <span className="person-meta">
                      <MapPin size={12} aria-hidden="true" /> {location}
                    </span>
                  ) : null}
                </div>
              </div>
              {item.reasons.length > 0 ? (
                <p className="suggestion-reason">{item.reasons.join(' · ')}</p>
              ) : null}
              <ConnectionButton
                userId={item.userId}
                displayName={name}
                connection={{ status: 'NOT_CONNECTED', requestId: null, direction: null }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
