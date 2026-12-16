// Page frame for the customer, technician and admin interfaces: sidebar menu, top bar
// with theme toggle, user name and logout, and the page content.
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Bell, CheckCheck, ChevronRight, Menu, X, LogOut } from 'lucide-react';
import { LogoMark, Wordmark } from '../components/Logo.jsx';
import ChatWidget from '../components/ChatWidget.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { AREAS } from '../config/navigation.js';
import { ThemeToggle } from '../components/ui.jsx';
import { api } from '../lib/api.js';

const ROLE_BADGE = {
  customer: 'bg-leaf-500/15 text-leaf-fg-soft',
  technician: 'bg-solar-500/15 text-solar-fg',
  admin: 'bg-sky-500/15 text-sky-fg',
};

// Keep the same shell across all portals while giving each role a clear visual identity.
const PORTAL_ACCENTS = {
  customer: {
    active: 'bg-leaf-500/12 text-leaf-fg ring-leaf-500/18 before:bg-leaf-500',
    action: 'text-leaf-fg',
    unread: 'bg-leaf-500/8',
    dot: 'bg-leaf-400',
  },
  technician: {
    active: 'bg-solar-500/12 text-solar-fg ring-solar-500/18 before:bg-solar-400',
    action: 'text-solar-fg',
    unread: 'bg-solar-500/8',
    dot: 'bg-solar-400',
  },
  admin: {
    active: 'bg-sky-500/12 text-sky-fg ring-sky-500/18 before:bg-sky-400',
    action: 'text-sky-fg',
    unread: 'bg-sky-500/8',
    dot: 'bg-sky-400',
  },
};

// Sidebar footer identity card colours per role (same role colours as the badges).
const IDENTITY_STYLES = {
  customer: {
    avatar: 'from-leaf-500 to-leaf-600 shadow-leaf-500/15 ring-leaf-500/15 group-hover:ring-leaf-500/35',
    hoverText: 'group-hover:text-leaf-fg',
    fallbackName: 'Customer',
  },
  technician: {
    avatar: 'from-solar-400 to-solar-500 shadow-solar-500/15 ring-solar-500/15 group-hover:ring-solar-500/35',
    hoverText: 'group-hover:text-solar-fg',
    fallbackName: 'Technician',
  },
  admin: {
    avatar: 'from-sky-400 to-sky-500 shadow-sky-500/15 ring-sky-500/15 group-hover:ring-sky-500/35',
    hoverText: 'group-hover:text-sky-fg',
    fallbackName: 'Administrator',
  },
};

