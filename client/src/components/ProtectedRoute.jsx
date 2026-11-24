// Route guards for the React app: ProtectedRoute lets only the given roles in (guests go to
// login), GuestOnly keeps logged-in users away from the login/register pages.
import { Navigate, useLocation } from 'react-router';
import { useAuth, dashboardPathFor } from '../context/AuthContext.jsx';
import { Spinner } from './ui.jsx';

// Only lets users with one of `roles` through. Guests go to /login (and come back
// afterwards); logged-in users with another role go to their own dashboard.
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner fullScreen label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={dashboardPathFor(user.role)} replace />;
  return children;
}

// For /login and /register: logged-in users are sent to the page they originally
// asked for (if it belongs to their role) or to their dashboard.
export function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner fullScreen label="Checking your session…" />;
  if (user) {
    const home = dashboardPathFor(user.role);
    const from = location.state?.from;
    return <Navigate to={from && from.startsWith(home) ? from : home} replace />;
  }
  return children;
}
