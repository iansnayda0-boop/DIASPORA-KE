import { useEffect, useState } from 'react';
import '../../../styles/profile.css';

type AvatarSize = 'sm' | 'md' | 'lg';

interface Props {
  url: string | null;
  name: string | null;
  size?: AvatarSize;
}

function initials(name: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : '';
  return `${first}${last}`.toUpperCase() || '?';
}

/** Shows the picture, or initials when it is missing or broken. */
export default function ProfileAvatar({ url, name, size = 'md' }: Props) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [url]);

  return (
    <span className={`avatar avatar-${size}`}>
      {url && !broken ? (
        <img src={url} alt={name ? `${name}'s profile picture` : 'Profile picture'} onError={() => setBroken(true)} />
      ) : (
        <span aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}
