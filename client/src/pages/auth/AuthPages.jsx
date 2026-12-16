// Auth pages (public interface): Login for every role and Register for new customers.
// After success the user goes back to the page they wanted (if it belongs to their role)
// or to their own dashboard.
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ClipboardCheck, CreditCard, KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import FormField from '../../components/FormField.jsx';
import { LogoMark, Wordmark } from '../../components/Logo.jsx';
import { Alert } from '../../components/ui.jsx';
import { useAuth, dashboardPathFor } from '../../context/AuthContext.jsx';
import { isAdminPortal, publicSiteUrl } from '../../lib/portal.js';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
let googleScriptPromise;

// Loads Google Identity Services once, even when users switch between login and register.
function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('google-identity-services');
    const script = existing || document.createElement('script');
    if (!existing) {
      script.id = 'google-identity-services';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
    }
    script.addEventListener('load', () => resolve(window.google), { once: true });
    script.addEventListener('error', () => reject(new Error('Google sign-in could not be loaded.')), { once: true });
    if (!existing) document.head.appendChild(script);
  });
  return googleScriptPromise;
}

// Renders Google's official popup sign-in button when the public client ID is configured.
function GoogleSignIn({ onCredential, disabled }) {
  const targetRef = useRef(null);
  const callbackRef = useRef(onCredential);
  const [loadError, setLoadError] = useState('');
  callbackRef.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return undefined;
    let cancelled = false;
    let observer;
    let renderedWidth = 0;
    loadGoogleIdentity()
      .then((google) => {
        if (cancelled || !targetRef.current) return;
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => response.credential && callbackRef.current(response.credential),
          ux_mode: 'popup',
          use_fedcm_for_prompt: true,
        });
        const render = () => {
          if (cancelled || !targetRef.current) return;
          const width = Math.min(400, Math.max(240, Math.round(targetRef.current.clientWidth || 400)));
          if (width === renderedWidth) return;
          renderedWidth = width;
          targetRef.current.replaceChildren();
          google.accounts.id.renderButton(targetRef.current, {
            type: 'standard',
            theme: 'outline',
            size: 'large',
            shape: 'rectangular',
            text: 'continue_with',
            width,
          });
        };
        render();
        if ('ResizeObserver' in window) {
          observer = new ResizeObserver(render);
          observer.observe(targetRef.current);
        }
      })
      .catch(() => !cancelled && setLoadError('Google sign-in is temporarily unavailable. You can still use email and password.'));
    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, []);

  if (!GOOGLE_CLIENT_ID) return null;
  return (
    <div className="sc-google-signin w-full">
      <div ref={targetRef} className={`flex min-h-11 w-full justify-center overflow-hidden rounded-xl border border-white/10 bg-white shadow-sm light:border-navy-600 ${disabled ? 'pointer-events-none opacity-60' : ''}`} />
      {loadError && <p className="mt-2 text-center text-xs text-danger-fg">{loadError}</p>}
    </div>
  );
}

function EmailDivider() {
  if (!GOOGLE_CLIENT_ID) return null;
  return (
    <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-[0.18em] text-mist-500">
      <span className="h-px flex-1 bg-white/8" />
      Or continue with email
      <span className="h-px flex-1 bg-white/8" />
    </div>
  );
}

// Where to go after login/register: the requested page if it is in the user's area, else the dashboard.
function pathAfterAuth(user, location) {
  const home = dashboardPathFor(user.role);
  const from = location.state?.from;
  if (user.role === 'customer' && !user.phone) return '/customer/profile';
  return from && from.startsWith(home) ? from : home;
}

