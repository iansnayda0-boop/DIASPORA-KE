import { useEffect, useState } from 'react';
import '../../../styles/communities.css';

type Size = 'sm' | 'md' | 'lg';

interface Props {
  url: string | null;
  name: string;
  size?: Size;
}

function initial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'C';
}

/** Community logo, or its first letter when there is no image. */
export default function CommunityAvatar({ url, name, size = 'md' }: Props) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [url]);

  return (
    <span className={`community-avatar community-avatar-${size}`}>
      {url && !broken ? (
        <img src={url} alt={`${name} logo`} onError={() => setBroken(true)} />
      ) : (
        <span aria-hidden="true">{initial(name)}</span>
      )}
    </span>
  );
}
