import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { LogIn, AlertCircle } from 'lucide-react';
import AuthShell from './AuthShell.jsx';
import FormField from '../../components/FormField.jsx';
import Alert from '../../components/Alert.jsx';
import { useAuth, dashboardPathFor } from '../../context/AuthContext.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setErrors((er) => ({ ...er, [e.target.name]: undefined }));
  };

  async function onSubmit(e) {
    e.preventDefault();
    setMessage('');
    const clientErrors = {};
    if (!form.email.trim()) clientErrors.email = 'Email is required';
    if (!form.password) clientErrors.password = 'Password is required';
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);

    setSubmitting(true);
    try {
      const user = await login(form.email.trim(), form.password);
      // Go back to the page the user wanted, if it belongs to their role; else their dashboard.
      const home = dashboardPathFor(user.role);
      const from = location.state?.from;
      navigate(from && from.startsWith(home) ? from : home, { replace: true });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      label="Welcome back"
      title="Log in to SolarCare"
      subtitle="Customers, technicians and admins all log in here."
      footer={
        <>
          New customer?{' '}
          <Link to="/register" state={location.state} className="font-semibold text-leaf-fg hover:text-leaf-fg-soft">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {location.state?.reason === 'save-quote' && !message && (
          <Alert type="info">Log in or create an account — your quote will be saved automatically.</Alert>
        )}
        {message && (
          <div className="flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-danger-fg-strong" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {message}
          </div>
        )}
        <FormField label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={onChange} error={errors.email} />
        <FormField label="Password" name="password" type="password" autoComplete="current-password" placeholder="Your password" value={form.password} onChange={onChange} error={errors.password} />
        <button type="submit" className="btn-primary w-full py-3" disabled={submitting}>
          <LogIn className="h-4 w-4" /> {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </AuthShell>
  );
}