// Dedicated Admin login: secure workspace context plus a compact responsive form.
function AdminLoginShell({ children, footer }) {
  return (
    <section className="sc-admin-login flex min-h-[100dvh] w-full items-center justify-center px-3 py-5 sm:px-6 sm:py-8">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-[1.75rem] border border-white/10 bg-navy-800/90 shadow-2xl shadow-black/15 lg:grid-cols-[0.85fr_1.15fr]">
        <aside className="relative hidden overflow-hidden border-r border-white/8 bg-navy-950 p-8 lg:flex lg:flex-col">
          <div className="pointer-events-none absolute -left-24 top-14 h-64 w-64 rounded-full bg-solar-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-28 -right-16 h-72 w-72 rounded-full bg-leaf-500/12 blur-3xl" />
          <div className="relative flex items-center gap-3"><LogoMark className="h-11 w-11" /><Wordmark className="text-2xl" /></div>
          <div className="relative my-auto py-10">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-solar-500/10 text-solar-fg ring-1 ring-solar-500/20"><ShieldCheck className="h-6 w-6" /></div>
            <p className="label-caps mt-6">Administration workspace</p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight">Manage SolarCare with confidence.</h2>
            <p className="mt-4 text-sm leading-6 text-mist-400">Secure access for authorised administrators to manage customers, operations, payments and support.</p>
          </div>
          <p className="relative flex items-center gap-2 text-xs text-mist-500"><KeyRound className="h-3.5 w-3.5" />Authorised staff access only</p>
        </aside>

        <div className="sc-admin-login-form flex items-center bg-linear-to-br from-navy-800 to-navy-950/55 p-5 sm:p-8 lg:p-10">
          <div className="mx-auto w-full max-w-sm">
            <div className="mb-7 flex items-center gap-3 lg:hidden"><LogoMark className="h-10 w-10" /><Wordmark className="text-2xl" /></div>
            <p className="label-caps">SolarCare administration</p>
            <h1 className="mt-3 text-3xl font-semibold">Welcome back</h1>
            <p className="mt-2 text-sm leading-6 text-mist-400">Sign in with your administrator account to continue.</p>
            <div className="mt-7">{children}</div>
            {footer && <div className="mt-6 border-t border-white/7 pt-5 text-center text-sm text-mist-400">{footer}</div>}
          </div>
        </div>
      </div>
    </section>
  );
}

const LOGIN_BENEFITS = [
  { icon: ClipboardCheck, title: 'Track every step', text: 'Orders, installation and support in one clear timeline.' },
  { icon: CreditCard, title: 'Manage payments', text: 'Submit payment proof and see your verified balance.' },
  { icon: ShieldCheck, title: 'Keep records safe', text: 'Warranty, receipts and service history stay together.' },
];

