import type { CommunitySummary } from '../types';
import CommunityCard from './CommunityCard';
import '../../../styles/communities.css';

export default function CommunityGrid({ communities }: { communities: CommunitySummary[] }) {
  return (
    <ul className="community-grid" aria-label="Communities">
      {communities.map((community) => (
        <li key={community.id}>
          <CommunityCard community={community} />
        </li>
      ))}
    </ul>
  );
}
