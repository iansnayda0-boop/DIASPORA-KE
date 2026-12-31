import { Link } from 'react-router-dom';
import { Compass, MessageSquarePlus, Settings, UsersRound } from 'lucide-react';
import { useMessaging } from '../context/MessagingContext';

function WelcomeIllustration() {
  return (
    <svg
      className="msg-welcome-art"
      viewBox="0 0 280 200"
      role="img"
      aria-label="Diaspora KE messaging illustration"
    >
      <defs>
        <linearGradient id="msgWelcomeBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e8f2ec" />
          <stop offset="100%" stopColor="#f7f1e2" />
        </linearGradient>
      </defs>
      <circle cx="140" cy="100" r="92" fill="url(#msgWelcomeBg)" />
      <circle
        cx="140"
        cy="100"
        r="62"
        fill="none"
        stroke="#123b2a"
        strokeOpacity="0.16"
        strokeWidth="2"
      />
      <ellipse
        cx="140"
        cy="100"
        rx="30"
        ry="62"
        fill="none"
        stroke="#123b2a"
        strokeOpacity="0.16"
        strokeWidth="2"
      />
      <path
        d="M80 100h120M90 76h100M90 124h100"
        stroke="#123b2a"
        strokeOpacity="0.14"
        strokeWidth="2"
      />
      <rect x="48" y="48" width="104" height="66" rx="20" fill="#10884f" />
      <path d="M68 112l-12 18 30-16z" fill="#10884f" />
      <circle cx="74" cy="81" r="4" fill="#ffffff" />
      <circle cx="92" cy="81" r="4" fill="#ffffff" />
      <circle cx="110" cy="81" r="4" fill="#ffffff" />
      <rect x="118" y="90" width="114" height="66" rx="20" fill="#ffffff" stroke="#123b2a" strokeOpacity="0.12" />
      <path d="M206 154l14 18-32-16z" fill="#ffffff" stroke="#123b2a" strokeOpacity="0.12" />
      <rect x="136" y="108" width="66" height="8" rx="4" fill="#123b2a" fillOpacity="0.2" />
      <rect x="136" y="126" width="46" height="8" rx="4" fill="#123b2a" fillOpacity="0.12" />
      <circle cx="232" cy="58" r="16" fill="#c9a24a" />
      <path
        d="M232 50v16M224 58h16"
        stroke="#ffffff"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function WelcomePanel() {
  const { openNewConversation } = useMessaging();

  return (
    <section className="msg-welcome" aria-labelledby="msg-welcome-title">
      <WelcomeIllustration />
      <h1 id="msg-welcome-title">Stay Connected with Diaspora KE</h1>
      <p className="msg-welcome-text">
        Connect, communicate and stay in touch with members of the Diaspora KE community.
      </p>
      <button type="button" className="btn btn-primary msg-welcome-cta" onClick={openNewConversation}>
        <MessageSquarePlus size={18} aria-hidden="true" />
        Start a conversation
      </button>

      <div className="msg-welcome-actions">
        <Link to="/messages/discover" className="msg-quick-action">
          <Compass size={20} aria-hidden="true" />
          <span>
            <strong>Find members</strong>
            <small>Discover verified members</small>
          </span>
        </Link>
        <button type="button" className="msg-quick-action" onClick={openNewConversation}>
          <MessageSquarePlus size={20} aria-hidden="true" />
          <span>
            <strong>Start a new conversation</strong>
            <small>Search members and say hello</small>
          </span>
        </button>
        <Link to="/communities" className="msg-quick-action">
          <UsersRound size={20} aria-hidden="true" />
          <span>
            <strong>View communities</strong>
            <small>Connect with your groups</small>
          </span>
        </Link>
        <Link to="/settings/messaging" className="msg-quick-action">
          <Settings size={20} aria-hidden="true" />
          <span>
            <strong>Messaging preferences</strong>
            <small>Privacy, presence and receipts</small>
          </span>
        </Link>
      </div>
    </section>
  );
}