// Customer-facing login: one cohesive split card with a useful product overview and compact form.
function CustomerAuthShell({ mode = 'login', children, footer }) {
  const registering = mode === 'register';
  return (
    <section className={`sc-customer-login mx-auto flex w-full max-w-6xl items-center px-4 py-10 sm:px-6 sm:py-14 ${registering ? 'sc-customer-register' : ''}`}>
      <div className="grid w-full overflow-hidden rounded-[2rem] border border-white/10 bg-navy-900/90 shadow-2xl shadow-black/25 lg:grid-cols-[0.95fr_1.05fr]">
        <div className="sc-login-showcase relative hidden min-h-[36rem] overflow-hidden border-r border-white/8 bg-navy-950 p-10 lg:flex lg:flex-col">
          <div className="pointer-events-none absolute -left-24 top-20 h-72 w-72 rounded-full bg-leaf-500/12 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-solar-500/10 blur-3xl" />
          <div className="pointer-events-none absolute bottom-12 right-[-3rem] grid w-72 rotate-[-8deg] grid-cols-5 gap-1.5 opacity-20" aria-hidden="true">
            {Array.from({ length: 25 }, (_, index) => <span key={index} className="aspect-[1.5] rounded-sm border border-sky-300/30 bg-sky-400/20" />)}
          </div>

          <div className="relative flex items-center gap-3">
            <LogoMark className="h-11 w-11" />
            <Wordmark className="text-2xl" />
          </div>
          <div className="sc-login-copy relative mt-14">
            <p className="label-caps text-leaf-fg">{registering ? 'Join SolarCare' : 'Customer workspace'}</p>
            <h2 className="mt-4 max-w-md text-4xl font-semibold leading-tight text-white">{registering ? 'Everything for your solar journey, in one secure account.' : 'Your solar journey, organised in one place.'}</h2>
            <p className="mt-4 max-w-md text-sm leading-6 text-mist-400">{registering ? 'Save an estimate, place your order and follow every payment, installation and support update.' : 'From your first payment to installation, warranty and after-sales support, everything stays easy to follow.'}</p>
          </div>
          <div className="sc-login-benefits relative mt-9 space-y-3">
            {LOGIN_BENEFITS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-3 rounded-2xl border border-white/7 bg-white/4 p-3.5 backdrop-blur-sm">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-leaf-500/12 text-leaf-fg ring-1 ring-leaf-500/15"><Icon className="h-4.5 w-4.5" /></div>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="mt-0.5 text-xs leading-5 text-mist-400">{text}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="relative mt-auto pt-8 text-xs text-mist-500">{registering ? 'Your details stay protected in your SolarCare account.' : 'Secure access to your SolarCare account.'}</p>
        </div>

        <div className="sc-login-form flex min-h-[36rem] items-center bg-linear-to-br from-navy-900 to-navy-950/70 p-6 sm:p-10 lg:p-14">
          <div className="mx-auto w-full max-w-[25rem]">
            <div className="sc-login-brand mb-9 flex items-center gap-3 lg:hidden">
              <LogoMark className="h-10 w-10" />
              <Wordmark className="text-2xl" />
            </div>
            <p className="label-caps">{registering ? 'Get started' : 'Customer portal'}</p>
            <h1 className="mt-3 text-3xl font-semibold text-white">{registering ? 'Create your account' : 'Welcome back'}</h1>
            <p className="mt-2 text-sm leading-6 text-mist-400">{registering ? 'Save quotes, place orders and track your installation.' : 'Sign in to manage your orders, payments and solar system.'}</p>
            <div className="sc-login-fields mt-8">{children}</div>
            {footer && <div className="sc-login-footer mt-7 border-t border-white/7 pt-5 text-center text-sm text-mist-400">{footer}</div>}
          </div>
        </div>
      </div>
    </section>
  );
}

// /login — email + password for customers, technicians and admins.
export function Login() {
  const { login, googleLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [portalLink, setPortalLink] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const adminPortal = isAdminPortal();

  const onChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setErrors((er) => ({ ...er, [e.target.name]: undefined }));
  };

  // Checks the fields, logs in and redirects.
  async function onSubmit(e) {
    e.preventDefault();
    setMessage('');
    setPortalLink(null);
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
      if (err.portalUrl) setPortalLink({ href: err.portalUrl, label: err.portalLabel });
    } finally {
      setSubmitting(false);
    }
  }

  // Exchanges Google's short-lived ID credential for the normal SolarCare customer session.
  async function onGoogleCredential(credential) {
    setMessage('');
    setSubmitting(true);
    try {
      const user = await googleLogin(credential);
      navigate(pathAfterAuth(user, location), { replace: true });
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const footer = adminPortal ? (
    <a href={publicSiteUrl('/')} className="font-semibold text-leaf-fg hover:text-leaf-fg-soft">Return to customer website</a>
  ) : <>
    New to SolarCare?{' '}
    <Link to="/register" state={location.state} className="font-semibold text-leaf-fg hover:text-leaf-fg-soft">
      Create an account
    </Link>
  </>;

  const content = (
    <>
      {!adminPortal && <GoogleSignIn onCredential={onGoogleCredential} disabled={submitting} />}
      {!adminPortal && <EmailDivider />}
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {location.state?.reason === 'save-quote' && !message && (
          <Alert type="info">Log in or create an account — your quote will be saved automatically.</Alert>
        )}
        {message && <Alert type="error">{message}</Alert>}
        {portalLink && <a href={portalLink.href} className="btn-ghost w-full justify-center">{portalLink.label}</a>}
        <FormField label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={onChange} error={errors.email} />
        <FormField label="Password" name="password" type="password" autoComplete="current-password" placeholder="Your password" value={form.password} onChange={onChange} error={errors.password} />
        <button type="submit" className="btn-primary w-full py-3" disabled={submitting}>
          <LogIn className="h-4 w-4" /> {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </>
  );

  if (!adminPortal) return <CustomerAuthShell footer={footer}>{content}</CustomerAuthShell>;
  return (
    <AdminLoginShell footer={footer}>
      {content}
    </AdminLoginShell>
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
  const { register, googleLogin } = useAuth();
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

  // Creates or links a customer account from Google's verified identity.
  async function onGoogleCredential(credential) {
    setMessage('');
    setSubmitting(true);
    try {
      const user = await googleLogin(credential);
      navigate(pathAfterAuth(user, location), { replace: true });
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <CustomerAuthShell
      mode="register"
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="font-semibold text-leaf-fg hover:text-leaf-fg-soft">
            Log in
          </Link>
        </>
      }
    >
      <GoogleSignIn onCredential={onGoogleCredential} disabled={submitting} />
      <EmailDivider />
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
    </CustomerAuthShell>
  );
}
