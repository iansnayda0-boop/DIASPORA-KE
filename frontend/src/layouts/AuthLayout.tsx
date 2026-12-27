import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Globe2, ShieldCheck, UserCheck, Users } from 'lucide-react';
import '../styles/auth.css';

interface Props {
  title: string;
  subtitle: string;
  children: ReactNode;
  /** Wider card for the registration form. */
  wide?: boolean;
}

const points = [
  { icon: Users, text: 'Find people and communities near your city.' },
  { icon: ShieldCheck, text: 'You control your visibility and discoverability.' },
  { icon: UserCheck, text: 'Email verification keeps accounts honest.' },
];

export default function AuthLayout({ title, subtitle, children, wide = false }: Props) {
  return (
    <div className="auth-layout">
      <aside className="auth-aside">
        <Link to="/" className="brand" aria-label="Diaspora KE home">
          <span className="brand-mark" aria-hidden="true">
            <Globe2 size={19} strokeWidth={2.2} />
          </span>
          Diaspora KE
        </Link>

        <div>
          <h2>Home is a community, not a place.</h2>
          <p>Connect with Kenyans in the city where you live now.</p>
          <ul className="auth-aside-list">
            {points.map(({ icon: Icon, text }) => (
              <li key={text}>
                <Icon size={18} aria-hidden="true" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="auth-aside-footer">
          Tom Mboya University · Group 1 – The Originals
        </p>
      </aside>

      <main id="main" className="auth-main">
        <div className={`auth-card${wide ? ' auth-card-wide' : ''}`}>
          <header className="auth-header">
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}
