import type { ReactNode } from 'react';
import { Lock, MapPin, Users } from 'lucide-react';
import type { CommunityDetails } from '../types';
import CommunityAvatar from './CommunityAvatar';
import '../../../styles/communities.css';

interface Props {
  community: CommunityDetails;
  actions?: ReactNode;
}

export default function CommunityHeader({ community, actions }: Props) {
  const location = [community.city, community.country].filter(Boolean).join(', ');

  return (
    <section className="community-header card" aria-labelledby="community-title">
      <div
        className={`community-cover${community.coverUrl ? ' has-image' : ''}`}
        style={community.coverUrl ? { backgroundImage: `url(${community.coverUrl})` } : undefined}
        aria-hidden={community.coverUrl ? undefined : true}
        role={community.coverUrl ? 'img' : undefined}
        aria-label={community.coverUrl ? `${community.name} cover image` : undefined}
      />

      <div className="community-header-body">
        <div className="community-header-top">
          <CommunityAvatar url={community.avatarUrl} name={community.name} size="lg" />
          <div className="community-header-identity">
            <h1 id="community-title">{community.name}</h1>
            <p className="community-meta">
              <MapPin size={15} aria-hidden="true" />
              <span>{location}</span>
            </p>
            <ul className="chip-list">
              <li className="chip">{community.category.name}</li>
              <li className="chip chip-muted">
                <Users size={12} aria-hidden="true" />
                {community.memberCount} {community.memberCount === 1 ? 'member' : 'members'}
              </li>
              {community.visibility === 'PRIVATE' ? (
                <li className="chip chip-muted">
                  <Lock size={12} aria-hidden="true" />
                  Private community
                </li>
              ) : null}
              <li className="chip chip-muted">
                {community.joinPolicy === 'OPEN' ? 'Open to join' : 'Approval to join'}
              </li>
            </ul>
          </div>
        </div>

        {actions ? <div className="community-actions">{actions}</div> : null}
      </div>
    </section>
  );
}
