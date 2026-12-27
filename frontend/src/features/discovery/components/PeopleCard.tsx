import { Link } from 'react-router-dom';
import { Briefcase, MapPin } from 'lucide-react';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import type { PersonSummary } from '../types';
import '../../../styles/discovery.css';

/** One result on the Discover People page. */
export default function PeopleCard({ person }: { person: PersonSummary }) {
  const name = person.fullName ?? person.username ?? 'Diaspora member';
  const location = [person.cityOfResidence, person.countryOfResidence].filter(Boolean).join(', ');
  const shownInterests = person.interests.slice(0, 3);
  const extraInterests = person.interests.length - shownInterests.length;

  return (
    <article className="person-card card">
      <div className="person-card-head">
        <ProfileAvatar url={person.avatarUrl} name={name} size="md" />
        <div className="person-card-identity">
          <h2 className="person-name">
            <Link to={`/people/${person.userId}`}>{name}</Link>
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
          {extraInterests > 0 ? (
            <li className="chip chip-muted">+{extraInterests} more</li>
          ) : null}
        </ul>
      ) : null}

      <Link to={`/people/${person.userId}`} className="btn btn-secondary person-card-action">
        View profile
      </Link>
    </article>
  );
}