// Shared shell for the customer, technician and admin interfaces.
export default function DashboardLayout({ area }) {
  const { user, logout } = useAuth();
  const { title, base, nav } = AREAS[area];
  const identity = IDENTITY_STYLES[area];
  const accent = PORTAL_ACCENTS[area];
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const [lastPath, setLastPath] = useState(pathname);
  const [navCounts, setNavCounts] = useState({});
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const relativePath = pathname === base ? '' : pathname.slice(base.length + 1);
  const currentNav = [...nav]
    .sort((a, b) => b.path.length - a.path.length)
    .find((item) => !item.path ? !relativePath : relativePath === item.path || relativePath.startsWith(`${item.path}/`));

  useEffect(() => {
    if (!['admin', 'customer', 'technician'].includes(area)) return undefined;
    let cancelled = false;
    async function refreshNotifications() {
      if (document.visibilityState === 'hidden') return;
      try {
        const result = await api('/notifications');
        if (!cancelled) {
          setNotifications(result.notifications || []);
          setUnread(result.unread || 0);
        }
      } catch {
        // Notification badges must never block the dashboard.
      }
    }
    refreshNotifications();
    const timer = window.setInterval(refreshNotifications, 30000);
    window.addEventListener('focus', refreshNotifications);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshNotifications);
    };
  }, [area, pathname]);

  async function readNotification(item) {
    if (!item.read) {
      await api(`/notifications/${item._id}/read`, { method: 'PATCH' }).catch(() => undefined);
      setNotifications((items) => items.map((entry) => entry._id === item._id ? { ...entry, read: true } : entry));
      setUnread((count) => Math.max(0, count - 1));
    }
    setNotificationsOpen(false);
  }

  async function readAllNotifications() {
    await api('/notifications/read-all', { method: 'PATCH' });
    setNotifications((items) => items.map((item) => ({ ...item, read: true })));
    setUnread(0);
  }

  // Refresh actionable admin counts on load, route changes, focus and every 15 seconds.
  useEffect(() => {
    if (area !== 'admin') {
      setNavCounts({});
      return undefined;
    }
    let cancelled = false;
    async function refreshCounts() {
      if (document.visibilityState === 'hidden') return;
      try {
        const data = await api('/admin/navigation-counts');
        if (!cancelled) setNavCounts(data.counts || {});
      } catch {
        // Sidebar counts are supplementary; page-level errors continue to handle API outages.
      }
    }
    refreshCounts();
    const timer = window.setInterval(refreshCounts, 15000);
    window.addEventListener('focus', refreshCounts);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshCounts);
    };
  }, [area, pathname]);

  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-[4.5rem] items-center justify-start border-b border-white/7 px-5">
        <Link to={base} className="inline-flex items-center justify-start gap-2" aria-label="SolarCare home">
          <LogoMark className="h-10 w-10" />
          <Wordmark className="text-xl" />
        </Link>
      </div>
      <div className="px-4 pb-2 pt-5">
        <p className="text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-mist-500">{title}</p>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-5">
        {nav.map(({ path, label, icon: Icon, alertKey }) => {
          const count = alertKey ? Number(navCounts[alertKey]) || 0 : 0;
          return (
            <NavLink
              key={path}
              to={path ? `${base}/${path}` : base}
              end={!path}
              className={({ isActive }) =>
                `relative flex min-h-9 items-center gap-3 overflow-hidden rounded-lg px-3 py-2 text-[0.82rem] font-medium transition ${
                  isActive
                    ? `${accent.active} ring-1 ring-inset before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full`
                    : 'text-mist-400 hover:bg-white/4 hover:text-white'
                }`
              }
            >
              <Icon className="h-4.5 w-4.5 shrink-0" strokeWidth={1.8} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {count > 0 && <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[0.65rem] font-bold leading-none text-white shadow-sm shadow-red-500/30" aria-label={`${count} items need attention`} title={`${count} items need attention`}>{count > 99 ? '99+' : count}</span>}
            </NavLink>
          );
        })}
      </nav>
      {/* Identity card: the only sidebar link to this role's Profile page. */}
      <div className="border-t border-white/7 p-2.5">
        <Link to={`${base}/profile`} className="group flex min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 transition hover:bg-white/5" aria-label={`Open ${user?.name || identity.fallbackName} profile`}>
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-950/80 shadow-md ring-2 transition ${identity.avatar}`}>
            <LogoMark className="h-8 w-8" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{user?.name || identity.fallbackName}</p>
            <p className="truncate text-[0.7rem] text-mist-500">{user?.email || 'View profile'}</p>
          </div>
        </Link>
        <button onClick={logout} className="mt-1 flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-mist-400 transition hover:border-leaf-500/30 hover:bg-white/5 hover:text-white">
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="dashboard-shell min-h-screen lg:pl-60">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 border-r border-white/7 bg-navy-950/97 shadow-xl shadow-black/10 lg:block">{sidebar}</aside>

      {/* Mobile sidebar */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} aria-label="Close menu" />
          <aside className={`relative h-full w-[min(16rem,calc(100vw-2rem))] border-r border-white/5 bg-navy-950 ${area === 'admin' && pathname === base ? '' : 'sc-portal-drawer'}`}>{sidebar}</aside>
        </div>
      )}

      <header className="sticky top-0 z-30 flex h-[4.5rem] items-center justify-between border-b border-white/7 bg-navy-800/90 px-4 backdrop-blur-xl sm:px-6">
        <div className="flex items-center gap-3">
          <button className="rounded-lg p-2 text-mist-300 hover:bg-white/10 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link to={base} className="lg:hidden" aria-label="Dashboard home">
            <LogoMark className="h-8 w-8" />
          </Link>
          <div className="hidden items-center gap-2 text-sm sm:flex">
            <span className="font-semibold text-white">{title}</span>
            <ChevronRight className="h-3.5 w-3.5 text-mist-500" />
            <span className="text-mist-400">{currentNav?.label || 'Workspace'}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-3">
          {['admin', 'customer', 'technician'].includes(area) && (
            <div className="relative">
              <button type="button" className="btn-ghost relative px-2.5" onClick={() => setNotificationsOpen((value) => !value)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                <Bell className="h-4.5 w-4.5" />
                {unread > 0 && <span className="absolute -right-0.5 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[0.6rem] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
              </button>
              {notificationsOpen && (
                <div className="absolute right-0 top-12 z-50 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-2xl max-sm:fixed max-sm:inset-x-4 max-sm:top-[4.25rem] max-sm:w-auto border border-white/10 bg-navy-950 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
                    <p className="font-semibold text-white">Notifications</p>
                    {unread > 0 && <button type="button" className={`inline-flex items-center gap-1 text-xs font-semibold ${accent.action}`} onClick={readAllNotifications}><CheckCheck className="h-3.5 w-3.5" /> Mark all read</button>}
                  </div>
                  <div className="max-h-96 overflow-y-auto">
                    {notifications.length === 0 && <p className="px-4 py-8 text-center text-sm text-mist-500">No notifications yet.</p>}
                    {notifications.map((item) => {
                      const content = (
                        <div className={`border-b border-white/5 px-4 py-3 transition hover:bg-white/5 ${item.read ? '' : accent.unread}`}>
                          <div className="flex gap-2">
                            {!item.read && <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${accent.dot}`} />}
                            <div>
                              <p className="text-sm font-semibold text-white">{item.payload?.title || 'Update'}</p>
                              <p className="mt-0.5 text-xs leading-5 text-mist-400">{item.text}</p>
                            </div>
                          </div>
                        </div>
                      );
                      return item.payload?.link ? <Link key={item._id} to={item.payload.link} onClick={() => readNotification(item)}>{content}</Link> : <button key={item._id} type="button" className="block w-full text-left" onClick={() => readNotification(item)}>{content}</button>;
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          <ThemeToggle className="px-2.5 sm:px-3" />
          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold text-white">{user?.name}</p>
            <span className={`inline-block rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider ${ROLE_BADGE[user?.role]}`}>
              {user?.role}
            </span>
          </div>
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-950/80 ring-2 sm:h-10 sm:w-10 ${identity.avatar}`} aria-label="SolarCare profile">
            <LogoMark className="h-8 w-8 sm:h-9 sm:w-9" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[90rem] px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        <Outlet />
      </main>

      {!(area === 'customer' && pathname === '/customer/assistant') && <ChatWidget />}
    </div>
  );
}
