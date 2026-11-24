import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { UserPlus, AlertCircle } from 'lucide-react';
import AuthShell from './AuthShell.jsx';
import FormField from '../../components/FormField.jsx';
import { useAuth, dashboardPathFor } from '../../context/AuthContext.jsx';

const EMPTY = { name: '', email: '', phone: '', password: '', confirmPassword: '' };

function validate(form) {
  const e = {};
  if (form.name.trim().length < 2) e.name = 'Please enter your full name';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = 'Enter a valid email address';
  if (!form.phone.trim()) e.phone = 'Phone number is required';
  if (form.password.length < 8) e.password = 'Password must be at least 8 characters';
  else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) e.password = 'Use at least one letter and one number';
  if (form.confirmPassword !== form.password) e.confirmPassword = 'Passwords do not match';
  return e;
}

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState(EMPTY);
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
    const clientErrors = validate(form);
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);

    setSubmitting(true);
    try {
      const { confirmPassword: _ignored, ...payload } = form;
      const user = await register({ ...payload, name: payload.name.trim(), email: payload.email.trim() });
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
        {message && (
          <div className="flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-danger-fg-strong" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {message}
          </div>
        )}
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
