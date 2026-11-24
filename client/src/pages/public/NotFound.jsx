// Page shown for unknown addresses (public and logged-in interfaces), with a link
// back to the home page.
import { Link } from 'react-router';
import { LogoMark } from '../../components/Logo.jsx';

// "Page not found" message with a link home.
export default function NotFound() {
  return (
    <section className="mx-auto flex max-w-xl flex-col items-center px-4 py-28 text-center">
      <LogoMark className="h-20 w-20 opacity-80" />
      <p className="label-caps mt-8">Error 404</p>
      <h1 className="mt-3 text-4xl font-semibold">Page not found</h1>
      <p className="mt-4 text-mist-300">The page you are looking for does not exist or has moved.</p>
      <Link to="/" className="btn-primary mt-8">Back to home</Link>
    </section>
  );
}
