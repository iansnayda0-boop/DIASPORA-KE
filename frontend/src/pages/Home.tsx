import { Link } from 'react-router-dom';
import { CalendarDays, Compass, MessageSquare, ShieldCheck, Users, UserPlus } from 'lucide-react';
import ConnectionStatus from '../components/ConnectionStatus';
import WorldFlagsMarquee from '../components/WorldFlagsMarquee';
import '../styles/home.css';

const steps = [
  {
    icon: UserPlus,
    title: 'Create your profile',
    text: 'Add your display name, your current country and city, and the interests that matter to you.',
  },
  {
    icon: Compass,
    title: 'Discover your area',
    text: 'Find people and communities near you, filtered by location and shared interests.',
  },
  {
    icon: MessageSquare,
    title: 'Connect with care',
    text: 'Send connection requests. Chat only after permission. Block or report anything unsafe.',
  },
];

export default function Home() {
  return (
    <main id="main">
      <WorldFlagsMarquee />
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <p className="eyebrow">For Kenyans living abroad</p>
            <h1>Find your Kenyan community, wherever you live now.</h1>
            <p className="hero-text">
              Diaspora KE helps you discover people, communities and events in your current city.
              Set your own location, choose your interests and connect with confidence.
            </p>
            <div className="hero-actions">
              <Link to="/register" className="btn btn-primary">
                Join Diaspora KE
              </Link>
              <a href="#how-it-works" className="btn btn-secondary">
                Explore the platform
              </a>
            </div>
            <p className="hero-note">
              Country and city level only. We never ask for your street address.
            </p>
          </div>
          <ConnectionStatus />
        </div>
      </section>

      <section id="how-it-works" className="section" aria-labelledby="how-heading">
        <div className="container">
          <h2 id="how-heading">How it works</h2>
          <div className="steps">
            {steps.map(({ icon: Icon, title, text }) => (
              <article key={title} className="card step-card">
                <span className="step-icon" aria-hidden="true">
                  <Icon size={20} />
                </span>
                <h3>{title}</h3>
                <p className="muted">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-muted" aria-labelledby="preview-heading">
        <div className="container">
          <h2 id="preview-heading">What you will find</h2>
          <div className="preview-grid">
            <article className="card">
              <Users size={20} aria-hidden="true" />
              <h3>People near you</h3>
              <p className="muted">
                Members share only what they choose. Private profiles stay out of discovery.
              </p>
            </article>
            <article className="card">
              <Compass size={20} aria-hidden="true" />
              <h3>Communities</h3>
              <p className="muted">
                Join open groups, or request to join groups that need approval.
              </p>
            </article>
            <article className="card">
              <CalendarDays size={20} aria-hidden="true" />
              <h3>Events</h3>
              <p className="muted">
                Find gatherings in your city and RSVP with one click.
              </p>
            </article>
          </div>
          <div className="empty-note">
            <p style={{ margin: 0 }}>
              Community and event previews appear here once members create real content. We do not
              show invented numbers.
            </p>
          </div>
        </div>
      </section>

      <section id="trust-and-safety" className="section" aria-labelledby="safety-heading">
        <div className="container">
          <h2 id="safety-heading">Trust and safety</h2>
          <div className="card safety-card">
            <ShieldCheck size={22} color="var(--brand-emerald)" aria-hidden="true" />
            <div>
              <h3>Built-in controls</h3>
              <ul className="safety-list">
                <li>Profile visibility: public, members-only or private.</li>
                <li>Messaging only between permitted participants.</li>
                <li>Block users and report accounts, communities or events.</li>
                <li>Moderators review reports, and every decision is recorded.</li>
              </ul>
              <p className="muted" style={{ marginTop: '0.75rem' }}>
                Email verification confirms control of an email address only. It is not proof of
                identity or nationality.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
