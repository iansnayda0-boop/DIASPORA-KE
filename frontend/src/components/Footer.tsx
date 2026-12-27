import { Link } from 'react-router-dom';
import '../styles/footer.css';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <h3 style={{ color: '#ffffff' }}>Diaspora KE</h3>
            <p>
              A community platform for Kenyans abroad. Find people, communities and events in the
              place where you live now.
            </p>
          </div>

          <div>
            <h4>Platform</h4>
            <ul>
              <li>
                <Link to="/">Home</Link>
              </li>
              <li>
                <Link to="/register">Create an account</Link>
              </li>
              <li>
                <Link to="/login">Log in</Link>
              </li>
            </ul>
          </div>

          <div>
            <h4>Support</h4>
            <ul>
              <li>
                <Link to="/#trust-and-safety">Trust and safety</Link>
              </li>
              <li>
                <Link to="/#how-it-works">How it works</Link>
              </li>
            </ul>
          </div>

          <div>
            <h4>Legal</h4>
            <ul>
              <li>
                <Link to="/terms">Terms and Conditions</Link>
              </li>
              <li>
                <Link to="/privacy">Privacy Notice</Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <p style={{ margin: 0 }}>
            © {new Date().getFullYear()} Diaspora KE. Tom Mboya University, Group 1 – The Originals.
          </p>
        </div>
      </div>
    </footer>
  );
}
