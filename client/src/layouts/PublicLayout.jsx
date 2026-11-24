// Page frame for the public website: top navigation with theme toggle and login/register
// (or Dashboard) buttons, footer and the chat button.
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Menu, X, LayoutDashboard, LogOut } from 'lucide-react';
import Logo from '../components/Logo.jsx';
import ChatWidget from '../components/ChatWidget.jsx';
import { useAuth, dashboardPathFor } from '../context/AuthContext.jsx';
import { PUBLIC_LINKS } from '../config/navigation.js';
import { ThemeToggle } from '../components/ui.jsx';

// Navbar link style (white when it is the current page).
const linkClass = ({ isActive }) =>
  `text-sm font-medium transition ${isActive ? 'text-white' : 'text-mist-400 hover:text-white'}`;

// Navbar + page + footer + chat button for every public page.
export default function PublicLayout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const [lastPath, setLastPath] = useState(pathname);

  // Close the mobile menu after navigating.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  const authButtons = user ? (
    <>
      <Link to={dashboardPathFor(user.role)} className="btn-primary">
        <LayoutDashboard className="h-4 w-4" /> Dashboard
      </Link>
      <button onClick={logout} className="btn-ghost" aria-label="Log out">
        <LogOut className="h-4 w-4" />
      </button>
    </>
  ) : (
    <>
      <Link to="/login" className="btn-ghost">Log in</Link>
      <Link to="/register" className="btn-primary">Register</Link>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-white/5 bg-navy-900/80 backdrop-blur-lg">
        <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-7 lg:flex">
            {PUBLIC_LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.to === '/'} className={linkClass}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 lg:flex">
            <ThemeToggle />
            {authButtons}
          </div>
          <div className="flex items-center gap-1 lg:hidden">
            <ThemeToggle />
            <button className="rounded-lg p-2 text-mist-300 hover:bg-white/10" onClick={() => setOpen((v) => !v)} aria-label="Toggle menu">
              {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
        {open && (
          <div className="border-t border-white/5 px-4 pb-5 lg:hidden">
            <nav className="flex flex-col gap-3 py-4">
              {PUBLIC_LINKS.map((l) => (
                <NavLink key={l.to} to={l.to} end={l.to === '/'} className={linkClass}>
                  {l.label}
                </NavLink>
              ))}
            </nav>
            <div className="flex gap-2">{authButtons}</div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-white/5 bg-navy-950/60">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3">
          <div>
            <Logo tagline />
            <p className="mt-4 max-w-xs text-sm text-mist-400">Intelligent Solar Solutions for a Sustainable Tomorrow.</p>
          </div>
          <div>
            <p className="label-caps mb-4">Explore</p>
            <ul className="space-y-2 text-sm">
              {PUBLIC_LINKS.slice(1).map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="text-mist-400 hover:text-white">{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="label-caps mb-4">Service area</p>
            <p className="text-sm text-mist-400">Residential and commercial solar installation, maintenance and support across Lahore.</p>
          </div>
        </div>
        <p className="border-t border-white/5 py-5 text-center text-xs text-mist-500">
          © {new Date().getFullYear()} SolarCare AI · Web Technologies project, COMSATS Lahore
        </p>
      </footer>

      <ChatWidget />
    </div>
  );
}
