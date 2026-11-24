// Auth pages (public interface): Login for every role and Register for new customers.
// After success the user goes back to the page they wanted (if it belongs to their role)
// or to their own dashboard.
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { LogIn, UserPlus } from 'lucide-react';
import FormField from '../../components/FormField.jsx';
import { LogoMark, Wordmark } from '../../components/Logo.jsx';
import { Alert } from '../../components/ui.jsx';
import { useAuth, dashboardPathFor } from '../../context/AuthContext.jsx';

// Where to go after login/register: the requested page if it is in the user's area, else the dashboard.
function pathAfterAuth(user, location) {
  const home = dashboardPathFor(user.role);
  const from = location.state?.from;
  return from && from.startsWith(home) ? from : home;
}

// Two-column frame: brand on the left, the form card on the right.
function AuthShell({ label, title, subtitle, children, footer }) {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2">
      <div className="hidden flex-col items-start lg:flex">
        <LogoMark className="h-20 w-20" />
        <Wordmark className="mt-6 text-5xl" />
        <span className="mt-4 h-0.5 w-20 rounded-full bg-linear-to-r from-leaf-500 to-leaf-600" />
        <p className="label-caps mt-6">Intelligent Solar Solutions</p>
        <p className="mt-3 max-w-sm text-mist-400">for a Sustainable Tomorrow — track your orders, payments, installation and warranty in one place.</p>
      </div>
      <div className="card mx-auto w-full max-w-md p-8">
        <p className="label-caps">{label}</p>
        <h1 className="mt-2 text-2xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-mist-400">{subtitle}</p>}
        <div className="mt-8">{children}</div>
        {footer && <div className="mt-6 border-t border-white/5 pt-5 text-center text-sm text-mist-400">{footer}</div>}
      </div>
    </section>
  );
}

// /login — email + password for customers, technicians and admins.
export function Login() {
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

  // Checks the fields, logs in and redirects.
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
      navigate(pathAfterAuth(user, location), { replace: true });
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
        {message && <Alert type="error">{message}</Alert>}
        <FormField label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={onChange} error={errors.email} />
        <FormField label="Password" name="password" type="password" autoComplete="current-password" placeholder="Your password" value={form.password} onChange={onChange} error={errors.password} />
        <button type="submit" className="btn-primary w-full py-3" disabled={submitting}>
          <LogIn className="h-4 w-4" /> {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </AuthShell>
  );
}

const EMPTY_REGISTER_FORM = { name: '', email: '', phone: '', password: '', confirmPassword: '' };

// Quick checks before calling the API (the server validates again).
function validateRegisterForm(form) {
  const e = {};
  if (form.name.trim().length < 2) e.name = 'Please enter your full name';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = 'Enter a valid email address';
  if (!form.phone.trim()) e.phone = 'Phone number is required';
  if (form.password.length < 8) e.password = 'Password must be at least 8 characters';
  else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) e.password = 'Use at least one letter and one number';
  if (form.confirmPassword !== form.password) e.confirmPassword = 'Passwords do not match';
  return e;
}

// /register — creates a customer account and logs it in.
export function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState(EMPTY_REGISTER_FORM);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setErrors((er) => ({ ...er, [e.target.name]: undefined }));
  };

  // Validates, registers and redirects.
  async function onSubmit(e) {
    e.preventDefault();
    setMessage('');
    const clientErrors = validateRegisterForm(form);
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);

    setSubmitting(true);
    try {
      const { confirmPassword: _notSent, ...payload } = form;
      const user = await register({ ...payload, name: payload.name.trim(), email: payload.email.trim() });
      navigate(pathAfterAuth(user, location), { replace: true });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      label="Get started"
      title="Create your customer account"
      subtitle="Save quotes, place orders and track your installation."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="font-semibold text-leaf-fg hover:text-leaf-fg-soft">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {message && <Alert type="error">{message}</Alert>}
        <FormField label="Full name" name="name" autoComplete="name" placeholder="e.g. Ahmed Ali" value={form.name} onChange={onChange} error={errors.name} />
        <FormField label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={onChange} error={errors.email} />
        <FormField
          label="Mobile number (WhatsApp)"
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="0300 1234567"
          hint="Used for order updates on WhatsApp."
          value={form.phone}
          onChange={onChange}
          error={errors.phone}
        />
        <FormField label="Password" name="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={onChange} error={errors.password} />
        <FormField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" placeholder="Repeat your password" value={form.confirmPassword} onChange={onChange} error={errors.confirmPassword} />
        <button type="submit" className="btn-primary w-full py-3" disabled={submitting}>
          <UserPlus className="h-4 w-4" /> {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}
