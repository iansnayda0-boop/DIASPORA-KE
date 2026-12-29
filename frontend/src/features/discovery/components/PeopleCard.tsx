import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BadgeCheck, Briefcase, MapPin, MessageSquare } from 'lucide-react';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { startConversation } from '../../messaging/services/messagingService';
import ConnectionButton from './ConnectionButton';
import type { PersonSummary } from '../types';
import '../../../styles/discovery.css';

/** One result on the Discover People page. */
export default function PeopleCard({ person }: { person: PersonSummary }) {
  const name = person.fullName ?? person.username ?? 'Diaspora member';
  const location = [person.cityOfResidence, person.countryOfResidence].filter(Boolean).join(', ');
  const shownInterests = person.interests.slice(0, 3);
  const extraInterests = person.interests.length - shownInterests.length;
  const [starting, setStarting] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const navigate = useNavigate();

  const startMessage = async () => {
    setStarting(true);
    setMessageError(null);
    try {
      const conversation = await startConversation(person.userId);
      navigate(`/messages/${conversation.id}`);
    } catch (caught) {
      setMessageError(caught instanceof Error ? caught.message : 'A conversation could not be started.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <article className="person-card card">
      <div className="person-card-head">
        <ProfileAvatar url={person.avatarUrl} name={name} size="md" />
        <div className="person-card-identity">
          <h2 className="person-name">
            <Link to={`/people/${person.userId}`}>{name}</Link>
            {person.isVerified ? (
              <span className="verified-badge" title="Verified member">
                <BadgeCheck size={16} aria-label="Verified member" />
              </span>
            ) : null}
          </h2>
          {person.username ? <p className="person-handle">@{person.username}</p> : null}
          {location ? (
            <p className="person-meta">
              <MapPin size={14} aria-hidden="true" />
              <span>{location}</span>
            </p>
          ) : null}
        </div>
      </div>

      {person.occupation ? (
        <p className="person-meta">
          <Briefcase size={14} aria-hidden="true" />
          <span>{person.occupation}</span>
        </p>
      ) : null}

      {person.bio ? <p className="person-bio">{person.bio}</p> : null}

      {shownInterests.length > 0 ? (
        <ul className="chip-list" aria-label="Interests">
          {shownInterests.map((interest) => (
            <li key={interest.id} className="chip">
              {interest.name}
            </li>
          ))}
          {extraInterests > 0 ? <li className="chip chip-muted">+{extraInterests} more</li> : null}
        </ul>
      ) : null}

      {person.languages.length > 0 ? (
        <p className="person-meta person-languages">
          Speaks: {person.languages.slice(0, 4).join(', ')}
        </p>
      ) : null}

      <div className="person-card-actions">
        <Link to={`/people/${person.userId}`} className="btn btn-secondary btn-small">
          View profile
        </Link>
        <ConnectionButton
          userId={person.userId}
          displayName={name}
          connection={person.connection}
          allowConnectionRequests={person.allowConnectionRequests}
        />
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={starting}
          onClick={() => void startMessage()}
        >
          <MessageSquare size={15} aria-hidden="true" />
          {starting ? 'Opening…' : 'Message'}
        </button>
      </div>
      {messageError ? (
        <p className="field-error" role="alert">
          {messageError}
        </p>
      ) : null}
    </article>
  );
}
