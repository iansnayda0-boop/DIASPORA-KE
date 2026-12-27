import { Outlet } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

/** Public marketing shell: navigation, page, footer. */
export default function SiteLayout() {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <Navbar />
      <Outlet />
      <Footer />
    </>
  );
}
