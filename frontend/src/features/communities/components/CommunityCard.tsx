import { Link } from 'react-router-dom';
import { Lock, MapPin, Users } from 'lucide-react';
import type { CommunitySummary } from '../types';
import CommunityAvatar from './CommunityAvatar';
import '../../../styles/communities.css';

function membershipLabel(community: CommunitySummary): string | null {
  if (community.viewer.isMember) return 'You are a member';
  if (community.viewer.status === 'PENDING') return 'Request pending';
  if (community.viewer.status === 'REJECTED') return 'Request rejected';
  return null;
}

export default function CommunityCard({ community }: { community: CommunitySummary }) {
  const location = [community.city, community.country].filter(Boolean).join(', ');
  const label = membershipLabel(community);

  return (
    <article className="community-card card">
      <div className="community-card-head">
        <CommunityAvatar url={community.avatarUrl} name={community.name} size="md" />
        <div className="community-card-identity">
          <h2 className="community-name">
            <Link to={`/communities/${community.id}`}>{community.name}</Link>
          </h2>
          <p className="community-meta">
            <MapPin size={14} aria-hidden="true" />
            <span>{location}</span>
          </p>
        </div>
      </div>

      <p className="community-description">{community.description}</p>

      <ul className="chip-list">
        <li className="chip">{community.category.name}</li>
        <li className="chip chip-muted">
          <Users size={12} aria-hidden="true" />
          {community.memberCount} {community.memberCount === 1 ? 'member' : 'members'}
        </li>
        {community.visibility === 'PRIVATE' ? (
          <li className="chip chip-muted">
            <Lock size={12} aria-hidden="true" />
            Private
          </li>
        ) : null}
        <li className="chip chip-muted">
          {community.joinPolicy === 'OPEN' ? 'Open to join' : 'Approval to join'}
        </li>
      </ul>

      {label ? <p className="community-status-note">{label}</p> : null}

      <Link to={`/communities/${community.id}`} className="btn btn-secondary community-card-action">
        View community
      </Link>
    </article>
  );
}
