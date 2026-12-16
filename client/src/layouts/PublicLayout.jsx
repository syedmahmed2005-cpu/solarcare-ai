// Page frame for the public website: top navigation with theme toggle and login/register
// (or Dashboard) buttons, footer and the chat button. Section links (About, How it works,
// FAQ, Contact) scroll on the home page, and a scroll-spy highlights the section on screen.
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { Menu, X, LayoutDashboard, LogOut } from 'lucide-react';
import Logo from '../components/Logo.jsx';
import ChatWidget from '../components/ChatWidget.jsx';
import { useAuth, dashboardPathFor } from '../context/AuthContext.jsx';
import { PUBLIC_LINKS, scrollToSection } from '../config/navigation.js';
import { ThemeToggle } from '../components/ui.jsx';

// Navbar link style: bold and orange when active. The hidden bold copy of the label (::after)
// keeps the link width the same, so the navbar does not shift when the highlight moves.
const linkClass = (isActive) =>
  `inline-flex flex-col text-sm transition after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)] ${
    isActive ? 'font-semibold text-solar-fg' : 'font-medium text-mist-400 hover:text-white'
  }`;

// Scroll-spy for the home page: returns the id of the section at the top of the screen,
// or '' while the hero is on screen (Home is active then).
function useActiveSection(enabled) {
  const [active, setActive] = useState('');

  useEffect(() => {
    if (!enabled) return undefined;
    // Picks the last section whose top has passed a line just below the sticky navbar.
    function update() {
      const sections = [...document.querySelectorAll('main section[id]')];
      let current = '';
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= 120) current = section.id;
      }
      // At the very bottom the last section may be too short to reach the line.
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom && sections.length) current = sections[sections.length - 1].id;
      setActive(current);
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [enabled]);

  return enabled ? active : '';
}

// Navbar + page + footer + chat button for every public page.
export default function PublicLayout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const [lastPath, setLastPath] = useState(pathname);
  const onHome = pathname === '/';
  // Login and register fit in one screen: the full footer is reduced to its legal line there.
  const onAuthPage = pathname === '/login' || pathname === '/register';
  const activeSection = useActiveSection(onHome);

  // Reveal public sections once as they enter the viewport. The observer only adds
  // presentation classes; navigation, layout and content remain fully functional.
  useEffect(() => {
    let observer;
    const frame = requestAnimationFrame(() => {
      const sections = [...document.querySelectorAll('.sc-public main section')].filter((section) => !section.classList.contains('sc-home-hero'));
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
        sections.forEach((section) => section.classList.add('sc-reveal', 'is-visible'));
        return;
      }
      sections.forEach((section) => section.classList.add('sc-reveal'));
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.1, rootMargin: '0px 0px -8% 0px' });
      sections.forEach((section) => observer.observe(section));
    });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [pathname]);

  // Close the mobile menu after navigating.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  // Section links are active by scroll-spy, Home at the top of the home page, other pages by route.
  function isLinkActive(link) {
    if (link.section) return onHome && activeSection === link.section;
    if (link.to === '/') return onHome && activeSection === '';
    return pathname === link.to || pathname.startsWith(`${link.to}/`);
  }

  // On the home page, Home and section links scroll instead of navigating. From another page
  // the link opens /#section and the home page scrolls there once it has rendered.
  function handleLinkClick(event, link) {
    setOpen(false);
    if (!onHome || (!link.section && link.to !== '/')) return;
    event.preventDefault();
    // Wait one frame so the closed mobile menu no longer changes the page height.
    requestAnimationFrame(() => {
      if (link.section) scrollToSection(link.section);
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // One navbar link (desktop and mobile menus share it).
  const navLink = (link) => (
    <Link
      key={link.label}
      to={link.section ? `/#${link.section}` : link.to}
      data-label={link.label}
      aria-current={isLinkActive(link) ? 'page' : undefined}
      className={linkClass(isLinkActive(link))}
      onClick={(event) => handleLinkClick(event, link)}
    >
      {link.label}
    </Link>
  );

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
    <div className={`sc-public flex min-h-dvh flex-col ${onAuthPage ? 'sc-public-auth' : ''}`}>
      <header className="sc-public-header sticky top-0 z-40 px-3 pt-3 sm:px-5">
        <div className="mx-auto flex h-18 max-w-[95rem] items-center justify-between rounded-2xl border border-white/10 bg-navy-950/82 px-4 shadow-2xl shadow-black/20 backdrop-blur-xl sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-4 lg:flex xl:gap-7">{PUBLIC_LINKS.map(navLink)}</nav>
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
          <div className="sc-public-menu mx-auto mt-2 max-w-[95rem] rounded-2xl border border-white/10 bg-navy-950/95 px-4 pb-5 shadow-2xl backdrop-blur-xl lg:hidden">
            <nav className="flex flex-col items-start gap-3 py-4">{PUBLIC_LINKS.map(navLink)}</nav>
            <div className="sc-mobile-auth grid grid-cols-2 gap-2">{authButtons}</div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="sc-public-footer border-t border-white/5 bg-navy-950/60">
        {!onAuthPage && <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3">
          <div>
            <Logo tagline />
            <p className="mt-4 max-w-xs text-sm text-mist-400">Intelligent Solar Solutions for a Sustainable Tomorrow.</p>
          </div>
          <div>
            <p className="label-caps mb-4">Explore</p>
            <ul className="space-y-2 text-sm">
              {PUBLIC_LINKS.slice(1).map((l) => (
                <li key={l.label}>
                  <Link to={l.section ? `/#${l.section}` : l.to} className="text-mist-400 hover:text-white" onClick={(event) => handleLinkClick(event, l)}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="label-caps mb-4">Service area</p>
            <p className="text-sm text-mist-400">Residential and commercial solar installation, maintenance and support across Lahore.</p>
          </div>
        </div>}
        <p className="sc-footer-legal border-t border-white/5 px-4 py-5 text-center text-xs leading-5 text-mist-500 sm:px-16">
          © {new Date().getFullYear()} SolarCare AI · Web Technologies project, COMSATS Lahore ·{' '}
          <Link to="/privacy" className="hover:text-white">
            Privacy Policy
          </Link>{' '}
          ·{' '}
          <Link to="/terms" className="hover:text-white">
            Terms of Service
          </Link>
        </p>
      </footer>

      <ChatWidget />
    </div>
  );
}
