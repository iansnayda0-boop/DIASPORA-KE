import { WORLD_FLAGS } from '../utils/worldFlags';
import '../styles/world-flags.css';

function flagUrl(code: string, width: 80 | 160): string {
  return `https://flagcdn.com/w${width}/${code}.png`;
}

interface TrackProps {
  duplicate?: boolean;
}

function FlagTrack({ duplicate = false }: TrackProps) {
  return (
    <ul className="world-flags-copy" aria-hidden={duplicate ? true : undefined}>
      {WORLD_FLAGS.map(({ code, name }) => (
        <li key={code} className="world-flag">
          <img
            src={flagUrl(code, 80)}
            srcSet={`${flagUrl(code, 80)} 1x, ${flagUrl(code, 160)} 2x`}
            width={48}
            height={36}
            alt={duplicate ? '' : name}
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * Seamless, right-moving world flag strip shown below the homepage header.
 * The track holds two copies of the same list, so the loop restarts on an
 * identical frame. With reduced motion it becomes a static scrollable strip.
 */
export default function WorldFlagsMarquee() {
  return (
    <section className="world-flags" aria-label="Countries of the Diaspora KE community">
      <div className="world-flags-viewport">
        <div className="world-flags-track">
          <FlagTrack />
          <FlagTrack duplicate />
        </div>
      </div>
    </section>
  );
}
